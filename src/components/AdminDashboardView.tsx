import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  MapPin,
  WifiOff,
  MonitorPlay,
  Users,
  Radio,
  ArrowRight,
  RefreshCw,
  ExternalLink,
  Activity,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';
import type {
  AgencyFeedItem,
  AlertLevel,
  AlertRecord,
  Lgu,
  SeismicEvent,
  SensorNode,
  StaffAccount,
  Subscriber,
} from '../types/ews';
import { ALERT_META, ALERT_RANK } from '../utils/thresholds';
import { formatPhTime, formatShortDateTime } from '../utils/validation';
import { AlbayMap3D } from './AlbayMap3D';
import { AlertLegend, AlertLevelTag } from './AlertBadge';
import { AppHeader, SimulationNotice } from './AppHeader';
import { STAFF_GUIDE_STEPS, StaffOverviewGuide, type StaffGuideSectionId } from './StaffOverviewGuide';

interface AdminDashboardViewProps {
  currentUser: StaffAccount;
  lgus: Lgu[];
  nodes: SensorNode[];
  subscribers: Subscriber[];
  alerts: AlertRecord[];
  agencyFeeds: AgencyFeedItem[];
  seismicEvents: SeismicEvent[];
  lastSyncedAt: string | null;
  syncLoading: boolean;
  syncError: string;
  onRefreshFeeds: () => void;
  onSelectLgu: (lguId: string) => void;
  onOpenRegistry: () => void;
  onOpenActions?: () => void;
  onLaunchLedwall: () => void;
  onSignOut: () => void;
}

type LevelFilter = 'All' | AlertLevel;

const GUIDE_STEP_STORAGE_KEY = 'albay_ews_staff_guide_step_v1';

function readStoredGuideStep(): number {
  try {
    const raw = window.localStorage.getItem(GUIDE_STEP_STORAGE_KEY);
    if (!raw) return 0;
    const num = Number(raw);
    if (Number.isInteger(num) && num >= 0 && num < STAFF_GUIDE_STEPS.length) {
      return num;
    }
  } catch {
    // Ignore storage access errors
  }
  return 0;
}

