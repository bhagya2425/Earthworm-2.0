export interface StorageLabelInput {
  advisoryStorageMode?: string | null;
  healthDatabaseMode?: string | null;
  isLoading: boolean;
  hasError: boolean;
}

export interface WeatherLabelInput {
  advisoryWeatherSource?: string | null;
  fieldWeatherSource?: string | null;
  healthWeatherProvider?: string | null;
  hasSyncedAdvisory: boolean;
  isLoading: boolean;
  hasError: boolean;
}

export function isNotFoundError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return /\bAPI\s+404\b/i.test(err.message);
}

export function formatApiErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message.trim();
  }
  return 'Unable to reach the FastAPI backend.';
}

export function resolveStorageModeLabel(input: StorageLabelInput): string {
  const mode = input.advisoryStorageMode || input.healthDatabaseMode || '';
  if (mode === 'SUPABASE_POSTGRESQL') {
    return 'Supabase PostgreSQL';
  }
  if (mode === 'EPHEMERAL_MEMORY_FALLBACK') {
    return 'In-Memory Fallback';
  }
  if (input.isLoading) {
    return 'Checking Backend...';
  }
  if (input.hasError) {
    return 'Backend Unreachable';
  }
  return 'Checking Backend...';
}

export function resolveWeatherSourceLabel(input: WeatherLabelInput): string {
  const source = input.advisoryWeatherSource || input.fieldWeatherSource || '';
  if (source === 'OPEN_METEO_LIVE') {
    return 'Open-Meteo Live';
  }
  if (input.isLoading) {
    return 'Loading Weather...';
  }
  if (input.hasError && !input.hasSyncedAdvisory) {
    return 'Weather Unreachable';
  }
  if (input.advisoryWeatherSource === 'DEMONSTRATION_FALLBACK') {
    return 'Weather Fallback';
  }
  if (input.hasSyncedAdvisory && input.fieldWeatherSource === 'DEMONSTRATION_FALLBACK') {
    return 'Weather Fallback';
  }
  if (input.healthWeatherProvider === 'OPEN_METEO_LIVE' && !input.hasSyncedAdvisory) {
    return 'Loading Weather...';
  }
  return 'Weather Fallback';
}
