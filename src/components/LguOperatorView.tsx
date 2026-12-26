import { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Loader2,
  Send,
  Volume2,
  RefreshCw,
} from 'lucide-react';
import type {
  AlertLevel,
  AlertRecord,
  AlertStatus,
  Barangay,
  GeminiAdvisoryResult,
  GeminiRiskResult,
  Lgu,
  MetricKey,
  SeismicEvent,
  SensorNode,
  StaffAccount,
  Subscriber,
  DataCoverage,
} from '../types/ews';
import { DataCoverageNote } from './DataCoverageNote';
import {
  DEFAULT_THRESHOLDS,
  isLevelAtLeast,
  scoreMetric,
} from '../utils/thresholds';
import { formatPhTime, formatShortDateTime, truncateSms } from '../utils/validation';
import {
  requestGeminiAdvisory,
  requestGeminiRiskScore,
} from '../services/api';
import { AlbayMap3D } from './AlbayMap3D';
import { AlertLevelTag } from './AlertBadge';
import { AppHeader, SimulationNotice } from './AppHeader';
import { MetricGaugeCard } from './MetricGaugeCard';
import { RainfallTrendChart } from './RainfallTrendChart';

interface LguOperatorViewProps {
  currentUser: StaffAccount;
  lgu: Lgu;
  allLgus: Lgu[];
  barangays: Barangay[];
  nodes: SensorNode[];
  subscribers: Subscriber[];
  alerts: AlertRecord[];
  seismicEvents: SeismicEvent[];
  dataCoverage: DataCoverage | null;
  onBackToAdmin: () => void;
  onOpenActions?: () => void;
  onOpenRegistry: () => void;
  onLaunchLedwall: () => void;
  onSignOut: () => void;
  onIssueAlert: (payload: {
    lguId: string;
    barangay: string;
    level: AlertLevel;
    trigger: string;
    advisoryText: string;
    advisoryTextFil: string;
    smsText: string;
    status: AlertStatus;
    sirenNodeId: string;
  }) => Promise<{ smsCount: number; sirenLogged: boolean }>;
}

interface MetricCardSpec {
  key: MetricKey;
  label: string;
  value: number;
  unit: string;
}

