from typing import Optional

from pydantic import BaseModel, Field


class FarmerProfileUpsertSchema(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    mobileNumber: str = Field(min_length=7, max_length=32)
    preferredLanguage: str = Field(default="en", max_length=16)
    village: str = Field(min_length=1, max_length=120)
    district: str = Field(min_length=1, max_length=120)


class FarmerProfileResponseSchema(BaseModel):
    id: int
    name: str
    mobileNumber: str
    preferredLanguage: str
    village: str
    district: str
    registered: bool = True


class GeocodeResultSchema(BaseModel):
    displayName: str
    latitude: float
    longitude: float
    source: Optional[str] = "OPENSTREETMAP_NOMINATIM"
