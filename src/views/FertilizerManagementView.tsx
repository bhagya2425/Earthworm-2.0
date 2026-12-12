import React, { useEffect, useRef, useState } from 'react';
import { createWorker } from 'tesseract.js';
import type {
  FarmerProfile,
  FeedbackAlertItem,
  FeedbackStatus,
  FieldParcel,
  LanguageCode,
  NutrientFeedbackItem,
  SoilAnalysisResponse,
  SoilReportRecord,
} from '../types';
import { COMMON_CROPS } from '../data/earthwormData';
import {
  getTranslations,
  translateCrop,
  translateNutrientLevel,
} from '../i18n';
import { earthwormApi } from '../services/api';
import { AnalysisFeedbackCard } from '../components/common/AnalysisFeedbackCard';
import { MaterialIcon } from '../components/common/MaterialIcon';

interface FertilizerManagementViewProps {
  farmer: FarmerProfile | null;
  activeField: FieldParcel;
  language: LanguageCode;
  onNotify: (text: string, type?: 'success' | 'info' | 'warning') => void;
}

type InputMethod = 'ocr' | 'manual' | 'previous';

interface SoilValues {
  nitrogenKgHa: number | null;
  phosphorusKgHa: number | null;
  potassiumKgHa: number | null;
  soilPh: number | null;
}

function parseSoilTextLocally(rawText: string): SoilValues {
  const extract = (patterns: RegExp[], min: number, max: number): number | null => {
    for (const regex of patterns) {
      const match = rawText.match(regex);
      if (match?.[1]) {
        const val = Number.parseFloat(match[1]);
        if (Number.isFinite(val) && val >= min && val <= max) {
          return Number(val.toFixed(2));
        }
      }
    }
    return null;
  };

  return {
    nitrogenKgHa: extract(
      [
        /(?:available\s+)?nitrogen\s*(?:\(\s*n\s*\))?\s*[:=\-]?\s*(\d+(?:\.\d+)?)/i,
        /\bn\s*[:=\-]\s*(\d+(?:\.\d+)?)/i,
      ],
      0,
      5000
    ),
    phosphorusKgHa: extract(
      [
        /(?:available\s+)?phosphor(?:us|ous)\s*(?:\(\s*p\s*\))?\s*[:=\-]?\s*(\d+(?:\.\d+)?)/i,
        /\bp\s*[:=\-]\s*(\d+(?:\.\d+)?)/i,
      ],
      0,
      1000
    ),
    potassiumKgHa: extract(
      [
        /(?:available\s+)?potassium\s*(?:\(\s*k\s*\))?\s*[:=\-]?\s*(\d+(?:\.\d+)?)/i,
        /\bk\s*[:=\-]\s*(\d+(?:\.\d+)?)/i,
      ],
      0,
      5000
    ),
    soilPh: extract([/(?:soil\s+)?p\s*h\s*(?:value)?\s*[:=\-]?\s*(\d+(?:\.\d+)?)/i], 2, 12),
  };
}

