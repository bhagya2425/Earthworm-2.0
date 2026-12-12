import { useEffect, useRef, useState } from 'react';
import type {
  AppTab,
  FarmerProfile,
  FieldParcel,
  IrrigationAdvisory,
  LanguageCode,
  NotificationItem,
  ToastMessage,
} from './types';
import { earthwormApi, type HealthResponse } from './services/api';
import {
  getTranslations,
  isSupportedLanguage,
  loadSavedLanguage,
  saveLanguage,
} from './i18n';
import { formatApiErrorMessage, isNotFoundError } from './utils/irrigationStatus';
import { TopAppBar } from './components/layout/TopAppBar';
import { Sidebar } from './components/layout/Sidebar';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { Toast } from './components/common/Toast';
import { MaterialIcon } from './components/common/MaterialIcon';
import {
  FarmerOnboardingView,
  type FarmFormPayload,
} from './views/FarmerOnboardingView';
import { DashboardView } from './views/DashboardView';
import { SatelliteIrrigationView } from './views/SatelliteIrrigationView';
import { FertilizerManagementView } from './views/FertilizerManagementView';
import { CropProtectionView } from './views/CropProtectionView';
import { CropResidueView } from './views/CropResidueView';

const LOCAL_FARMER_KEY = 'earthworm_farmer_profile_v2';

function loadCachedFarmer(): FarmerProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_FARMER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as FarmerProfile;
  } catch {
    return null;
  }
}