export function AdminDashboardView({
  currentUser,
  lgus,
  nodes,
  subscribers,
  alerts,
  agencyFeeds,
  seismicEvents,
  lastSyncedAt,
  syncLoading,
  syncError,
  onRefreshFeeds,
  onSelectLgu,
  onOpenRegistry,
  onOpenActions,
  onLaunchLedwall,
  onSignOut,
}: AdminDashboardViewProps) {
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('All');
  const [query, setQuery] = useState('');
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideStep, setGuideStep] = useState<number>(readStoredGuideStep);

  const activeTourSection: StaffGuideSectionId | null = guideOpen
    ? STAFF_GUIDE_STEPS[guideStep]?.id ?? null
    : null;

  const spotlightRing = (sectionId: StaffGuideSectionId) =>
    activeTourSection === sectionId
      ? 'ring-2 ring-[#FFD701] ring-offset-4 ring-offset-[#060E18] shadow-[0_0_24px_rgba(255,215,1,0.22)] rounded-xl transition-shadow'
      : '';

  const handleChangeGuideStep = (next: number) => {
    const clamped = Math.max(0, Math.min(STAFF_GUIDE_STEPS.length - 1, next));
    setGuideStep(clamped);
    try {
      window.localStorage.setItem(GUIDE_STEP_STORAGE_KEY, String(clamped));
    } catch {
      // Ignore storage access errors
    }
  };

  const handleCompleteGuide = () => {
    setGuideOpen(false);
    setGuideStep(0);
    try {
      window.localStorage.removeItem(GUIDE_STEP_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  };

  const stats = useMemo(() => {
    const watchPlus = lgus.filter((l) => ALERT_RANK[l.currentLevel] >= ALERT_RANK.Watch).length;
    const activeAdvisories = alerts.filter((a) => a.status === 'Active' || a.status === 'Updated').length;
    const offlineNodes = nodes.filter((n) => !n.online).length;
    return {
      watchPlus,
      activeAdvisories,
      monitored: lgus.length,
      offlineNodes,
      totalSubscribers: subscribers.length,
    };
  }, [lgus, alerts, nodes, subscribers]);

  const sortedLgus = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...lgus]
      .filter((l) => {
        if (levelFilter !== 'All' && l.currentLevel !== levelFilter) return false;
        if (q && !l.name.toLowerCase().includes(q) && !l.dominantHazard.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const rankDiff = ALERT_RANK[b.currentLevel] - ALERT_RANK[a.currentLevel];
        if (rankDiff !== 0) return rankDiff;
        return b.readings.rainfall - a.readings.rainfall;
      });
  }, [lgus, levelFilter, query]);

  return (
    <div className="min-h-screen bg-[#060E18] text-slate-100 flex flex-col">
      <AppHeader
        currentUser={currentUser}
        activePage="admin"
        subtitle="Provincial Operations Center · All 18 LGUs"
        onNavigateAdmin={() => {}}
        onNavigateRegistry={onOpenRegistry}
        onLaunchLedwall={onLaunchLedwall}
        onSignOut={onSignOut}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Heading + Primary Actions */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#E6AE46] mb-1">
              Province of Albay · PDRRMO Command View
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
              Provincial Early Warning Dashboard
            </h1>
            <p className="text-xs text-slate-400 mt-1 font-mono-num">
              {syncLoading && !lastSyncedAt
                ? 'Syncing live data from Open-Meteo, GloFAS, USGS & GDACS...'
                : lastSyncedAt
                  ? `Live telemetry synced ${formatPhTime(lastSyncedAt)} · Auto-refreshes every 60s`
                  : 'Waiting for first live telemetry sync'}
            </p>
          </div>

          <div
            data-tour="header-actions"
            className={`flex flex-wrap items-center gap-3 ${spotlightRing('header-actions')}`}
          >
            {onOpenActions && (
              <button
                type="button"
                onClick={onOpenActions}
                className="inline-flex items-center gap-2 px-4 min-h-[42px] rounded-lg bg-[#F7F5F0] hover:bg-white text-[#17191C] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Needs action</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setGuideOpen((prev) => !prev)}
              aria-expanded={guideOpen}
              className={`inline-flex items-center gap-2 px-3.5 min-h-[42px] rounded-lg border text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                guideOpen
                  ? 'bg-[#244E78] border-[#FFD701] text-white'
                  : 'bg-[#102033] hover:bg-[#162D48] border-[#FFD701]/50 text-[#FDE047]'
              }`}
            >
              <HelpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{guideStep > 0 && !guideOpen ? 'Resume help' : 'Guided help'}</span>
            </button>
            <button
              type="button"
              onClick={onRefreshFeeds}
              disabled={syncLoading}
              className="inline-flex items-center gap-2 px-3.5 min-h-[42px] rounded-lg bg-[#102033] hover:bg-[#162D48] disabled:opacity-60 border border-[#5B98C3]/35 text-slate-100 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 text-[#7DD3FC] ${syncLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>{syncLoading ? 'Syncing...' : 'Refresh live data'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenRegistry}
              className="inline-flex items-center gap-2 px-4 min-h-[42px] rounded-lg bg-[#102033] hover:bg-[#162D48] border border-[#5B98C3]/35 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <Users className="w-4 h-4 text-[#7DD3FC]" aria-hidden="true" />
              <span>Subscriber registry &amp; SMS log</span>
            </button>
            <button
              type="button"
              onClick={onLaunchLedwall}
              className="inline-flex items-center gap-2 px-4 min-h-[42px] rounded-lg bg-[#FFD701] hover:bg-[#f7ec42] text-black text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <MonitorPlay className="w-4 h-4" aria-hidden="true" />
              <span>Launch LEDWALL mode</span>
            </button>
          </div>
        </div>

        {syncError && (
          <div
            role="alert"
            className="rounded-lg bg-[#DC2626]/15 border border-[#DC2626]/55 px-4 py-3 text-xs sm:text-sm text-[#FCA5A5] flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Live telemetry error: {syncError}</span>
            </div>
            <button
              type="button"
              onClick={onRefreshFeeds}
              className="px-3 py-1 rounded bg-[#DC2626]/25 hover:bg-[#DC2626]/40 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* 5 Top Operational Counters */}
        <section
          data-tour="kpi-strip"
          aria-label="Province summary metrics"
          className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 ${spotlightRing('kpi-strip')}`}
        >
          <div className="relative rounded-xl bg-gradient-to-b from-[#112438] to-[#0B1826] border border-[#FFD701]/35 p-4 overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-[#FFD701]" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-slate-300">LGUs at Watch+</div>
              <AlertTriangle className="w-4 h-4 text-[#FDE047] shrink-0" aria-hidden="true" />
            </div>
            <div className="font-display font-bold text-3xl sm:text-4xl text-[#FDE047] tabular-nums mt-1.5">
              {stats.watchPlus}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Elevated monitoring</div>
            <div className="h-1 w-full rounded-full bg-[#081523] mt-3 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#FFD701] transition-all duration-500"
                style={{ width: `${Math.round((stats.watchPlus / Math.max(1, stats.monitored)) * 100)}%` }}
              />
            </div>
          </div>

          <div className="relative rounded-xl bg-gradient-to-b from-[#112438] to-[#0B1826] border border-[#F97316]/35 p-4 overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-[#F97316]" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-slate-300">Active Advisories</div>
              <BellRing className="w-4 h-4 text-[#FDBA74] shrink-0" aria-hidden="true" />
            </div>
            <div className="font-display font-bold text-3xl sm:text-4xl text-[#FDBA74] tabular-nums mt-1.5">
              {stats.activeAdvisories}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Operator-issued alerts</div>
            <div className="h-1 w-full rounded-full bg-[#081523] mt-3 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#F97316] transition-all duration-500"
                style={{ width: `${stats.activeAdvisories > 0 ? Math.min(100, Math.round((stats.activeAdvisories / stats.monitored) * 100)) : 0}%` }}
              />
            </div>
          </div>

          <div className="relative rounded-xl bg-gradient-to-b from-[#112438] to-[#0B1826] border border-[#5B98C3]/35 p-4 overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-[#5B98C3]" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-slate-300">LGUs Monitored</div>
              <MapPin className="w-4 h-4 text-[#7DD3FC] shrink-0" aria-hidden="true" />
            </div>
            <div className="font-display font-bold text-3xl sm:text-4xl text-white tabular-nums mt-1.5">
              {stats.monitored}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">3 cities · 15 municipalities</div>
            <div className="h-1 w-full rounded-full bg-[#081523] mt-3 overflow-hidden">
              <div className="h-full rounded-full bg-[#5B98C3] w-full" />
            </div>
          </div>

          <div className="relative rounded-xl bg-gradient-to-b from-[#112438] to-[#0B1826] border border-[#DC2626]/35 p-4 overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-[#EF4444]" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-slate-300">Feeds Offline</div>
              <WifiOff className="w-4 h-4 text-[#FCA5A5] shrink-0" aria-hidden="true" />
            </div>
            <div className="font-display font-bold text-3xl sm:text-4xl text-[#FCA5A5] tabular-nums mt-1.5">
              {stats.offlineNodes}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Of {nodes.length} live/pilot stations</div>
            <div className="h-1 w-full rounded-full bg-[#081523] mt-3 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#EF4444] transition-all duration-500"
                style={{ width: `${Math.round((stats.offlineNodes / Math.max(1, nodes.length)) * 100)}%` }}
              />
            </div>
          </div>

          <div className="relative rounded-xl bg-gradient-to-b from-[#112438] to-[#0B1826] border border-[#0C8A41]/45 p-4 col-span-2 sm:col-span-1 overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-[#0C8A41]" aria-hidden="true" />
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-medium text-slate-300">Total Subscribers</div>
              <Users className="w-4 h-4 text-[#4ADE80] shrink-0" aria-hidden="true" />
            </div>
            <div className="font-display font-bold text-3xl sm:text-4xl text-[#4ADE80] tabular-nums mt-1.5">
              {stats.totalSubscribers}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Registered SMS alerts</div>
            <div className="h-1 w-full rounded-full bg-[#081523] mt-3 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#0C8A41] transition-all duration-500"
                style={{ width: stats.totalSubscribers > 0 ? '100%' : '0%' }}
              />
            </div>
          </div>
        </section>

        {/* Centerpiece 3D Map + Agency Feed Context */}
        <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          <div
            data-tour="map-panel"
            className={`xl:col-span-8 flex flex-col ${spotlightRing('map-panel')}`}
          >
            <AlbayMap3D
              lgus={lgus}
              onSelectLgu={onSelectLgu}
              heightClass="h-[440px] sm:h-[500px] xl:h-[560px]"
              showLegend
            />
          </div>

          <aside
            data-tour="feeds-panel"
            className={`xl:col-span-4 rounded-xl bg-[#102033] border border-[#5B98C3]/25 p-5 flex flex-col ${spotlightRing('feeds-panel')}`}
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#5B98C3]/20">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-[#E6AE46]" aria-hidden="true" />
                <h2 className="font-display text-base font-bold text-white">
                  Live Hazard Feeds
                </h2>
              </div>
              <button
                type="button"
                onClick={onRefreshFeeds}
                disabled={syncLoading}
                className="inline-flex items-center gap-1 text-xs text-[#7DD3FC] hover:text-white disabled:opacity-50 cursor-pointer px-2 py-1 rounded hover:bg-[#162D48]"
                aria-label="Refresh live public agency feeds"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Refresh</span>
              </button>
            </div>
            <p className="text-xs text-slate-400 mt-2 mb-4">
              Real-time data from Open-Meteo, GloFAS, USGS Earthquake Hazards, and GDACS. Official volcano alerts remain with PHIVOLCS.
            </p>

            <div className="space-y-3 flex-1 overflow-y-auto max-h-[340px] pr-1">
              {agencyFeeds.length === 0 ? (
                <div className="text-xs text-slate-400 py-4">
                  {syncLoading ? 'Loading live feeds...' : 'No active external bulletins received yet.'}
                </div>
              ) : (
                agencyFeeds.map((feed) => (
                  <article
                    key={feed.id}
                    className="pb-2.5 border-b border-[#5B98C3]/15 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-xs font-bold text-[#E6AE46]">{feed.agency}</span>
                      <AlertLevelTag level={feed.severity} size="sm" />
                    </div>
                    <h3 className="text-xs sm:text-sm font-semibold text-white">{feed.title}</h3>
                    <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5 leading-snug">{feed.summary}</p>
                    <div className="flex items-center justify-between gap-2 mt-1">
                      <p className="font-mono-num text-[11px] text-slate-400">
                        Updated {formatPhTime(feed.updatedAt)} PHT
                      </p>
                      {feed.url && (
                        <a
                          href={feed.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[#7DD3FC] hover:text-white underline"
                        >
                          <span>Source</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </article>
                ))
              )}
            </div>

            {/* Real USGS Earthquakes near Mayon */}
            <div className="mt-4 pt-3.5 border-t border-[#5B98C3]/20">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 mb-2">
                <Activity className="w-3.5 h-3.5 text-[#FDBA74]" aria-hidden="true" />
                <span>Recent Earthquakes near Mayon (USGS, 180 km)</span>
              </div>
              {seismicEvents.length === 0 ? (
                <p className="text-xs text-slate-400">
                  {syncLoading ? 'Checking USGS FDSN...' : 'No USGS earthquakes recorded within 180 km in the query window.'}
                </p>
              ) : (
                <ul className="space-y-2 max-h-[120px] overflow-y-auto pr-1">
                  {seismicEvents.slice(0, 4).map((ev) => (
                    <li
                      key={ev.id}
                      className="flex items-start justify-between gap-2 text-xs bg-[#0B1929] border border-[#5B98C3]/15 rounded-lg px-2.5 py-2"
                    >
                      <div className="min-w-0">
                        <a
                          href={ev.url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-white hover:text-[#7DD3FC] truncate block"
                        >
                          M{ev.mag.toFixed(1)} · {ev.place}
                        </a>
                        <div className="text-[11px] text-slate-400 font-mono-num">
                          Depth {ev.depthKm.toFixed(0)} km · {ev.distanceKm.toFixed(0)} km from Mayon
                        </div>
                      </div>
                      <span className="font-mono-num text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                        {formatShortDateTime(ev.time)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-4 pt-3.5 border-t border-[#5B98C3]/20">
              <div className="text-xs font-semibold text-slate-200 mb-2">Alert Level Legend</div>
              <AlertLegend compact />
            </div>
          </aside>
        </section>

        {/* Risk-Sorted 18 LGU Grid */}
        <section
          data-tour="lgu-grid"
          aria-labelledby="lgu-grid-heading"
          className={`space-y-4 ${spotlightRing('lgu-grid')}`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 id="lgu-grid-heading" className="font-display text-xl font-bold text-white">
                All 18 Cities &amp; Municipalities (Sorted by Risk)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Select any card or click a 3D map beacon to open that LGU&apos;s operator station.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B1929] border border-[#5B98C3]/25 overflow-x-auto">
                {(['All', 'Evacuate', 'Alert', 'Watch', 'Advisory', 'Normal'] as LevelFilter[]).map(
                  (lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setLevelFilter(lvl)}
                      className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        levelFilter === lvl
                          ? 'bg-[#244E78] text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {lvl}
                    </button>
                  )
                )}
              </div>
              <label htmlFor="admin-lgu-search" className="sr-only">
                Search LGUs
              </label>
              <input
                id="admin-lgu-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search LGU..."
                className="h-9 px-3 rounded-lg bg-[#081523] border border-[#5B98C3]/35 text-xs text-white placeholder-slate-500 w-44"
              />
            </div>
          </div>

          {sortedLgus.length === 0 ? (
            <div className="rounded-xl bg-[#102033] border border-[#5B98C3]/25 p-8 text-center">
              <p className="text-sm text-slate-300">No LGUs match this alert level or search filter.</p>
              <button
                type="button"
                onClick={() => {
                  setLevelFilter('All');
                  setQuery('');
                }}
                className="mt-3 px-4 py-2 rounded-lg bg-[#244E78] text-white text-xs font-semibold cursor-pointer"
              >
                Show all 18 LGUs
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {sortedLgus.map((lgu) => {
                const meta = ALERT_META[lgu.currentLevel];
                const subCount = subscribers.filter((s) => s.lguId === lgu.id).length;
                return (
                  <button
                    key={lgu.id}
                    type="button"
                    onClick={() => onSelectLgu(lgu.id)}
                    className="text-left rounded-xl bg-[#102033] hover:bg-[#152B44] transition-colors p-4 cursor-pointer flex flex-col justify-between gap-3 border"
                    style={{ borderColor: meta.border }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs text-slate-400 capitalize">
                          {lgu.type === 'city' ? 'Component city' : 'Municipality'} · {lgu.zone.replace('_', ' ')}
                        </div>
                        <h3 className="font-display text-lg font-bold text-white truncate mt-0.5">
                          {lgu.name}
                        </h3>
                      </div>
                      <AlertLevelTag level={lgu.currentLevel} size="sm" solid={lgu.currentLevel === 'Evacuate' || lgu.currentLevel === 'Watch'} />
                    </div>

                    <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[#5B98C3]/15">
                      <div>
                        <div className="text-[11px] text-slate-400">Rain</div>
                        <div className="font-mono-num text-sm font-semibold text-white">
                          {lgu.readings.rainfall.toFixed(1)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-400">River</div>
                        <div className="font-mono-num text-sm font-semibold text-white">
                          {lgu.readings.waterLevel.toFixed(2)}m
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-400">Wind</div>
                        <div className="font-mono-num text-sm font-semibold text-white">
                          {Math.round(lgu.readings.wind)}kph
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-400">
                          {lgu.hasSeismic ? 'RSAM' : 'Subs'}
                        </div>
                        <div className="font-mono-num text-sm font-semibold text-[#7DD3FC]">
                          {lgu.hasSeismic ? Math.round(lgu.readings.seismic) : subCount}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className="text-slate-300 truncate"
                        title={lgu.riverSource ? `${lgu.riverSource}${lgu.riverDischargeM3s != null ? ` (${lgu.riverDischargeM3s.toFixed(2)} m³/s)` : ''}` : undefined}
                      >
                        {lgu.dominantHazard}
                        {lgu.riverDischargeM3s != null ? ` · ${lgu.riverDischargeM3s.toFixed(2)} m³/s` : ''}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#FFD701] font-medium shrink-0">
                        <span>Open</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <SimulationNotice />
      </main>

      <StaffOverviewGuide
        open={guideOpen}
        stepIndex={guideStep}
        onChangeStep={handleChangeGuideStep}
        onClose={() => setGuideOpen(false)}
        onComplete={handleCompleteGuide}
      />
    </div>
  );
}
