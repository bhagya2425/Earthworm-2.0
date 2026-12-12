export type AppTab =
  | 'Dashboard'
  | 'Irrigation Management'
  | 'Fertilizer Management'
  | 'Crop Protection'
  | 'Residue Management';

export type LanguageCode = 'en' | 'kn' | 'hi' | 'te' | 'ta';

export interface FarmerProfile {
  id?: number;
  name: string;
  mobileNumber: string;
  preferredLanguage: LanguageCode;
  village: string;
  district: string;
  registered?: boolean;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface PolygonPoint {
  lat?: number;
  lng?: number;
  x?: number;
  y?: number;
}

export interface GeocodeResult {
  displayName: string;
  latitude: number;
  longitude: number;
  source?: string;
}

export interface WeatherForecastDay {
  day: string;
  temp: number;
  icon: string;
  tempMax?: number | null;
  tempMin?: number | null;
}

export interface FieldParcel {
  id: string;
  estateName: string;
  sectorName: string;
  displayName: string;
  areaHectares: number;
  cropType: string;
  cropVariety: string;
  coordinates: string;
  latitude?: number;
  longitude?: number;
  sowingDate: string;
  growthStage: string;
  basicDetails?: string;
  sentinelPassDate: string;
  cloudCover: number;
  ndvi: {
    value: number;
    status: string;
    percent: number;
    trend: number[];
  };
  ndmi: {
    value: number;
    status: string;
    percent: number;
    trend: number[];
  };
  cir: {
    status: string;
    percent: number;
  };
  soilMoistureRootZone: number;
  soilMoistureDelta: string;
  dailyWaterAllocationLiters: number;
  waterQuotaRemainingPercent: number;
  weather: {
    temperatureC: number;
    condition: string;
    humidity: number;
    mobileHumidity: number;
    expectedRainfallMm: string;
    windSpeed: string;
    forecast: WeatherForecastDay[];
    isDemoData?: boolean;
    weatherSource?: string;
    observedAt?: string | null;
    timezone?: string | null;
    timezoneAbbreviation?: string | null;
    fetchedAt?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    gridLatitude?: number | null;
    gridLongitude?: number | null;
    weatherCode?: number | null;
    sourceUrl?: string | null;
    fromCache?: boolean;
    errorMessage?: string | null;
  };
  polygonPoints: PolygonPoint[];
  nodesCount: number;
  mapImageUrl: string;
  activeValve?: 'STANDBY' | 'VALVE_1' | 'VALVE_2';
  satelliteIsDemoData?: boolean;
  satelliteDataSource?: string;
  satelliteDataLabel?: string;
}

export interface NotificationItem {
  id: string;
  fieldId?: string | null;
  advisoryId?: number | null;
  statusLevel?: string;
  title: string;
  message: string;
  timestamp: string;
  category: 'satellite' | 'irrigation' | 'system' | string;
  isDemoData?: boolean;
  dataSource?: string;
  smsStatus?: string;
  read: boolean;
  createdAt?: string | null;
}

export interface PlatformSettings {
  accountName: string;
  agronomistContact: string;
  refreshFrequency: string;
}

export interface ToastMessage {
  id: number;
  text: string;
  type?: 'success' | 'info' | 'warning';
}

export type PlannedModuleKey =
  | 'Fertilizer Management'
  | 'Crop Protection'
  | 'Residue Management';

export type FeedbackStatus = 'Good' | 'Attention' | 'Action Suggested';
export type AnalysisState = 'pending' | 'completed' | 'unavailable';

export interface FeedbackAlertItem {
  level: FeedbackStatus;
  message: string;
}

export type TrendDirection =
  | 'increasing'
  | 'decreasing'
  | 'stable'
  | 'unavailable';

export interface ObservationSnapshot {
  observationId: number;
  farmId: string;
  observationDate: string;
  dataSource: string;
  dataLabel: string;
  isDemoData: boolean;
  cloudCover: number;
  ndviValue: number;
  ndviStatus: string;
  ndmiValue: number;
  ndmiStatus: string;
  cirStatus: string;
  cirPercent: number;
  capturedAt: string;
}

export interface SatelliteComparison {
  comparisonAvailable: boolean;
  latestObservation?: ObservationSnapshot | null;
  previousObservation?: ObservationSnapshot | null;
  ndviDelta?: number | null;
  ndmiDelta?: number | null;
  cirDelta?: number | null;
  ndviDirection: TrendDirection;
  ndmiDirection: TrendDirection;
  cirDirection: TrendDirection;
  summary: string;
}

export interface IrrigationAdvisory {
  id: number;
  fieldId: string;
  farmerName?: string;
  title: string;
  summary: string;
  whyGenerated?: string;
  recommendation: string;
  isDemoData: boolean;
  dataSource: string;
  acknowledged: boolean;
  status?: FeedbackStatus;
  analysisState?: AnalysisState;
  alerts?: FeedbackAlertItem[];
  dataConsidered?: string[];
  latestObservationDate?: string | null;
  previousObservationDate?: string | null;
  comparison?: SatelliteComparison | null;
  limitations?: string;
  weatherSource?: string;
  smsStatus?: string;
  storageMode?: string;
  analyzedAt?: string;
}

export interface IrrigationRefreshResponse {
  advisory: IrrigationAdvisory;
  weather: FieldParcel['weather'];
  satellite: {
    fieldId: string;
    sentinelPassDate: string;
    cloudCover: number;
    ndvi: FieldParcel['ndvi'];
    ndmi: FieldParcel['ndmi'];
    cir: FieldParcel['cir'];
    isDemoData: boolean;
    dataSource: string;
    dataLabel: string;
    fallbackReason?: string | null;
  };
  alertCreated: boolean;
  duplicatePrevented: boolean;
  newSatelliteObservation: boolean;
  smsStatus: string;
  smsDetail: string;
  storageMode: string;
  refreshedAt: string;
}

export interface SoilReportRecord {
  id: number;
  fieldId?: string | null;
  farmerName: string;
  cropType: string;
  sourceMethod: 'ocr' | 'manual' | string;
  nitrogenKgHa: number | null;
  phosphorusKgHa: number | null;
  potassiumKgHa: number | null;
  soilPh: number | null;
  reportFilename?: string | null;
  createdAt: string;
}

export interface SoilOcrParseResult {
  nitrogenKgHa: number | null;
  phosphorusKgHa: number | null;
  potassiumKgHa: number | null;
  soilPh: number | null;
  detectedFields: string[];
  missingFields: string[];
}

export interface NutrientFeedbackItem {
  symbol: string;
  label: string;
  value: number | null;
  unit: string;
  level: 'Low' | 'Optimal' | 'High' | 'Missing';
  referenceRange: string;
  guidance: string;
}

export interface SoilAnalysisResponse {
  analysisState: AnalysisState;
  status: FeedbackStatus;
  title: string;
  explanation: string;
  recommendation: string;
  alerts: FeedbackAlertItem[];
  limitations: string;
  dataSource: string;
  isDemoData: boolean;
  analyzedAt: string;
  cropReferenceUsed: string;
  missingFields: string[];
  nutrients: NutrientFeedbackItem[];
  phStatus: string | null;
}

export interface CropProtectionAnalysisResponse {
  analysisState: AnalysisState;
  status: FeedbackStatus;
  title: string;
  explanation: string;
  recommendation: string;
  alerts: FeedbackAlertItem[];
  limitations: string;
  dataSource: string;
  isDemoData: boolean;
  analyzedAt: string;
  imageClarity: 'clear' | 'unclear';
  confidenceNote: string;
  possibleIssues: string[];
  ipmSteps: string[];
}

export interface ResidueConnection {
  id: number;
  listingId: number;
  requesterName: string;
  requesterMobile: string;
  requesterVillage: string;
  intendedUse: string;
  message: string;
  status: 'PENDING' | 'ACCEPTED' | 'DECLINED' | string;
  createdAt: string;
}

export interface ResidueListing {
  id: number;
  farmerName: string;
  mobileNumber: string;
  village: string;
  district: string;
  cropType: string;
  quantityTonnes: number;
  preferredReuse: string;
  notes: string;
  status: string;
  createdAt: string;
  connections: ResidueConnection[];
}

export interface ResidueSuggestionItem {
  method: string;
  title: string;
  detail: string;
  estimatedOutput: string;
}

export interface ResidueAdvisoryResponse {
  analysisState: AnalysisState;
  status: FeedbackStatus;
  title: string;
  explanation: string;
  recommendation: string;
  alerts: FeedbackAlertItem[];
  limitations: string;
  dataSource: string;
  isDemoData: boolean;
  analyzedAt: string;
  suggestions: ResidueSuggestionItem[];
}
