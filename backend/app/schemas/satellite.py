from typing import List, Optional

from pydantic import BaseModel


class NdviSchema(BaseModel):
    value: float
    status: str
    percent: int
    trend: List[int]


class NdmiSchema(BaseModel):
    value: float
    status: str
    percent: int
    trend: List[int]


class CirSchema(BaseModel):
    status: str
    percent: int


class SatelliteObservationResponseSchema(BaseModel):
    fieldId: str
    sentinelPassDate: str
    cloudCover: float
    ndvi: NdviSchema
    ndmi: NdmiSchema
    cir: CirSchema
    isDemoData: bool
    dataSource: str
    dataLabel: str
    fallbackReason: Optional[str] = None
