import type {
  CropProtectionAnalysisResponse,
  FarmerProfile,
  FieldParcel,
  GeocodeResult,
  IrrigationAdvisory,
  IrrigationRefreshResponse,
  LanguageCode,
  NotificationItem,
  PlatformSettings,
  PolygonPoint,
  ResidueAdvisoryResponse,
  ResidueConnection,
  ResidueListing,
  SoilAnalysisResponse,
  SoilOcrParseResult,
  SoilReportRecord,
} from '../types';

function resolveDefaultApiBase(): string {
  if (typeof window !== 'undefined' && window.location.hostname) {
    return `http://${window.location.hostname}:8000/api/v1`;
  }
  return 'http://localhost:8000/api/v1';
}

export const API_BASE_URL: string = (
  import.meta.env.VITE_API_BASE_URL || resolveDefaultApiBase()
).replace(/\/+$/, '');

export const API_ROOT_URL: string = API_BASE_URL.replace(/\/api\/v1$/, '');

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  databaseConnected: boolean;
  databaseMode: string;
  copernicusConfigured: boolean;
  satelliteMode: string;
  weatherProvider: string;
}

export interface SatelliteRefreshResponse {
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
}

export interface ValveStatusResponse {
  fieldId: string;
  activeValve: 'STANDBY' | 'VALVE_1' | 'VALVE_2';
  action: string;
  notes: string;
  timestamp: string;
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  baseUrl: string = API_BASE_URL
): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(
      `API ${response.status}: ${detail || response.statusText}`
    );
  }
  return (await response.json()) as T;
}

