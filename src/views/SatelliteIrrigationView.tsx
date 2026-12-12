import React, { useEffect, useState } from 'react';
import type {
  FarmerProfile,
  FeedbackStatus,
  FieldParcel,
  GeoPoint,
  IrrigationAdvisory,
  LanguageCode,
  NotificationItem,
} from '../types';
import { COMMON_CROPS, GROWTH_STAGES } from '../data/earthwormData';
import {
  getTranslations,
  translateCrop,
  translateStage,
  translateStatus,
} from '../i18n';
import {
  computeGeodesicAreaHectares,
  computePolygonCentroid,
  extractGeoPoints,
  formatCoordinates,
  hectaresToAcres,
  parseCoordinatesString,
} from '../utils/geo';
import { LeafletFarmMap } from '../components/map/LeafletFarmMap';
import { SpectralSingleVisualization } from '../components/irrigation/SpectralVisualizations';
import { MaterialIcon } from '../components/common/MaterialIcon';
import type { HealthResponse } from '../services/api';
import {
  resolveStorageModeLabel,
  resolveWeatherSourceLabel,
} from '../utils/irrigationStatus';

interface SatelliteIrrigationViewProps {
  farmer: FarmerProfile | null;
  fields: FieldParcel[];
  activeField: FieldParcel;
  advisory?: IrrigationAdvisory | null;
  backendHealth?: HealthResponse | null;
  notifications: NotificationItem[];
  language: LanguageCode;
  isSyncingAnalysis?: boolean;
  isRefreshingAnalysis: boolean;
  refreshError: string | null;
  onSelectField: (fieldId: string) => void;
  onUpdateField: (updated: FieldParcel) => Promise<void>;
  onRefreshAnalysis: (smsConsent: boolean) => Promise<void>;
  onMarkNotificationRead: (notificationId: string) => Promise<void>;
  onNotify: (text: string, type?: 'success' | 'info' | 'warning') => void;
}

function resolveWeatherIcon(condition: string): string {
  const lower = condition.toLowerCase();
  if (lower.includes('thunder')) return 'thunderstorm';
  if (lower.includes('rain')) return 'rainy';
  if (lower.includes('fog') || lower.includes('mist')) return 'foggy';
  if (lower.includes('overcast')) return 'cloud';
  if (lower.includes('partly') || lower.includes('cloud')) {
    return 'partly_cloudy_day';
  }
  return 'wb_sunny';
}

