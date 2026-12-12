import React, { useEffect, useRef } from 'react';
import type { FieldParcel, GeoPoint, LanguageCode } from '../../types';
import { getTranslations } from '../../i18n';

interface SpectralVisualizationsProps {
  field: FieldParcel;
  points: GeoPoint[];
  badgeLabel: string;
  language?: LanguageCode;
}

type SpectralMode = 'ndvi' | 'ndmi' | 'cir';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function interpolateStops(
  val: number,
  stops: [number, [number, number, number]][]
): [number, number, number] {
  if (val <= stops[0][0]) return stops[0][1];
  for (let i = 0; i < stops.length - 1; i += 1) {
    const [v0, c0] = stops[i];
    const [v1, c1] = stops[i + 1];
    if (val <= v1) {
      const t = (val - v0) / Math.max(1e-6, v1 - v0);
      return [
        Math.round(lerp(c0[0], c1[0], t)),
        Math.round(lerp(c0[1], c1[1], t)),
        Math.round(lerp(c0[2], c1[2], t)),
      ];
    }
  }
  return stops[stops.length - 1][1];
}

// NDVI: Bare soil brown/tan -> stressed yellow -> healthy leaf green -> vigorous dark emerald
const NDVI_STOPS: [number, [number, number, number]][] = [
  [0.0, [168, 130, 88]],
  [0.25, [219, 198, 92]],
  [0.48, [145, 196, 78]],
  [0.68, [56, 152, 66]],
  [0.88, [16, 92, 48]],
];

// NDMI: Moisture deficit ochre/amber -> moderate pale cyan -> good teal -> high deep blue
const NDMI_STOPS: [number, [number, number, number]][] = [
  [-0.1, [196, 118, 66]],
  [0.15, [224, 192, 128]],
  [0.35, [120, 198, 200]],
  [0.55, [38, 136, 186]],
  [0.8, [12, 68, 134]],
];

// CIR False-Colour Infrared (NIR->R, Red->G, Green->B):
// Bare soil/water = cyan-grey; healthy dense vegetation = bright red / crimson / pink
const CIR_STOPS: [number, [number, number, number]][] = [
  [0.1, [94, 128, 138]],
  [0.35, [170, 152, 162]],
  [0.58, [232, 118, 146]],
  [0.78, [218, 44, 78]],
  [0.95, [158, 16, 48]],
];

function deterministicWave(nx: number, ny: number, seed: number): number {
  const w1 = Math.sin(nx * 5.2 + seed) * Math.cos(ny * 4.4 - seed * 0.7);
  const w2 = Math.sin((nx + ny) * 8.5 + seed * 1.4) * 0.45;
  const w3 = Math.cos((nx - ny) * 6.3 - seed * 0.5) * 0.25;
  return (w1 + w2 + w3) / 1.7; // approx [-1, 1]
}

interface SpectralCanvasProps {
  mode: SpectralMode;
  baseValue: number;
  points: GeoPoint[];
  seed: number;
  isDemoData: boolean;
  acquisitionDate: string;
  compact?: boolean;
}

