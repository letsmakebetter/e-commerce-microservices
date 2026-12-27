"""All catalog database access lives here."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ApiError
from app.db.models import Deal, Product, Variant
from app.repositories.filters import build_conditions, build_order_by


class ProductRepository:
    def __init__(self, session: AsyncSession):
        self.session = session

    async def list_products(self, *, filters: dict, sort: str | None, offset: int, limit: int):
        conditions = build_conditions(**filters)

        total = await self.session.scalar(
            select(func.count()).select_from(Product).where(*conditions)
        )
        rows = await self.session.scalars(
            select(Product).where(*conditions).order_by(*build_order_by(sort)).offset(offset).limit(limit)
        )
        return list(rows), int(total or 0)

    async def get(self, product_id: str) -> Product | None:
        return await self.session.get(Product, product_id)

    async def get_by_sku(self, sku: str) -> Product | None:
        variant = await self.session.get(Variant, sku)
        return await self.get(variant.product_id) if variant else None

    async def sku_owner(self, sku: str) -> str | None:
        """Which product owns this sku, if any."""
        return await self.session.scalar(select(Variant.product_id).where(Variant.sku == sku))

    async def create(self, payload: dict, variants: list[dict]) -> Product:
        product = Product(id=payload.pop("id", None) or str(uuid.uuid4()), **payload)
        product.variants = [Variant(**variant) for variant in variants]
        self.session.add(product)

        try:
            await self.session.commit()
        except IntegrityError as error:
            # Two requests can pass the "is this id/sku free?" check at the
            # same time; the database constraint is what actually decides, so
            # the loser is reported as a conflict rather than a server error.
            await self.session.rollback()
            raise ApiError.conflict(
                f"Product '{product.id}' or one of its variant skus already exists"
            ) from error

        return await self._reload(product.id)

    async def replace(self, product: Product, payload: dict, variants: list[dict]) -> Product:
        for field, value in payload.items():
            setattr(product, field, value)
        product.last_updated = datetime.now(timezone.utc)
        await self.session.execute(delete(Variant).where(Variant.product_id == product.id))
        product.variants = [Variant(**variant) for variant in variants]
        await self.session.commit()
        return await self._reload(product.id)

    async def update(self, product: Product, changes: dict, variants: list[dict] | None) -> Product:
        for field, value in changes.items():
            setattr(product, field, value)
        if variants is not None:
            await self.session.execute(delete(Variant).where(Variant.product_id == product.id))
            product.variants = [Variant(**variant) for variant in variants]
        product.last_updated = datetime.now(timezone.utc)
        await self.session.commit()
        return await self._reload(product.id)

    async def delete(self, product: Product) -> None:
        await self.session.delete(product)
        await self.session.commit()

    async def distinct(self, column) -> list[str]:
        rows = await self.session.scalars(
            select(column).where(column.is_not(None)).distinct().order_by(column)
        )
        return [row for row in rows if row]

    async def deal_price(self, sku: str) -> Decimal | None:
        """The lowest deal price of this sku, if it is on offer."""
        return await self.session.scalar(select(func.min(Deal.deal_price)).where(Deal.sku == sku))

    async def list_deals(self, limit: int = 50) -> list[Deal]:
        rows = await self.session.scalars(select(Deal).order_by(Deal.id).limit(limit))
        return list(rows)

    async def iterate_all(self, batch_size: int = 100):
        """Walks the whole catalog in a stable order, for reindexing."""
        offset = 0
        while True:
            rows = list(
                await self.session.scalars(
                    select(Product).order_by(Product.id).offset(offset).limit(batch_size)
                )
            )
            if not rows:
                return
            yield rows
            offset += batch_size

    async def _reload(self, product_id: str) -> Product:
        self.session.expire_all()
        return await self.session.get(Product, product_id)
