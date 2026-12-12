from typing import List, Optional

from pydantic import BaseModel, Field


class WeatherForecastDaySchema(BaseModel):
    day: str
    temp: int
    icon: str
    tempMax: Optional[float] = None
    tempMin: Optional[float] = None


class WeatherResponseSchema(BaseModel):
    temperatureC: float
    condition: str
    humidity: int
    mobileHumidity: int
    expectedRainfallMm: str
    windSpeed: str
    forecast: List[WeatherForecastDaySchema]
    isDemoData: bool = False
    weatherSource: str = Field(default="OPEN_METEO_LIVE")
    observedAt: Optional[str] = None
    timezone: Optional[str] = None
    timezoneAbbreviation: Optional[str] = None
    fetchedAt: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    gridLatitude: Optional[float] = None
    gridLongitude: Optional[float] = None
    weatherCode: Optional[int] = None
    sourceUrl: Optional[str] = None
    fromCache: bool = False
    errorMessage: Optional[str] = None
