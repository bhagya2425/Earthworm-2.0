import React, { useEffect, useMemo, useState } from 'react';
import type {
  FarmerProfile,
  FeedbackAlertItem,
  FeedbackStatus,
  FieldParcel,
  LanguageCode,
  ResidueAdvisoryResponse,
  ResidueListing,
} from '../types';
import { COMMON_CROPS } from '../data/earthwormData';
import {
  getTranslations,
  translateCrop,
  translateReuseOption,
} from '../i18n';
import { earthwormApi } from '../services/api';
import { AnalysisFeedbackCard } from '../components/common/AnalysisFeedbackCard';
import { MaterialIcon } from '../components/common/MaterialIcon';

interface CropResidueViewProps {
  farmer: FarmerProfile | null;
  activeField: FieldParcel;
  language: LanguageCode;
  onNotify: (text: string, type?: 'success' | 'info' | 'warning') => void;
}

const REUSE_OPTIONS = [
  'Mulching',
  'Composting / Vermicompost',
  'Livestock Fodder / Baling',
  'Any Zero-Burn Reuse',
] as const;

function buildLocalResidueAdvisory(
  crop: string,
  tonnes: number,
  district: string,
  listings: ResidueListing[],
  farmerMobile: string
): ResidueAdvisoryResponse {
  let pendingIncoming = 0;
  let acceptedCount = 0;
  const cleanMobile = farmerMobile.trim();
  if (cleanMobile) {
    listings.forEach((l) => {
      const isOwner = l.mobileNumber.trim() === cleanMobile;
      l.connections.forEach((c) => {
        const isReq = c.requesterMobile.trim() === cleanMobile;
        if (isOwner && (c.status === 'PENDING' || !c.status)) pendingIncoming += 1;
        if ((isOwner || isReq) && c.status === 'ACCEPTED') acceptedCount += 1;
      });
    });
  }

  const alerts: FeedbackAlertItem[] = [];
  let status: FeedbackStatus = 'Good';

  if (pendingIncoming > 0) {
    status = 'Action Suggested';
    alerts.push({
      level: 'Action Suggested',
      message: `You have ${pendingIncoming} pending connection request(s) from nearby farmers interested in your residue. Review and accept below.`,
    });
  }
  if (acceptedCount > 0) {
    alerts.push({
      level: 'Good',
      message: `${acceptedCount} residue connection(s) have been accepted. Coordinate collection directly using the shared phone number.`,
    });
  }
  if (tonnes >= 5) {
    if (status === 'Good') status = 'Attention';
    alerts.push({
      level: 'Attention',
      message: `High residue volume (${tonnes.toFixed(1)} tonnes of ${crop}). Plan mulching, composting, or sharing early to avoid open-field burning.`,
    });
  }

  return {
    analysisState: tonnes > 0 ? 'completed' : 'unavailable',
    status,
    title: `Zero-Burn Residue Plan Ready (${crop})`,
    explanation: `Prepared zero-burn reuse options for ${tonnes.toFixed(1)} tonnes of ${crop} residue${district ? ` in ${district}` : ''}. ${listings.length} real farmer listing(s) available.`,
    recommendation:
      'Avoid open-field burning. Retain straw as protective mulch or compost on your farm, and share surplus quantities with nearby registered farmers below.',
    alerts,
    limitations:
      'Mulch area, compost yield, and bale counts are rule-based estimates. Only real farmer listings stored in the database are shown.',
    dataSource: 'RESIDUE_COMMUNITY_DB_AND_RULES',
    isDemoData: false,
    analyzedAt: new Date().toISOString(),
    suggestions: [
      {
        method: 'mulching',
        title: 'In-Situ Mulching',
        detail: `Spread chopped ${crop} residue across topsoil to conserve moisture and enrich earthworms.`,
        estimatedOutput: `Covers ~${(tonnes / 4.5).toFixed(1)} Ha of soil surface`,
      },
      {
        method: 'composting',
        title: 'Composting / Vermicompost',
        detail: `Mix ${crop} residue with cow dung slurry and moisture in a shaded pit for 60–90 days.`,
        estimatedOutput: `Yields ~${(tonnes * 0.42).toFixed(1)} tonnes organic manure`,
      },
      {
        method: 'reuse',
        title: 'Nearby Sharing, Fodder & Baling',
        detail: `Share clean dry ${crop} residue with nearby livestock keepers or composters instead of burning.`,
        estimatedOutput: `~${Math.round(tonnes * 40)} dry bales (~25 kg each)`,
      },
    ],
  };
}