function formatTimestamp(iso: string | null | undefined, fallback: string): string {
  if (!iso) return fallback;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function alertCardTheme(
  status: FeedbackStatus,
  labels: { badgeGood: string; badgeAttention: string; badgeAction: string }
): {
  shell: string;
  badge: string;
  badgeLabel: string;
  icon: string;
  actionBg: string;
} {
  if (status === 'Action Suggested') {
    return {
      shell: 'bg-red-50/90 border-2 border-red-400',
      badge: 'bg-red-700 text-white',
      badgeLabel: labels.badgeAction,
      icon: 'priority_high',
      actionBg: 'bg-white border-2 border-red-300 text-red-950',
    };
  }
  if (status === 'Attention') {
    return {
      shell: 'bg-amber-50/90 border-2 border-amber-400',
      badge: 'bg-amber-700 text-white',
      badgeLabel: labels.badgeAttention,
      icon: 'warning',
      actionBg: 'bg-white border-2 border-amber-300 text-amber-950',
    };
  }
  return {
    shell: 'bg-emerald-50/90 border-2 border-emerald-400',
    badge: 'bg-emerald-800 text-white',
    badgeLabel: labels.badgeGood,
    icon: 'check_circle',
    actionBg: 'bg-white border-2 border-emerald-300 text-emerald-950',
  };
}

function formatDelta(val: number | null | undefined, suffix = ''): string {
  if (val === null || val === undefined) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${Number.isInteger(val) ? val : val.toFixed(2)}${suffix}`;
}

export const SatelliteIrrigationView: React.FC<SatelliteIrrigationViewProps> = ({
  farmer,
  fields,
  activeField,
  advisory,
  backendHealth,
  notifications,
  language,
  isSyncingAnalysis = false,
  isRefreshingAnalysis,
  refreshError,
  onSelectField,
  onUpdateField,
  onRefreshAnalysis,
  onMarkNotificationRead,
  onNotify,
}) => {
  const tr = getTranslations(language);
  const ir = tr.irrigation;
  const cm = tr.common;

  const translateDirection = (dir?: string | null): string => {
    if (dir === 'increasing') return ir.dirIncreasing;
    if (dir === 'decreasing') return ir.dirDecreasing;
    if (dir === 'stable') return ir.dirStable;
    return ir.dirUnavailable;
  };

  const parsedCoord = parseCoordinatesString(activeField.coordinates);
  const initialGeo = extractGeoPoints(
    activeField.polygonPoints,
    activeField.latitude ?? parsedCoord?.lat ?? 12.5244,
    activeField.longitude ?? parsedCoord?.lng ?? 76.895
  );

  const [cropType, setCropType] = useState(activeField.cropType);
  const [sowingDate, setSowingDate] = useState(activeField.sowingDate);
  const [growthStage, setGrowthStage] = useState(activeField.growthStage);
  const [editingBoundary, setEditingBoundary] = useState(false);
  const [draftPoints, setDraftPoints] = useState<GeoPoint[]>(initialGeo);
  const [saving, setSaving] = useState(false);
  const [smsConsent, setSmsConsent] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    const coord = parseCoordinatesString(activeField.coordinates);
    setCropType(activeField.cropType);
    setSowingDate(activeField.sowingDate);
    setGrowthStage(activeField.growthStage);
    setDraftPoints(
      extractGeoPoints(
        activeField.polygonPoints,
        activeField.latitude ?? coord?.lat ?? 12.5244,
        activeField.longitude ?? coord?.lng ?? 76.895
      )
    );
    setEditingBoundary(false);
  }, [activeField]);

  const isBusy = isRefreshingAnalysis || isSyncingAnalysis;
  const isDemoSatellite =
    advisory?.isDemoData ?? activeField.satelliteIsDemoData !== false;
  const satelliteBadge = isDemoSatellite
    ? cm.demoBadge
    : cm.liveSentinel;

  const rawWeatherSourceLabel = resolveWeatherSourceLabel({
    advisoryWeatherSource: advisory?.weatherSource,
    fieldWeatherSource: activeField.weather.weatherSource,
    healthWeatherProvider: backendHealth?.weatherProvider,
    hasSyncedAdvisory: Boolean(advisory),
    isLoading: isBusy,
    hasError: Boolean(refreshError),
  });
  const weatherSourceLabel =
    rawWeatherSourceLabel === 'Open-Meteo Live'
      ? cm.weatherLive
      : rawWeatherSourceLabel === 'Loading Weather...'
        ? cm.weatherLoading
        : rawWeatherSourceLabel === 'Weather Unreachable'
          ? cm.weatherUnreachable
          : cm.weatherFallback;

  const rawStorageModeLabel = resolveStorageModeLabel({
    advisoryStorageMode: advisory?.storageMode,
    healthDatabaseMode: backendHealth?.databaseMode,
    isLoading: isBusy,
    hasError: Boolean(refreshError),
  });
  const storageModeLabel =
    rawStorageModeLabel === 'Supabase PostgreSQL'
      ? cm.supabaseLabel
      : rawStorageModeLabel === 'In-Memory Fallback'
        ? cm.inMemoryFallback
        : rawStorageModeLabel === 'Backend Unreachable'
          ? cm.backendUnreachable
          : cm.checkingBackend;

  const alertStatus: FeedbackStatus = advisory?.status || 'Attention';
  const theme = alertCardTheme(alertStatus, {
    badgeGood: ir.badgeGood,
    badgeAttention: ir.badgeAttention,
    badgeAction: ir.badgeAction,
  });
  const currentWeatherIcon = resolveWeatherIcon(activeField.weather.condition);

  const alertTitle = advisory?.title ? advisory.title : ir.defaultTitle;
  const alertSummary = advisory?.summary ? advisory.summary : ir.defaultSummary;
  const alertWhy = advisory?.whyGenerated ? advisory.whyGenerated : ir.defaultWhy;
  const alertAction = advisory?.recommendation
    ? advisory.recommendation
    : ir.defaultAction;

  const comparison = advisory?.comparison ?? null;
  const unreadAlerts = notifications.filter((n) => !n.read);

  const handleSaveFarmAndCrop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingBoundary && draftPoints.length < 3) {
      onNotify(tr.onboarding.valBoundaryPoints, 'warning');
      return;
    }

    const activePoints = editingBoundary ? draftPoints : initialGeo;
    const centroid = computePolygonCentroid(activePoints) ?? {
      lat: activeField.latitude ?? 12.5244,
      lng: activeField.longitude ?? 76.895,
    };
    const measuredHa = computeGeodesicAreaHectares(activePoints);
    const nextArea =
      editingBoundary && measuredHa > 0 ? measuredHa : activeField.areaHectares;

    setSaving(true);
    try {
      await onUpdateField({
        ...activeField,
        cropType: cropType.trim() || activeField.cropType,
        cropVariety: cropType.trim() || activeField.cropVariety,
        sowingDate: sowingDate.trim() || activeField.sowingDate,
        growthStage,
        areaHectares: Number(nextArea.toFixed(2)),
        latitude: centroid.lat,
        longitude: centroid.lng,
        coordinates: formatCoordinates(centroid.lat, centroid.lng),
        polygonPoints: activePoints,
        nodesCount: activePoints.length,
      });
      setEditingBoundary(false);
    } finally {
      setSaving(false);
    }
  };

  const defaultSearchQuery = farmer
    ? `${farmer.village}, ${farmer.district}`
    : '';

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-24 md:pb-8">
      {/* Page Heading */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="inline-block bg-primary text-on-primary text-label-sm font-bold px-2.5 py-0.5 rounded-full mb-1">
            1. {tr.nav.irrigation}
          </span>
          <h1 className="text-headline-lg-mobile md:text-headline-lg font-headline-lg text-on-surface">
            {tr.nav.irrigation}
          </h1>
          <p className="text-body-sm text-on-surface-variant">
            {activeField.estateName} • {translateCrop(activeField.cropType, language)} (
            {translateStage(activeField.growthStage, language)})
          </p>
        </div>

        {fields.length > 1 && (
          <select
            aria-label={tr.dashboard.farmName}
            value={activeField.id}
            onChange={(e) => onSelectField(e.target.value)}
            className="bg-surface-container-lowest border border-outline-variant text-on-surface text-label-md rounded-xl px-3.5 py-2.5 focus:ring-primary focus:border-primary"
          >
            {fields.map((field) => (
              <option key={field.id} value={field.id}>
                {field.estateName} ({translateCrop(field.cropType, language)})
              </option>
            ))}
          </select>
        )}
      </header>

      {/* ================================================================= */}
      {/* 1. PROMINENT IRRIGATION ALERT (HIGHEST PRIORITY UI ELEMENT)       */}
      {/* ================================================================= */}
      <section
        aria-label="Prominent Irrigation Alert"
        className={`rounded-3xl p-6 sm:p-8 shadow-organic-md space-y-5 ${theme.shell}`}
      >
        {/* Status Label + Reliability / Source Badges + Timestamp */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 text-sm font-extrabold tracking-wide px-4 py-1.5 rounded-full shadow-sm ${theme.badge}`}
            >
              <MaterialIcon name={theme.icon} className="text-base" />
              <span>{theme.badgeLabel}</span>
            </span>

            <span
              className={`text-xs font-bold px-3 py-1 rounded-full ${
                isDemoSatellite
                  ? 'bg-amber-200 text-amber-950'
                  : 'bg-primary text-on-primary'
              }`}
            >
              {ir.satellitePrefix}: {satelliteBadge}
            </span>

            <span className="text-xs font-bold px-3 py-1 rounded-full bg-white/80 text-on-surface border border-outline-variant">
              {ir.weatherPrefix}: {weatherSourceLabel}
            </span>

            {unreadAlerts.length > 0 && (
              <span className="text-xs font-bold px-3 py-1 rounded-full bg-primary text-on-primary">
                {unreadAlerts.length}{' '}
                {unreadAlerts.length > 1
                  ? ir.unreadAlertPlural
                  : ir.unreadAlertSingular}
              </span>
            )}
          </div>

          <span className="text-xs font-semibold text-on-surface-variant telemetry-num">
            {ir.lastAnalysis}: {formatTimestamp(advisory?.analyzedAt, ir.notAnalysedYet)}
          </span>
        </div>

        {/* Large Alert Title + Everyday Explanation */}
        <div className="space-y-2">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-on-surface leading-tight">
            {isBusy ? ir.syncingTitle : alertTitle}
          </h2>
          <p className="text-base sm:text-lg text-on-surface leading-relaxed">
            {alertSummary}
          </p>
          {refreshError && (
            <div className="bg-red-100 border border-red-300 text-red-900 rounded-xl px-4 py-2.5 text-body-sm font-medium">
              {refreshError}
            </div>
          )}
        </div>

        {/* Separate "Why are you receiving this alert?" Section */}
        <div className="bg-white/80 rounded-2xl p-4 sm:p-5 border border-outline-variant/80 space-y-2">
          <div className="flex items-center gap-2 text-label-md font-extrabold text-primary">
            <MaterialIcon name="help" className="text-xl" />
            <span>{ir.whyHeading}</span>
          </div>
          <p className="text-body-md text-on-surface-variant">{alertWhy}</p>

          {advisory?.alerts && advisory.alerts.length > 0 && (
            <ul className="list-disc pl-5 space-y-1 text-body-sm text-on-surface pt-1">
              {advisory.alerts.map((item, idx) => (
                <li key={idx}>
                  <strong>{translateStatus(item.level, language)}:</strong> {item.message}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Prominent "Recommended Action" Section */}
        <div className={`rounded-2xl p-5 space-y-1.5 shadow-sm ${theme.actionBg}`}>
          <div className="text-xs font-extrabold uppercase tracking-wider opacity-80">
            {ir.recommendedActionHeading}
          </div>
          <p className="text-base sm:text-lg font-bold leading-snug">
            {alertAction}
          </p>
        </div>

        {/* Data Considered, Observation Dates & Limitations */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-on-surface-variant pt-1">
          <div className="bg-white/65 rounded-xl p-3.5 border border-outline-variant/70 space-y-1">
            <div className="font-bold text-on-surface">
              {ir.dataConsideredHeading}
            </div>
            <div>
              {ir.latestSatLabel}:{' '}
              <strong className="text-on-surface">
                {advisory?.latestObservationDate || activeField.sentinelPassDate}
              </strong>{' '}
              • {ir.prevSatLabel}:{' '}
              <strong className="text-on-surface">
                {advisory?.previousObservationDate || ir.unavailable}
              </strong>
            </div>
            {advisory?.dataConsidered && advisory.dataConsidered.length > 0 && (
              <ul className="list-disc pl-4 space-y-0.5 pt-0.5">
                {advisory.dataConsidered.map((entry, idx) => (
                  <li key={idx}>{entry}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="bg-white/65 rounded-xl p-3.5 border border-outline-variant/70 space-y-1">
            <div className="font-bold text-on-surface">
              {ir.dataQualityHeading}
            </div>
            <p>{advisory?.limitations || ir.ndmiDesc}</p>
            <div className="pt-1 flex flex-wrap gap-2">
              <span className="px-2 py-0.5 rounded bg-surface-container-high font-semibold">
                {ir.storagePrefix}: {storageModeLabel}
              </span>
              <span className="px-2 py-0.5 rounded bg-surface-container-high font-semibold">
                {ir.smsPrefix}:{' '}
                {advisory?.smsStatus === 'DELIVERED'
                  ? cm.smsDelivered
                  : advisory?.smsStatus === 'FAILED'
                    ? cm.smsFailed
                    : cm.smsNotConfigured}
              </span>
            </div>
          </div>
        </div>

        {/* Unread & Previous Irrigation Alerts History (Inside Feature 1) */}
        <div className="pt-2 border-t border-outline-variant/70">
          <button
            type="button"
            onClick={() => setHistoryOpen((prev) => !prev)}
            className="text-label-md font-bold text-primary flex items-center gap-1.5 hover:underline"
          >
            <MaterialIcon
              name={historyOpen ? 'expand_less' : 'notifications'}
              className="text-lg"
            />
            <span>
              {ir.alertHistoryPrefix} ({notifications.length} {ir.savedCountLabel}
              {unreadAlerts.length > 0
                ? `, ${unreadAlerts.length} ${ir.unreadCountLabel}`
                : ''}
              )
            </span>
          </button>

          {historyOpen && (
            <div className="mt-3 space-y-2">
              {notifications.length === 0 ? (
                <div className="text-body-sm text-on-surface-variant bg-white/70 p-3 rounded-xl">
                  {ir.noPreviousAlerts}
                </div>
              ) : (
                notifications.map((notif) => (
                  <div
                    key={notif.id}
                    className={`rounded-xl p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-body-sm ${
                      notif.read
                        ? 'bg-white/60 border-outline-variant/60 text-on-surface-variant'
                        : 'bg-white border-primary/50 text-on-surface shadow-sm'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-on-surface">{notif.title}</strong>
                        {!notif.read && (
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-primary text-on-primary">
                            {cm.unread}
                          </span>
                        )}
                        <span className="text-xs text-on-surface-variant telemetry-num">
                          {notif.timestamp}
                        </span>
                      </div>
                      <p className="text-xs">{notif.message}</p>
                    </div>

                    {!notif.read && (
                      <button
                        type="button"
                        onClick={() => void onMarkNotificationRead(notif.id)}
                        className="touch-target shrink-0 px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-primary hover:text-on-primary text-xs font-bold transition-colors"
                      >
                        {cm.markAsRead}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* 2. REFRESH IRRIGATION ANALYSIS BUTTON                             */}
      {/* ================================================================= */}
      <section className="bg-surface-container-lowest rounded-2xl p-4 sm:p-5 shadow-organic-sm border border-outline-variant flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-label-md font-bold text-on-surface">
            {ir.refreshSectionTitle}
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
            <input
              type="checkbox"
              checked={smsConsent}
              onChange={(e) => setSmsConsent(e.target.checked)}
              className="rounded border-outline-variant text-primary focus:ring-primary"
            />
            <span>{ir.smsConsentLabel}</span>
          </label>
          {refreshError && (
            <div className="text-xs font-semibold text-red-700 pt-1">
              {refreshError}
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={isRefreshingAnalysis}
          onClick={() => void onRefreshAnalysis(smsConsent)}
          className="touch-target bg-primary hover:bg-primary-container text-on-primary px-6 py-3.5 rounded-2xl text-base font-bold shadow-organic-sm flex items-center justify-center gap-2 transition-all disabled:opacity-60 shrink-0"
        >
          <MaterialIcon
            name="refresh"
            className={`text-xl ${isRefreshingAnalysis ? 'animate-spin' : ''}`}
          />
          <span>
            {isRefreshingAnalysis ? ir.refreshingButton : ir.refreshButton}
          </span>
        </button>
      </section>

      {/* ================================================================= */}
      {/* 3. CURRENT WEATHER                                                */}
      {/* ================================================================= */}
      <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-4">
        <div className="flex flex-wrap justify-between items-start gap-2">
          <div>
            <h2 className="text-headline-sm font-headline-sm font-bold text-on-surface">
              {ir.weatherHeading}
            </h2>
            <p className="text-xs text-on-surface-variant telemetry-num mt-0.5">
              Farm coordinates:{' '}
              <strong>
                {activeField.weather.latitude !== null &&
                activeField.weather.latitude !== undefined &&
                activeField.weather.longitude !== null &&
                activeField.weather.longitude !== undefined
                  ? `${activeField.weather.latitude.toFixed(4)}°, ${activeField.weather.longitude.toFixed(4)}°`
                  : activeField.coordinates}
              </strong>
              {activeField.weather.gridLatitude !== null &&
                activeField.weather.gridLatitude !== undefined &&
                activeField.weather.gridLongitude !== null &&
                activeField.weather.gridLongitude !== undefined && (
                  <>
                    {' '}
                    • Weather grid:{' '}
                    <strong>
                      {activeField.weather.gridLatitude.toFixed(4)}°,{' '}
                      {activeField.weather.gridLongitude.toFixed(4)}°
                    </strong>
                  </>
                )}
              {activeField.weather.observedAt && (
                <>
                  {' '}
                  • Observed:{' '}
                  <strong>
                    {activeField.weather.observedAt.replace('T', ' ')}
                    {activeField.weather.timezoneAbbreviation
                      ? ` ${activeField.weather.timezoneAbbreviation}`
                      : activeField.weather.timezone
                        ? ` (${activeField.weather.timezone})`
                        : ''}
                  </strong>
                </>
              )}
              {activeField.weather.fetchedAt && (
                <>
                  {' '}
                  • Updated:{' '}
                  <strong>
                    {formatTimestamp(
                      activeField.weather.fetchedAt,
                      ir.notAnalysedYet
                    )}
                  </strong>
                  {activeField.weather.fromCache ? ' (cached ≤5m)' : ' (fresh)'}
                </>
              )}
            </p>
          </div>
          <span
            className={`text-label-sm font-bold px-3 py-1 rounded-full ${
              activeField.weather.isDemoData ||
              activeField.weather.weatherSource !== 'OPEN_METEO_LIVE'
                ? 'bg-red-100 text-red-900 border border-red-300'
                : 'text-primary bg-secondary-container/70'
            }`}
          >
            {weatherSourceLabel}
          </span>
        </div>

        {activeField.weather.isDemoData ||
        activeField.weather.errorMessage ||
        activeField.weather.weatherSource !== 'OPEN_METEO_LIVE' ? (
          <div
            role="alert"
            className="bg-red-50 border border-red-300 text-red-950 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <MaterialIcon
                name="cloud_off"
                className="text-2xl text-red-700 shrink-0 mt-0.5"
              />
              <div className="space-y-1">
                <div className="text-label-md font-bold text-red-950">
                  Live Weather API Unavailable (Fallback / No Live Readings)
                </div>
                <p className="text-body-sm text-red-900">
                  {activeField.weather.errorMessage ||
                    'Could not load live Open-Meteo weather for this farm right now. Hardcoded readings are intentionally hidden so fallback values are never mistaken for live weather.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={isRefreshingAnalysis}
              onClick={() => void onRefreshAnalysis(smsConsent)}
              className="touch-target shrink-0 px-4 py-2 rounded-xl bg-red-700 hover:bg-red-800 text-white text-label-md font-bold disabled:opacity-60"
            >
              {cm.refresh}
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              <div className="flex items-center justify-between bg-surface-container-low p-4 rounded-xl border border-outline-variant">
                <div>
                  <div className="text-3xl font-bold text-primary telemetry-num">
                    {activeField.weather.temperatureC.toFixed(1)}°C
                  </div>
                  <div className="text-body-sm text-on-surface-variant">
                    {activeField.weather.condition}
                  </div>
                </div>
                <MaterialIcon
                  name={currentWeatherIcon}
                  filled
                  className="text-5xl text-secondary"
                />
              </div>

              <div className="space-y-2 text-body-sm bg-surface-container-low p-4 rounded-xl border border-outline-variant">
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">{ir.expectedRain}</span>
                  <strong className="telemetry-num text-on-surface">
                    {activeField.weather.expectedRainfallMm}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">{ir.humidity}</span>
                  <strong className="telemetry-num text-on-surface">
                    {activeField.weather.humidity}%
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">{ir.wind}</span>
                  <strong className="telemetry-num text-on-surface">
                    {activeField.weather.windSpeed}
                  </strong>
                </div>
              </div>

              {activeField.weather.forecast.length > 0 ? (
                <div className="bg-surface-container-low p-3.5 rounded-xl border border-outline-variant space-y-2">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-on-surface-variant px-0.5">
                    <span>4-Day Forecast</span>
                    <span>Low / High (°C)</span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 text-center">
                    {activeField.weather.forecast.map((day) => {
                      const highVal =
                        day.tempMax !== null && day.tempMax !== undefined
                          ? day.tempMax.toFixed(1)
                          : String(day.temp);
                      const lowVal =
                        day.tempMin !== null && day.tempMin !== undefined
                          ? day.tempMin.toFixed(1)
                          : null;
                      return (
                        <div
                          key={day.day}
                          className="flex flex-col items-center gap-0.5"
                        >
                          <div className="text-xs font-medium text-on-surface-variant">
                            {day.day}
                          </div>
                          <MaterialIcon
                            name={day.icon}
                            className="text-lg text-secondary my-0.5"
                          />
                          {lowVal !== null ? (
                            <div className="text-xs font-bold text-primary telemetry-num leading-tight">
                              <span className="text-on-surface-variant font-semibold">
                                {lowVal}°
                              </span>{' '}
                              / {highVal}°
                            </div>
                          ) : (
                            <div className="text-xs font-bold text-primary telemetry-num">
                              High {highVal}°
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="bg-surface-container-low p-4 rounded-xl border border-outline-variant text-xs text-on-surface-variant text-center">
                  4-day forecast unavailable in this API response.
                </div>
              )}
            </div>

            {/* Expandable Live API Verification Panel */}
            <details className="bg-surface-container-low rounded-xl border border-outline-variant px-4 py-2.5 text-xs text-on-surface-variant">
              <summary className="cursor-pointer font-bold text-primary flex items-center justify-between gap-2 select-none">
                <span>Verify Live Open-Meteo API Details</span>
                <span className="font-normal text-[11px] text-on-surface-variant">
                  Coordinates, WMO code &amp; raw API link
                </span>
              </summary>
              <div className="mt-3 pt-2.5 border-t border-outline-variant/70 grid grid-cols-1 sm:grid-cols-2 gap-2 telemetry-num">
                <div>
                  <span className="font-semibold text-on-surface">
                    Queried Farm Coordinates:
                  </span>{' '}
                  {activeField.weather.latitude !== null &&
                  activeField.weather.latitude !== undefined &&
                  activeField.weather.longitude !== null &&
                  activeField.weather.longitude !== undefined
                    ? `${activeField.weather.latitude.toFixed(6)}, ${activeField.weather.longitude.toFixed(6)}`
                    : activeField.coordinates}
                </div>
                <div>
                  <span className="font-semibold text-on-surface">
                    Open-Meteo Grid Cell:
                  </span>{' '}
                  {activeField.weather.gridLatitude !== null &&
                  activeField.weather.gridLatitude !== undefined &&
                  activeField.weather.gridLongitude !== null &&
                  activeField.weather.gridLongitude !== undefined
                    ? `${activeField.weather.gridLatitude.toFixed(6)}, ${activeField.weather.gridLongitude.toFixed(6)}`
                    : 'Not reported'}
                </div>
                <div>
                  <span className="font-semibold text-on-surface">
                    API Observation Time:
                  </span>{' '}
                  {activeField.weather.observedAt || 'Unavailable'}{' '}
                  {activeField.weather.timezone
                    ? `(${activeField.weather.timezone}${
                        activeField.weather.timezoneAbbreviation
                          ? `, ${activeField.weather.timezoneAbbreviation}`
                          : ''
                      })`
                    : ''}
                </div>
                <div>
                  <span className="font-semibold text-on-surface">
                    WMO Weather Code:
                  </span>{' '}
                  {activeField.weather.weatherCode !== null &&
                  activeField.weather.weatherCode !== undefined
                    ? `${activeField.weather.weatherCode} (${activeField.weather.condition})`
                    : activeField.weather.condition}
                </div>
                <div>
                  <span className="font-semibold text-on-surface">
                    Backend Fetched At:
                  </span>{' '}
                  {formatTimestamp(
                    activeField.weather.fetchedAt,
                    ir.notAnalysedYet
                  )}{' '}
                  ({activeField.weather.fromCache ? '5-min cache' : 'live fetch'})
                </div>
                {activeField.weather.sourceUrl && (
                  <div className="sm:col-span-2 pt-1 break-all">
                    <span className="font-semibold text-on-surface">
                      Raw API Source:
                    </span>{' '}
                    <a
                      href={activeField.weather.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary underline hover:text-secondary font-semibold"
                    >
                      Open Raw Open-Meteo JSON ↗
                    </a>
                  </div>
                )}
              </div>
            </details>
          </div>
        )}
      </section>

      {/* ================================================================= */}
      {/* 4. PREVIOUS VS LATEST SATELLITE ANALYSIS                          */}
      {/* ================================================================= */}
      <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-headline-sm font-headline-sm font-bold text-on-surface">
              {ir.comparisonHeading}
            </h2>
            <p className="text-body-sm text-on-surface-variant">
              {comparison?.summary || ir.prevObsUnavailableDetail}
            </p>
          </div>
          <span
            className={`text-xs font-bold px-2.5 py-1 rounded-full ${
              isDemoSatellite
                ? 'bg-secondary-container text-on-secondary-container'
                : 'bg-primary text-on-primary'
            }`}
          >
            {satelliteBadge}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Previous Observation Card */}
          <div className="bg-surface-container-low rounded-xl p-4 border border-outline-variant space-y-2">
            <div className="text-label-md font-bold text-on-surface">
              {ir.prevObsTitle}
            </div>
            {comparison?.previousObservation ? (
              <div className="space-y-1.5 text-body-sm telemetry-num">
                <div>
                  {ir.dateLabel}:{' '}
                  <strong>{comparison.previousObservation.observationDate}</strong>{' '}
                  • {ir.cloudLabel}:{' '}
                  <strong>{comparison.previousObservation.cloudCover}%</strong>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="bg-surface p-2 rounded-lg border border-outline-variant">
                    <div className="text-[11px] text-on-surface-variant">NDVI</div>
                    <div className="font-bold text-on-surface">
                      {comparison.previousObservation.ndviValue.toFixed(2)}
                    </div>
                  </div>
                  <div className="bg-surface p-2 rounded-lg border border-outline-variant">
                    <div className="text-[11px] text-on-surface-variant">NDMI</div>
                    <div className="font-bold text-on-surface">
                      {comparison.previousObservation.ndmiValue.toFixed(2)}
                    </div>
                  </div>
                  <div className="bg-surface p-2 rounded-lg border border-outline-variant">
                    <div className="text-[11px] text-on-surface-variant">CIR</div>
                    <div className="font-bold text-on-surface">
                      {comparison.previousObservation.cirPercent}%
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-amber-50 border border-amber-200 text-amber-950 rounded-lg p-3 text-body-sm">
                <strong>{ir.prevObsUnavailable}</strong>{' '}
                {ir.prevObsUnavailableDetail}
              </div>
            )}
          </div>

          {/* Latest Observation Card */}
          <div className="bg-surface-container-low rounded-xl p-4 border border-outline-variant space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-label-md font-bold text-primary">
                {ir.latestObsTitle}
              </span>
              <span className="text-xs font-semibold text-on-surface-variant">
                {comparison?.latestObservation?.observationDate ||
                  activeField.sentinelPassDate}
              </span>
            </div>
            <div className="text-xs text-on-surface-variant telemetry-num">
              {ir.sourceLabel}: <strong>{satelliteBadge}</strong> • {ir.cloudLabel}:{' '}
              <strong>
                {comparison?.latestObservation?.cloudCover ?? activeField.cloudCover}%
              </strong>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-1 telemetry-num text-body-sm">
              <div className="bg-surface p-2 rounded-lg border border-outline-variant">
                <div className="text-[11px] text-on-surface-variant">NDVI</div>
                <div className="font-bold text-on-surface">
                  {(
                    comparison?.latestObservation?.ndviValue ??
                    activeField.ndvi.value
                  ).toFixed(2)}
                </div>
                {comparison?.comparisonAvailable && (
                  <div className="text-[11px] font-semibold text-primary">
                    Δ {formatDelta(comparison.ndviDelta)} (
                    {translateDirection(comparison.ndviDirection)})
                  </div>
                )}
              </div>
              <div className="bg-surface p-2 rounded-lg border border-outline-variant">
                <div className="text-[11px] text-on-surface-variant">NDMI</div>
                <div className="font-bold text-on-surface">
                  {(
                    comparison?.latestObservation?.ndmiValue ??
                    activeField.ndmi.value
                  ).toFixed(2)}
                </div>
                {comparison?.comparisonAvailable && (
                  <div className="text-[11px] font-semibold text-primary">
                    Δ {formatDelta(comparison.ndmiDelta)} (
                    {translateDirection(comparison.ndmiDirection)})
                  </div>
                )}
              </div>
              <div className="bg-surface p-2 rounded-lg border border-outline-variant">
                <div className="text-[11px] text-on-surface-variant">CIR</div>
                <div className="font-bold text-on-surface">
                  {comparison?.latestObservation?.cirPercent ??
                    activeField.cir.percent}
                  %
                </div>
                {comparison?.comparisonAvailable && (
                  <div className="text-[11px] font-semibold text-primary">
                    Δ {formatDelta(comparison.cirDelta, '%')} (
                    {translateDirection(comparison.cirDirection)})
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================================================================= */}
      {/* 5. NDVI VISUALIZATION                                             */}
      {/* ================================================================= */}
      <SpectralSingleVisualization
        mode="ndvi"
        field={activeField}
        points={draftPoints}
        badgeLabel={satelliteBadge}
        language={language}
      />

      {/* ================================================================= */}
      {/* 6. NDMI VISUALIZATION                                             */}
      {/* ================================================================= */}
      <SpectralSingleVisualization
        mode="ndmi"
        field={activeField}
        points={draftPoints}
        badgeLabel={satelliteBadge}
        language={language}
      />

      {/* ================================================================= */}
      {/* 7. CIR VISUALIZATION (SUPPORTING ANALYTICAL VISUAL)               */}
      {/* ================================================================= */}
      <SpectralSingleVisualization
        mode="cir"
        field={activeField}
        points={draftPoints}
        badgeLabel={satelliteBadge}
        language={language}
      />

      {/* ================================================================= */}
      {/* 8. FARM INFORMATION AND BOUNDARY                                  */}
      {/* ================================================================= */}
      <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-headline-sm font-headline-sm font-bold text-on-surface">
              {ir.farmBoundaryHeading}
            </h2>
            <p className="text-body-sm text-on-surface-variant telemetry-num">
              {activeField.estateName} • {activeField.areaHectares.toFixed(2)}{' '}
              {tr.dashboard.hectaresShort} ({hectaresToAcres(activeField.areaHectares)}{' '}
              {tr.dashboard.acresShort}) • {activeField.coordinates}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEditingBoundary((prev) => !prev)}
            className={`touch-target px-4 py-2 rounded-xl text-label-md font-bold flex items-center gap-1.5 border transition-colors ${
              editingBoundary
                ? 'bg-amber-50 border-amber-300 text-amber-900'
                : 'bg-surface-container-low border-outline-variant text-primary hover:bg-surface-container-high'
            }`}
          >
            <MaterialIcon name="edit_location_alt" className="text-lg" />
            <span>{editingBoundary ? ir.cancelMapEdit : ir.editBoundary}</span>
          </button>
        </div>

        <LeafletFarmMap
          key={`${activeField.id}-${editingBoundary ? 'edit' : 'view'}`}
          points={draftPoints}
          onChangePoints={editingBoundary ? setDraftPoints : undefined}
          editable={editingBoundary}
          heightClassName={editingBoundary ? 'h-80 sm:h-96' : 'h-64 sm:h-72'}
          initialSearchQuery={defaultSearchQuery}
          language={language}
          onLocationMessage={onNotify}
        />

        <form
          onSubmit={handleSaveFarmAndCrop}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-outline-variant items-end"
        >
          <div>
            <label className="block text-label-sm font-semibold text-on-surface-variant mb-1">
              {tr.onboarding.cropName}
            </label>
            <input
              type="text"
              list="irrigation-crops-list"
              value={cropType}
              onChange={(e) => setCropType(e.target.value)}
              className="w-full bg-surface-container-low border border-outline-variant rounded-xl px-3 py-2 text-body-md focus:ring-primary focus:border-primary"
            />
            <datalist id="irrigation-crops-list">
              {COMMON_CROPS.map((c) => (
                <option key={c} value={c} label={translateCrop(c, language)} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-label-sm font-semibold text-on-surface-variant mb-1">
              {tr.onboarding.sowingDate}
            </label>
            <input
              type="date"
              value={/^\d{4}-\d{2}-\d{2}$/.test(sowingDate) ? sowingDate : ''}
              onChange={(e) => setSowingDate(e.target.value)}
              className="w-full bg-surface-container-low border border-outline-variant rounded-xl px-3 py-2 text-body-md telemetry-num focus:ring-primary focus:border-primary"
            />
          </div>

          <div>
            <label className="block text-label-sm font-semibold text-on-surface-variant mb-1">
              {tr.onboarding.currentGrowthStage}
            </label>
            <select
              value={growthStage}
              onChange={(e) => setGrowthStage(e.target.value)}
              className="w-full bg-surface-container-low border border-outline-variant rounded-xl px-3 py-2 text-body-md focus:ring-primary focus:border-primary"
            >
              {GROWTH_STAGES.map((stage) => (
                <option key={stage} value={stage}>
                  {translateStage(stage, language)}
                </option>
              ))}
              {!(GROWTH_STAGES as readonly string[]).includes(growthStage) && (
                <option value={growthStage}>
                  {translateStage(growthStage, language)}
                </option>
              )}
            </select>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="touch-target bg-primary hover:bg-primary-container text-on-primary px-4 py-2.5 rounded-xl text-label-md font-bold transition-colors disabled:opacity-60"
          >
            {saving
              ? cm.saving
              : editingBoundary
                ? ir.saveBoundaryAndCrop
                : ir.saveCropDetails}
          </button>
        </form>
      </section>
    </div>
  );
};