export function LguOperatorView({
  currentUser,
  lgu,
  allLgus,
  barangays,
  nodes,
  subscribers,
  alerts,
  seismicEvents,
  dataCoverage,
  onBackToAdmin,
  onOpenActions,
  onOpenRegistry,
  onLaunchLedwall,
  onSignOut,
  onIssueAlert,
}: LguOperatorViewProps) {
  const lguBarangays = barangays.filter((b) => b.lguId === lgu.id);
  const lguNodes = nodes.filter((n) => n.lguId === lgu.id);
  const lguSubscribers = subscribers.filter((s) => s.lguId === lgu.id);
  const lguAlerts = alerts.filter((a) => a.lguId === lgu.id);
  const sirenNode = lguNodes.find((n) => n.type === 'Siren Relay');

  const [selectedBarangay, setSelectedBarangay] = useState(lguBarangays[0]?.name ?? 'Poblacion');
  const [selectedHazard, setSelectedHazard] = useState(lgu.dominantHazard);
  const [draftMode, setDraftMode] = useState<'active' | 'standdown'>('active');

  const [riskResult, setRiskResult] = useState<GeminiRiskResult | null>(null);
  const [riskLoading, setRiskLoading] = useState(false);
  const [riskError, setRiskError] = useState('');

  const [advResult, setAdvResult] = useState<GeminiAdvisoryResult | null>(null);
  const [advLoading, setAdvLoading] = useState(false);
  const [advError, setAdvError] = useState('');

  const [customEn, setCustomEn] = useState('');
  const [customFil, setCustomFil] = useState('');
  const [customSms, setCustomSms] = useState('');

  const [confirmAction, setConfirmAction] = useState<null | { status: AlertStatus; level: AlertLevel }>(null);
  const [issuing, setIssuing] = useState(false);
  const [issueReceipt, setIssueReceipt] = useState<string | null>(null);

  const metrics: MetricCardSpec[] = [
    { key: 'rainfall', label: 'Rainfall Intensity', value: lgu.readings.rainfall, unit: 'mm/hr' },
    { key: 'waterLevel', label: 'River Water Level', value: lgu.readings.waterLevel, unit: 'm' },
    ...(lgu.hasSeismic
      ? [{ key: 'seismic' as const, label: 'Seismic (RSAM)', value: lgu.readings.seismic, unit: 'RSAM' }]
      : []),
    { key: 'wind', label: 'Sustained Wind', value: lgu.readings.wind, unit: 'kph' },
  ];

  const activeEn =
    customEn ||
    (advResult
      ? draftMode === 'standdown'
        ? advResult.standDownEnglish
        : advResult.english
      : draftMode === 'standdown'
        ? `${lgu.name} MDRRMO Stand-down: Conditions in Brgy. ${selectedBarangay} have eased below watch thresholds. Remain alert for local updates.`
        : lgu.headlineEn);

  const activeFil =
    customFil ||
    (advResult
      ? draftMode === 'standdown'
        ? advResult.standDownFilipino
        : advResult.filipino
      : draftMode === 'standdown'
        ? `${lgu.name} MDRRMO Stand-down: Bumaba na sa mapanganib na antas ang mga sensor sa Brgy. ${selectedBarangay}. Manatiling mapagmatyag.`
        : lgu.headlineFil);

  const activeSms = truncateSms(
    customSms ||
      (advResult
        ? draftMode === 'standdown'
          ? `ALBAY [${lgu.name}] STAND-DOWN: ${selectedBarangay} eased. Stay informed. (PILOT LOG)`
          : advResult.sms
        : `ALBAY [${lgu.currentLevel.toUpperCase()}] ${lgu.name} (${selectedBarangay}): ${lgu.dominantHazard}. Check local MDRRMO. (PILOT LOG)`),
    160
  );

  const matchingSubscribers = lguSubscribers.filter((sub) =>
    isLevelAtLeast(confirmAction?.level ?? lgu.currentLevel, sub.minLevel)
  );

  const handleRunRisk = async () => {
    setRiskLoading(true);
    setRiskError('');
    try {
      const res = await requestGeminiRiskScore(lgu);
      setRiskResult(res);
    } catch (err) {
      setRiskError(err instanceof Error ? err.message : 'Unable to assess AI risk score.');
    } finally {
      setRiskLoading(false);
    }
  };

  const handleDraftAdvisory = async () => {
    setAdvLoading(true);
    setAdvError('');
    try {
      const res = await requestGeminiAdvisory(lgu, selectedBarangay, selectedHazard, lgu.currentLevel);
      setAdvResult(res);
      setCustomEn('');
      setCustomFil('');
      setCustomSms('');
      setDraftMode('active');
    } catch (err) {
      setAdvError(err instanceof Error ? err.message : 'Unable to draft bilingual advisory.');
    } finally {
      setAdvLoading(false);
    }
  };

  const handleConfirmIssue = async () => {
    if (!confirmAction) return;
    setIssuing(true);
    try {
      const res = await onIssueAlert({
        lguId: lgu.id,
        barangay: selectedBarangay,
        level: confirmAction.level,
        trigger: `${selectedHazard} · Rainfall ${lgu.readings.rainfall.toFixed(1)} mm/hr`,
        advisoryText: activeEn,
        advisoryTextFil: activeFil,
        smsText: activeSms,
        status: confirmAction.status,
        sirenNodeId: sirenNode?.id ?? `ND-${lgu.id.slice(0, 3).toUpperCase()}-SR1`,
      });
      setIssueReceipt(
        `${confirmAction.status} issued for ${lgu.name} (${selectedBarangay}). Pilot SMS log recorded for ${res.smsCount} matching subscriber(s)${res.sirenLogged ? ' and siren relay stub logged.' : '.'}`
      );
      setConfirmAction(null);
    } finally {
      setIssuing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060E18] text-slate-100 flex flex-col">
      <AppHeader
        currentUser={currentUser}
        activePage="lgu"
        onNavigateActions={onOpenActions}
        subtitle={`${lgu.name} · ${currentUser.office}`}
        onNavigateAdmin={onBackToAdmin}
        onNavigateRegistry={onOpenRegistry}
        onLaunchLedwall={onLaunchLedwall}
        onSignOut={onSignOut}
        onBack={currentUser.role === 'admin' ? onBackToAdmin : undefined}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* LGU Title Header */}
        <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-[#5B98C3]/20">
          <div>
            <div className="text-xs text-[#E6AE46] font-semibold mb-1">
              {lgu.type === 'city' ? 'Component City' : 'Municipality'} ·{' '}
              {lgu.hazardProfile.join(' · ')}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
                {lgu.name}
              </h1>
              <AlertLevelTag level={lgu.currentLevel} size="lg" solid />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-sm">
            <div>
              <div className="text-xs text-slate-400">Dominant hazard</div>
              <div className="font-semibold text-white">{lgu.dominantHazard}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400">SMS subscribers</div>
              <div className="font-mono-num text-xl font-bold text-[#4ADE80]">
                {lguSubscribers.length}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-400">Last telemetry</div>
              <div className="font-mono-num text-sm text-slate-200">
                {formatPhTime(lgu.lastUpdated)}
              </div>
            </div>
          </div>
        </section>

        {issueReceipt && (
          <div
            role="status"
            className="rounded-lg bg-[#0C8A41]/20 border border-[#0C8A41]/60 px-4 py-3 text-sm text-slate-100 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-[#4ADE80] shrink-0" aria-hidden="true" />
              <span>{issueReceipt}</span>
            </div>
            <button
              type="button"
              onClick={() => setIssueReceipt(null)}
              className="text-xs text-slate-300 hover:text-white cursor-pointer whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Focused 3D Map + Live Metric Gauges */}
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          <div className="xl:col-span-5">
            <AlbayMap3D
              lgus={allLgus}
              focusLguId={lgu.id}
              selectedLguId={lgu.id}
              heightClass="h-[320px] xl:h-full xl:min-h-[340px]"
              showLegend={false}
              autoRotate={false}
            />
          </div>

          <div className="xl:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {metrics.map((m) => {
              const th = DEFAULT_THRESHOLDS[m.key];
              const mLvl = scoreMetric(m.value, th);
              const latestQuake = seismicEvents[0];
              let sourceNote = '';
              if (m.key === 'rainfall') {
                sourceNote = `Weather feed 15m precip (24h: ${(lgu.rainfall24hMm ?? 0).toFixed(1)} mm)`;
              } else if (m.key === 'waterLevel') {
                sourceNote =
                  lgu.riverDischargeM3s != null
                    ? `${lgu.riverSource ?? 'River discharge model'} (${lgu.riverDischargeM3s.toFixed(2)} m³/s)`
                    : lgu.riverSource ?? 'Runoff model';
              } else if (m.key === 'wind') {
                sourceNote = `Gusts ${Math.round(lgu.windGustsKph ?? m.value)} kph · RH ${Math.round(lgu.humidityPct ?? 0)}% · ${Math.round(lgu.pressureHpa ?? 0)} hPa`;
              } else if (m.key === 'seismic') {
                sourceNote = latestQuake
                  ? `Earthquake feed · latest M${latestQuake.mag.toFixed(1)} (${latestQuake.distanceKm.toFixed(0)} km)`
                  : 'Earthquake feed proxy (PHIVOLCS is official)';
              }
              return (
                <MetricGaugeCard
                  key={m.key}
                  label={m.label}
                  value={m.value}
                  unit={m.unit}
                  decimals={m.key === 'waterLevel' ? 2 : 1}
                  level={mLvl}
                  threshold={th}
                  sourceNote={sourceNote}
                />
              );
            })}
          </div>
        </section>

        <DataCoverageNote coverage={dataCoverage} />

        {/* Rainfall Chart + AI Risk Assessment */}
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          <div className="xl:col-span-7">
            <RainfallTrendChart history={lgu.rainfallHistory} threshold={DEFAULT_THRESHOLDS.rainfall} />
          </div>

          <div className="xl:col-span-5 rounded-xl bg-[#102033] border border-[#5B98C3]/25 p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <Bot className="w-5 h-5 text-[#FFD701]" aria-hidden="true" />
                  <h2 className="font-display text-base font-bold text-white">
                    AI Risk Assessment
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleRunRisk}
                  disabled={riskLoading}
                  className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg bg-[#244E78] hover:bg-[#2d6094] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {riskLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{riskLoading ? 'Analyzing...' : 'Run risk check'}</span>
                </button>
              </div>
              <p className="text-xs text-slate-400">
                Uses server-side Gemini function calling (<span className="font-mono-num">getReadings</span>) and never auto-issues an evacuation. The threshold engine remains the safety floor.
              </p>

              {riskError && (
                <div
                  role="alert"
                  className="mt-4 rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/50 p-3 text-xs text-[#FCA5A5]"
                >
                  {riskError}
                </div>
              )}

              {riskResult ? (
                <div className="mt-4 space-y-3 rounded-lg bg-[#0B1929] border border-[#5B98C3]/25 p-4 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-400">Suggested level</span>
                    <AlertLevelTag level={riskResult.level} size="sm" solid />
                  </div>
                  <p className="text-slate-200 leading-relaxed">{riskResult.reason}</p>
                  <div className="pt-2 border-t border-[#5B98C3]/15 text-xs">
                    <span className="text-[#E6AE46] font-semibold">Likely to cross next: </span>
                    <span className="text-slate-200">{riskResult.likelyToCross}</span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    Tool: {riskResult.toolUsed || 'getReadings'} · {formatPhTime(riskResult.generatedAt)}
                  </div>
                </div>
              ) : (
                !riskError && (
                  <div className="mt-4 rounded-lg bg-[#0B1929] border border-[#5B98C3]/15 p-4 text-xs text-slate-400">
                    Click &ldquo;Run risk check&rdquo; to request a structured JSON risk explanation based on recent readings and antecedent rainfall.
                  </div>
                )
              )}
            </div>
          </div>
        </section>

        {/* Bilingual Advisory Card (AI Draft + Human Issue Workflow) */}
        <section
          aria-labelledby="advisory-heading"
          className="rounded-xl bg-[#102033] border border-[#5B98C3]/30 p-5 sm:p-6 space-y-5"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <h2 id="advisory-heading" className="font-display text-xl font-bold text-white">
                Bilingual Public Advisory (English / Filipino)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Draft calm MDRRMO guidance with AI or edit manually. Every issuance requires human confirmation.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#081523] border border-[#5B98C3]/25">
                <button
                  type="button"
                  onClick={() => {
                    setDraftMode('active');
                    setCustomEn('');
                    setCustomFil('');
                    setCustomSms('');
                  }}
                  className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                    draftMode === 'active' ? 'bg-[#244E78] text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Active variant
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDraftMode('standdown');
                    setCustomEn('');
                    setCustomFil('');
                    setCustomSms('');
                  }}
                  className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
                    draftMode === 'standdown' ? 'bg-[#0C8A41] text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Stand-down variant
                </button>
              </div>
              <button
                type="button"
                onClick={handleDraftAdvisory}
                disabled={advLoading}
                className="inline-flex items-center gap-1.5 px-4 h-10 rounded-lg bg-[#244E78] hover:bg-[#2e6296] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              >
                {advLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Bot className="w-4 h-4 text-[#FFD701]" aria-hidden="true" />
                )}
                <span>{advLoading ? 'Drafting...' : 'Draft with AI'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="adv-brgy" className="block text-xs font-medium text-slate-300 mb-1">
                Priority Barangay
              </label>
              <select
                id="adv-brgy"
                value={selectedBarangay}
                onChange={(e) => setSelectedBarangay(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#081523] border border-[#5B98C3]/35 text-sm text-white"
              >
                {lguBarangays.map((b) => (
                  <option key={b.id} value={b.name}>
                    {b.name} (pop. {b.population.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="adv-hazard" className="block text-xs font-medium text-slate-300 mb-1">
                Focus Hazard
              </label>
              <select
                id="adv-hazard"
                value={selectedHazard}
                onChange={(e) => setSelectedHazard(e.target.value)}
                className="w-full h-10 px-3 rounded-lg bg-[#081523] border border-[#5B98C3]/35 text-sm text-white"
              >
                <option value={lgu.dominantHazard}>{lgu.dominantHazard}</option>
                {lgu.hazardProfile.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {advError && (
            <div
              role="alert"
              className="rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/50 p-3 text-xs text-[#FCA5A5]"
            >
              {advError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label htmlFor="adv-en" className="block text-xs font-semibold text-[#7DD3FC] mb-1.5">
                English Advisory Draft
              </label>
              <textarea
                id="adv-en"
                rows={3}
                value={activeEn}
                onChange={(e) => setCustomEn(e.target.value)}
                className="w-full p-3 rounded-lg bg-[#081523] border border-[#5B98C3]/35 text-sm text-white leading-relaxed"
              />
            </div>
            <div>
              <label htmlFor="adv-fil" className="block text-xs font-semibold text-[#E6AE46] mb-1.5">
                Filipino Advisory Draft
              </label>
              <textarea
                id="adv-fil"
                rows={3}
                value={activeFil}
                onChange={(e) => setCustomFil(e.target.value)}
                className="w-full p-3 rounded-lg bg-[#081523] border border-[#5B98C3]/35 text-sm text-white leading-relaxed"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1.5">
              <label htmlFor="adv-sms" className="font-semibold text-[#4ADE80]">
                SMS Broadcast Text (Pilot Log — No Carrier Gateway)
              </label>
              <span className="font-mono-num text-slate-400">{activeSms.length} / 160 chars</span>
            </div>
            <input
              id="adv-sms"
              type="text"
              maxLength={160}
              value={activeSms}
              onChange={(e) => setCustomSms(e.target.value)}
              className="w-full h-11 px-3.5 rounded-lg bg-[#081523] border border-[#5B98C3]/35 font-mono-num text-xs sm:text-sm text-white"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-[#5B98C3]/20">
            <button
              type="button"
              onClick={() => setConfirmAction({ status: 'Stand-down', level: 'Normal' })}
              className="min-h-[42px] px-4 rounded-lg bg-[#0C8A41] hover:bg-[#0ea04c] text-white text-sm font-semibold cursor-pointer"
            >
              Stand-down
            </button>
            <button
              type="button"
              onClick={() => setConfirmAction({ status: 'Updated', level: lgu.currentLevel })}
              className="min-h-[42px] px-4 rounded-lg bg-[#244E78] hover:bg-[#2d6094] text-white text-sm font-semibold cursor-pointer"
            >
              Update advisory
            </button>
            <button
              type="button"
              onClick={() => setConfirmAction({ status: 'Active', level: lgu.currentLevel })}
              className="min-h-[42px] px-5 rounded-lg bg-[#FFD701] hover:bg-[#f7ec42] text-black text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Issue advisory</span>
            </button>
          </div>
        </section>

        {/* Barangay Watchlist & Recent Alerts */}
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-6 rounded-xl bg-[#102033] border border-[#5B98C3]/25 overflow-hidden">
            <div className="px-5 py-4 border-b border-[#5B98C3]/20">
              <h2 className="font-display text-base font-bold text-white">
                Barangay Watchlist (4 High-Exposure)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#0B1929] text-xs text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-medium">Barangay</th>
                    <th className="px-4 py-3 font-medium">Exposure</th>
                    <th className="px-4 py-3 font-medium text-right">Pop.</th>
                    <th className="px-5 py-3 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#5B98C3]/15">
                  {lguBarangays.map((b) => (
                    <tr key={b.id} className="hover:bg-[#152A42]/60">
                      <td className="px-5 py-3 font-semibold text-white whitespace-nowrap">{b.name}</td>
                      <td className="px-4 py-3 text-xs text-slate-300">{b.exposureNote}</td>
                      <td className="px-4 py-3 text-right font-mono-num text-slate-200">
                        {b.population.toLocaleString()}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <AlertLevelTag level={b.status} size="sm" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="xl:col-span-6 rounded-xl bg-[#102033] border border-[#5B98C3]/25 overflow-hidden">
            <div className="px-5 py-4 border-b border-[#5B98C3]/20 flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-white">
                Recent Alerts ({lguAlerts.length})
              </h2>
              <span className="text-xs text-slate-400">
                {lguNodes.filter((n) => n.online).length}/{lguNodes.length} nodes online
              </span>
            </div>
            {lguAlerts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                No alerts recorded for {lgu.name} yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#0B1929] text-xs text-slate-400">
                    <tr>
                      <th className="px-5 py-3 font-medium">Level</th>
                      <th className="px-4 py-3 font-medium">Barangay / Trigger</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-5 py-3 font-medium text-right">Time</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#5B98C3]/15">
                    {lguAlerts.slice(0, 8).map((a) => (
                      <tr key={a.id} className="hover:bg-[#152A42]/60">
                        <td className="px-5 py-3">
                          <AlertLevelTag level={a.level} size="sm" />
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-white text-xs">{a.barangay}</div>
                          <div className="text-xs text-slate-400 truncate max-w-[220px]">{a.trigger}</div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-200">{a.status}</td>
                        <td className="px-5 py-3 text-right font-mono-num text-xs text-slate-400 whitespace-nowrap">
                          {formatShortDateTime(a.timestamp)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <SimulationNotice />
      </main>

      {/* Human Confirmation Dialog before Issuing / Updating / Standing Down */}
      {confirmAction && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-issue-title"
        >
          <div className="w-full max-w-lg rounded-xl bg-[#102033] border border-[#FFD701]/60 p-6 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-[#FFD701] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 id="confirm-issue-title" className="font-display text-lg font-bold text-white">
                  Confirm human issuance: {confirmAction.status}
                </h3>
                <p className="text-xs text-slate-300 mt-1">
                  This will record an alert for <strong>{lgu.name} ({selectedBarangay})</strong>, append pilot SMS log entries for <strong>{matchingSubscribers.length} matching subscriber(s)</strong> (no telecom gateway connected), and log the siren relay stub.
                </p>
              </div>
            </div>

            <div className="rounded-lg bg-[#081523] border border-[#5B98C3]/25 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Broadcast Level</span>
                <AlertLevelTag level={confirmAction.level} size="sm" solid />
              </div>
              <div className="flex items-center gap-1.5 text-slate-300">
                <Volume2 className="w-3.5 h-3.5 text-[#E6AE46]" aria-hidden="true" />
                <span>Siren relay stub: {sirenNode?.id ?? 'Local Relay'}</span>
              </div>
              <div className="pt-2 border-t border-[#5B98C3]/15 font-mono-num text-[#7DD3FC]">
                {activeSms}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                disabled={issuing}
                className="min-h-[42px] px-4 rounded-lg border border-slate-500 text-slate-200 hover:bg-[#162D48] text-sm font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmIssue}
                disabled={issuing}
                className="min-h-[42px] px-5 rounded-lg bg-[#FFD701] hover:bg-[#f7ec42] disabled:opacity-60 text-black text-sm font-bold cursor-pointer inline-flex items-center gap-2"
              >
                {issuing && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>Confirm &amp; log advisory</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