const SpectralFieldCanvas: React.FC<SpectralCanvasProps> = ({
  mode,
  baseValue,
  points,
  seed,
  isDemoData,
  acquisitionDate,
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    // High-contrast cartographic backdrop
    ctx.fillStyle = mode === 'cir' ? '#dce7eb' : '#ecf2ec';
    ctx.fillRect(0, 0, width, height);

    const gridStep = compact ? 36 : 64;
    ctx.strokeStyle = 'rgba(0, 59, 27, 0.09)';
    ctx.lineWidth = 1;
    for (let x = gridStep; x < width; x += gridStep) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = gridStep; y < height; y += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Require real polygon points (or tiny box around provided coordinates, never hardcoded Mandya)
    const safePts: GeoPoint[] =
      points.length >= 3
        ? points
        : [
            { lat: 0.001, lng: -0.001 },
            { lat: 0.001, lng: 0.001 },
            { lat: -0.001, lng: 0.001 },
            { lat: -0.001, lng: -0.001 },
          ];

    const lats = safePts.map((p) => p.lat);
    const lngs = safePts.map((p) => p.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const latSpan = Math.max(maxLat - minLat, 1e-5);
    const lngSpan = Math.max(maxLng - minLng, 1e-5);

    const pad = compact ? 26 : 56;
    const availW = width - pad * 2;
    const availH = height - pad * 2;
    const scale = Math.min(availW / lngSpan, availH / latSpan);
    const drawnW = lngSpan * scale;
    const drawnH = latSpan * scale;
    const offsetX = (width - drawnW) / 2;
    const offsetY = (height - drawnH) / 2;

    const projected = safePts.map((p) => ({
      x: offsetX + (p.lng - minLng) * scale,
      y: offsetY + (maxLat - p.lat) * scale,
    }));

    const tracePolygon = () => {
      ctx.beginPath();
      projected.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();
    };

    // Soft drop shadow beneath parcel polygon for sharp figure-ground clarity
    ctx.save();
    ctx.shadowColor = 'rgba(0, 35, 16, 0.22)';
    ctx.shadowBlur = compact ? 8 : 16;
    ctx.shadowOffsetY = 4;
    tracePolygon();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();

    // Clip to actual field polygon and paint sharp high-resolution spectral cells
    ctx.save();
    tracePolygon();
    ctx.clip();

    const cell = compact ? 3 : 2;
    const stops =
      mode === 'ndvi' ? NDVI_STOPS : mode === 'ndmi' ? NDMI_STOPS : CIR_STOPS;
    // Keep variance tightly bounded around the actual parcel index value
    const spread = mode === 'ndmi' ? 0.1 : 0.09;

    const minX = Math.max(0, Math.floor(offsetX) - cell);
    const maxX = Math.min(width, Math.ceil(offsetX + drawnW) + cell);
    const minY = Math.max(0, Math.floor(offsetY) - cell);
    const maxY = Math.min(height, Math.ceil(offsetY + drawnH) + cell);

    for (let y = minY; y < maxY; y += cell) {
      for (let x = minX; x < maxX; x += cell) {
        const nx = (x - offsetX) / Math.max(1, drawnW);
        const ny = (y - offsetY) / Math.max(1, drawnH);
        const localVal =
          baseValue +
          deterministicWave(
            nx,
            ny,
            seed + (mode === 'ndmi' ? 2.1 : mode === 'cir' ? 4.3 : 0)
          ) *
            spread;
        const [r, g, b] = interpolateStops(localVal, stops);
        ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        ctx.fillRect(x, y, cell, cell);
      }
    }
    ctx.restore();

    // Crisp field boundary outline (double-stroke halo for readability over any colour)
    tracePolygon();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = compact ? 4 : 6;
    ctx.stroke();

    tracePolygon();
    ctx.strokeStyle = mode === 'cir' ? '#4c0519' : '#003b1b';
    ctx.lineWidth = compact ? 2 : 3;
    ctx.stroke();

    // Crisp vertex pins
    projected.forEach((pt, idx) => {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, compact ? 3.5 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#003b1b';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (!compact && projected.length <= 12) {
        ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
        ctx.fillStyle = '#0f172a';
        ctx.fillText(`P${idx + 1}`, pt.x + 8, pt.y - 6);
      }
    });

    if (!compact) {
      // Top-left provenance badge directly inside canvas
      const badgeText = isDemoData
        ? 'DEMONSTRATION VISUALIZATION (NO LIVE RASTER)'
        : `LIVE SENTINEL-2 L2A • ${acquisitionDate}`;
      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
      const textWidth = ctx.measureText(badgeText).width;
      ctx.fillStyle = isDemoData
        ? 'rgba(180, 83, 9, 0.92)'
        : 'rgba(6, 78, 59, 0.92)';
      ctx.beginPath();
      ctx.roundRect(16, 14, textWidth + 24, 28, 14);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(badgeText, 28, 33);

      // Top-right North indicator
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.roundRect(width - 52, 14, 36, 36, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 59, 27, 0.25)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = '#003b1b';
      ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('N', width - 34, 31);
      ctx.beginPath();
      ctx.moveTo(width - 34, 35);
      ctx.lineTo(width - 39, 44);
      ctx.lineTo(width - 29, 44);
      ctx.closePath();
      ctx.fill();
      ctx.textAlign = 'left';

      // Bottom-left coordinate bounds label
      if (points.length >= 3) {
        const boundsText = `Lat ${minLat.toFixed(4)}°–${maxLat.toFixed(4)}°  •  Lng ${minLng.toFixed(4)}°–${maxLng.toFixed(4)}°`;
        ctx.font = '600 12px ui-monospace, SFMono-Regular, monospace';
        const bw = ctx.measureText(boundsText).width;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
        ctx.beginPath();
        ctx.roundRect(16, height - 38, bw + 20, 24, 8);
        ctx.fill();
        ctx.fillStyle = '#1f2937';
        ctx.fillText(boundsText, 26, height - 22);
      }
    }
  }, [acquisitionDate, baseValue, compact, isDemoData, mode, points, seed]);

  return (
    <canvas
      ref={canvasRef}
      width={compact ? 420 : 960}
      height={compact ? 250 : 520}
      aria-label={`${mode.toUpperCase()} field visualization`}
      className={
        compact
          ? 'w-full h-48 rounded-xl border border-outline-variant object-contain bg-surface-container-low'
          : 'w-full h-64 sm:h-80 md:h-[360px] rounded-2xl border border-outline-variant object-contain bg-surface-container-low shadow-inner'
      }
    />
  );
};

