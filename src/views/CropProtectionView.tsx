import React, { useEffect, useRef, useState } from 'react';
import type {
  CropProtectionAnalysisResponse,
  FeedbackAlertItem,
  FeedbackStatus,
  FieldParcel,
  LanguageCode,
} from '../types';
import { COMMON_CROPS } from '../data/earthwormData';
import { getTranslations, translateCrop } from '../i18n';
import { earthwormApi } from '../services/api';
import { AnalysisFeedbackCard } from '../components/common/AnalysisFeedbackCard';
import { MaterialIcon } from '../components/common/MaterialIcon';

interface CropProtectionViewProps {
  activeField: FieldParcel;
  language: LanguageCode;
}

interface ImageMetrics {
  greenPercent: number;
  yellowPercent: number;
  brownDarkPercent: number;
  palePercent: number;
  brightness: number;
  sharpnessScore: number;
  width: number;
  height: number;
}

function measureCropImage(img: HTMLImageElement): ImageMetrics {
  const natW = img.naturalWidth || img.width || 100;
  const natH = img.naturalHeight || img.height || 100;

  const canvas = document.createElement('canvas');
  const maxDim = 200;
  const scale = Math.min(1, maxDim / Math.max(natW, natH));
  canvas.width = Math.max(1, Math.round(natW * scale));
  canvas.height = Math.max(1, Math.round(natH * scale));

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      greenPercent: 0,
      yellowPercent: 0,
      brownDarkPercent: 0,
      palePercent: 0,
      brightness: 0,
      sharpnessScore: 0,
      width: natW,
      height: natH,
    };
  }

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);

  let greenCount = 0;
  let yellowCount = 0;
  let brownDarkCount = 0;
  let paleCount = 0;
  let sampleTotal = 0;
  let lumSum = 0;
  const pixelCount = canvas.width * canvas.height;
  const luma = new Float32Array(pixelCount);

  for (let p = 0; p < pixelCount; p += 1) {
    const i = p * 4;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const yVal = 0.299 * r + 0.587 * g + 0.114 * b;
    luma[p] = yVal;
    lumSum += yVal;

    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (min > 235) continue;

    sampleTotal += 1;
    if (g > r * 1.08 && g > b * 1.15 && g > 55) {
      greenCount += 1;
    } else if (r > 130 && g > 115 && b < 105 && Math.abs(r - g) < 55) {
      yellowCount += 1;
    } else if (
      (r > 70 && r > g * 1.15 && g > b && max < 185) ||
      (max < 75 && max - min < 35)
    ) {
      brownDarkCount += 1;
    } else if (min > 175 && max - min < 28) {
      paleCount += 1;
    }
  }

  // Estimate sharpness via average horizontal+vertical luminance edge contrast
  let edgeSum = 0;
  let edgeSamples = 0;
  for (let y = 1; y < canvas.height - 1; y += 1) {
    for (let x = 1; x < canvas.width - 1; x += 1) {
      const idx = y * canvas.width + x;
      const dx = Math.abs(luma[idx] - luma[idx - 1]);
      const dy = Math.abs(luma[idx] - luma[idx - canvas.width]);
      edgeSum += (dx + dy) * 0.5;
      edgeSamples += 1;
    }
  }

  const denom = Math.max(1, sampleTotal);
  return {
    greenPercent: Math.round((greenCount / denom) * 100),
    yellowPercent: Math.round((yellowCount / denom) * 100),
    brownDarkPercent: Math.round((brownDarkCount / denom) * 100),
    palePercent: Math.round((paleCount / denom) * 100),
    brightness: Number((lumSum / Math.max(1, pixelCount)).toFixed(1)),
    sharpnessScore: Number((edgeSum / Math.max(1, edgeSamples)).toFixed(1)),
    width: natW,
    height: natH,
  };
}

