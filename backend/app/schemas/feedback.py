from typing import List, Literal, Optional

from pydantic import BaseModel, Field

FeedbackStatus = Literal["Good", "Attention", "Action Suggested"]
AnalysisState = Literal["pending", "completed", "unavailable"]


class AlertItemSchema(BaseModel):
    level: FeedbackStatus
    message: str


class StructuredFeedbackSchema(BaseModel):
    analysisState: AnalysisState = "completed"
    status: FeedbackStatus = "Good"
    title: str
    explanation: str
    recommendation: str
    alerts: List[AlertItemSchema] = Field(default_factory=list)
    limitations: Optional[str] = None
    dataSource: str
    isDemoData: bool = False
    analyzedAt: str