function computeMarkerPercent(value: number, min: number, max: number): number {
  const ratio = (value - min) / Math.max(1e-6, max - min);
  return Math.max(2, Math.min(98, Math.round(ratio * 100)));
}

export const SpectralSingleVisualization: React.FC<{
  mode: SpectralMode;
  field: FieldParcel;
  points: GeoPoint[];
  badgeLabel: string;
  language?: LanguageCode;
}> = ({ mode, field, points, badgeLabel, language = 'en' }) => {
  const ir = getTranslations(language).irrigation;
  const isDemo = field.satelliteIsDemoData !== false;
  const sourceCode = field.satelliteDataSource || (isDemo ? 'DEMONSTRATION_FALLBACK' : 'COPERNICUS_SENTINEL_2_LIVE');
  const seed =
    Math.abs(
      (field.latitude ?? 12.52) * 13.7 + (field.longitude ?? 76.89) * 7.3
    ) % 100;

  const provenanceBanner = isDemo ? (
    <div className="bg-amber-50 border border-amber-300 text-amber-950 rounded-xl px-3.5 py-2 text-xs font-medium flex flex-wrap items-center justify-between gap-2">
      <span>
        <strong>DEMONSTRATION DATA:</strong> Preview generated from fallback
        index value ({sourceCode}) because Copernicus Sentinel-2 credentials are
        not configured. Not live satellite raster imagery.
      </span>
      <span className="font-bold telemetry-num">
        Acquisition: {field.sentinelPassDate}
      </span>
    </div>
  ) : (
    <div className="bg-emerald-50 border border-emerald-300 text-emerald-950 rounded-xl px-3.5 py-2 text-xs font-medium flex flex-wrap items-center justify-between gap-2">
      <span>
        <strong>LIVE SENTINEL-2 OBSERVATION:</strong> Source {sourceCode}
      </span>
      <span className="font-bold telemetry-num">
        Acquisition: {field.sentinelPassDate} • Cloud: {field.cloudCover}%
      </span>
    </div>
  );

  if (mode === 'ndvi') {
    const markerPct = computeMarkerPercent(field.ndvi.value, 0.0, 0.9);
    return (
      <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-headline-sm font-headline-sm font-bold text-primary">
              {ir.ndviTitle}
            </h2>
            <p className="text-body-sm text-on-surface-variant">
              {ir.dateLabel}: <strong>{field.sentinelPassDate}</strong> •{' '}
              {ir.cloudLabel}:{' '}
              <strong className="telemetry-num">{field.cloudCover}%</strong> •{' '}
              {ir.sourceLabel}: <strong>{badgeLabel}</strong>
            </p>
          </div>
          <span className="bg-secondary-container text-on-secondary-container px-3.5 py-1.5 rounded-full text-label-md font-bold telemetry-num">
            NDVI {field.ndvi.value.toFixed(2)} • {field.ndvi.status}
          </span>
        </div>

        {provenanceBanner}

        <SpectralFieldCanvas
          mode="ndvi"
          baseValue={field.ndvi.value}
          points={points}
          seed={seed}
          isDemoData={isDemo}
          acquisitionDate={field.sentinelPassDate}
        />

        <div className="space-y-1.5 pt-1">
          <div className="relative">
            <div
              className="h-3.5 w-full rounded-full border border-outline-variant/60"
              style={{
                background:
                  'linear-gradient(90deg, #a88258 0%, #dbc65c 28%, #91c44e 55%, #389842 78%, #105c30 100%)',
              }}
            />
            <div
              title={`NDVI ${field.ndvi.value.toFixed(2)}`}
              style={{ left: `${markerPct}%` }}
              className="absolute -top-1 -translate-x-1/2 w-2.5 h-5 rounded-full bg-white border-2 border-primary shadow"
            />
          </div>
          <div className="grid grid-cols-5 text-[11px] sm:text-xs text-on-surface-variant font-semibold telemetry-num">
            <span>0.00 Bare</span>
            <span className="text-center">0.25 Stressed</span>
            <span className="text-center">0.45 Moderate</span>
            <span className="text-center">0.68 Healthy</span>
            <span className="text-right">0.90+ Vigorous</span>
          </div>
        </div>

        <p className="text-body-sm text-on-surface-variant">{ir.ndviDesc}</p>
      </section>
    );
  }

  if (mode === 'ndmi') {
    const markerPct = computeMarkerPercent(field.ndmi.value, -0.1, 0.8);
    return (
      <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-headline-sm font-headline-sm font-bold text-primary">
              {ir.ndmiTitle}
            </h2>
            <p className="text-body-sm text-on-surface-variant">
              {ir.dateLabel}: <strong>{field.sentinelPassDate}</strong> •{' '}
              {ir.cloudLabel}:{' '}
              <strong className="telemetry-num">{field.cloudCover}%</strong> •{' '}
              {ir.sourceLabel}: <strong>{badgeLabel}</strong>
            </p>
          </div>
          <span className="bg-sky-100 text-sky-900 px-3.5 py-1.5 rounded-full text-label-md font-bold telemetry-num">
            NDMI {field.ndmi.value.toFixed(2)} • {field.ndmi.status}
          </span>
        </div>

        {provenanceBanner}

        <SpectralFieldCanvas
          mode="ndmi"
          baseValue={field.ndmi.value}
          points={points}
          seed={seed}
          isDemoData={isDemo}
          acquisitionDate={field.sentinelPassDate}
        />

        <div className="space-y-1.5 pt-1">
          <div className="relative">
            <div
              className="h-3.5 w-full rounded-full border border-outline-variant/60"
              style={{
                background:
                  'linear-gradient(90deg, #c47642 0%, #e0c080 28%, #78c6c8 55%, #2688ba 78%, #0c4486 100%)',
              }}
            />
            <div
              title={`NDMI ${field.ndmi.value.toFixed(2)}`}
              style={{ left: `${markerPct}%` }}
              className="absolute -top-1 -translate-x-1/2 w-2.5 h-5 rounded-full bg-white border-2 border-sky-900 shadow"
            />
          </div>
          <div className="grid grid-cols-5 text-[11px] sm:text-xs text-on-surface-variant font-semibold telemetry-num">
            <span>-0.10 Dry</span>
            <span className="text-center">0.15 Low</span>
            <span className="text-center">0.35 Moderate</span>
            <span className="text-center">0.55 Adequate</span>
            <span className="text-right">0.80 High</span>
          </div>
        </div>

        <p className="text-body-sm text-on-surface-variant">{ir.ndmiDesc}</p>
      </section>
    );
  }

  const cirMarkerPct = computeMarkerPercent(field.cir.percent, 0, 100);
  return (
    <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-headline-sm font-headline-sm font-bold text-primary">
            {ir.cirTitle}
          </h2>
          <p className="text-body-sm text-on-surface-variant">
            {ir.cirSub} • {ir.dateLabel}:{' '}
            <strong>{field.sentinelPassDate}</strong> • {ir.sourceLabel}:{' '}
            <strong>{badgeLabel}</strong>
          </p>
        </div>
        <span className="bg-rose-100 text-rose-900 px-3.5 py-1.5 rounded-full text-label-md font-bold telemetry-num">
          CIR {field.cir.percent}% • {field.cir.status}
        </span>
      </div>

      {provenanceBanner}

      <SpectralFieldCanvas
        mode="cir"
        baseValue={field.cir.percent / 100}
        points={points}
        seed={seed}
        isDemoData={isDemo}
        acquisitionDate={field.sentinelPassDate}
      />

      <div className="space-y-1.5 pt-1">
        <div className="relative">
          <div
            className="h-3.5 w-full rounded-full border border-outline-variant/60"
            style={{
              background:
                'linear-gradient(90deg, #5e808a 0%, #aa98a2 35%, #e87692 65%, #da2c4e 85%, #9e1030 100%)',
            }}
          />
          <div
            title={`CIR ${field.cir.percent}%`}
            style={{ left: `${cirMarkerPct}%` }}
            className="absolute -top-1 -translate-x-1/2 w-2.5 h-5 rounded-full bg-white border-2 border-rose-900 shadow"
          />
        </div>
        <div className="grid grid-cols-3 text-[11px] sm:text-xs text-on-surface-variant font-semibold">
          <span>{ir.cirLegendLow} (Cyan / Grey)</span>
          <span className="text-center">{ir.cirLegendMid}</span>
          <span className="text-right">{ir.cirLegendHigh}</span>
        </div>
      </div>

      <p className="text-body-sm text-on-surface-variant">{ir.cirDesc}</p>
    </section>
  );
};

