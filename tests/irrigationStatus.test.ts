import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatApiErrorMessage,
  isNotFoundError,
  resolveStorageModeLabel,
  resolveWeatherSourceLabel,
} from '../src/utils/irrigationStatus.ts';

test('resolveStorageModeLabel uses Supabase PostgreSQL from health even before advisory loads', () => {
  assert.equal(
    resolveStorageModeLabel({
      advisoryStorageMode: undefined,
      healthDatabaseMode: 'SUPABASE_POSTGRESQL',
      isLoading: true,
      hasError: false,
    }),
    'Supabase PostgreSQL'
  );
});

test('resolveStorageModeLabel reports Checking Backend while loading without mode', () => {
  assert.equal(
    resolveStorageModeLabel({
      advisoryStorageMode: undefined,
      healthDatabaseMode: undefined,
      isLoading: true,
      hasError: false,
    }),
    'Checking Backend...'
  );
});

test('resolveStorageModeLabel reports Backend Unreachable on error instead of In-Memory Fallback', () => {
  assert.equal(
    resolveStorageModeLabel({
      advisoryStorageMode: undefined,
      healthDatabaseMode: undefined,
      isLoading: false,
      hasError: true,
    }),
    'Backend Unreachable'
  );
});

test('resolveStorageModeLabel reports In-Memory Fallback only when explicitly returned by backend', () => {
  assert.equal(
    resolveStorageModeLabel({
      advisoryStorageMode: 'EPHEMERAL_MEMORY_FALLBACK',
      healthDatabaseMode: 'EPHEMERAL_MEMORY_FALLBACK',
      isLoading: false,
      hasError: false,
    }),
    'In-Memory Fallback'
  );
});

test('resolveWeatherSourceLabel distinguishes live, loading, unreachable, and true fallback states', () => {
  assert.equal(
    resolveWeatherSourceLabel({
      advisoryWeatherSource: 'OPEN_METEO_LIVE',
      fieldWeatherSource: 'DEMONSTRATION_FALLBACK',
      healthWeatherProvider: 'OPEN_METEO_LIVE',
      hasSyncedAdvisory: true,
      isLoading: false,
      hasError: false,
    }),
    'Open-Meteo Live'
  );

  assert.equal(
    resolveWeatherSourceLabel({
      advisoryWeatherSource: undefined,
      fieldWeatherSource: 'DEMONSTRATION_FALLBACK',
      healthWeatherProvider: 'OPEN_METEO_LIVE',
      hasSyncedAdvisory: false,
      isLoading: true,
      hasError: false,
    }),
    'Loading Weather...'
  );

  assert.equal(
    resolveWeatherSourceLabel({
      advisoryWeatherSource: undefined,
      fieldWeatherSource: 'DEMONSTRATION_FALLBACK',
      healthWeatherProvider: undefined,
      hasSyncedAdvisory: false,
      isLoading: false,
      hasError: true,
    }),
    'Weather Unreachable'
  );

  assert.equal(
    resolveWeatherSourceLabel({
      advisoryWeatherSource: 'DEMONSTRATION_FALLBACK',
      fieldWeatherSource: 'DEMONSTRATION_FALLBACK',
      healthWeatherProvider: 'OPEN_METEO_LIVE',
      hasSyncedAdvisory: true,
      isLoading: false,
      hasError: false,
    }),
    'Weather Fallback'
  );
});

test('isNotFoundError identifies API 404 responses accurately', () => {
  assert.equal(isNotFoundError(new Error('API 404: Field not found')), true);
  assert.equal(isNotFoundError(new Error('API 500: Internal server error')), false);
  assert.equal(isNotFoundError(new TypeError('Failed to fetch')), false);
  assert.equal(
    formatApiErrorMessage(new Error('API 503: Unavailable')),
    'API 503: Unavailable'
  );
});
