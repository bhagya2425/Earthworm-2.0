from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from app.schemas.feedback import AlertItemSchema, AnalysisState, FeedbackStatus
from app.schemas.satellite import SatelliteObservationResponseSchema
from app.schemas.weather import WeatherResponseSchema

TrendDirectionSchema = Literal["increasing", "decreasing", "stable", "unavailable"]


class ObservationSnapshotSchema(BaseModel):
    observationId: int
    farmId: str
    observationDate: str
    dataSource: str
    dataLabel: str
    isDemoData: bool
    cloudCover: float
    ndviValue: float
    ndviStatus: str
    ndmiValue: float
    ndmiStatus: str
    cirStatus: str
    cirPercent: int
    capturedAt: str


class SatelliteComparisonSchema(BaseModel):
    comparisonAvailable: bool
    latestObservation: Optional[ObservationSnapshotSchema] = None
    previousObservation: Optional[ObservationSnapshotSchema] = None
    ndviDelta: Optional[float] = None
    ndmiDelta: Optional[float] = None
    cirDelta: Optional[int] = None
    ndviDirection: TrendDirectionSchema = "unavailable"
    ndmiDirection: TrendDirectionSchema = "unavailable"
    cirDirection: TrendDirectionSchema = "unavailable"
    summary: str


class AdvisoryResponseSchema(BaseModel):
    id: int
    fieldId: str
    farmerName: str = ""
    title: str
    summary: str
    whyGenerated: str = ""
    recommendation: str
    isDemoData: bool
    dataSource: str
    acknowledged: bool
    status: FeedbackStatus = "Good"
    analysisState: AnalysisState = "completed"
    alerts: List[AlertItemSchema] = Field(default_factory=list)
    dataConsidered: List[str] = Field(default_factory=list)
    latestObservationDate: Optional[str] = None
    previousObservationDate: Optional[str] = None
    comparison: Optional[SatelliteComparisonSchema] = None
    limitations: str = ""
    weatherSource: str = "OPEN_METEO_LIVE"
    smsStatus: str = "NOT_CONFIGURED"
    storageMode: str = ""
    analyzedAt: str = ""


class IrrigationRefreshRequestSchema(BaseModel):
    smsConsent: bool = False
    language: str = "en"


class IrrigationRefreshResponseSchema(BaseModel):
    advisory: AdvisoryResponseSchema
    weather: WeatherResponseSchema
    satellite: SatelliteObservationResponseSchema
    alertCreated: bool
    duplicatePrevented: bool
    newSatelliteObservation: bool
    smsStatus: str
    smsDetail: str
    storageMode: str
    refreshedAt: str


class ValveCommandSchema(BaseModel):
    command: str = Field(
        description="One of VALVE_1, VALVE_2, STANDBY, EMERGENCY_STOP"
    )
    notes: Optional[str] = ""


class ValveStatusResponseSchema(BaseModel):
    fieldId: str
    activeValve: str
    action: str
    notes: str
    timestamp: str


class NotificationResponseSchema(BaseModel):
    id: str
    fieldId: Optional[str] = None
    advisoryId: Optional[int] = None
    statusLevel: str = "Attention"
    title: str
    message: str
    timestamp: str
    category: str
    isDemoData: bool = False
    dataSource: str = ""
    smsStatus: str = "NOT_CONFIGURED"
    read: bool
    createdAt: Optional[str] = None


class PlatformSettingsSchema(BaseModel):
    accountName: str = Field(min_length=1, max_length=180)
    agronomistContact: str = Field(min_length=1, max_length=180)
    refreshFrequency: str = Field(min_length=1, max_length=120)
    preferredLanguage: Optional[str] = "en"


class HealthResponseSchema(BaseModel):
    status: str
    service: str
    version: str
    databaseConnected: bool
    databaseMode: str
    copernicusConfigured: bool
    satelliteMode: str
    weatherProvider: str