export function App() {
  const [farmer, setFarmer] = useState<FarmerProfile | null>(() =>
    loadCachedFarmer()
  );
  const [onboardingComplete, setOnboardingComplete] = useState<boolean>(
    () => loadCachedFarmer() !== null
  );
  const [activeTab, setActiveTab] = useState<AppTab>('Dashboard');
  const [language, setLanguage] = useState<LanguageCode>(() =>
    loadSavedLanguage(undefined, loadCachedFarmer()?.preferredLanguage)
  );
  const [fields, setFields] = useState<FieldParcel[]>([]);
  const [activeFieldId, setActiveFieldId] = useState<string>('');
  const [isLoadingFarms, setIsLoadingFarms] = useState<boolean>(true);
  const [farmEditorState, setFarmEditorState] = useState<
    | null
    | { mode: 'add-farm' }
    | { mode: 'edit-farm'; farm: FieldParcel }
  >(null);
  const [advisoriesByField, setAdvisoriesByField] = useState<
    Record<string, IrrigationAdvisory>
  >({});
  const [irrigationNotifications, setIrrigationNotifications] = useState<
    NotificationItem[]
  >([]);
  const [backendHealth, setBackendHealth] = useState<HealthResponse | null>(
    null
  );

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [isSyncingIrrigation, setIsSyncingIrrigation] = useState(false);
  const [isRefreshingBands, setIsRefreshingBands] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [irrigationSyncNonce, setIrrigationSyncNonce] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const mainRef = useRef<HTMLElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  const activeField: FieldParcel | null =
    fields.find((f) => f.id === activeFieldId) ?? fields[0] ?? null;
  const activeAdvisory = activeField
    ? (advisoriesByField[activeField.id] ?? null)
    : null;

  const showToast = (
    text: string,
    type: 'success' | 'info' | 'warning' = 'success'
  ) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), text, type });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3800);
  };

  // Hydrate registered farmer & farms strictly from FastAPI/Supabase backend (never demo defaults)
  useEffect(() => {
    let cancelled = false;

    async function hydrateFromBackend() {
      setIsLoadingFarms(true);
      try {
        const [health, remoteFarmer, remoteFields] = await Promise.all([
          earthwormApi.getHealth().catch(() => null),
          earthwormApi.getFarmer(),
          earthwormApi.listFields(),
        ]);

        if (cancelled) return;

        if (health) {
          setBackendHealth(health);
        }

        if (remoteFarmer && remoteFarmer.name) {
          setFarmer(remoteFarmer);
          setOnboardingComplete(true);
          try {
            window.localStorage.setItem(
              LOCAL_FARMER_KEY,
              JSON.stringify(remoteFarmer)
            );
          } catch {
            // ignore storage errors
          }
          if (isSupportedLanguage(remoteFarmer.preferredLanguage)) {
            setLanguage((current) =>
              loadSavedLanguage(
                undefined,
                remoteFarmer.preferredLanguage || current
              )
            );
          }
        } else {
          // Backend confirmed no registered farmer exists yet — prompt first-time onboarding
          setFarmer(null);
          setOnboardingComplete(false);
          try {
            window.localStorage.removeItem(LOCAL_FARMER_KEY);
          } catch {
            // ignore storage errors
          }
        }

        setFields(remoteFields);
        setActiveFieldId((current) =>
          remoteFields.some((f) => f.id === current)
            ? current
            : (remoteFields[0]?.id ?? '')
        );
      } catch {
        // Backend offline: never fabricate demo farms; keep fields empty
      } finally {
        if (!cancelled) {
          setIsLoadingFarms(false);
        }
      }
    }

    void hydrateFromBackend();
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync live weather, irrigation advisory & alert notifications whenever active field or language changes
  useEffect(() => {
    if (!onboardingComplete || !activeFieldId) return;
    let cancelled = false;

    async function syncActiveFieldTelemetry() {
      setIsSyncingIrrigation(true);
      setRefreshError(null);
      try {
        const [health, advisory, weather] = await Promise.all([
          earthwormApi.getHealth().catch(() => null),
          earthwormApi.getIrrigationAdvisory(activeFieldId, language),
          earthwormApi.getWeather(activeFieldId),
        ]);
        if (cancelled) return;
        if (health) {
          setBackendHealth(health);
        }
        setAdvisoriesByField((prev) => ({
          ...prev,
          [activeFieldId]: advisory,
        }));
        setFields((prev) =>
          prev.map((f) => (f.id === activeFieldId ? { ...f, weather } : f))
        );

        // Fetch irrigation notifications only AFTER advisory generation has persisted
        const notifs = await earthwormApi
          .listNotifications({ fieldId: activeFieldId, category: 'irrigation' })
          .catch(() => []);
        if (cancelled) return;
        setIrrigationNotifications(notifs);
      } catch (err) {
        if (cancelled) return;
        if (isNotFoundError(err)) {
          try {
            const remoteFields = await earthwormApi.listFields();
            if (!cancelled) {
              setFields(remoteFields);
              const fallbackId = remoteFields[0]?.id ?? '';
              if (fallbackId !== activeFieldId) {
                setActiveFieldId(fallbackId);
                return;
              }
            }
          } catch {
            // fall through to display error
          }
        }
        setRefreshError(formatApiErrorMessage(err));
      } finally {
        if (!cancelled) {
          setIsSyncingIrrigation(false);
        }
      }
    }

    void syncActiveFieldTelemetry();
    return () => {
      cancelled = true;
    };
  }, [activeFieldId, onboardingComplete, irrigationSyncNonce, language]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleChangeLanguage = (
    nextLang: LanguageCode,
    showConfirmation = true
  ) => {
    setLanguage(nextLang);
    saveLanguage(nextLang);

    if (farmer) {
      const updatedFarmer: FarmerProfile = {
        ...farmer,
        preferredLanguage: nextLang,
      };
      setFarmer(updatedFarmer);
      try {
        window.localStorage.setItem(
          LOCAL_FARMER_KEY,
          JSON.stringify(updatedFarmer)
        );
      } catch {
        // ignore storage errors
      }
      void earthwormApi
        .saveFarmer({
          name: updatedFarmer.name,
          mobileNumber: updatedFarmer.mobileNumber,
          preferredLanguage: nextLang,
          village: updatedFarmer.village,
          district: updatedFarmer.district,
        })
        .catch(() => {
          // Retain local persistence if backend is offline
        });
    }

    if (showConfirmation) {
      showToast(getTranslations(nextLang).common.languageUpdated, 'info');
    }
  };

  const handleSelectTab = (tab: AppTab) => {
    setActiveTab(tab);
    if (
      tab === 'Irrigation Management' &&
      activeField &&
      !advisoriesByField[activeField.id] &&
      !isSyncingIrrigation
    ) {
      setIrrigationSyncNonce((n) => n + 1);
    }
    if (mainRef.current) {
      mainRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleSaveFarmer = async (
    payload: Omit<FarmerProfile, 'id' | 'registered'>
  ) => {
    const saved = await earthwormApi.saveFarmer(payload);
    setFarmer(saved);
    setLanguage(saved.preferredLanguage);
    saveLanguage(saved.preferredLanguage);
    try {
      window.localStorage.setItem(LOCAL_FARMER_KEY, JSON.stringify(saved));
    } catch {
      // ignore storage errors
    }
  };

  const handleCreateFarmRecord = async (
    farm: FarmFormPayload
  ): Promise<FieldParcel> => {
    const newId = `farm-${Date.now()}`;
    const saved = await earthwormApi.createField({
      id: newId,
      estateName: farm.farmName,
      sectorName: 'Main Field',
      areaHectares: farm.areaHectares,
      cropType: farm.cropType,
      cropVariety: farm.cropVariety || farm.cropType,
      coordinates: farm.coordinates,
      latitude: farm.latitude,
      longitude: farm.longitude,
      sowingDate: farm.sowingDate,
      growthStage: farm.growthStage,
      basicDetails: farm.basicDetails,
      polygonPoints: farm.polygonPoints,
    });
    setFields((prev) => [saved, ...prev.filter((f) => f.id !== saved.id)]);
    setActiveFieldId(saved.id);
    showToast(`Registered "${saved.estateName}" in Supabase successfully.`);
    return saved;
  };

  const handleCompleteOnboarding = async (
    farmerPayload: Omit<FarmerProfile, 'id' | 'registered'>,
    farmPayload: FarmFormPayload
  ) => {
    try {
      await handleSaveFarmer(farmerPayload);
      await handleCreateFarmRecord(farmPayload);
      setOnboardingComplete(true);
      setActiveTab('Dashboard');
    } catch (err) {
      showToast(
        `Could not save registration to backend: ${formatApiErrorMessage(err)}`,
        'warning'
      );
    }
  };

  const handleAddFarmSubmit = async (farmPayload: FarmFormPayload) => {
    try {
      await handleCreateFarmRecord(farmPayload);
      setFarmEditorState(null);
      setActiveTab('Dashboard');
    } catch (err) {
      showToast(
        `Could not save new farm to backend: ${formatApiErrorMessage(err)}`,
        'warning'
      );
    }
  };

  const handleEditFarmSubmit = async (
    existing: FieldParcel,
    farmPayload: FarmFormPayload
  ) => {
    await handleUpdateField({
      ...existing,
      estateName: farmPayload.farmName,
      areaHectares: farmPayload.areaHectares,
      cropType: farmPayload.cropType,
      cropVariety: farmPayload.cropVariety || farmPayload.cropType,
      sowingDate: farmPayload.sowingDate,
      growthStage: farmPayload.growthStage,
      basicDetails: farmPayload.basicDetails,
      latitude: farmPayload.latitude,
      longitude: farmPayload.longitude,
      coordinates: farmPayload.coordinates,
      polygonPoints: farmPayload.polygonPoints,
      nodesCount: farmPayload.polygonPoints.length,
    });
    setFarmEditorState(null);
  };

  const handleUpdateField = async (updated: FieldParcel) => {
    try {
      const saved = await earthwormApi.updateField(updated.id, {
        estateName: updated.estateName,
        sectorName: updated.sectorName,
        areaHectares: updated.areaHectares,
        cropType: updated.cropType,
        cropVariety: updated.cropVariety,
        coordinates: updated.coordinates,
        latitude: updated.latitude,
        longitude: updated.longitude,
        sowingDate: updated.sowingDate,
        growthStage: updated.growthStage,
        basicDetails: updated.basicDetails,
        polygonPoints: updated.polygonPoints,
      });
      setFields((prev) => prev.map((f) => (f.id === saved.id ? saved : f)));
      const refreshedAdvisory = await earthwormApi
        .getIrrigationAdvisory(saved.id, language)
        .catch(() => null);
      if (refreshedAdvisory) {
        setAdvisoriesByField((prev) => ({
          ...prev,
          [saved.id]: refreshedAdvisory,
        }));
      }
      const updatedNotifs = await earthwormApi
        .listNotifications({ fieldId: saved.id, category: 'irrigation' })
        .catch(() => null);
      if (updatedNotifs) {
        setIrrigationNotifications(updatedNotifs);
      }
      showToast('Farm boundary and crop details saved.');
    } catch {
      setFields((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
      showToast('Farm details saved locally (backend offline).', 'info');
    }
  };

  const handleRefreshIrrigationAnalysis = async (smsConsent = false) => {
    if (!activeField) return;
    setIsRefreshingBands(true);
    setRefreshError(null);
    try {
      const refreshed = await earthwormApi.refreshIrrigationAnalysis(
        activeField.id,
        smsConsent,
        language
      );
      const sat = refreshed.satellite;
      setFields((prev) =>
        prev.map((f) =>
          f.id === activeField.id
            ? {
                ...f,
                sentinelPassDate: sat.sentinelPassDate,
                cloudCover: sat.cloudCover,
                ndvi: sat.ndvi,
                ndmi: sat.ndmi,
                cir: sat.cir,
                weather: refreshed.weather,
                satelliteIsDemoData: sat.isDemoData,
                satelliteDataSource: sat.dataSource,
                satelliteDataLabel: sat.dataLabel,
              }
            : f
        )
      );
      setAdvisoriesByField((prev) => ({
        ...prev,
        [activeField.id]: refreshed.advisory,
      }));
      const notifs = await earthwormApi
        .listNotifications({ fieldId: activeField.id, category: 'irrigation' })
        .catch(() => irrigationNotifications);
      setIrrigationNotifications(notifs);

      showToast(
        refreshed.duplicatePrevented
          ? 'Analysis refreshed — conditions unchanged since last alert.'
          : sat.isDemoData
            ? 'Irrigation analysis refreshed (Satellite: DEMONSTRATION DATA, Weather: live).'
            : 'Irrigation analysis refreshed with latest Sentinel-2 & weather data.',
        sat.isDemoData ? 'info' : 'success'
      );
    } catch {
      setRefreshError(
        'Could not reach the updated FastAPI /irrigation/refresh endpoint. Restart port 8000 backend if it is running an older version.'
      );
      showToast(
        'Refresh failed — backend /irrigation/refresh unavailable. Stale data was not marked fresh.',
        'warning'
      );
    } finally {
      setIsRefreshingBands(false);
    }
  };

  const handleMarkNotificationRead = async (notificationId: string) => {
    try {
      const updated = await earthwormApi.markNotificationRead(notificationId);
      setIrrigationNotifications((prev) =>
        prev.map((n) => (n.id === notificationId ? updated : n))
      );
      showToast('Alert marked as read.');
    } catch {
      showToast('Could not update alert read status right now.', 'warning');
    }
  };

  if (!onboardingComplete) {
    return (
      <>
        <FarmerOnboardingView
          initialFarmer={farmer}
          language={language}
          onChangeLanguage={(lang) => handleChangeLanguage(lang, false)}
          onCompleteRegistration={handleCompleteOnboarding}
          onNotify={showToast}
        />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  if (farmEditorState !== null) {
    return (
      <>
        <FarmerOnboardingView
          mode={farmEditorState.mode}
          initialFarmer={farmer}
          initialFarm={
            farmEditorState.mode === 'edit-farm' ? farmEditorState.farm : null
          }
          language={language}
          onChangeLanguage={(lang) => handleChangeLanguage(lang, false)}
          onCompleteRegistration={handleCompleteOnboarding}
          onSubmitFarmOnly={(farmPayload) =>
            farmEditorState.mode === 'edit-farm'
              ? handleEditFarmSubmit(farmEditorState.farm, farmPayload)
              : handleAddFarmSubmit(farmPayload)
          }
          onCancel={() => setFarmEditorState(null)}
          onNotify={showToast}
        />
        <Toast toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  const renderNoFarmPrompt = () => (
    <section className="max-w-2xl mx-auto bg-surface-container-lowest rounded-2xl p-6 sm:p-8 shadow-organic-sm border border-outline-variant text-center space-y-4">
      <div className="w-14 h-14 mx-auto rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center">
        <MaterialIcon name="add_location_alt" className="text-3xl" />
      </div>
      <div className="space-y-1">
        <h2 className="text-headline-sm font-headline-sm font-bold text-on-surface">
          Register Your First Farm
        </h2>
        <p className="text-body-md text-on-surface-variant">
          No farm is registered yet. Add your real farm boundary and crop
          details to use this module.
        </p>
      </div>
      <button
        type="button"
        onClick={() => setFarmEditorState({ mode: 'add-farm' })}
        className="touch-target inline-flex items-center justify-center gap-2 bg-primary hover:bg-primary-container text-on-primary font-bold px-6 py-3 rounded-xl shadow-sm transition-colors"
      >
        <MaterialIcon name="add_location_alt" className="text-xl" />
        <span>Register Your First Farm</span>
      </button>
    </section>
  );

  return (
    <div className="bg-surface text-on-surface h-full flex flex-col">
      <TopAppBar
        farmer={farmer}
        onSelectTab={handleSelectTab}
        language={language}
        onChangeLanguage={(lang) => handleChangeLanguage(lang, true)}
        onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
      />

      <div className="flex flex-1 overflow-hidden relative">
        <Sidebar
          activeTab={activeTab}
          farmer={farmer}
          language={language}
          onSelectTab={handleSelectTab}
          mobileOpen={mobileDrawerOpen}
          onCloseMobile={() => setMobileDrawerOpen(false)}
        />

        <main
          ref={mainRef}
          className="flex-1 overflow-y-auto p-4 sm:p-6 md:p-8 bg-surface"
        >
          {activeTab === 'Dashboard' && (
            <DashboardView
              farmer={farmer}
              fields={fields}
              activeField={activeField}
              language={language}
              isLoadingFarms={isLoadingFarms}
              onSelectField={setActiveFieldId}
              onAddFarm={() => setFarmEditorState({ mode: 'add-farm' })}
              onEditFarm={(farm) =>
                setFarmEditorState({ mode: 'edit-farm', farm })
              }
              onNavigate={handleSelectTab}
            />
          )}

          {activeTab === 'Irrigation Management' &&
            (activeField ? (
              <SatelliteIrrigationView
                farmer={farmer}
                fields={fields}
                activeField={activeField}
                advisory={activeAdvisory}
                backendHealth={backendHealth}
                notifications={irrigationNotifications}
                language={language}
                isSyncingAnalysis={isSyncingIrrigation}
                isRefreshingAnalysis={isRefreshingBands}
                refreshError={refreshError}
                onSelectField={setActiveFieldId}
                onUpdateField={handleUpdateField}
                onRefreshAnalysis={handleRefreshIrrigationAnalysis}
                onMarkNotificationRead={handleMarkNotificationRead}
                onNotify={showToast}
              />
            ) : (
              renderNoFarmPrompt()
            ))}

          {activeTab === 'Fertilizer Management' &&
            (activeField ? (
              <FertilizerManagementView
                farmer={farmer}
                activeField={activeField}
                language={language}
                onNotify={showToast}
              />
            ) : (
              renderNoFarmPrompt()
            ))}

          {activeTab === 'Crop Protection' &&
            (activeField ? (
              <CropProtectionView
                activeField={activeField}
                language={language}
              />
            ) : (
              renderNoFarmPrompt()
            ))}

          {activeTab === 'Residue Management' &&
            (activeField ? (
              <CropResidueView
                farmer={farmer}
                activeField={activeField}
                language={language}
                onNotify={showToast}
              />
            ) : (
              renderNoFarmPrompt()
            ))}
        </main>
      </div>

      <MobileBottomNav
        activeTab={activeTab}
        language={language}
        onSelectTab={handleSelectTab}
      />

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default App;