function parseOptionalNumber(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

const LOCAL_CROP_RANGES: Record<
  string,
  { label: string; n: [number, number]; p: [number, number]; k: [number, number]; ph: [number, number] }
> = {
  paddy: { label: 'Paddy', n: [280, 560], p: [11, 25], k: [120, 280], ph: [5.5, 7.2] },
  sugarcane: { label: 'Sugarcane', n: [300, 600], p: [14, 30], k: [150, 320], ph: [6.2, 7.8] },
  maize: { label: 'Maize', n: [280, 560], p: [12, 26], k: [130, 280], ph: [5.8, 7.5] },
  wheat: { label: 'Wheat', n: [280, 560], p: [12, 25], k: [118, 280], ph: [6.0, 7.8] },
  cotton: { label: 'Cotton', n: [260, 520], p: [11, 24], k: [140, 300], ph: [6.0, 8.0] },
  ragi: { label: 'Ragi (Finger Millet)', n: [240, 480], p: [10, 22], k: [110, 250], ph: [5.5, 7.5] },
  groundnut: { label: 'Groundnut', n: [220, 450], p: [12, 25], k: [120, 260], ph: [6.0, 7.2] },
  turmeric: { label: 'Turmeric', n: [280, 560], p: [14, 28], k: [150, 320], ph: [5.5, 7.2] },
  banana: { label: 'Banana', n: [300, 600], p: [14, 28], k: [180, 360], ph: [6.0, 7.5] },
  vegetables: { label: 'Vegetables', n: [280, 560], p: [14, 28], k: [140, 300], ph: [6.0, 7.2] },
};

function analyzeSoilLocally(
  cropType: string,
  vals: SoilValues,
  sourceMethod: InputMethod
): SoilAnalysisResponse {
  const lower = cropType.toLowerCase();
  const matchedKey = Object.keys(LOCAL_CROP_RANGES).find((k) => lower.includes(k));
  const ref = matchedKey
    ? LOCAL_CROP_RANGES[matchedKey]
    : { label: 'General Field Crop', n: [280, 560] as [number, number], p: [11, 25] as [number, number], k: [118, 280] as [number, number], ph: [6.0, 7.5] as [number, number] };

  const sourceLabel =
    sourceMethod === 'ocr'
      ? 'SOIL_HEALTH_CARD_OCR'
      : sourceMethod === 'previous'
        ? 'SUPABASE_PREVIOUS_REPORT'
        : 'MANUAL_SOIL_ENTRY';

  const missing: string[] = [];
  if (vals.nitrogenKgHa === null) missing.push('Nitrogen (N)');
  if (vals.phosphorusKgHa === null) missing.push('Phosphorus (P)');
  if (vals.potassiumKgHa === null) missing.push('Potassium (K)');
  if (vals.soilPh === null) missing.push('Soil pH');

  const nowIso = new Date().toISOString();
  if (missing.length === 4) {
    return {
      analysisState: 'unavailable',
      status: 'Attention',
      title: 'Soil Data Needed Before Fertilizer Guidance',
      explanation: 'No N, P, K, or pH measurements were provided or detected.',
      recommendation:
        'Upload a clear Soil Health Card, enter available values manually, or load a previously saved soil report.',
      alerts: [
        { level: 'Attention', message: 'All four soil values (N, P, K, pH) are missing.' },
      ],
      limitations: 'Missing soil values are never invented.',
      dataSource: sourceLabel,
      isDemoData: false,
      analyzedAt: nowIso,
      cropReferenceUsed: ref.label,
      missingFields: missing,
      nutrients: [],
      phStatus: null,
    };
  }

  const alerts: FeedbackAlertItem[] = [];
  const nutrients: NutrientFeedbackItem[] = [];
  let actionCount = 0;
  let attentionCount = 0;

  const evalNutrient = (
    symbol: string,
    label: string,
    value: number | null,
    range: [number, number],
    lowAdvice: string,
    highAdvice: string,
    okAdvice: string
  ) => {
    const rangeText = `${range[0]}–${range[1]} kg/ha`;
    if (value === null) {
      nutrients.push({
        symbol,
        label,
        value: null,
        unit: 'kg/ha',
        level: 'Missing',
        referenceRange: rangeText,
        guidance: `Not provided — no ${label.toLowerCase()} adjustment assumed.`,
      });
      return;
    }
    const level = value < range[0] ? 'Low' : value > range[1] ? 'High' : 'Optimal';
    if (level === 'Low') {
      actionCount += 1;
      alerts.push({
        level: 'Action Suggested',
        message: `${label} (${value} kg/ha) is below the ${ref.label} target range (${rangeText}).`,
      });
    } else if (level === 'High') {
      attentionCount += 1;
      alerts.push({
        level: 'Attention',
        message: `${label} (${value} kg/ha) is above the ${ref.label} target range — avoid excess application.`,
      });
    }
    nutrients.push({
      symbol,
      label,
      value,
      unit: 'kg/ha',
      level,
      referenceRange: rangeText,
      guidance: level === 'Low' ? lowAdvice : level === 'High' ? highAdvice : okAdvice,
    });
  };

  evalNutrient(
    'N',
    'Nitrogen (N)',
    vals.nitrogenKgHa,
    ref.n,
    `Support ${cropType} with compost/green manure and split nitrogen doses matched to growth stages.`,
    'Avoid extra urea top-dressing this season to prevent lodging and leaching.',
    `Within healthy ${ref.label} range; maintain balanced split dosing.`
  );
  evalNutrient(
    'P',
    'Phosphorus (P)',
    vals.phosphorusKgHa,
    ref.p,
    'Apply basal phosphorus near the root zone alongside Phosphate Solubilising Bacteria (PSB) and compost.',
    'Skip heavy DAP/SSP doses this cycle; rely on organic matter.',
    'Optimal range; apply only minimal maintenance support if advised locally.'
  );
  evalNutrient(
    'K',
    'Potassium (K)',
    vals.potassiumKgHa,
    ref.k,
    `Include potassium support and crop-residue mulching for stronger ${cropType} stress tolerance.`,
    'No extra potash (MOP) needed; return crop residues naturally.',
    'Adequate range; keep cycling compost and crop residues.'
  );

  let phStatus: string | null = null;
  if (vals.soilPh !== null) {
    if (vals.soilPh < ref.ph[0]) {
      actionCount += 1;
      phStatus = `Acidic for ${ref.label} (pH ${vals.soilPh.toFixed(1)}; ideal ${ref.ph[0]}–${ref.ph[1]})`;
      alerts.push({
        level: 'Action Suggested',
        message: `Soil pH (${vals.soilPh.toFixed(1)}) is acidic for ${ref.label}.`,
      });
    } else if (vals.soilPh > ref.ph[1]) {
      actionCount += 1;
      phStatus = `Alkaline for ${ref.label} (pH ${vals.soilPh.toFixed(1)}; ideal ${ref.ph[0]}–${ref.ph[1]})`;
      alerts.push({
        level: 'Action Suggested',
        message: `Soil pH (${vals.soilPh.toFixed(1)}) is alkaline for ${ref.label}.`,
      });
    } else {
      phStatus = `Ideal for ${ref.label} (pH ${vals.soilPh.toFixed(1)}; target ${ref.ph[0]}–${ref.ph[1]})`;
    }
  }

  if (missing.length > 0) {
    attentionCount += 1;
    alerts.push({
      level: 'Attention',
      message: `Missing values (${missing.join(', ')}) were not invented and are excluded from guidance.`,
    });
  }

  const status: FeedbackStatus =
    actionCount > 0 ? 'Action Suggested' : attentionCount > 0 ? 'Attention' : 'Good';

  return {
    analysisState: 'completed',
    status,
    title:
      status === 'Action Suggested'
        ? `Nutrient / pH Attention Needed for ${cropType}`
        : status === 'Attention'
          ? `Review Soil Balance & Missing Values for ${cropType}`
          : `Available Soil Values Look Balanced for ${cropType}`,
    explanation: `Evaluated ${4 - missing.length} of 4 soil measurements against ${ref.label} reference ranges.`,
    recommendation:
      'Combine organic compost/FYM with targeted nutrient management, avoid fertilizing before heavy rainfall, and confirm exact bag quantities with your local Krishi Vigyan Kendra (KVK).',
    alerts,
    limitations:
      'Rule-based interpretation using crop-specific Soil Health Card reference ranges. Exact per-acre fertilizer quantities are intentionally not prescribed without full soil-lab dosage tables.',
    dataSource: sourceLabel,
    isDemoData: false,
    analyzedAt: nowIso,
    cropReferenceUsed: ref.label,
    missingFields: missing,
    nutrients,
    phStatus,
  };
}

function nutrientBadgeClass(level: NutrientFeedbackItem['level']): string {
  if (level === 'Low') return 'bg-red-100 text-red-900 border-red-300';
  if (level === 'High') return 'bg-sky-100 text-sky-900 border-sky-300';
  if (level === 'Missing') return 'bg-surface-container-high text-on-surface-variant border-outline-variant';
  return 'bg-secondary-container text-on-secondary-container border-secondary/30';
}

export const FertilizerManagementView: React.FC<
  FertilizerManagementViewProps
> = ({ farmer, activeField, language, onNotify }) => {
  const tr = getTranslations(language);
  const ft = tr.fertilizer;

  const [crop, setCrop] = useState<string>(activeField.cropType || COMMON_CROPS[0]);
  const [method, setMethod] = useState<InputMethod>('ocr');

  // Always blank until farmer enters, OCR extracts, or Supabase returns saved report
  const [nitrogenText, setNitrogenText] = useState('');
  const [phosphorusText, setPhosphorusText] = useState('');
  const [potassiumText, setPotassiumText] = useState('');
  const [soilPhText, setSoilPhText] = useState('');

  // Method 1: OCR
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrFileName, setOcrFileName] = useState<string | null>(null);
  const [ocrRawText, setOcrRawText] = useState<string | null>(null);
  const [ocrStatusMessage, setOcrStatusMessage] = useState<string | null>(null);

  // Method 3: Previous Data
  const [loadingPrevious, setLoadingPrevious] = useState(false);
  const [previousReport, setPreviousReport] = useState<SoilReportRecord | null>(
    null
  );
  const [previousError, setPreviousError] = useState<string | null>(null);

  // Structured analysis result
  const [analyzing, setAnalyzing] = useState(false);
  const [savingReport, setSavingReport] = useState(false);
  const [analysisResult, setAnalysisResult] =
    useState<SoilAnalysisResponse | null>(null);
  const lastInputRef = useRef<{
    crop: string;
    vals: SoilValues;
    method: InputMethod;
  } | null>(null);

  const runSoilAnalysis = async (
    targetCrop: string,
    vals: SoilValues,
    sourceMethod: InputMethod,
    targetLang: LanguageCode = language
  ) => {
    lastInputRef.current = { crop: targetCrop, vals, method: sourceMethod };
    setAnalyzing(true);
    try {
      const response = await earthwormApi.analyzeSoilReport({
        cropType: targetCrop.trim() || activeField.cropType,
        sourceMethod,
        nitrogenKgHa: vals.nitrogenKgHa,
        phosphorusKgHa: vals.phosphorusKgHa,
        potassiumKgHa: vals.potassiumKgHa,
        soilPh: vals.soilPh,
        language: targetLang,
      });
      setAnalysisResult(response);
    } catch {
      setAnalysisResult(
        analyzeSoilLocally(
          targetCrop.trim() || activeField.cropType,
          vals,
          sourceMethod
        )
      );
    } finally {
      setAnalyzing(false);
    }
  };

  // Re-fetch translated backend soil analysis immediately when UI language changes
  useEffect(() => {
    if (!lastInputRef.current) return;
    const { crop: lastCrop, vals, method: lastMethod } = lastInputRef.current;
    void runSoilAnalysis(lastCrop, vals, lastMethod, language);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  const populateFieldsAndAnalyze = async (
    targetCrop: string,
    vals: SoilValues,
    sourceMethod: InputMethod
  ) => {
    setNitrogenText(vals.nitrogenKgHa !== null ? String(vals.nitrogenKgHa) : '');
    setPhosphorusText(
      vals.phosphorusKgHa !== null ? String(vals.phosphorusKgHa) : ''
    );
    setPotassiumText(
      vals.potassiumKgHa !== null ? String(vals.potassiumKgHa) : ''
    );
    setSoilPhText(vals.soilPh !== null ? String(vals.soilPh) : '');
    await runSoilAnalysis(targetCrop, vals, sourceMethod);
  };

  const handleOcrFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setOcrFileName(file.name);
    setOcrRawText(null);
    setOcrStatusMessage(null);
    setOcrRunning(true);
    setOcrProgress(0);

    try {
      let extractedText = '';
      if (file.type.startsWith('image/')) {
        const worker = await createWorker('eng', 1, {
          logger: (m) => {
            if (m.status === 'recognizing text' && typeof m.progress === 'number') {
              setOcrProgress(Math.round(m.progress * 100));
            }
          },
        });
        try {
          const result = await worker.recognize(file);
          extractedText = result.data.text || '';
        } finally {
          await worker.terminate();
        }
      } else {
        extractedText = await file.text();
      }

      setOcrRawText(extractedText.trim());

      if (!extractedText.trim()) {
        await populateFieldsAndAnalyze(
          crop,
          { nitrogenKgHa: null, phosphorusKgHa: null, potassiumKgHa: null, soilPh: null },
          'ocr'
        );
        setOcrStatusMessage(ft.ocrNoText);
        return;
      }

      let parsed: SoilValues;
      try {
        const apiParsed = await earthwormApi.parseSoilOcrText(extractedText);
        parsed = {
          nitrogenKgHa: apiParsed.nitrogenKgHa,
          phosphorusKgHa: apiParsed.phosphorusKgHa,
          potassiumKgHa: apiParsed.potassiumKgHa,
          soilPh: apiParsed.soilPh,
        };
      } catch {
        parsed = parseSoilTextLocally(extractedText);
      }

      await populateFieldsAndAnalyze(crop, parsed, 'ocr');

      const foundCount = [
        parsed.nitrogenKgHa,
        parsed.phosphorusKgHa,
        parsed.potassiumKgHa,
        parsed.soilPh,
      ].filter((v) => v !== null).length;

      setOcrStatusMessage(
        foundCount === 0
          ? ft.ocrNoNumbers
          : `${ft.ocrExtractedPrefix} ${foundCount}/4 (${file.name}).`
      );
    } catch {
      setOcrStatusMessage(ft.ocrFailed);
    } finally {
      setOcrRunning(false);
    }
  };

  const handleLoadPreviousFromSupabase = async () => {
    setMethod('previous');
    setLoadingPrevious(true);
    setPreviousError(null);
    try {
      const latest = await earthwormApi.getLatestSoilReport(activeField.id);
      setPreviousReport(latest);
      if (!latest) {
        setPreviousError(ft.noPreviousFound);
        setAnalysisResult(null);
        return;
      }
      const nextCrop = latest.cropType || activeField.cropType;
      setCrop(nextCrop);
      await populateFieldsAndAnalyze(
        nextCrop,
        {
          nitrogenKgHa: latest.nitrogenKgHa,
          phosphorusKgHa: latest.phosphorusKgHa,
          potassiumKgHa: latest.potassiumKgHa,
          soilPh: latest.soilPh,
        },
        'previous'
      );
      onNotify(ft.toastLoadedPrevious);
    } catch {
      setPreviousError(ft.previousBackendError);
    } finally {
      setLoadingPrevious(false);
    }
  };

  const handleSaveAndAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    const vals: SoilValues = {
      nitrogenKgHa: parseOptionalNumber(nitrogenText),
      phosphorusKgHa: parseOptionalNumber(phosphorusText),
      potassiumKgHa: parseOptionalNumber(potassiumText),
      soilPh: parseOptionalNumber(soilPhText),
    };

    const hasAny =
      vals.nitrogenKgHa !== null ||
      vals.phosphorusKgHa !== null ||
      vals.potassiumKgHa !== null ||
      vals.soilPh !== null;

    await runSoilAnalysis(crop, vals, method);
    if (!hasAny) {
      onNotify(ft.warningNoValue, 'warning');
      return;
    }

    setSavingReport(true);
    try {
      const saved = await earthwormApi.createSoilReport({
        fieldId: activeField.id,
        farmerName: farmer?.name ?? '',
        cropType: crop.trim() || activeField.cropType,
        sourceMethod: method === 'ocr' ? 'ocr' : 'manual',
        nitrogenKgHa: vals.nitrogenKgHa,
        phosphorusKgHa: vals.phosphorusKgHa,
        potassiumKgHa: vals.potassiumKgHa,
        soilPh: vals.soilPh,
        reportFilename: method === 'ocr' ? ocrFileName : null,
        rawOcrText: method === 'ocr' ? ocrRawText : null,
      });
      setPreviousReport(saved);
      onNotify(ft.toastSaved);
    } catch {
      onNotify(ft.toastLocalGuidance, 'info');
    } finally {
      setSavingReport(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-24 md:pb-6">
      {/* Header */}
      <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-2">
        <span className="inline-block bg-primary text-on-primary text-label-sm font-bold px-2.5 py-0.5 rounded-full">
          2. {tr.nav.fertilizer}
        </span>
        <h1 className="text-headline-lg-mobile md:text-headline-lg font-headline-lg text-on-surface">
          {tr.nav.fertilizer}
        </h1>
        <p className="text-body-md text-on-surface-variant">{ft.subtitle}</p>
      </section>

      {/* Crop Selection + EXACTLY 3 Input Methods */}
      <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-5">
        <div className="max-w-md">
          <label className="block text-label-md font-bold text-on-surface mb-1.5">
            {ft.selectCrop}
          </label>
          <input
            type="text"
            list="fertilizer-crop-list"
            value={crop}
            onChange={(e) => setCrop(e.target.value)}
            className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
            placeholder={ft.cropPlaceholder}
          />
          <datalist id="fertilizer-crop-list">
            {COMMON_CROPS.map((c) => (
              <option key={c} value={c} label={translateCrop(c, language)} />
            ))}
          </datalist>
        </div>

        {/* Exactly Three Input Methods */}
        <div className="space-y-2">
          <div className="text-label-md font-bold text-on-surface">
            {ft.chooseMethod}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setMethod('ocr')}
              className={`touch-target p-4 rounded-xl border text-left transition-all flex items-start gap-3 ${
                method === 'ocr'
                  ? 'bg-primary text-on-primary border-primary shadow-sm'
                  : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary'
              }`}
            >
              <MaterialIcon name="document_scanner" className="text-2xl shrink-0 mt-0.5" />
              <div>
                <div className="text-label-md font-bold">{ft.method1Title}</div>
                <div
                  className={`text-xs mt-0.5 ${
                    method === 'ocr' ? 'text-on-primary-container' : 'text-on-surface-variant'
                  }`}
                >
                  {ft.method1Sub}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMethod('manual')}
              className={`touch-target p-4 rounded-xl border text-left transition-all flex items-start gap-3 ${
                method === 'manual'
                  ? 'bg-primary text-on-primary border-primary shadow-sm'
                  : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary'
              }`}
            >
              <MaterialIcon name="edit_note" className="text-2xl shrink-0 mt-0.5" />
              <div>
                <div className="text-label-md font-bold">{ft.method2Title}</div>
                <div
                  className={`text-xs mt-0.5 ${
                    method === 'manual' ? 'text-on-primary-container' : 'text-on-surface-variant'
                  }`}
                >
                  {ft.method2Sub}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void handleLoadPreviousFromSupabase()}
              className={`touch-target p-4 rounded-xl border text-left transition-all flex items-start gap-3 ${
                method === 'previous'
                  ? 'bg-primary text-on-primary border-primary shadow-sm'
                  : 'bg-surface-container-low text-on-surface border-outline-variant hover:border-primary'
              }`}
            >
              <MaterialIcon name="history" className="text-2xl shrink-0 mt-0.5" />
              <div>
                <div className="text-label-md font-bold">{ft.method3Title}</div>
                <div
                  className={`text-xs mt-0.5 ${
                    method === 'previous' ? 'text-on-primary-container' : 'text-on-surface-variant'
                  }`}
                >
                  {ft.method3Sub}
                </div>
              </div>
            </button>
          </div>
        </div>

        {/* METHOD 1: OCR */}
        {method === 'ocr' && (
          <div className="bg-surface-container-low rounded-2xl p-5 border-2 border-dashed border-primary/40 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-label-md font-bold text-on-surface">
                  {ft.uploadHeading}
                </div>
                <p className="text-body-sm text-on-surface-variant">
                  {ft.uploadDesc}
                </p>
              </div>
              <label className="touch-target cursor-pointer inline-flex items-center justify-center gap-2 bg-primary hover:bg-primary-container text-on-primary px-5 py-3 rounded-xl text-label-md font-bold shadow-sm transition-colors shrink-0">
                <MaterialIcon name="upload_file" className="text-xl" />
                <span>{ocrRunning ? ft.readingCard : ft.uploadBtn}</span>
                <input
                  type="file"
                  accept="image/*,.txt,.csv"
                  disabled={ocrRunning}
                  onChange={(e) => void handleOcrFileUpload(e)}
                  className="sr-only"
                />
              </label>
            </div>

            {ocrRunning && (
              <div className="space-y-1.5">
                <div className="text-body-sm font-semibold text-primary">
                  {ft.ocrProgressPrefix} {ocrFileName}... ({ocrProgress}%)
                </div>
                <div className="w-full bg-surface-container-highest h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-primary h-full transition-all"
                    style={{ width: `${Math.max(10, ocrProgress)}%` }}
                  />
                </div>
              </div>
            )}

            {ocrStatusMessage && (
              <div className="bg-surface-container-lowest border border-outline-variant rounded-xl p-3.5 text-body-sm text-on-surface">
                {ocrStatusMessage}
              </div>
            )}

            {ocrRawText && (
              <details className="text-body-sm">
                <summary className="cursor-pointer font-semibold text-primary">
                  {ft.viewOcrText}
                </summary>
                <pre className="mt-2 p-3 rounded-xl bg-surface-container-lowest border border-outline-variant text-xs whitespace-pre-wrap max-h-40 overflow-y-auto">
                  {ocrRawText}
                </pre>
              </details>
            )}
          </div>
        )}

        {/* METHOD 3: PREVIOUS DATA */}
        {method === 'previous' && (
          <div className="bg-surface-container-low rounded-2xl p-5 border border-outline-variant space-y-2">
            {loadingPrevious ? (
              <div className="text-body-md text-primary font-semibold">
                {ft.loadingPrevious}
              </div>
            ) : previousError ? (
              <div className="text-body-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-xl p-3.5">
                {previousError}
              </div>
            ) : previousReport ? (
              <div className="text-body-sm text-on-surface">
                <strong>{ft.loadedPreviousPrefix}</strong>{' '}
                {new Date(previousReport.createdAt).toLocaleString()} (
                {previousReport.sourceMethod.toUpperCase()} •{' '}
                {translateCrop(previousReport.cropType, language)}).
              </div>
            ) : null}
          </div>
        )}

        {/* Soil Values Form */}
        {(method === 'manual' || method === 'ocr') && (
          <form onSubmit={(e) => void handleSaveAndAnalyze(e)} className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              <div>
                <label className="block text-label-sm font-semibold text-on-surface-variant mb-1">
                  {ft.nitrogenLabel}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  placeholder={ft.notProvided}
                  value={nitrogenText}
                  onChange={(e) => setNitrogenText(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md telemetry-num focus:ring-primary focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-label-sm font-semibold text-on-surface-variant mb-1">
                  {ft.phosphorusLabel}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  placeholder={ft.notProvided}
                  value={phosphorusText}
                  onChange={(e) => setPhosphorusText(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md telemetry-num focus:ring-primary focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-label-sm font-semibold text-on-surface-variant mb-1">
                  {ft.potassiumLabel}
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  placeholder={ft.notProvided}
                  value={potassiumText}
                  onChange={(e) => setPotassiumText(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md telemetry-num focus:ring-primary focus:border-primary"
                />
              </div>
              <div>
                <label className="block text-label-sm font-semibold text-on-surface-variant mb-1">
                  {ft.phLabel}
                </label>
                <input
                  type="number"
                  min="2"
                  max="12"
                  step="0.1"
                  placeholder={ft.notProvided}
                  value={soilPhText}
                  onChange={(e) => setSoilPhText(e.target.value)}
                  className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md telemetry-num focus:ring-primary focus:border-primary"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingReport || analyzing}
                className="touch-target w-full sm:w-auto bg-primary hover:bg-primary-container text-on-primary px-6 py-3 rounded-xl font-bold text-label-md shadow-sm transition-colors disabled:opacity-60"
              >
                {savingReport || analyzing ? ft.analyzingBtn : ft.saveAndAnalyzeBtn}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Structured Recommendation & Alert Feedback */}
      {(analyzing || ocrRunning) && (
        <AnalysisFeedbackCard
          analysisState="pending"
          status="Attention"
          title={ft.analyzingTitle}
          explanation={ft.analyzingDesc}
          recommendation={ft.analyzingWait}
          dataSource={method === 'ocr' ? 'SOIL_HEALTH_CARD_OCR' : 'MANUAL_SOIL_ENTRY'}
          language={language}
        />
      )}

      {analysisResult && !analyzing && !ocrRunning && (
        <div className="space-y-4">
          <AnalysisFeedbackCard
            analysisState={analysisResult.analysisState}
            status={analysisResult.status}
            title={analysisResult.title}
            explanation={analysisResult.explanation}
            recommendation={analysisResult.recommendation}
            alerts={analysisResult.alerts}
            limitations={analysisResult.limitations}
            dataSource={analysisResult.dataSource}
            isDemoData={analysisResult.isDemoData}
            analyzedAt={analysisResult.analyzedAt}
            language={language}
          />

          {/* Detailed Nutrient Breakdown */}
          {analysisResult.nutrients.length > 0 && (
            <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-headline-sm font-headline-sm font-bold text-on-surface">
                  {ft.nutrientBreakdownTitle} (
                  {translateCrop(analysisResult.cropReferenceUsed, language)}{' '}
                  {ft.referenceSuffix})
                </h3>
                {analysisResult.phStatus && (
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-surface-container-high text-on-surface">
                    {analysisResult.phStatus}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {analysisResult.nutrients.map((item) => (
                  <article
                    key={item.symbol}
                    className="bg-surface-container-low rounded-xl p-4 border border-outline-variant flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-label-md font-bold text-primary">
                          {item.label}
                        </h4>
                        <span
                          className={`text-label-sm font-bold px-2.5 py-0.5 rounded-full border ${nutrientBadgeClass(
                            item.level
                          )}`}
                        >
                          {translateNutrientLevel(item.level, language)}
                        </span>
                      </div>
                      <div className="text-lg font-bold text-on-surface telemetry-num">
                        {item.value !== null ? `${item.value} ${item.unit}` : ft.notProvided}
                      </div>
                      <div className="text-xs text-on-surface-variant telemetry-num">
                        {ft.targetRange}: {item.referenceRange}
                      </div>
                    </div>
                    <p className="text-body-sm text-on-surface bg-surface p-3 rounded-lg border border-outline-variant/60">
                      {item.guidance}
                    </p>
                  </article>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