export const earthwormApi = {
  getHealth: () => requestJson<HealthResponse>('/health', {}, API_ROOT_URL),

  getFarmer: () => requestJson<FarmerProfile | null>('/farmer'),

  saveFarmer: (payload: Omit<FarmerProfile, 'id' | 'registered'>) =>
    requestJson<FarmerProfile>('/farmer', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  geocodeLocation: (query: string) =>
    requestJson<GeocodeResult[]>(
      `/geocode?q=${encodeURIComponent(query.trim())}`
    ),

  listFields: () => requestJson<FieldParcel[]>('/fields'),

  createField: (payload: {
    id?: string;
    estateName: string;
    sectorName: string;
    areaHectares: number;
    cropType: string;
    cropVariety?: string;
    coordinates: string;
    latitude?: number;
    longitude?: number;
    sowingDate?: string;
    growthStage?: string;
    basicDetails?: string;
    polygonPoints?: PolygonPoint[];
  }) =>
    requestJson<FieldParcel>('/fields', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateField: (
    fieldId: string,
    payload: {
      estateName?: string;
      sectorName?: string;
      areaHectares?: number;
      cropType?: string;
      cropVariety?: string;
      coordinates?: string;
      latitude?: number;
      longitude?: number;
      sowingDate?: string;
      growthStage?: string;
      basicDetails?: string;
      polygonPoints?: PolygonPoint[];
    }
  ) =>
    requestJson<FieldParcel>(`/fields/${encodeURIComponent(fieldId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getSatellite: (fieldId: string) =>
    requestJson<SatelliteRefreshResponse>(
      `/fields/${encodeURIComponent(fieldId)}/satellite`
    ),

  refreshSatellite: (fieldId: string) =>
    requestJson<SatelliteRefreshResponse>(
      `/fields/${encodeURIComponent(fieldId)}/satellite/refresh`,
      { method: 'POST' }
    ),

  getWeather: (fieldId: string, refresh = false) =>
    requestJson<FieldParcel['weather']>(
      `/fields/${encodeURIComponent(fieldId)}/weather${refresh ? '?refresh=true' : ''}`
    ),

  getIrrigationAdvisory: (fieldId: string, lang: LanguageCode = 'en') =>
    requestJson<IrrigationAdvisory>(
      `/fields/${encodeURIComponent(fieldId)}/irrigation/advisory?lang=${encodeURIComponent(lang)}`
    ),

  refreshIrrigationAnalysis: (
    fieldId: string,
    smsConsent = false,
    language: LanguageCode = 'en'
  ) =>
    requestJson<IrrigationRefreshResponse>(
      `/fields/${encodeURIComponent(fieldId)}/irrigation/refresh`,
      {
        method: 'POST',
        body: JSON.stringify({ smsConsent, language }),
      }
    ),

  acknowledgeAdvisory: (fieldId: string) =>
    requestJson<IrrigationAdvisory>(
      `/fields/${encodeURIComponent(fieldId)}/irrigation/advisory/acknowledge`,
      { method: 'POST' }
    ),

  exportTelemetry: (fieldId: string) =>
    requestJson<Record<string, unknown>>(
      `/fields/${encodeURIComponent(fieldId)}/irrigation/telemetry-export`
    ),

  controlValve: (
    fieldId: string,
    command: 'VALVE_1' | 'VALVE_2' | 'STANDBY' | 'EMERGENCY_STOP',
    notes?: string
  ) =>
    requestJson<ValveStatusResponse>(
      `/fields/${encodeURIComponent(fieldId)}/irrigation/valves`,
      {
        method: 'POST',
        body: JSON.stringify({ command, notes }),
      }
    ),

  listNotifications: (params?: {
    fieldId?: string;
    category?: string;
    unreadOnly?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params?.fieldId) qs.set('field_id', params.fieldId);
    if (params?.category) qs.set('category', params.category);
    if (params?.unreadOnly) qs.set('unread_only', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson<NotificationItem[]>(`/notifications${suffix}`);
  },

  markNotificationRead: (notificationId: string) =>
    requestJson<NotificationItem>(
      `/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: 'POST' }
    ),

  markAllNotificationsRead: () =>
    requestJson<NotificationItem[]>('/notifications/read-all', {
      method: 'POST',
    }),

  getSettings: () =>
    requestJson<PlatformSettings & { preferredLanguage?: LanguageCode }>(
      '/settings'
    ),

  updateSettings: (
    payload: PlatformSettings & { preferredLanguage?: LanguageCode }
  ) =>
    requestJson<PlatformSettings & { preferredLanguage?: LanguageCode }>(
      '/settings',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      }
    ),

  parseSoilOcrText: (text: string) =>
    requestJson<SoilOcrParseResult>('/soil-reports/parse-text', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  analyzeSoilReport: (payload: {
    cropType: string;
    sourceMethod: 'ocr' | 'manual' | 'previous';
    nitrogenKgHa: number | null;
    phosphorusKgHa: number | null;
    potassiumKgHa: number | null;
    soilPh: number | null;
    language?: LanguageCode;
  }) =>
    requestJson<SoilAnalysisResponse>('/soil-reports/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  analyzeCropProtection: (payload: {
    cropType: string;
    greenPercent: number;
    yellowPercent: number;
    brownDarkPercent: number;
    palePercent: number;
    brightness: number;
    sharpnessScore: number;
    width: number;
    height: number;
    language?: LanguageCode;
  }) =>
    requestJson<CropProtectionAnalysisResponse>('/crop-protection/analyze', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getLatestSoilReport: (fieldId?: string) =>
    requestJson<SoilReportRecord | null>(
      fieldId
        ? `/soil-reports/latest?field_id=${encodeURIComponent(fieldId)}`
        : '/soil-reports/latest'
    ),

  createSoilReport: (payload: {
    fieldId?: string;
    farmerName: string;
    cropType: string;
    sourceMethod: 'ocr' | 'manual';
    nitrogenKgHa: number | null;
    phosphorusKgHa: number | null;
    potassiumKgHa: number | null;
    soilPh: number | null;
    reportFilename?: string | null;
    rawOcrText?: string | null;
  }) =>
    requestJson<SoilReportRecord>('/soil-reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listResidueListings: (district?: string) =>
    requestJson<ResidueListing[]>(
      district && district.trim()
        ? `/residue/listings?district=${encodeURIComponent(district.trim())}`
        : '/residue/listings'
    ),

  createResidueListing: (payload: {
    farmerName: string;
    mobileNumber: string;
    village: string;
    district: string;
    cropType: string;
    quantityTonnes: number;
    preferredReuse: string;
    notes?: string;
  }) =>
    requestJson<ResidueListing>('/residue/listings', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  connectResidueListing: (
    listingId: number,
    payload: {
      requesterName: string;
      requesterMobile: string;
      requesterVillage: string;
      intendedUse: string;
      message?: string;
    }
  ) =>
    requestJson<ResidueConnection>(
      `/residue/listings/${listingId}/connect`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  updateResidueConnectionStatus: (
    connectionId: number,
    status: 'ACCEPTED' | 'DECLINED'
  ) =>
    requestJson<ResidueConnection>(
      `/residue/connections/${connectionId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    ),

  getResidueAdvisory: (payload: {
    cropType: string;
    quantityTonnes: number;
    district?: string;
    farmerMobile?: string;
    language?: LanguageCode;
  }) =>
    requestJson<ResidueAdvisoryResponse>('/residue/advisory', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
