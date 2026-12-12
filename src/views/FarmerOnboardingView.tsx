import React, { useState } from 'react';
import type {
  FarmerProfile,
  FieldParcel,
  GeoPoint,
  LanguageCode,
} from '../types';
import {
  COMMON_CROPS,
  GROWTH_STAGES,
  LANGUAGE_OPTIONS,
} from '../data/earthwormData';
import { getTranslations, translateCrop, translateStage } from '../i18n';
import {
  computeGeodesicAreaHectares,
  computePolygonCentroid,
  extractGeoPoints,
  formatCoordinates,
  hectaresToAcres,
  parseCoordinatesString,
} from '../utils/geo';
import { LeafletFarmMap } from '../components/map/LeafletFarmMap';
import { MaterialIcon } from '../components/common/MaterialIcon';

export interface FarmFormPayload {
  farmName: string;
  cropType: string;
  cropVariety: string;
  sowingDate: string;
  areaHectares: number;
  growthStage: string;
  basicDetails: string;
  polygonPoints: GeoPoint[];
  latitude: number;
  longitude: number;
  coordinates: string;
}

interface FarmerOnboardingViewProps {
  mode?: 'onboarding' | 'add-farm' | 'edit-farm';
  initialFarmer: FarmerProfile | null;
  initialFarm?: FieldParcel | null;
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  onCompleteRegistration: (
    farmer: Omit<FarmerProfile, 'id' | 'registered'>,
    farm: FarmFormPayload
  ) => Promise<void>;
  onSubmitFarmOnly?: (farm: FarmFormPayload) => Promise<void>;
  onCancel?: () => void;
  onNotify: (text: string, type?: 'success' | 'info' | 'warning') => void;
}

