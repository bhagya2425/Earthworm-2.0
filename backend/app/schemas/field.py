from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.satellite import CirSchema, NdmiSchema, NdviSchema
from app.schemas.weather import WeatherResponseSchema


class PolygonPointSchema(BaseModel):
    """Supports real geographic {lat, lng} points while remaining backward-compatible with legacy {x, y}."""

    model_config = ConfigDict(extra="ignore")

    lat: Optional[float] = None
    lng: Optional[float] = None
    x: Optional[float] = None
    y: Optional[float] = None

    @model_validator(mode="after")
    def ensure_coordinates_present(self) -> "PolygonPointSchema":
        if self.lat is not None and self.lng is not None:
            return self
        if self.x is not None and self.y is not None:
            return self
        raise ValueError("Polygon point must provide either (lat, lng) or (x, y).")


class FieldCreateSchema(BaseModel):
    id: Optional[str] = None
    estateName: str = Field(min_length=1, max_length=160)
    sectorName: str = Field(min_length=1, max_length=120)
    areaHectares: float = Field(gt=0)
    cropType: str = Field(min_length=1, max_length=120)
    cropVariety: Optional[str] = None
    coordinates: str = Field(min_length=3, max_length=120)
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    sowingDate: str = "Sep 01, 2023"
    growthStage: str = "Vegetative Tillering"
    basicDetails: Optional[str] = ""
    polygonPoints: List[PolygonPointSchema] = Field(default_factory=list)


class FieldUpdateSchema(BaseModel):
    estateName: Optional[str] = None
    sectorName: Optional[str] = None
    areaHectares: Optional[float] = Field(default=None, gt=0)
    cropType: Optional[str] = None
    cropVariety: Optional[str] = None
    coordinates: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    sowingDate: Optional[str] = None
    growthStage: Optional[str] = None
    basicDetails: Optional[str] = None
    polygonPoints: Optional[List[PolygonPointSchema]] = None


class FieldParcelResponseSchema(BaseModel):
    id: str
    estateName: str
    sectorName: str
    displayName: str
    areaHectares: float
    cropType: str
    cropVariety: str
    coordinates: str
    latitude: float
    longitude: float
    sowingDate: str
    growthStage: str
    basicDetails: str = ""
    sentinelPassDate: str
    cloudCover: float
    ndvi: NdviSchema
    ndmi: NdmiSchema
    cir: CirSchema
    soilMoistureRootZone: float
    soilMoistureDelta: str
    dailyWaterAllocationLiters: int
    waterQuotaRemainingPercent: int
    activeValve: str
    weather: WeatherResponseSchema
    polygonPoints: List[PolygonPointSchema]
    nodesCount: int
    mapImageUrl: str
    satelliteIsDemoData: bool
    satelliteDataSource: str
    satelliteDataLabel: str
