from typing import List, Literal

from pydantic import BaseModel, Field

from app.schemas.feedback import AlertItemSchema, AnalysisState, FeedbackStatus


class ResidueConnectionCreateSchema(BaseModel):
    requesterName: str = Field(..., min_length=1, max_length=160)
    requesterMobile: str = Field(..., min_length=6, max_length=32)
    requesterVillage: str = Field(default="", max_length=120)
    intendedUse: str = Field(..., min_length=1, max_length=120)
    message: str = Field(default="", max_length=500)


class ResidueConnectionStatusUpdateSchema(BaseModel):
    status: Literal["ACCEPTED", "DECLINED"]


class ResidueConnectionResponseSchema(BaseModel):
    id: int
    listingId: int
    requesterName: str
    requesterMobile: str
    requesterVillage: str
    intendedUse: str
    message: str
    status: str = "PENDING"
    createdAt: str


class ResidueListingCreateSchema(BaseModel):
    farmerName: str = Field(..., min_length=1, max_length=160)
    mobileNumber: str = Field(..., min_length=6, max_length=32)
    village: str = Field(..., min_length=1, max_length=120)
    district: str = Field(..., min_length=1, max_length=120)
    cropType: str = Field(..., min_length=1, max_length=120)
    quantityTonnes: float = Field(..., gt=0, le=10000)
    preferredReuse: str = Field(default="Mulching / Composting / Reuse", max_length=120)
    notes: str = Field(default="", max_length=500)


class ResidueListingResponseSchema(BaseModel):
    id: int
    farmerName: str
    mobileNumber: str
    village: str
    district: str
    cropType: str
    quantityTonnes: float
    preferredReuse: str
    notes: str
    status: str
    createdAt: str
    connections: List[ResidueConnectionResponseSchema] = Field(default_factory=list)


class ResidueAdvisoryRequestSchema(BaseModel):
    cropType: str = Field(..., min_length=1, max_length=120)
    quantityTonnes: float = Field(..., ge=0, le=10000)
    district: str = Field(default="", max_length=120)
    farmerMobile: str = Field(default="", max_length=32)
    language: str = "en"


class ResidueSuggestionSchema(BaseModel):
    method: str
    title: str
    detail: str
    estimatedOutput: str


class ResidueAdvisoryResponseSchema(BaseModel):
    analysisState: AnalysisState
    status: FeedbackStatus
    title: str
    explanation: str
    recommendation: str
    alerts: List[AlertItemSchema] = Field(default_factory=list)
    limitations: str
    dataSource: str
    isDemoData: bool = False
    analyzedAt: str
    suggestions: List[ResidueSuggestionSchema] = Field(default_factory=list)
