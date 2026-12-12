import React from 'react';
import type {
  AppTab,
  FarmerProfile,
  FieldParcel,
  LanguageCode,
} from '../types';
import { getTranslations, translateCrop, translateStage } from '../i18n';
import { hectaresToAcres } from '../utils/geo';
import { MaterialIcon } from '../components/common/MaterialIcon';

interface DashboardViewProps {
  farmer: FarmerProfile | null;
  fields: FieldParcel[];
  activeField: FieldParcel | null;
  language: LanguageCode;
  isLoadingFarms?: boolean;
  onSelectField: (fieldId: string) => void;
  onAddFarm: () => void;
  onEditFarm: (field: FieldParcel) => void;
  onNavigate: (tab: AppTab) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  farmer,
  fields,
  activeField,
  language,
  isLoadingFarms = false,
  onSelectField,
  onAddFarm,
  onEditFarm,
  onNavigate,
}) => {
  const catalog = getTranslations(language);
  const c = catalog.common;
  const n = catalog.nav;
  const d = catalog.dashboard;

  const features: {
    tab: AppTab;
    num: string;
    title: string;
    description: string;
    icon: string;
  }[] = [
    {
      tab: 'Irrigation Management',
      num: '1',
      title: n.irrigation,
      description: d.irrigationDesc,
      icon: 'water_drop',
    },
    {
      tab: 'Fertilizer Management',
      num: '2',
      title: n.fertilizer,
      description: d.fertilizerDesc,
      icon: 'science',
    },
    {
      tab: 'Crop Protection',
      num: '3',
      title: n.protection,
      description: d.protectionDesc,
      icon: 'photo_camera',
    },
    {
      tab: 'Residue Management',
      num: '4',
      title: n.residue,
      description: d.residueDesc,
      icon: 'recycling',
    },
  ];

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-24 md:pb-6">
      {/* 1. Farmer & Registered Farm Summary */}
      <section className="bg-primary-container text-on-primary rounded-2xl p-5 sm:p-6 shadow-organic-sm space-y-4">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="space-y-1">
            {farmer && (
              <div className="text-label-sm text-on-primary-container">
                {farmer.village}, {farmer.district} •{' '}
                <span className="telemetry-num">{farmer.mobileNumber}</span>
              </div>
            )}
            <h1 className="text-headline-lg-mobile md:text-headline-lg font-headline-lg text-white">
              {farmer ? `${c.welcomePrefix}, ${farmer.name}` : 'EARTHWORM 2.0'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {fields.length > 1 && activeField && (
              <select
                aria-label={d.farmName}
                value={activeField.id}
                onChange={(e) => onSelectField(e.target.value)}
                className="bg-white/10 border border-white/25 text-white text-label-md rounded-xl px-3 py-2 focus:ring-secondary-container focus:border-secondary-container"
              >
                {fields.map((f) => (
                  <option key={f.id} value={f.id} className="text-on-surface">
                    {f.estateName} ({translateCrop(f.cropType, language)})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={onAddFarm}
              className="touch-target inline-flex items-center gap-1.5 bg-white text-primary hover:bg-secondary-container hover:text-on-secondary-container font-bold text-label-md px-3.5 py-2 rounded-xl shadow-sm transition-colors"
            >
              <MaterialIcon name="add_location_alt" className="text-lg" />
              <span>Add Farm</span>
            </button>

            {activeField && (
              <button
                type="button"
                onClick={() => onEditFarm(activeField)}
                className="touch-target inline-flex items-center gap-1.5 bg-white/15 hover:bg-white/25 text-white border border-white/25 font-semibold text-label-md px-3.5 py-2 rounded-xl transition-colors"
              >
                <MaterialIcon name="edit" className="text-lg" />
                <span>Edit Farm</span>
              </button>
            )}
          </div>
        </div>

        {isLoadingFarms ? (
          <div className="bg-white/10 rounded-xl p-4 text-body-sm text-on-primary-container">
            {c.loading}
          </div>
        ) : activeField ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white/10 rounded-xl p-4 text-body-sm">
              <div>
                <span className="text-on-primary-container text-label-sm block">
                  {d.farmName}
                </span>
                <strong className="text-white font-semibold">
                  {activeField.estateName}
                </strong>
              </div>
              <div>
                <span className="text-on-primary-container text-label-sm block">
                  {d.cropAndStage}
                </span>
                <strong className="text-white font-semibold">
                  {translateCrop(activeField.cropType, language)}
                  {activeField.cropVariety &&
                  activeField.cropVariety !== activeField.cropType
                    ? ` (${activeField.cropVariety})`
                    : ''}{' '}
                  • {translateStage(activeField.growthStage, language)}
                </strong>
              </div>
              <div>
                <span className="text-on-primary-container text-label-sm block">
                  {d.sowingDate}
                </span>
                <strong className="text-white font-semibold telemetry-num">
                  {activeField.sowingDate}
                </strong>
              </div>
              <div>
                <span className="text-on-primary-container text-label-sm block">
                  {d.landArea}
                </span>
                <strong className="text-white font-semibold telemetry-num">
                  {activeField.areaHectares.toFixed(2)} {d.hectaresShort} (
                  {hectaresToAcres(activeField.areaHectares)} {d.acresShort})
                </strong>
              </div>
            </div>

            {fields.length > 1 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {fields.map((farm) => {
                  const isSelected = farm.id === activeField.id;
                  return (
                    <button
                      key={farm.id}
                      type="button"
                      onClick={() => onSelectField(farm.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        isSelected
                          ? 'bg-secondary-container text-on-secondary-container'
                          : 'bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      {farm.estateName} • {farm.areaHectares.toFixed(1)}{' '}
                      {d.hectaresShort}
                    </button>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <div className="bg-white/10 border border-white/25 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-base font-bold text-white">
                No farms registered yet
              </div>
              <p className="text-body-sm text-on-primary-container">
                Register your first farm with its real map boundary and crop
                details to view weather, satellite indicators, and advisories.
              </p>
            </div>
            <button
              type="button"
              onClick={onAddFarm}
              className="touch-target shrink-0 inline-flex items-center justify-center gap-2 bg-white text-primary hover:bg-secondary-container hover:text-on-secondary-container font-bold px-5 py-3 rounded-xl shadow-sm transition-colors"
            >
              <MaterialIcon name="add_location_alt" className="text-xl" />
              <span>Register Your First Farm</span>
            </button>
          </div>
        )}
      </section>

      {/* 2. Four Agricultural Sustainability Feature Cards */}
      <section className="space-y-3">
        <h2 className="text-headline-md font-headline-md text-on-surface">
          {n.fourFeaturesHeading}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
          {features.map((item) => (
            <button
              key={item.tab}
              type="button"
              onClick={() => onNavigate(item.tab)}
              className="text-left p-6 rounded-2xl bg-surface-container-lowest border border-outline-variant hover:border-primary hover:bg-surface-container-low shadow-organic-sm transition-all flex flex-col justify-between gap-5"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="w-12 h-12 rounded-2xl bg-primary text-on-primary flex items-center justify-center shadow-sm">
                    <MaterialIcon name={item.icon} className="text-2xl" />
                  </div>
                  <span className="text-label-sm font-bold text-primary bg-secondary-container/70 px-3 py-1 rounded-full">
                    {item.num} / 4
                  </span>
                </div>
                <div className="text-headline-sm font-headline-sm font-bold text-on-surface">
                  {item.title}
                </div>
                <p className="text-body-md text-on-surface-variant">
                  {item.description}
                </p>
              </div>

              <div className="inline-flex items-center gap-1.5 text-label-md font-bold text-primary">
                <span>{c.open}</span>
                <MaterialIcon name="arrow_forward" className="text-lg" />
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
