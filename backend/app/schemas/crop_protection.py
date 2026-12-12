from typing import List, Literal

from pydantic import BaseModel, Field

from app.schemas.feedback import AlertItemSchema, AnalysisState, FeedbackStatus


class CropProtectionAnalyzeRequestSchema(BaseModel):
    cropType: str = Field(..., min_length=1, max_length=120)
    greenPercent: float = Field(..., ge=0, le=100)
    yellowPercent: float = Field(..., ge=0, le=100)
    brownDarkPercent: float = Field(..., ge=0, le=100)
    palePercent: float = Field(default=0, ge=0, le=100)
    brightness: float = Field(..., ge=0, le=255)
    sharpnessScore: float = Field(..., ge=0, le=255)
    width: int = Field(..., ge=1)
    height: int = Field(..., ge=1)
    language: str = "en"


class CropProtectionAnalyzeResponseSchema(BaseModel):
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
    imageClarity: Literal["clear", "unclear"]
    confidenceNote: str
    possibleIssues: List[str] = Field(default_factory=list)
    ipmSteps: List[str] = Field(default_factory=list)