export const CropResidueView: React.FC<CropResidueViewProps> = ({
  farmer,
  activeField,
  language,
  onNotify,
}) => {
  const tr = getTranslations(language);
  const rs = tr.residue;
  const cm = tr.common;

  const [crop, setCrop] = useState<string>(activeField.cropType || COMMON_CROPS[0]);
  const [unit, setUnit] = useState<'tonnes' | 'quintals'>('tonnes');
  const [quantityText, setQuantityText] = useState<string>('');
  const [preferredReuse, setPreferredReuse] = useState<string>(REUSE_OPTIONS[3]);
  const [shareNotes, setShareNotes] = useState<string>('');
  const [sharing, setSharing] = useState(false);

  const [advisory, setAdvisory] = useState<ResidueAdvisoryResponse | null>(null);
  const [loadingAdvisory, setLoadingAdvisory] = useState(false);

  const [listings, setListings] = useState<ResidueListing[]>([]);
  const [loadingListings, setLoadingListings] = useState(true);
  const [connectingId, setConnectingId] = useState<number | null>(null);
  const [connectUse, setConnectUse] = useState<string>(REUSE_OPTIONS[0]);
  const [connectMessage, setConnectMessage] = useState<string>('');
  const [submittingConnect, setSubmittingConnect] = useState(false);
  const [updatingConnId, setUpdatingConnId] = useState<number | null>(null);

  const numericQty = Math.max(0, Number.parseFloat(quantityText) || 0);
  const tonnes = unit === 'tonnes' ? numericQty : numericQty / 10;

  const refreshAdvisory = async (
    targetCrop: string,
    targetTonnes: number,
    currentListings: ResidueListing[],
    targetLang: LanguageCode = language
  ) => {
    if (targetTonnes <= 0) return;
    setLoadingAdvisory(true);
    try {
      const resp = await earthwormApi.getResidueAdvisory({
        cropType: targetCrop.trim() || activeField.cropType,
        quantityTonnes: Number(targetTonnes.toFixed(2)),
        district: farmer?.district || '',
        farmerMobile: farmer?.mobileNumber || '',
        language: targetLang,
      });
      setAdvisory(resp);
    } catch {
      setAdvisory(
        buildLocalResidueAdvisory(
          targetCrop.trim() || activeField.cropType,
          targetTonnes,
          farmer?.district || '',
          currentListings,
          farmer?.mobileNumber || ''
        )
      );
    } finally {
      setLoadingAdvisory(false);
    }
  };

  // Re-fetch translated residue advisory immediately when language changes
  useEffect(() => {
    if (!advisory || tonnes <= 0) return;
    void refreshAdvisory(crop, tonnes, listings, language);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  const loadListings = async () => {
    setLoadingListings(true);
    try {
      const rows = await earthwormApi.listResidueListings(farmer?.district);
      setListings(rows);
      return rows;
    } catch {
      setListings([]);
      return [];
    } finally {
      setLoadingListings(false);
    }
  };

  useEffect(() => {
    void loadListings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [farmer?.district]);

  // Real connection alerts for the logged-in farmer (received or accepted)
  const connectionAlerts = useMemo(() => {
    const mobile = farmer?.mobileNumber?.trim();
    if (!mobile) return { incomingPending: 0, accepted: 0 };
    let incomingPending = 0;
    let accepted = 0;
    listings.forEach((l) => {
      const isOwner = l.mobileNumber.trim() === mobile;
      l.connections.forEach((c) => {
        const isReq = c.requesterMobile.trim() === mobile;
        if (isOwner && (c.status === 'PENDING' || !c.status)) {
          incomingPending += 1;
        }
        if ((isOwner || isReq) && c.status === 'ACCEPTED') {
          accepted += 1;
        }
      });
    });
    return { incomingPending, accepted };
  }, [farmer?.mobileNumber, listings]);

  const handleShareAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tonnes <= 0) {
      onNotify(rs.valQtyRequired, 'warning');
      return;
    }
    if (!farmer?.name || !farmer?.mobileNumber || !farmer?.village || !farmer?.district) {
      onNotify(rs.valFarmerRequired, 'warning');
      return;
    }

    setSharing(true);
    try {
      const created = await earthwormApi.createResidueListing({
        farmerName: farmer.name,
        mobileNumber: farmer.mobileNumber,
        village: farmer.village,
        district: farmer.district,
        cropType: crop.trim() || activeField.cropType,
        quantityTonnes: Number(tonnes.toFixed(2)),
        preferredReuse,
        notes: shareNotes.trim(),
      });
      const nextListings = [created, ...listings];
      setListings(nextListings);
      setShareNotes('');
      await refreshAdvisory(crop, tonnes, nextListings);
      onNotify(rs.toastShared);
    } catch {
      await refreshAdvisory(crop, tonnes, listings);
      onNotify(rs.toastLocalPlan, 'info');
    } finally {
      setSharing(false);
    }
  };

  const handleConnectSubmit = async (listingId: number) => {
    if (!farmer?.name || !farmer?.mobileNumber) {
      onNotify(rs.valFarmerRequired, 'warning');
      return;
    }

    setSubmittingConnect(true);
    try {
      const conn = await earthwormApi.connectResidueListing(listingId, {
        requesterName: farmer.name,
        requesterMobile: farmer.mobileNumber,
        requesterVillage: farmer.village || '',
        intendedUse: connectUse,
        message: connectMessage.trim(),
      });
      const updated = listings.map((item) =>
        item.id === listingId
          ? { ...item, connections: [conn, ...item.connections] }
          : item
      );
      setListings(updated);
      setConnectingId(null);
      setConnectMessage('');
      onNotify(rs.toastConnectSent);
    } catch {
      onNotify(rs.toastConnectFailed, 'warning');
    } finally {
      setSubmittingConnect(false);
    }
  };

  const handleUpdateConnectionStatus = async (
    listingId: number,
    connectionId: number,
    nextStatus: 'ACCEPTED' | 'DECLINED'
  ) => {
    setUpdatingConnId(connectionId);
    try {
      const updatedConn = await earthwormApi.updateResidueConnectionStatus(
        connectionId,
        nextStatus
      );
      const nextListings = listings.map((l) =>
        l.id === listingId
          ? {
              ...l,
              connections: l.connections.map((c) =>
                c.id === connectionId ? updatedConn : c
              ),
            }
          : l
      );
      setListings(nextListings);
      if (tonnes > 0) {
        await refreshAdvisory(crop, tonnes, nextListings);
      }
      onNotify(
        nextStatus === 'ACCEPTED' ? rs.toastAccepted : rs.toastDeclined,
        nextStatus === 'ACCEPTED' ? 'success' : 'info'
      );
    } catch {
      onNotify(rs.toastConnectFailed, 'warning');
    } finally {
      setUpdatingConnId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-24 md:pb-6">
      {/* Header */}
      <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-2">
        <span className="inline-block bg-primary text-on-primary text-label-sm font-bold px-2.5 py-0.5 rounded-full">
          4. {tr.nav.residue}
        </span>
        <h1 className="text-headline-lg-mobile md:text-headline-lg font-headline-lg text-on-surface">
          {tr.nav.residue}
        </h1>
        <p className="text-body-md text-on-surface-variant">{rs.subtitle}</p>
      </section>

      {/* Real Connection Alerts Banner (Only shown when real pending/accepted connections exist) */}
      {(connectionAlerts.incomingPending > 0 || connectionAlerts.accepted > 0) && (
        <section className="space-y-2">
          {connectionAlerts.incomingPending > 0 && (
            <div className="bg-red-50 border border-red-200 text-red-950 rounded-2xl p-4 flex items-start gap-3">
              <MaterialIcon name="notifications_active" className="text-2xl text-red-700 shrink-0" />
              <div className="text-body-sm">
                <strong>{rs.incomingAlertTitle}:</strong>{' '}
                {connectionAlerts.incomingPending} — {rs.incomingAlertBody}
              </div>
            </div>
          )}
          {connectionAlerts.accepted > 0 && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-950 rounded-2xl p-4 flex items-start gap-3">
              <MaterialIcon name="check_circle" className="text-2xl text-emerald-700 shrink-0" />
              <div className="text-body-sm">
                <strong>{rs.acceptedAlertTitle}:</strong>{' '}
                {connectionAlerts.accepted} — {rs.acceptedAlertBody}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 1. Crop & Residue Availability Submission */}
      <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-4">
        <h2 className="text-headline-sm font-headline-sm font-bold text-on-surface">
          {rs.submitHeading}
        </h2>

        <form onSubmit={(e) => void handleShareAvailability(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
            <div>
              <label className="block text-label-sm font-semibold text-on-surface-variant mb-1">
                {rs.cropLabel} *
              </label>
              <input
                type="text"
                required
                list="residue-crop-list"
                value={crop}
                onChange={(e) => setCrop(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
              />
              <datalist id="residue-crop-list">
                {COMMON_CROPS.map((c) => (
                  <option key={c} value={c} label={translateCrop(c, language)} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-label-sm font-semibold text-on-surface-variant mb-1">
                {rs.qtyLabel} *
              </label>
              <input
                type="number"
                min="0.1"
                step="0.1"
                required
                placeholder="4.5"
                value={quantityText}
                onChange={(e) => setQuantityText(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md telemetry-num focus:ring-primary focus:border-primary"
              />
            </div>

            <div>
              <label className="block text-label-sm font-semibold text-on-surface-variant mb-1">
                {rs.unitLabel}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setUnit('tonnes')}
                  className={`touch-target py-2.5 rounded-xl text-label-md font-bold border ${
                    unit === 'tonnes'
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface-container-low text-on-surface border-outline-variant'
                  }`}
                >
                  {rs.tonnes}
                </button>
                <button
                  type="button"
                  onClick={() => setUnit('quintals')}
                  className={`touch-target py-2.5 rounded-xl text-label-md font-bold border ${
                    unit === 'quintals'
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface-container-low text-on-surface border-outline-variant'
                  }`}
                >
                  {rs.quintals}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-label-sm font-semibold text-on-surface-variant mb-1">
                {rs.preferredReuseLabel}
              </label>
              <select
                value={preferredReuse}
                onChange={(e) => setPreferredReuse(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
              >
                {REUSE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {translateReuseOption(opt, language)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="block text-label-sm font-semibold text-on-surface-variant mb-1">
                {rs.notesLabel}
              </label>
              <input
                type="text"
                placeholder={rs.notesPlaceholder}
                value={shareNotes}
                onChange={(e) => setShareNotes(e.target.value)}
                className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-3 text-body-md focus:ring-primary focus:border-primary"
              />
            </div>

            <button
              type="submit"
              disabled={sharing}
              className="touch-target bg-primary hover:bg-primary-container text-on-primary px-5 py-3 rounded-xl font-bold text-label-md flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-60"
            >
              <MaterialIcon name="share" className="text-lg" />
              <span>{sharing ? rs.sharingBtn : rs.shareBtn}</span>
            </button>
          </div>
        </form>
      </section>

      {/* 2. Structured Zero-Burn Recommendation & Alerts Result */}
      {loadingAdvisory && (
        <AnalysisFeedbackCard
          analysisState="pending"
          status="Attention"
          title={rs.preparingTitle}
          explanation={rs.preparingDesc}
          recommendation={rs.preparingWait}
          dataSource="RESIDUE_COMMUNITY_DB_AND_RULES"
          language={language}
        />
      )}

      {advisory && !loadingAdvisory && (
        <div className="space-y-4">
          <AnalysisFeedbackCard
            analysisState={advisory.analysisState}
            status={advisory.status}
            title={advisory.title}
            explanation={advisory.explanation}
            recommendation={advisory.recommendation}
            alerts={advisory.alerts}
            limitations={advisory.limitations}
            dataSource={advisory.dataSource}
            isDemoData={advisory.isDemoData}
            analyzedAt={advisory.analyzedAt}
            language={language}
          />

          {advisory.suggestions.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {advisory.suggestions.map((sug) => (
                <article
                  key={sug.method}
                  className="bg-surface-container-lowest rounded-2xl p-5 shadow-organic-sm border border-outline-variant flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="w-10 h-10 rounded-xl bg-secondary-container text-on-secondary-container flex items-center justify-center">
                      <MaterialIcon
                        name={
                          sug.method === 'mulching'
                            ? 'grass'
                            : sug.method === 'composting'
                              ? 'compost'
                              : 'recycling'
                        }
                        className="text-2xl"
                      />
                    </div>
                    <h3 className="text-headline-sm font-headline-sm font-bold text-primary">
                      {sug.title}
                    </h3>
                    <p className="text-body-sm text-on-surface-variant">
                      {sug.detail}
                    </p>
                  </div>
                  <div className="text-label-sm font-bold text-on-surface bg-surface-container-low p-2.5 rounded-lg telemetry-num">
                    {sug.estimatedOutput}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3. Real Nearby Farmer Listings & Connection Request Status */}
      <section className="bg-surface-container-lowest rounded-2xl p-5 sm:p-6 shadow-organic-sm border border-outline-variant space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-headline-sm font-headline-sm font-bold text-on-surface">
              {rs.nearbyHeading}
            </h2>
            <p className="text-body-sm text-on-surface-variant">
              {rs.nearbySubPrefix}{' '}
              <strong>{farmer?.district || '—'}</strong> {rs.nearbySubSuffix}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadListings()}
            className="touch-target px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant text-label-md font-semibold text-primary hover:bg-surface-container-high flex items-center gap-1"
          >
            <MaterialIcon name="refresh" className="text-base" />
            <span>{cm.refresh}</span>
          </button>
        </div>

        {loadingListings ? (
          <div className="text-body-sm text-on-surface-variant py-4">
            {rs.loadingListings}
          </div>
        ) : listings.length === 0 ? (
          <div className="bg-surface-container-low rounded-xl p-5 border border-outline-variant text-center space-y-1">
            <div className="text-label-md font-bold text-on-surface">
              {rs.noListingsTitle}
            </div>
            <p className="text-body-sm text-on-surface-variant">
              {rs.noListingsSub}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {listings.map((item) => {
              const isSameDistrict =
                farmer?.district &&
                item.district.toLowerCase() === farmer.district.toLowerCase();
              const isOwnListing =
                farmer?.mobileNumber &&
                item.mobileNumber.trim() === farmer.mobileNumber.trim();
              const isOpen = connectingId === item.id;

              return (
                <article
                  key={item.id}
                  className="bg-surface-container-low rounded-xl p-4 border border-outline-variant space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-base font-bold text-on-surface">
                          {translateCrop(item.cropType, language)} —{' '}
                          <span className="telemetry-num">
                            {item.quantityTonnes} {rs.tonnes}
                          </span>
                        </strong>
                        {isOwnListing && (
                          <span className="bg-primary text-on-primary text-[11px] font-bold px-2 py-0.5 rounded-full">
                            {rs.yourListing}
                          </span>
                        )}
                        {isSameDistrict && (
                          <span className="bg-secondary-container text-on-secondary-container text-[11px] font-bold px-2 py-0.5 rounded-full">
                            {rs.yourDistrict}
                          </span>
                        )}
                      </div>
                      <div className="text-body-sm text-on-surface-variant">
                        {rs.sharedBy} <strong>{item.farmerName}</strong> •{' '}
                        {item.village}, {item.district} • {rs.preferredPrefix}:{' '}
                        {translateReuseOption(item.preferredReuse, language)}
                      </div>
                      {item.notes && (
                        <p className="text-body-sm text-on-surface">{item.notes}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => setConnectingId(isOpen ? null : item.id)}
                      className="touch-target shrink-0 bg-primary hover:bg-primary-container text-on-primary px-4 py-2.5 rounded-xl text-label-md font-bold transition-colors"
                    >
                      {isOpen ? cm.close : rs.connectBtn}
                    </button>
                  </div>

                  {isOpen && (
                    <div className="pt-3 border-t border-outline-variant space-y-3 bg-surface-container-lowest p-3.5 rounded-xl">
                      <div className="text-body-sm text-on-surface">
                        {rs.farmerContact}:{' '}
                        <strong className="telemetry-num">{item.mobileNumber}</strong>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-label-sm font-semibold text-on-surface-variant mb-1">
                            {rs.intendedUseLabel}
                          </label>
                          <select
                            value={connectUse}
                            onChange={(e) => setConnectUse(e.target.value)}
                            className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-2.5 text-body-sm"
                          >
                            {REUSE_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>
                                {translateReuseOption(opt, language)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-label-sm font-semibold text-on-surface-variant mb-1">
                            {rs.messageLabel}
                          </label>
                          <input
                            type="text"
                            placeholder={rs.messagePlaceholder}
                            value={connectMessage}
                            onChange={(e) => setConnectMessage(e.target.value)}
                            className="w-full bg-surface-container-low border border-outline-variant rounded-xl p-2.5 text-body-sm"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={submittingConnect}
                          onClick={() => void handleConnectSubmit(item.id)}
                          className="touch-target bg-secondary hover:bg-primary text-on-secondary px-4 py-2 rounded-xl text-label-md font-bold disabled:opacity-60"
                        >
                          {submittingConnect ? rs.sendingBtn : rs.sendConnectBtn}
                        </button>
                      </div>
                    </div>
                  )}

                  {item.connections.length > 0 && (
                    <div className="pt-2 border-t border-outline-variant/60 space-y-2">
                      <div className="text-xs font-bold text-primary">
                        {rs.connectionRequestsHeading} ({item.connections.length})
                      </div>
                      {item.connections.map((conn) => {
                        const connStatus = conn.status || 'PENDING';
                        const statusLabel =
                          connStatus === 'ACCEPTED'
                            ? rs.statusAccepted
                            : connStatus === 'DECLINED'
                              ? rs.statusDeclined
                              : rs.statusPending;
                        return (
                          <div
                            key={conn.id}
                            className="text-xs text-on-surface-variant bg-surface-container-lowest px-3 py-2.5 rounded-lg border border-outline-variant/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <strong className="text-on-surface">
                                  {conn.requesterName}
                                </strong>
                                <span
                                  className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${
                                    connStatus === 'ACCEPTED'
                                      ? 'bg-emerald-100 text-emerald-900'
                                      : connStatus === 'DECLINED'
                                        ? 'bg-stone-200 text-stone-700'
                                        : 'bg-amber-100 text-amber-900'
                                  }`}
                                >
                                  {statusLabel}
                                </span>
                              </div>
                              <div>
                                {conn.requesterVillage || '—'} •{' '}
                                <span className="telemetry-num">
                                  {conn.requesterMobile}
                                </span>{' '}
                                — {translateReuseOption(conn.intendedUse, language)}
                                {conn.message ? `: "${conn.message}"` : ''}
                              </div>
                            </div>

                            {isOwnListing && connStatus === 'PENDING' && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={updatingConnId === conn.id}
                                  onClick={() =>
                                    void handleUpdateConnectionStatus(
                                      item.id,
                                      conn.id,
                                      'ACCEPTED'
                                    )
                                  }
                                  className="px-3 py-1.5 rounded-lg bg-primary text-on-primary font-bold hover:bg-primary-container disabled:opacity-60"
                                >
                                  {cm.accept}
                                </button>
                                <button
                                  type="button"
                                  disabled={updatingConnId === conn.id}
                                  onClick={() =>
                                    void handleUpdateConnectionStatus(
                                      item.id,
                                      conn.id,
                                      'DECLINED'
                                    )
                                  }
                                  className="px-3 py-1.5 rounded-lg bg-surface-container-high text-on-surface font-semibold hover:bg-surface-container-highest disabled:opacity-60"
                                >
                                  {cm.decline}
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
