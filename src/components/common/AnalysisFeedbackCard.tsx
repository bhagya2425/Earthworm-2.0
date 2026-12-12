import React from 'react';
import type {
  AnalysisState,
  FeedbackAlertItem,
  FeedbackStatus,
  LanguageCode,
} from '../../types';
import { getTranslations, translateStatus } from '../../i18n';
import { MaterialIcon } from './MaterialIcon';

interface AnalysisFeedbackCardProps {
  analysisState: AnalysisState;
  status: FeedbackStatus;
  title: string;
  explanation: string;
  recommendation: string;
  alerts?: FeedbackAlertItem[];
  limitations?: string | null;
  dataSource: string;
  isDemoData?: boolean;
  analyzedAt?: string;
  language?: LanguageCode;
  actionSlot?: React.ReactNode;
}

function statusPillClasses(status: FeedbackStatus): string {
  if (status === 'Action Suggested') {
    return 'bg-red-100 text-red-900 border-red-300';
  }
  if (status === 'Attention') {
    return 'bg-amber-100 text-amber-950 border-amber-300';
  }
  return 'bg-secondary-container text-on-secondary-container border-secondary/30';
}

function borderAccent(status: FeedbackStatus, state: AnalysisState): string {
  if (state === 'unavailable') return 'border-l-amber-500';
  if (status === 'Action Suggested') return 'border-l-red-600';
  if (status === 'Attention') return 'border-l-amber-500';
  return 'border-l-secondary';
}

function statusIcon(status: FeedbackStatus, state: AnalysisState): string {
  if (state === 'pending') return 'hourglass_top';
  if (state === 'unavailable') return 'help_outline';
  if (status === 'Action Suggested') return 'priority_high';
  if (status === 'Attention') return 'warning';
  return 'check_circle';
}

function alertCardClass(level: FeedbackStatus): string {
  if (level === 'Action Suggested') {
    return 'bg-red-50 border-red-200 text-red-950';
  }
  if (level === 'Attention') {
    return 'bg-amber-50 border-amber-200 text-amber-950';
  }
  return 'bg-emerald-50 border-emerald-200 text-emerald-950';
}

function formatDataSource(source: string, isDemo?: boolean): string {
  if (isDemo || source === 'DEMONSTRATION_FALLBACK') {
    return 'DEMONSTRATION DATA';
  }
  const map: Record<string, string> = {
    COPERNICUS_SENTINEL_2_LIVE: 'LIVE SENTINEL-2',
    SOIL_HEALTH_CARD_OCR: 'Soil Health Card (OCR)',
    MANUAL_SOIL_ENTRY: 'Manual Soil Entry',
    SUPABASE_PREVIOUS_REPORT: 'Previous Saved Soil Report',
    ON_DEVICE_VISUAL_SCREENING: 'Visual Photo Screening (Non-AI)',
    RESIDUE_COMMUNITY_DB_AND_RULES: 'Community Listings + Reuse Rules',
  };
  return map[source] || source;
}

function formatTimestamp(iso?: string): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleString([], {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export const AnalysisFeedbackCard: React.FC<AnalysisFeedbackCardProps> = ({
  analysisState,
  status,
  title,
  explanation,
  recommendation,
  alerts = [],
  limitations,
  dataSource,
  isDemoData = false,
  analyzedAt,
  language = 'en',
  actionSlot,
}) => {
  const c = getTranslations(language).common;
  const formattedTime = formatTimestamp(analyzedAt);
  const sourceLabel =
    isDemoData || dataSource === 'DEMONSTRATION_FALLBACK'
      ? c.demoBadge
      : dataSource === 'COPERNICUS_SENTINEL_2_LIVE'
        ? c.liveSentinel
        : formatDataSource(dataSource, isDemoData);

  const stateLabel =
    analysisState === 'pending'
      ? c.analysisPending
      : analysisState === 'unavailable'
        ? c.analysisUnavailable
        : c.analysisCompleted;

  return (
    <section
      className={`bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant border-l-4 ${borderAccent(
        status,
        analysisState
      )} space-y-4`}
    >
      {/* Top Row: Status + Analysis State + Source + Timestamp */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full border ${statusPillClasses(
                status
              )}`}
            >
              <MaterialIcon
                name={statusIcon(status, analysisState)}
                className="text-sm"
              />
              <span>{translateStatus(status, language)}</span>
            </span>

            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-surface-container-high text-on-surface-variant">
              {stateLabel}
            </span>

            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                isDemoData || dataSource === 'DEMONSTRATION_FALLBACK'
                  ? 'bg-amber-100 text-amber-950'
                  : 'bg-primary-fixed text-on-primary-fixed'
              }`}
            >
              {sourceLabel}
            </span>

            {formattedTime && (
              <span className="text-xs text-on-surface-variant telemetry-num">
                {c.updatedPrefix}: {formattedTime}
              </span>
            )}
          </div>

          <h2 className="text-headline-sm font-headline-sm font-bold text-on-surface">
            {title}
          </h2>
          <p className="text-body-md text-on-surface-variant">{explanation}</p>
        </div>

        {actionSlot && <div className="shrink-0">{actionSlot}</div>}
      </div>

      {/* Data-Backed Alerts (Only shown when present) */}
      {alerts.length > 0 && (
        <div className="space-y-2">
          {alerts.map((alert, idx) => (
            <div
              key={idx}
              className={`rounded-xl px-3.5 py-2.5 border text-body-sm flex items-start gap-2 ${alertCardClass(
                alert.level
              )}`}
            >
              <MaterialIcon
                name={
                  alert.level === 'Action Suggested'
                    ? 'error_outline'
                    : alert.level === 'Attention'
                      ? 'warning_amber'
                      : 'check_circle_outline'
                }
                className="text-lg shrink-0 mt-0.5"
              />
              <div>
                <strong className="mr-1.5">{translateStatus(alert.level, language)}:</strong>
                <span>{alert.message}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Clear Next Steps */}
      <div className="bg-surface-container-low rounded-xl p-4 border border-outline-variant space-y-1">
        <div className="text-label-sm font-bold uppercase tracking-wide text-primary">
          {c.recommendedNextSteps}
        </div>
        <p className="text-body-md text-on-surface">{recommendation}</p>
      </div>

      {/* Honest Limitations Notice */}
      {limitations && (
        <p className="text-xs text-on-surface-variant flex items-start gap-1.5">
          <MaterialIcon name="info" className="text-sm shrink-0 mt-0.5" />
          <span>{limitations}</span>
        </p>
      )}
    </section>
  );
};
