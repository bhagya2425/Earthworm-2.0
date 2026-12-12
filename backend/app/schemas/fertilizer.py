from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from app.schemas.feedback import AlertItemSchema, AnalysisState, FeedbackStatus


class SoilReportCreateSchema(BaseModel):
    fieldId: Optional[str] = None
    farmerName: str = Field(default="", max_length=160)
    cropType: str = Field(..., min_length=1, max_length=120)
    sourceMethod: Literal["ocr", "manual"] = "manual"
    nitrogenKgHa: Optional[float] = Field(default=None, ge=0, le=5000)
    phosphorusKgHa: Optional[float] = Field(default=None, ge=0, le=1000)
    potassiumKgHa: Optional[float] = Field(default=None, ge=0, le=5000)
    soilPh: Optional[float] = Field(default=None, ge=0, le=14)
    reportFilename: Optional[str] = Field(default=None, max_length=240)
    rawOcrText: Optional[str] = None


class SoilReportResponseSchema(BaseModel):
    id: int
    fieldId: Optional[str] = None
    farmerName: str
    cropType: str
    sourceMethod: str
    nitrogenKgHa: Optional[float] = None
    phosphorusKgHa: Optional[float] = None
    potassiumKgHa: Optional[float] = None
    soilPh: Optional[float] = None
    reportFilename: Optional[str] = None
    createdAt: str


class SoilOcrParseRequestSchema(BaseModel):
    text: str = Field(..., min_length=1)


class SoilOcrParseResponseSchema(BaseModel):
    nitrogenKgHa: Optional[float] = None
    phosphorusKgHa: Optional[float] = None
    potassiumKgHa: Optional[float] = None
    soilPh: Optional[float] = None
    detectedFields: list[str]
    missingFields: list[str]


class SoilAnalyzeRequestSchema(BaseModel):
    cropType: str = Field(..., min_length=1, max_length=120)
    sourceMethod: Literal["ocr", "manual", "previous"] = "manual"
    nitrogenKgHa: Optional[float] = Field(default=None, ge=0, le=5000)
    phosphorusKgHa: Optional[float] = Field(default=None, ge=0, le=1000)
    potassiumKgHa: Optional[float] = Field(default=None, ge=0, le=5000)
    soilPh: Optional[float] = Field(default=None, ge=0, le=14)
    language: str = "en"


class NutrientFeedbackSchema(BaseModel):
    symbol: str
    label: str
    value: Optional[float] = None
    unit: str
    level: Literal["Low", "Optimal", "High", "Missing"]
    referenceRange: str
    guidance: str


class SoilAnalyzeResponseSchema(BaseModel):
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
    cropReferenceUsed: str
    missingFields: List[str] = Field(default_factory=list)
    nutrients: List[NutrientFeedbackSchema] = Field(default_factory=list)
    phStatus: Optional[str] = None
