"""Request and response models. These define the public API contract."""

from __future__ import annotations

from datetime import datetime
from decimal import Decimal
from enum import Enum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class VariantIn(BaseModel):
    sku: str = Field(min_length=1, max_length=64)
    thumbnail: str = ""
    image: str = ""
    attributes: dict[str, Any] = Field(default_factory=dict)
    secondary_attributes: dict[str, Any] = Field(default_factory=dict, alias="secondaryAttributes")

    model_config = ConfigDict(populate_by_name=True)


class VariantOut(BaseModel):
    sku: str
    thumbnail: str
    image: str
    attributes: dict[str, Any]
    secondary_attributes: dict[str, Any] = Field(serialization_alias="secondaryAttributes")

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


class ProductIn(BaseModel):
    id: str | None = Field(default=None, max_length=64, alias="_id")
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=5000)
    short_description: str = Field(default="", max_length=500, alias="shortDescription")
    department: str = Field(min_length=1, max_length=100)
    category: str = Field(min_length=1, max_length=200)
    price: Decimal = Field(ge=0)
    currency: str = Field(default="USD", min_length=3, max_length=3)
    rating: Decimal = Field(default=Decimal("0"), ge=0, le=5)
    stock: int = Field(default=0, ge=0)
    brand: str | None = Field(default=None, max_length=100)
    thumbnail: str = ""
    image: str = ""
    attributes: dict[str, Any] = Field(default_factory=dict)
    secondary_attributes: dict[str, Any] = Field(default_factory=dict, alias="secondaryAttributes")
    variants: list[VariantIn] = Field(default_factory=list)

    model_config = ConfigDict(populate_by_name=True)

    @model_validator(mode="after")
    def _brand_from_attributes(self):
        """`attributes.brand` is how the catalog has always carried the brand;
        keep it working while also exposing a first class `brand` column."""
        if self.brand is None and isinstance(self.attributes.get("brand"), str):
            self.brand = self.attributes["brand"]
        if self.brand is not None:
            self.attributes.setdefault("brand", self.brand)
        return self

    @model_validator(mode="after")
    def _unique_skus(self):
        skus = [variant.sku for variant in self.variants]
        duplicates = {sku for sku in skus if skus.count(sku) > 1}
        if duplicates:
            raise ValueError(f"the payload repeats variant sku(s): {', '.join(sorted(duplicates))}")
        return self


class ProductPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=5000)
    short_description: str | None = Field(default=None, max_length=500, alias="shortDescription")
    department: str | None = Field(default=None, min_length=1, max_length=100)
    category: str | None = Field(default=None, min_length=1, max_length=200)
    price: Decimal | None = Field(default=None, ge=0)
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    rating: Decimal | None = Field(default=None, ge=0, le=5)
    stock: int | None = Field(default=None, ge=0)
    brand: str | None = Field(default=None, max_length=100)
    thumbnail: str | None = None
    image: str | None = None
    attributes: dict[str, Any] | None = None
    secondary_attributes: dict[str, Any] | None = Field(default=None, alias="secondaryAttributes")
    variants: list[VariantIn] | None = None

    model_config = ConfigDict(populate_by_name=True)

    @model_validator(mode="after")
    def _not_empty(self):
        if not self.model_dump(exclude_unset=True):
            raise ValueError("at least one field must be provided")
        return self


class StockAdjustment(BaseModel):
    """Inventory change, used by the Order Service when an order is placed."""

    delta: int = Field(description="Positive to restock, negative to reserve")

    @field_validator("delta")
    @classmethod
    def _not_zero(cls, value: int) -> int:
        if value == 0:
            raise ValueError("delta must not be zero")
        return value


class ProductOut(BaseModel):
    id: str = Field(serialization_alias="_id")
    title: str
    description: str
    short_description: str = Field(serialization_alias="shortDescription")
    department: str
    category: str
    price: Decimal
    currency: str
    rating: Decimal
    stock: int
    brand: str | None
    thumbnail: str
    image: str
    attributes: dict[str, Any]
    secondary_attributes: dict[str, Any] = Field(serialization_alias="secondaryAttributes")
    variants: list[VariantOut]
    last_updated: datetime = Field(serialization_alias="lastUpdated")

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


class SkuOut(ProductOut):
    """A product looked up by sku, with the deal price of that sku. This is what
    the store shows and what the Order Service charges."""

    deal_price: Decimal | None = Field(default=None, serialization_alias="dealPrice")


class DealOut(BaseModel):
    id: str = Field(serialization_alias="_id")
    product_id: str = Field(serialization_alias="productId")
    sku: str
    title: str
    thumbnail: str
    original_price: Decimal = Field(serialization_alias="originalPrice")
    deal_price: Decimal = Field(serialization_alias="dealPrice")
    discount_percentage: int = Field(serialization_alias="discountPercentage")
    currency: str

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


class SortOption(str, Enum):
    price = "price"
    price_desc = "-price"
    rating = "rating"
    rating_desc = "-rating"
    title = "title"
    title_desc = "-title"
    last_updated = "lastUpdated"
    last_updated_desc = "-lastUpdated"


class SearchSortOption(str, Enum):
    relevance = "relevance"
    price = "price"
    price_desc = "-price"
    rating = "rating"
    rating_desc = "-rating"
    title = "title"
    title_desc = "-title"