export const FarmerOnboardingView: React.FC<FarmerOnboardingViewProps> = ({
  mode = 'onboarding',
  initialFarmer,
  initialFarm = null,
  language,
  onChangeLanguage,
  onCompleteRegistration,
  onSubmitFarmOnly,
  onCancel,
  onNotify,
}) => {
  const isFarmOnly = mode === 'add-farm' || mode === 'edit-farm';
  const isEditFarm = mode === 'edit-farm' && initialFarm !== null;

  const existingCropInCommon =
    isEditFarm &&
    (COMMON_CROPS as readonly string[]).includes(initialFarm.cropType);

  const initialEditPoints: GeoPoint[] = isEditFarm
    ? (() => {
        const parsed = parseCoordinatesString(initialFarm.coordinates);
        return extractGeoPoints(
          initialFarm.polygonPoints,
          initialFarm.latitude ?? parsed?.lat ?? 12.5244,
          initialFarm.longitude ?? parsed?.lng ?? 76.895
        );
      })()
    : [];

  const [step, setStep] = useState<1 | 2 | 3>(isFarmOnly ? 2 : 1);
  const [submitting, setSubmitting] = useState(false);

  const [farmerName, setFarmerName] = useState(initialFarmer?.name ?? '');
  const [mobileNumber, setMobileNumber] = useState(
    initialFarmer?.mobileNumber ?? ''
  );
  const [preferredLanguage, setPreferredLanguage] = useState<LanguageCode>(
    language
  );
  const [village, setVillage] = useState(initialFarmer?.village ?? '');
  const [district, setDistrict] = useState(initialFarmer?.district ?? '');

  const [farmName, setFarmName] = useState(
    isEditFarm ? initialFarm.estateName : ''
  );
  const [cropType, setCropType] = useState<string>(
    isEditFarm
      ? existingCropInCommon
        ? initialFarm.cropType
        : 'Other'
      : COMMON_CROPS[0]
  );
  const [customCrop, setCustomCrop] = useState(
    isEditFarm && !existingCropInCommon ? initialFarm.cropType : ''
  );
  const [cropVariety, setCropVariety] = useState(
    isEditFarm && initialFarm.cropVariety !== initialFarm.cropType
      ? initialFarm.cropVariety
      : ''
  );
  const [sowingDate, setSowingDate] = useState(() =>
    isEditFarm && /^\d{4}-\d{2}-\d{2}$/.test(initialFarm.sowingDate)
      ? initialFarm.sowingDate
      : new Date().toISOString().slice(0, 10)
  );
  const [growthStage, setGrowthStage] = useState<string>(
    isEditFarm ? initialFarm.growthStage : GROWTH_STAGES[2]
  );
  const [basicDetails, setBasicDetails] = useState(
    isEditFarm ? initialFarm.basicDetails ?? '' : ''
  );

  const [polygonPoints, setPolygonPoints] =
    useState<GeoPoint[]>(initialEditPoints);
  const [landArea, setLandArea] = useState(
    isEditFarm ? String(initialFarm.areaHectares) : ''
  );

  const catalog = getTranslations(preferredLanguage);
  const o = catalog.onboarding;
  const c = catalog.common;

  const handlePointsChange = (nextPoints: GeoPoint[]) => {
    setPolygonPoints(nextPoints);
    if (nextPoints.length >= 3) {
      const calculatedHa = computeGeodesicAreaHectares(nextPoints);
      if (calculatedHa > 0) {
        setLandArea(calculatedHa.toFixed(2));
      }
    }
  };

  const handleStep1Submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !farmerName.trim() ||
      !mobileNumber.trim() ||
      !village.trim() ||
      !district.trim()
    ) {
      onNotify(o.valFarmerDetails, 'warning');
      return;
    }
    onChangeLanguage(preferredLanguage);
    setStep(2);
  };

  const handleStep2Submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (cropType === 'Other' && !customCrop.trim()) {
      onNotify(o.valCropName, 'warning');
      return;
    }
    setStep(3);
  };

  const handleFinalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (polygonPoints.length < 3) {
      onNotify(o.valBoundaryPoints, 'warning');
      return;
    }

    const resolvedCrop =
      cropType === 'Other' ? customCrop.trim() || 'Paddy' : cropType;
    const resolvedVariety = cropVariety.trim() || resolvedCrop;
    const defaultNamePrefix = village.trim() || farmerName.trim() || 'My';
    const resolvedFarmName =
      farmName.trim() || `${defaultNamePrefix} ${resolvedCrop} Farm`;
    const measuredHa = computeGeodesicAreaHectares(polygonPoints);
    const parsedArea = Number.parseFloat(landArea) || measuredHa || 1.0;
    const centroid = computePolygonCentroid(polygonPoints) ?? {
      lat: 12.5244,
      lng: 76.895,
    };

    const farmPayload: FarmFormPayload = {
      farmName: resolvedFarmName,
      cropType: resolvedCrop,
      cropVariety: resolvedVariety,
      sowingDate: sowingDate || new Date().toISOString().slice(0, 10),
      areaHectares: Number(parsedArea.toFixed(2)),
      growthStage,
      basicDetails: basicDetails.trim(),
      polygonPoints,
      latitude: centroid.lat,
      longitude: centroid.lng,
      coordinates: formatCoordinates(centroid.lat, centroid.lng),
    };

    setSubmitting(true);
    try {
      if (isFarmOnly && onSubmitFarmOnly) {
        await onSubmitFarmOnly(farmPayload);
      } else {
        await onCompleteRegistration(
          {
            name: farmerName.trim(),
            mobileNumber: mobileNumber.trim(),
            preferredLanguage,
            village: village.trim(),
            district: district.trim(),
          },
          farmPayload
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const defaultSearchQuery = [village.trim(), district.trim()]
    .filter(Boolean)
    .join(', ');

  const steps = isFarmOnly
    ? [
        { num: 2 as const, displayNum: 1, label: o.step2Label },
        { num: 3 as const, displayNum: 2, label: o.step3Label },
      ]
    : [
        { num: 1 as const, displayNum: 1, label: o.step1Label },
        { num: 2 as const, displayNum: 2, label: o.step2Label },
        { num: 3 as const, displayNum: 3, label: o.step3Label },
      ];

  return (
    <div className="min-h-full bg-surface flex flex-col">
      <header className="bg-surface-container-lowest border-b border-outline-variant px-4 sm:px-6 py-3.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <MaterialIcon name="eco" filled className="text-primary text-3xl" />
            <div>
              <div className="text-headline-sm font-extrabold text-primary tracking-tight leading-tight">
                EARTHWORM 2.0
              </div>
              <div className="text-label-sm text-on-surface-variant">
                {c.appSubtitle}
              </div>
            </div>
          </div>

          <select
            aria-label={o.preferredLanguage}
            value={preferredLanguage}
            onChange={(e) => {
              const lang = e.target.value as LanguageCode;
              setPreferredLanguage(lang);
              onChangeLanguage(lang);
            }}
            className="bg-surface-container-low border border-outline-variant text-on-surface text-label-md rounded-lg px-2.5 py-1.5 focus:ring-primary focus:border-primary"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </header>

      <main className="flex-1 px-4 sm:px-6 py-6 sm:py-8">
        <div className="max-w-5xl mx-auto space-y-6">
          {/* 3-Step Progress Indicator */}
          <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
            {steps.map((s, idx) => {
              const active = step === s.num;
              const completed = step > s.num;
              return (
                <React.Fragment key={s.num}>
                  <button
                    type="button"
                    disabled={s.num > step}
                    onClick={() => {
                      if (s.num < step) setStep(s.num);
                    }}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-full text-label-md font-bold transition-colors ${
                      active
                        ? 'bg-primary text-on-primary shadow-sm'
                        : completed
                          ? 'bg-secondary-container text-on-secondary-container'
                          : 'bg-surface-container-high text-on-surface-variant opacity-80'
                    }`}
                  >
                    <span className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center text-xs">
                      {completed ? '✓' : s.displayNum}
                    </span>
                    <span>{s.label}</span>
                  </button>
                  {idx < steps.length - 1 && (
                    <div className="hidden sm:block w-8 h-0.5 bg-outline-variant" />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {/* STEP 1: FARMER REGISTRATION */}
          {step === 1 && (
            <section className="max-w-2xl mx-auto bg-surface-container-lowest rounded-2xl p-6 sm:p-8 shadow-organic-sm border border-outline-variant space-y-5">
              <div>
                <h1 className="text-headline-lg-mobile sm:text-headline-lg font-headline-lg text-on-surface">
                  {o.step1Heading}
                </h1>
                <p className="text-body-md text-on-surface-variant mt-1">
                  {o.step1Subtitle}
                </p>
              </div>

              <form onSubmit={handleStep1Submit} className="space-y-4">
                <div>
                  <label className="block text-label-md font-semibold text-on-surface mb-1">
                    {o.farmerName} *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={o.farmerNamePlaceholder}
                    value={farmerName}
                    onChange={(e) => setFarmerName(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-label-md font-semibold text-on-surface mb-1">
                      {o.mobileNumber} *
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder={o.mobilePlaceholder}
                      value={mobileNumber}
                      onChange={(e) => setMobileNumber(e.target.value)}
                      className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md telemetry-num focus:ring-primary focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-label-md font-semibold text-on-surface mb-1">
                      {o.preferredLanguage} *
                    </label>
                    <select
                      value={preferredLanguage}
                      onChange={(e) => {
                        const lang = e.target.value as LanguageCode;
                        setPreferredLanguage(lang);
                        onChangeLanguage(lang);
                      }}
                      className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
                    >
                      {LANGUAGE_OPTIONS.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-label-md font-semibold text-on-surface mb-1">
                      {o.village} *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={o.villagePlaceholder}
                      value={village}
                      onChange={(e) => setVillage(e.target.value)}
                      className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-label-md font-semibold text-on-surface mb-1">
                      {o.district} *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={o.districtPlaceholder}
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
                    />
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    className="touch-target w-full sm:w-auto bg-primary hover:bg-primary-container text-on-primary font-bold px-7 py-3.5 rounded-xl text-base flex items-center justify-center gap-2 shadow-sm transition-all"
                  >
                    <span>{o.continueToFarm}</span>
                    <MaterialIcon name="arrow_forward" className="text-xl" />
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* STEP 2: FARM DETAILS */}
          {step === 2 && (
            <section className="max-w-2xl mx-auto bg-surface-container-lowest rounded-2xl p-6 sm:p-8 shadow-organic-sm border border-outline-variant space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h1 className="text-headline-lg-mobile sm:text-headline-lg font-headline-lg text-on-surface">
                    {isEditFarm
                      ? 'Edit Farm Details'
                      : mode === 'add-farm'
                        ? 'Register New Farm'
                        : o.step2Heading}
                  </h1>
                  <p className="text-body-md text-on-surface-variant mt-1">
                    {o.step2Subtitle}
                  </p>
                </div>
                {isFarmOnly && onCancel ? (
                  <button
                    type="button"
                    onClick={onCancel}
                    className="touch-target px-3.5 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-label-md font-semibold text-primary hover:bg-surface-container-high flex items-center gap-1"
                  >
                    <MaterialIcon name="close" className="text-base" />
                    <span>{c.close}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="touch-target px-3.5 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-label-md font-semibold text-primary hover:bg-surface-container-high flex items-center gap-1"
                  >
                    <MaterialIcon name="arrow_back" className="text-base" />
                    <span>{c.back}</span>
                  </button>
                )}
              </div>

              <form onSubmit={handleStep2Submit} className="space-y-4">
                <div>
                  <label className="block text-label-md font-semibold text-on-surface mb-1">
                    {o.farmName}{' '}
                    <span className="text-on-surface-variant font-normal text-label-sm">
                      (optional)
                    </span>
                  </label>
                  <input
                    type="text"
                    placeholder={o.farmNamePlaceholder}
                    value={farmName}
                    onChange={(e) => setFarmName(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-label-md font-semibold text-on-surface mb-1">
                      {o.cropName} *
                    </label>
                    <select
                      value={cropType}
                      onChange={(e) => setCropType(e.target.value)}
                      className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
                    >
                      {COMMON_CROPS.map((crop) => (
                        <option key={crop} value={crop}>
                          {translateCrop(crop, preferredLanguage)}
                        </option>
                      ))}
                      <option value="Other">{c.otherOption}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-label-md font-semibold text-on-surface mb-1">
                      Crop Variety{' '}
                      <span className="text-on-surface-variant font-normal text-label-sm">
                        (optional)
                      </span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g., BPT-5204, Co-86032, Hybrid"
                      value={cropVariety}
                      onChange={(e) => setCropVariety(e.target.value)}
                      className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-label-md font-semibold text-on-surface mb-1">
                      {o.sowingDate} *
                    </label>
                    <input
                      type="date"
                      required
                      value={sowingDate}
                      onChange={(e) => setSowingDate(e.target.value)}
                      className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md telemetry-num focus:ring-primary focus:border-primary"
                    />
                  </div>

                  <div>
                    <label className="block text-label-md font-semibold text-on-surface mb-1">
                      {o.currentGrowthStage}
                    </label>
                    <select
                      value={growthStage}
                      onChange={(e) => setGrowthStage(e.target.value)}
                      className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
                    >
                      {GROWTH_STAGES.map((stage) => (
                        <option key={stage} value={stage}>
                          {translateStage(stage, preferredLanguage)}
                        </option>
                      ))}
                      {!(GROWTH_STAGES as readonly string[]).includes(
                        growthStage
                      ) && (
                        <option value={growthStage}>
                          {translateStage(growthStage, preferredLanguage)}
                        </option>
                      )}
                    </select>
                  </div>
                </div>

                {cropType === 'Other' && (
                  <div>
                    <label className="block text-label-md font-semibold text-on-surface mb-1">
                      {o.enterCropName} *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder={o.enterCropPlaceholder}
                      value={customCrop}
                      onChange={(e) => setCustomCrop(e.target.value)}
                      className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-label-md font-semibold text-on-surface mb-1">
                    {o.basicFarmDetails}
                  </label>
                  <input
                    type="text"
                    placeholder={o.basicDetailsPlaceholder}
                    value={basicDetails}
                    onChange={(e) => setBasicDetails(e.target.value)}
                    className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
                  />
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    className="touch-target w-full sm:w-auto bg-primary hover:bg-primary-container text-on-primary font-bold px-7 py-3.5 rounded-xl text-base flex items-center justify-center gap-2 shadow-sm transition-all"
                  >
                    <span>{o.continueToMap}</span>
                    <MaterialIcon name="arrow_forward" className="text-xl" />
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* STEP 3: REAL MAP BOUNDARY MARKING */}
          {step === 3 && (
            <form onSubmit={handleFinalSubmit} className="space-y-5">
              <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h1 className="text-headline-lg-mobile sm:text-headline-lg font-headline-lg text-on-surface">
                      {o.step3Heading}
                    </h1>
                    <p className="text-body-md text-on-surface-variant mt-0.5">
                      {o.step3Subtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="touch-target self-start sm:self-auto px-3.5 py-2 rounded-lg bg-surface-container-low border border-outline-variant text-label-md font-semibold text-primary hover:bg-surface-container-high flex items-center gap-1"
                  >
                    <MaterialIcon name="arrow_back" className="text-base" />
                    <span>{c.back}</span>
                  </button>
                </div>

                <LeafletFarmMap
                  points={polygonPoints}
                  onChangePoints={handlePointsChange}
                  editable
                  heightClassName="h-[360px] sm:h-[440px]"
                  initialSearchQuery={defaultSearchQuery}
                  language={preferredLanguage}
                  onLocationMessage={onNotify}
                />

                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-3 border-t border-outline-variant">
                  <div className="w-full sm:w-64">
                    <label className="block text-label-sm font-semibold text-on-surface mb-1">
                      {o.landAreaLabel} *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.05"
                      required
                      placeholder={o.landAreaPlaceholder}
                      value={landArea}
                      onChange={(e) => setLandArea(e.target.value)}
                      className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-2.5 text-body-md telemetry-num focus:ring-primary focus:border-primary"
                    />
                    {Number.parseFloat(landArea) > 0 && (
                      <span className="text-label-sm text-on-surface-variant telemetry-num">
                        ≈ {hectaresToAcres(Number.parseFloat(landArea))} {o.acresApprox}
                      </span>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="touch-target w-full sm:w-auto bg-primary hover:bg-primary-container text-on-primary font-bold px-7 py-3.5 rounded-xl text-base flex items-center justify-center gap-2 shadow-sm transition-all disabled:opacity-60"
                  >
                    <MaterialIcon name="check_circle" className="text-xl" />
                    <span>
                      {submitting
                        ? c.saving
                        : isEditFarm
                          ? 'Save Farm Changes'
                          : mode === 'add-farm'
                            ? 'Save New Farm'
                            : o.saveAndOpenDashboard}
                    </span>
                  </button>
                </div>
              </section>
            </form>
          )}
        </div>
      </main>
    </div>
  );
};