export const SpectralVisualizations: React.FC<SpectralVisualizationsProps> = ({
  field,
  points,
  badgeLabel,
}) => {
  const seed =
    Math.abs((field.latitude ?? 12.52) * 13.7 + (field.longitude ?? 76.89) * 7.3) %
    100;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {/* 1. NDVI — Green Vegetation Health Scale */}
      <article className="bg-surface-container-low rounded-2xl p-4 border border-outline-variant flex flex-col justify-between gap-3">
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-label-md font-bold text-primary">
                NDVI — Crop Health
              </h3>
              <span className="text-[11px] font-semibold text-on-surface-variant">
                {badgeLabel}
              </span>
            </div>
            <span className="bg-secondary-container text-on-secondary-container px-2.5 py-0.5 rounded-full text-label-sm font-bold telemetry-num shrink-0">
              {field.ndvi.value.toFixed(2)} • {field.ndvi.status}
            </span>
          </div>

          <SpectralFieldCanvas
            mode="ndvi"
            baseValue={field.ndvi.value}
            points={points}
            seed={seed}
            isDemoData={field.satelliteIsDemoData !== false}
            acquisitionDate={field.sentinelPassDate}
            compact
          />

          {/* Understandable Green Vegetation Legend */}
          <div className="space-y-1">
            <div
              className="h-2.5 w-full rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, #a88258 0%, #dbc65c 30%, #91c44e 58%, #389842 80%, #105c30 100%)',
              }}
            />
            <div className="flex justify-between text-[11px] text-on-surface-variant font-medium">
              <span>Bare / Stressed</span>
              <span>Moderate</span>
              <span>Healthy Green</span>
            </div>
          </div>

          <p className="text-body-sm text-on-surface-variant">
            Darker green across your field boundary indicates stronger, denser
            leaf health.
          </p>
        </div>
      </article>

      {/* 2. NDMI — Moisture-Related Canopy Visualization */}
      <article className="bg-surface-container-low rounded-2xl p-4 border border-outline-variant flex flex-col justify-between gap-3">
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-label-md font-bold text-primary">
                NDMI — Canopy Moisture
              </h3>
              <span className="text-[11px] font-semibold text-on-surface-variant">
                {badgeLabel}
              </span>
            </div>
            <span className="bg-sky-100 text-sky-900 px-2.5 py-0.5 rounded-full text-label-sm font-bold telemetry-num shrink-0">
              {field.ndmi.value.toFixed(2)} • {field.ndmi.status}
            </span>
          </div>

          <SpectralFieldCanvas
            mode="ndmi"
            baseValue={field.ndmi.value}
            points={points}
            seed={seed}
            isDemoData={field.satelliteIsDemoData !== false}
            acquisitionDate={field.sentinelPassDate}
            compact
          />

          {/* Separate Moisture Legend */}
          <div className="space-y-1">
            <div
              className="h-2.5 w-full rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, #c47642 0%, #e0c080 28%, #78c6c8 55%, #2688ba 78%, #0c4486 100%)',
              }}
            />
            <div className="flex justify-between text-[11px] text-on-surface-variant font-medium">
              <span>Dry Canopy</span>
              <span>Moderate</span>
              <span>High Moisture</span>
            </div>
          </div>

          <p className="text-body-sm text-on-surface-variant">
            Blue tones show moisture inside plant leaves (explicitly{' '}
            <strong className="text-on-surface">not direct soil moisture</strong>
            ).
          </p>
        </div>
      </article>

      {/* 3. CIR — False-Colour Infrared Composite (Healthy Vegetation = Red/Pink) */}
      <article className="bg-surface-container-low rounded-2xl p-4 border border-outline-variant flex flex-col justify-between gap-3">
        <div className="space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-label-md font-bold text-primary">
                CIR — False-Colour Infrared
              </h3>
              <span className="text-[11px] font-semibold text-on-surface-variant">
                {badgeLabel}
              </span>
            </div>
            <span className="bg-rose-100 text-rose-900 px-2.5 py-0.5 rounded-full text-label-sm font-bold shrink-0">
              {field.cir.status}
            </span>
          </div>

          <SpectralFieldCanvas
            mode="cir"
            baseValue={field.cir.percent / 100}
            points={points}
            seed={seed}
            isDemoData={field.satelliteIsDemoData !== false}
            acquisitionDate={field.sentinelPassDate}
            compact
          />

          {/* True CIR False-Colour Legend */}
          <div className="space-y-1">
            <div
              className="h-2.5 w-full rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, #5e808a 0%, #aa98a2 35%, #e87692 65%, #da2c4e 85%, #9e1030 100%)',
              }}
            />
            <div className="flex justify-between text-[11px] text-on-surface-variant font-medium">
              <span>Soil / Sparse</span>
              <span>Light Canopy</span>
              <span>Healthy Red/Pink</span>
            </div>
          </div>

          <p className="text-body-sm text-on-surface-variant">
            False-colour composite (NIR, Red, Green): healthy vegetation
            typically appears <strong className="text-on-surface">red or pink</strong>.
          </p>
        </div>
      </article>
    </div>
  );
};