function analyzeCropLocally(
  cropType: string,
  m: ImageMetrics
): CropProtectionAnalysisResponse {
  const nowIso = new Date().toISOString();
  const problems: string[] = [];
  if (m.width < 120 || m.height < 120) problems.push('Image resolution is too small.');
  if (m.brightness < 42) problems.push('Photo is too dark.');
  else if (m.brightness > 228) problems.push('Photo is overexposed with bright glare.');
  if (m.sharpnessScore < 6.0) problems.push('Photo appears blurry or out of focus.');
  if (m.greenPercent + m.yellowPercent + m.brownDarkPercent < 12) {
    problems.push('No clear crop leaf or plant foliage was detected.');
  }

  if (problems.length > 0) {
    return {
      analysisState: 'unavailable',
      status: 'Attention',
      title: 'Image Unclear — Please Take a Clearer Crop Photo',
      explanation: problems.join(' '),
      recommendation: `Hold your camera 15–25 cm from one affected ${cropType} leaf in natural daylight, focus clearly, and upload again.`,
      alerts: [
        {
          level: 'Attention',
          message: 'Visual symptom check could not complete because the photo is unclear.',
        },
      ],
      limitations:
        'Basic visual screening requires a focused, well-lit close-up. No AI pathology model is active.',
      dataSource: 'ON_DEVICE_VISUAL_SCREENING',
      isDemoData: false,
      analyzedAt: nowIso,
      imageClarity: 'unclear',
      confidenceNote: 'Unavailable (image clarity check failed).',
      possibleIssues: [],
      ipmSteps: [
        'Retake the photo in bright, indirect daylight without camera shake.',
      ],
    };
  }

  const alerts: FeedbackAlertItem[] = [];
  const possibleIssues: string[] = [];
  let status: FeedbackStatus = 'Good';

  if (m.brownDarkPercent >= 22) {
    status = 'Action Suggested';
    alerts.push({
      level: 'Action Suggested',
      message: `Significant brown/dark patches (${m.brownDarkPercent}%) visible on the photo.`,
    });
    possibleIssues.push(
      'Brown or dark spots may be linked to fungal/bacterial leaf spot, blight, sun-scorch, or caterpillar feeding.'
    );
  } else if (m.brownDarkPercent >= 14) {
    status = 'Attention';
    alerts.push({
      level: 'Attention',
      message: `Moderate brown/dark spotting (${m.brownDarkPercent}%) observed.`,
    });
    possibleIssues.push(
      'Early brown spots can arise from leaf-spot fungi, minor insect feeding, or scorching.'
    );
  }

  if (m.yellowPercent >= 22) {
    status = 'Action Suggested';
    alerts.push({
      level: 'Action Suggested',
      message: `Marked leaf yellowing (${m.yellowPercent}%) visible.`,
    });
    possibleIssues.push(
      'Widespread yellowing (chlorosis) can be linked to nitrogen/iron deficiency, excess water, or sucking pests.'
    );
  } else if (m.yellowPercent >= 14) {
    if (status === 'Good') status = 'Attention';
    alerts.push({
      level: 'Attention',
      message: `Mild yellowing (${m.yellowPercent}%) visible on foliage.`,
    });
    possibleIssues.push(
      'Mild yellowing can signal early nutrient stress or early sap-sucking insects.'
    );
  }

  if (m.palePercent >= 20) {
    if (status === 'Good') status = 'Attention';
    alerts.push({
      level: 'Attention',
      message: `Pale/whitish patches (${m.palePercent}%) detected — inspect for powdery coating or mites.`,
    });
    possibleIssues.push(
      'Pale/whitish surface patches can sometimes indicate powdery mildew or mite feeding.'
    );
  }

  if (possibleIssues.length === 0) {
    possibleIssues.push(
      `Foliage colour appears mostly green (${m.greenPercent}%), though early pests can hide on leaf undersides.`
    );
  }

  return {
    analysisState: 'completed',
    status,
    title:
      status === 'Action Suggested'
        ? `Visible Leaf Stress Detected (${cropType})`
        : status === 'Attention'
          ? `Mild Visible Symptoms to Monitor (${cropType})`
          : `Foliage Looks Mostly Green (${cropType})`,
    explanation: `Visual screening checked foliage colour balance (Green ${m.greenPercent}%, Yellow ${m.yellowPercent}%, Spots ${m.brownDarkPercent}%, Pale ${m.palePercent}%).`,
    recommendation:
      status === 'Good'
        ? 'Continue weekly scouting (including leaf undersides) and keep field bunds free of host weeds.'
        : 'Inspect 5–10 nearby plants, remove isolated heavily damaged leaves, follow safe IPM steps below, and confirm with your local Krishi Vigyan Kendra (KVK) before applying any treatment.',
    alerts,
    limitations:
      'Screening only — measures visible leaf colour ratios on-device. An AI disease-identification model is not connected, so this is NOT a confirmed disease diagnosis and never prescribes chemical pesticides.',
    dataSource: 'ON_DEVICE_VISUAL_SCREENING',
    isDemoData: false,
    analyzedAt: nowIso,
    imageClarity: 'clear',
    confidenceNote: 'Low-confidence visual colour screening (non-AI; confirm with KVK / agronomist).',
    possibleIssues,
    ipmSteps: [
      'Inspect the underside of affected leaves early in the morning for insects, webs, or egg clusters.',
      'Pluck and dispose of isolated heavily spotted or curled leaves away from the field.',
      'Avoid evening overhead irrigation when leaf spots or powdery patches are present.',
      'Use safe Integrated Pest Management (IPM) steps first: yellow sticky traps, neem-based botanical spray if mild sucking pests are present, and protecting beneficial insects.',
      'Confirm the exact pest or disease with a local KVK / Agriculture Officer before purchasing any plant protection product.',
    ],
  };
}

