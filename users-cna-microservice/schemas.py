from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator


class UserBase(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    mobile: str = Field(min_length=7, max_length=30)
    preferences: dict[str, Any] = Field(default_factory=dict)


class UserCreate(UserBase):
    password: str = Field(min_length=8, max_length=72)


class UserLogin(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)


class UserUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=100)
    email: EmailStr | None = None
    mobile: str | None = Field(default=None, min_length=7, max_length=30)
    preferences: dict[str, Any] | None = None

    @model_validator(mode="after")
    def reject_null_values(self):
        if any(value is None for value in self.model_dump(exclude_unset=True).values()):
            raise ValueError("Profile fields cannot be null.")
        return self


class UserResponse(UserBase):
    id: int

    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
