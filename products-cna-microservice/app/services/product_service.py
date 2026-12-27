"""Catalog business rules, between the routers and the repository."""

from __future__ import annotations

from decimal import Decimal

from app.core import metrics
from app.core.errors import ApiError
from app.db.models import Product
from app.messaging import events
from app.repositories.product_repository import ProductRepository
from app.schemas import ProductIn, ProductPatch


class ProductService:
    def __init__(self, repository: ProductRepository, broker=None):
        self.repository = repository
        # Gets an event after each committed change (app/messaging/broker.py).
        self.broker = broker

    async def list_products(self, *, filters: dict, sort: str | None, offset: int, limit: int):
        return await self.repository.list_products(
            filters=filters, sort=sort, offset=offset, limit=limit
        )

    async def get(self, product_id: str) -> Product:
        product = await self.repository.get(product_id)
        if product is None:
            raise ApiError.not_found(f"Product '{product_id}' was not found")
        return product

    async def get_by_sku(self, sku: str) -> Product:
        product = await self.repository.get_by_sku(sku)
        if product is None:
            raise ApiError.not_found(f"No product has a variant with sku '{sku}'")
        return product

    async def deal_price(self, sku: str) -> Decimal | None:
        return await self.repository.deal_price(sku)

    async def create(self, payload: ProductIn) -> Product:
        if payload.id and await self.repository.get(payload.id) is not None:
            raise ApiError.conflict(f"Product '{payload.id}' already exists")
        await self._assert_skus_free(payload.variants)
        fields, variants = _split(payload)
        product = await self.repository.create(fields, variants)
        await self._announce(events.PRODUCT_CREATED, product)
        return product

    async def replace(self, product_id: str, payload: ProductIn) -> Product:
        product = await self.get(product_id)
        await self._assert_skus_free(payload.variants, owner_id=product_id)
        fields, variants = _split(payload)
        fields.pop("id", None)
        product = await self.repository.replace(product, fields, variants)
        await self._announce(events.PRODUCT_UPDATED, product)
        return product

    async def patch(self, product_id: str, payload: ProductPatch) -> Product:
        product = await self.get(product_id)
        changes = payload.model_dump(exclude_unset=True, by_alias=False)
        variants = changes.pop("variants", None)

        if variants is not None:
            await self._assert_skus_free(payload.variants or [], owner_id=product_id)
        if "brand" in changes and changes["brand"] is not None:
            attributes = dict(product.attributes or {})
            attributes["brand"] = changes["brand"]
            changes["attributes"] = attributes

        product = await self.repository.update(product, changes, variants)
        await self._announce(events.PRODUCT_UPDATED, product)
        return product

    async def delete(self, product_id: str) -> None:
        product = await self.get(product_id)
        await self.repository.delete(product)
        await self._publish(events.product_event(events.PRODUCT_DELETED, product_id))

    async def adjust_stock(self, product_id: str, delta: int) -> Product:
        """Inventory movement. Refuses to go below zero so two concurrent
        orders cannot oversell the same item."""
        product = await self.get(product_id)
        new_stock = product.stock + delta
        if new_stock < 0:
            metrics.STOCK_REJECTED.inc()
            raise ApiError.conflict(
                f"Only {product.stock} unit(s) of '{product_id}' are in stock",
                {"requested": abs(delta), "available": product.stock},
            )
        product = await self.repository.update(product, {"stock": new_stock}, None)
        await self._publish(
            events.product_event(
                events.PRODUCT_STOCK_CHANGED,
                product.id,
                {"stock": product.stock, "delta": delta},
            )
        )
        if product.stock == 0 and delta < 0:
            await self._publish(events.product_event(events.PRODUCT_OUT_OF_STOCK, product.id))
        return product

    async def _announce(self, event_type: str, product: Product) -> None:
        await self._publish(
            events.product_event(event_type, product.id, events.product_summary(product))
        )

    async def _publish(self, event: dict) -> None:
        # Called only after the repository has committed, so an event never
        # describes a change that was rolled back.
        if self.broker is not None:
            await self.broker.publish(event)

    async def _assert_skus_free(self, variants, owner_id: str | None = None) -> None:
        for variant in variants:
            owner = await self.repository.sku_owner(variant.sku)
            if owner is not None and owner != owner_id:
                raise ApiError.conflict(
                    f"Variant sku '{variant.sku}' already belongs to product '{owner}'"
                )


def _split(payload: ProductIn) -> tuple[dict, list[dict]]:
    fields = payload.model_dump(by_alias=False)
    variants = [
        {
            "sku": variant["sku"],
            "thumbnail": variant["thumbnail"],
            "image": variant["image"],
            "attributes": variant["attributes"],
            "secondary_attributes": variant["secondary_attributes"],
        }
        for variant in fields.pop("variants", [])
    ]
    return fields, variants