export const CropProtectionView: React.FC<CropProtectionViewProps> = ({
  activeField,
  language,
}) => {
  const tr = getTranslations(language);
  const pr = tr.protection;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [crop, setCrop] = useState<string>(activeField.cropType || COMMON_CROPS[0]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<ImageMetrics | null>(null);
  const [result, setResult] = useState<CropProtectionAnalysisResponse | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const runProtectionAnalysis = async (
    measured: ImageMetrics,
    targetCrop: string,
    targetLang: LanguageCode
  ) => {
    setAnalyzing(true);
    try {
      const apiResult = await earthwormApi.analyzeCropProtection({
        cropType: targetCrop.trim() || activeField.cropType,
        ...measured,
        language: targetLang,
      });
      setResult(apiResult);
    } catch {
      setResult(analyzeCropLocally(targetCrop.trim() || activeField.cropType, measured));
    } finally {
      setAnalyzing(false);
    }
  };

  // Re-fetch translated backend crop-protection guidance immediately on language switch
  useEffect(() => {
    if (!metrics) return;
    void runProtectionAnalysis(metrics, crop, language);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  const handlePhotoSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setResult(null);
    setAnalyzing(true);

    const img = new Image();
    img.onload = async () => {
      const measured = measureCropImage(img);
      setMetrics(measured);
      await runProtectionAnalysis(measured, crop, language);
    };
    img.onerror = () => {
      setAnalyzing(false);
      setResult({
        analysisState: 'unavailable',
        status: 'Attention',
        title: pr.decodeErrorTitle,
        explanation: pr.decodeErrorDesc,
        recommendation: pr.decodeErrorRec,
        alerts: [{ level: 'Attention', message: pr.decodeErrorDesc }],
        limitations: pr.decodeErrorRec,
        dataSource: 'ON_DEVICE_VISUAL_SCREENING',
        isDemoData: false,
        analyzedAt: new Date().toISOString(),
        imageClarity: 'unclear',
        confidenceNote: tr.common.analysisUnavailable,
        possibleIssues: [],
        ipmSteps: [],
      });
    };
    img.src = objectUrl;
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-24 md:pb-6">
      {/* Header */}
      <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-2">
        <span className="inline-block bg-primary text-on-primary text-label-sm font-bold px-2.5 py-0.5 rounded-full">
          3. {tr.nav.protection}
        </span>
        <h1 className="text-headline-lg-mobile md:text-headline-lg font-headline-lg text-on-surface">
          {tr.nav.protection}
        </h1>
        <p className="text-body-md text-on-surface-variant">{pr.subtitle}</p>
      </section>

      {/* Crop Selection + Single Upload / Take Photo Action */}
      <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-5">
        <div className="max-w-md">
          <label className="block text-label-md font-bold text-on-surface mb-1.5">
            {pr.cropLabel}
          </label>
          <input
            type="text"
            list="protection-crop-list"
            value={crop}
            onChange={(e) => setCrop(e.target.value)}
            className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
            placeholder={pr.cropPlaceholder}
          />
          <datalist id="protection-crop-list">
            {COMMON_CROPS.map((c) => (
              <option key={c} value={c} label={translateCrop(c, language)} />
            ))}
          </datalist>
        </div>

        <div className="bg-surface-container-low rounded-2xl p-6 sm:p-8 border-2 border-dashed border-primary/40 flex flex-col items-center text-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-primary text-on-primary flex items-center justify-center shadow-sm">
            <MaterialIcon name="photo_camera" className="text-3xl" />
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePhotoSelected}
            className="sr-only"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="touch-target w-full sm:w-auto bg-primary hover:bg-primary-container text-on-primary px-8 py-4 rounded-2xl text-base font-bold shadow-organic-sm flex items-center justify-center gap-2.5 transition-all"
          >
            <MaterialIcon name="add_a_photo" className="text-2xl" />
            <span>{pr.uploadBtn}</span>
          </button>
        </div>
      </section>

      {/* Pending State */}
      {analyzing && (
        <AnalysisFeedbackCard
          analysisState="pending"
          status="Attention"
          title={pr.checkingTitle}
          explanation={pr.checkingDesc}
          recommendation={pr.checkingWait}
          dataSource="ON_DEVICE_VISUAL_SCREENING"
          language={language}
        />
      )}

      {/* Structured Result & Visual Feedback */}
      {result && !analyzing && (
        <div className="space-y-4">
          <AnalysisFeedbackCard
            analysisState={result.analysisState}
            status={result.status}
            title={result.title}
            explanation={result.explanation}
            recommendation={result.recommendation}
            alerts={result.alerts}
            limitations={`${result.confidenceNote} ${result.limitations}`}
            dataSource={result.dataSource}
            isDemoData={result.isDemoData}
            analyzedAt={result.analyzedAt}
            language={language}
            actionSlot={
              result.imageClarity === 'unclear' ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="touch-target bg-primary hover:bg-primary-container text-on-primary px-5 py-2.5 rounded-xl text-label-md font-bold"
                >
                  {pr.retakeBtn}
                </button>
              ) : undefined
            }
          />

          {previewUrl && (
            <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
                <img
                  src={previewUrl}
                  alt={`${crop} photo preview`}
                  className="w-full max-h-72 object-cover rounded-xl border border-outline-variant bg-surface-container-low"
                />

                <div className="space-y-4">
                  {metrics && (
                    <div className="grid grid-cols-4 gap-2 text-center telemetry-num">
                      <div className="bg-surface-container-low rounded-xl p-2 border border-outline-variant">
                        <div className="text-[11px] text-on-surface-variant">
                          {pr.metricGreen}
                        </div>
                        <div className="text-base font-bold text-secondary">
                          {metrics.greenPercent}%
                        </div>
                      </div>
                      <div className="bg-surface-container-low rounded-xl p-2 border border-outline-variant">
                        <div className="text-[11px] text-on-surface-variant">
                          {pr.metricYellow}
                        </div>
                        <div className="text-base font-bold text-amber-700">
                          {metrics.yellowPercent}%
                        </div>
                      </div>
                      <div className="bg-surface-container-low rounded-xl p-2 border border-outline-variant">
                        <div className="text-[11px] text-on-surface-variant">
                          {pr.metricSpots}
                        </div>
                        <div className="text-base font-bold text-stone-700">
                          {metrics.brownDarkPercent}%
                        </div>
                      </div>
                      <div className="bg-surface-container-low rounded-xl p-2 border border-outline-variant">
                        <div className="text-[11px] text-on-surface-variant">
                          {pr.metricPale}
                        </div>
                        <div className="text-base font-bold text-slate-600">
                          {metrics.palePercent}%
                        </div>
                      </div>
                    </div>
                  )}

                  {result.possibleIssues.length > 0 && (
                    <div className="bg-surface-container-low rounded-xl p-4 border border-outline-variant space-y-1.5 text-body-sm">
                      <div className="font-bold text-on-surface">
                        {pr.possibleIssuesTitle} ({translateCrop(crop, language)})
                      </div>
                      <ul className="list-disc pl-5 space-y-1 text-on-surface-variant">
                        {result.possibleIssues.map((issue, idx) => (
                          <li key={idx}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              {result.ipmSteps.length > 0 && (
                <div className="bg-secondary-container/30 rounded-xl p-4 sm:p-5 border border-secondary/30 space-y-2">
                  <div className="flex items-center gap-2 text-primary font-bold text-label-md">
                    <MaterialIcon name="shield" className="text-xl" />
                    <span>{pr.ipmTitle}</span>
                  </div>
                  <ol className="list-decimal pl-5 space-y-1.5 text-body-sm text-on-surface">
                    {result.ipmSteps.map((step, idx) => (
                      <li key={idx}>{step}</li>
                    ))}
                  </ol>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
};
