/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AgencyFeedItem,
  AlertLevel,
  AlertRecord,
  AlertStatus,
  Barangay,
  ExceptionEvent,
  FeedSources,
  Lgu,
  SeismicEvent,
  SensorNode,
  SirenLog,
  SmsLog,
  StaffAccount,
  Subscriber,
  DataCoverage,
} from './types/ews';
import { buildInitialData } from './data/albaySeed';
import {
  buildBaselineHeadlines,
  evaluateLguLevel,
  getDominantHazard,
  isLevelAtLeast,
} from './utils/thresholds';
import {
  fetchCurrentStaff,
  fetchLiveTelemetry,
  loginStaff,
  logoutStaff,
  logSirenStub,
  sendAlertStub,
} from './services/api';
import { LoginView } from './components/LoginView';
import { PublicRegisterView } from './components/PublicRegisterView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { NeedsActionView } from './components/NeedsActionView';
import { LguOperatorView } from './components/LguOperatorView';
import { RegistryView } from './components/RegistryView';
import { LedwallView } from './components/LedwallView';

type RouteState =
  | { page: 'login' }
  | { page: 'register' }
  | { page: 'ledwall' }
  | { page: 'admin' }
  | { page: 'actions' }
  | { page: 'registry' }
  | { page: 'lgu'; lguId: string };

const STORAGE_KEYS = {
  subscribers: 'albay_ews_subscribers_v2',
  alerts: 'albay_ews_alerts_v2',
  smsLogs: 'albay_ews_sms_logs_v2',
  sirenLogs: 'albay_ews_siren_logs_v2',
  exceptionLog: 'albay_ews_exception_log_v1',
};

function readStoredArray<T>(key: string): T[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeStoredArray<T>(key: string, items: T[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function parseHashRoute(): RouteState {
  const hash = window.location.hash.replace(/^#/, '').trim();
  if (hash === '/ledwall' || hash === 'ledwall') return { page: 'ledwall' };
  if (hash === '/register' || hash === 'register') return { page: 'register' };
  if (hash === '/registry' || hash === 'registry') return { page: 'registry' };
  if (hash === '/admin' || hash === 'admin') return { page: 'admin' };
  if (hash === '/actions' || hash === 'actions') return { page: 'actions' };
  if (hash.startsWith('/lgu/')) {
    const id = hash.slice('/lgu/'.length);
    if (id) return { page: 'lgu', lguId: id };
  }
  return { page: 'login' };
}

function writeHashRoute(route: RouteState) {
  let target = '#/login';
  if (route.page === 'register') target = '#/register';
  else if (route.page === 'ledwall') target = '#/ledwall';
  else if (route.page === 'admin') target = '#/admin';
  else if (route.page === 'actions') target = '#/actions';
  else if (route.page === 'registry') target = '#/registry';
  else if (route.page === 'lgu') target = `#/lgu/${route.lguId}`;
  if (window.location.hash !== target) {
    window.history.pushState(null, '', target);
  }
}

export default function App() {
  const initialRef = useRef<ReturnType<typeof buildInitialData> | null>(null);
  if (!initialRef.current) {
    initialRef.current = buildInitialData();
  }
  const catalog = initialRef.current;

  const [lgus, setLgus] = useState<Lgu[]>(catalog.lgus);
  const [barangays, setBarangays] = useState<Barangay[]>(catalog.barangays);
  const [nodes, setNodes] = useState<SensorNode[]>(catalog.nodes);
  const [subscribers, setSubscribers] = useState<Subscriber[]>(() =>
    readStoredArray<Subscriber>(STORAGE_KEYS.subscribers)
  );
  const [alerts, setAlerts] = useState<AlertRecord[]>(() =>
    readStoredArray<AlertRecord>(STORAGE_KEYS.alerts)
  );
  const [smsLogs, setSmsLogs] = useState<SmsLog[]>(() =>
    readStoredArray<SmsLog>(STORAGE_KEYS.smsLogs)
  );
  const [sirenLogs, setSirenLogs] = useState<SirenLog[]>(() =>
    readStoredArray<SirenLog>(STORAGE_KEYS.sirenLogs)
  );
  const [agencyFeeds, setAgencyFeeds] = useState<AgencyFeedItem[]>([]);
  const [seismicEvents, setSeismicEvents] = useState<SeismicEvent[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncLoading, setSyncLoading] = useState<boolean>(true);
  const [syncError, setSyncError] = useState<string>('');
  const [feedSources, setFeedSources] = useState<FeedSources | null>(null);
  const [dataCoverage, setDataCoverage] = useState<DataCoverage | null>(null);
  // Level changes and station outages seen this session (last 24 h kept)
  const [exceptionLog, setExceptionLog] = useState<ExceptionEvent[]>(() =>
    readStoredArray<ExceptionEvent>(STORAGE_KEYS.exceptionLog)
  );
  const lastLevelsRef = useRef<Map<string, AlertLevel> | null>(null);
  const lastNodeStateRef = useRef<Map<string, boolean> | null>(null);

  const [currentUser, setCurrentUser] = useState<StaffAccount | null>(null);
  // True until the server has told us whether a staff session cookie exists
  const [sessionChecking, setSessionChecking] = useState(true);

  const [route, setRoute] = useState<RouteState>(() => parseHashRoute());

  const [previousRoute, setPreviousRoute] = useState<RouteState>({ page: 'login' });

  // Persist user-created records in localStorage (zero mock seed data)
  useEffect(() => {
    writeStoredArray(STORAGE_KEYS.subscribers, subscribers);
  }, [subscribers]);
  useEffect(() => {
    writeStoredArray(STORAGE_KEYS.alerts, alerts);
  }, [alerts]);
  useEffect(() => {
    writeStoredArray(STORAGE_KEYS.smsLogs, smsLogs);
  }, [smsLogs]);
  useEffect(() => {
    writeStoredArray(STORAGE_KEYS.sirenLogs, sirenLogs);
  }, [sirenLogs]);
  useEffect(() => {
    writeStoredArray(STORAGE_KEYS.exceptionLog, exceptionLog);
  }, [exceptionLog]);

  // Record level changes and station outages after each live sync
  useEffect(() => {
    if (!lastSyncedAt) return;
    const events: ExceptionEvent[] = [];
    const stamp = lastSyncedAt;
    const prevLevels = lastLevelsRef.current;
    for (const l of lgus) {
      const before = prevLevels?.get(l.id);
      if (prevLevels ? before !== undefined && before !== l.currentLevel : l.currentLevel !== 'Normal') {
        events.push({ id: `lvl-${l.id}-${stamp}`, kind: 'level', lguId: l.id, timestamp: stamp, from: before ?? 'Normal', to: l.currentLevel });
      }
    }
    lastLevelsRef.current = new Map(lgus.map((l) => [l.id, l.currentLevel]));
    const prevNodes = lastNodeStateRef.current;
    for (const n of nodes) {
      if (n.type === 'Siren Relay') continue;
      const before = prevNodes?.get(n.id);
      if (prevNodes ? before !== undefined && before !== n.online : !n.online) {
        events.push({ id: `stn-${n.id}-${stamp}`, kind: 'station', lguId: n.lguId, nodeId: n.id, timestamp: stamp, online: n.online });
      }
    }
    lastNodeStateRef.current = new Map(nodes.map((n) => [n.id, n.online]));
    if (events.length) {
      const cutoff = Date.now() - 24 * 3600_000;
      setExceptionLog((prev) => {
        const seen = new Set(prev.map((e) => e.id));
        return [...events.filter((e) => !seen.has(e.id)), ...prev].filter((e) => new Date(e.timestamp).getTime() >= cutoff);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastSyncedAt]);

  const navigate = useCallback((next: RouteState) => {
    setRoute((prev) => {
      if (next.page === 'ledwall') {
        setPreviousRoute(prev);
      }
      return next;
    });
    writeHashRoute(next);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const onHash = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Fetch live telemetry from the weather, river, earthquake and regional feeds
  const syncLiveTelemetry = useCallback(async (force = false) => {
    setSyncLoading(true);
    setSyncError('');
    try {
      const live = await fetchLiveTelemetry(force);
      setAgencyFeeds(live.feeds);
      setSeismicEvents(live.seismicEvents);
      setLastSyncedAt(live.fetchedAt);
      setFeedSources(live.sources);
      setDataCoverage(live.coverage ?? null);

      if (live.errors.length > 0 && live.sources.weather === 'error') {
        setSyncError(live.errors.join(' · '));
      }

      setLgus((prevLgus) => {
        const nextLgus = prevLgus.map((lgu) => {
          const t = live.lguTelemetry[lgu.id];
          if (!t) return lgu;

          const readings = {
            rainfall: t.rainfall,
            waterLevel: t.waterLevel,
            seismic: t.seismic,
            wind: t.wind,
          };
          const evalRes = evaluateLguLevel(readings, lgu.hasSeismic);
          const dominantHazard = getDominantHazard(lgu.zone, evalRes.triggerMetric);
          const headlines = buildBaselineHeadlines(
            lgu.name,
            evalRes.level,
            dominantHazard,
            evalRes.triggerMetric,
            evalRes.triggerValue
          );

          return {
            ...lgu,
            readings,
            currentLevel: evalRes.level,
            dominantHazard,
            rainfallHistory: t.rainfallHistory,
            lastUpdated: t.observedAt,
            headlineEn: headlines.en,
            headlineFil: headlines.fil,
            riverDischargeM3s: t.riverDischargeM3s,
            riverSource: t.riverSource,
            windGustsKph: t.windGustsKph,
            humidityPct: t.humidityPct,
            pressureHpa: t.pressureHpa,
            soilMoisture: t.soilMoisture,
            rainfall24hMm: t.rainfall24hMm,
            dataSourceLabel: `Weather feed · ${t.riverSource}${lgu.hasSeismic ? ' · Earthquake feed' : ''}`,
          };
        });

        const levelByLgu = new Map(nextLgus.map((l) => [l.id, l.currentLevel]));
        setBarangays((prevBrgy) =>
          prevBrgy.map((b) => ({
            ...b,
            status: levelByLgu.get(b.lguId) ?? 'Normal',
          }))
        );

        return nextLgus;
      });

      setNodes((prevNodes) =>
        prevNodes.map((n) => {
          let online = n.online;
          if (n.type === 'Rain Gauge' || n.type === 'Anemometer') {
            online = live.sources.weather !== 'error';
          } else if (n.type === 'Water Level') {
            online = live.sources.weather !== 'error' || live.sources.river !== 'error';
          } else if (n.type === 'Seismic (RSAM)') {
            online = live.sources.seismic !== 'error';
          } else {
            online = true;
          }
          return {
            ...n,
            online,
            lastSeen: online ? live.fetchedAt : n.lastSeen,
          };
        })
      );
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : 'Unable to reach live telemetry sources.');
    } finally {
      setSyncLoading(false);
    }
  }, []);

  useEffect(() => {
    syncLiveTelemetry(false);
    const id = window.setInterval(() => {
      syncLiveTelemetry(false);
    }, 60_000);
    return () => clearInterval(id);
  }, [syncLiveTelemetry]);

  // Restore the staff session (HttpOnly cookie) after a page reload
  useEffect(() => {
    let cancelled = false;
    fetchCurrentStaff().then((account) => {
      if (cancelled) return;
      setCurrentUser(account);
      setSessionChecking(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSignIn = useCallback(
    async (username: string, password: string) => {
      const account = await loginStaff(username, password);
      setCurrentUser(account);
      if (account.role === 'admin') {
        navigate({ page: 'actions' });
      } else if (account.lguId) {
        navigate({ page: 'lgu', lguId: account.lguId });
      }
    },
    [navigate]
  );

  const handleSignOut = useCallback(() => {
    void logoutStaff();
    setCurrentUser(null);
    navigate({ page: 'login' });
  }, [navigate]);

  const handleRegisterSubscriber = useCallback(
    (payload: {
      name?: string;
      phone: string;
      lguId: string;
      barangayId: string;
      minLevel: AlertLevel;
    }): Subscriber => {
      const sub: Subscriber = {
        id: `sub-${Date.now()}`,
        name: payload.name,
        phone: payload.phone,
        lguId: payload.lguId,
        barangayId: payload.barangayId,
        minLevel: payload.minLevel,
        createdAt: new Date().toISOString(),
      };
      setSubscribers((prev) => [sub, ...prev]);
      return sub;
    },
    []
  );

  const handleIssueAlert = useCallback(
    async (payload: {
      lguId: string;
      barangay: string;
      level: AlertLevel;
      trigger: string;
      advisoryText: string;
      advisoryTextFil: string;
      smsText: string;
      status: AlertStatus;
      sirenNodeId: string;
    }) => {
      const nowIso = new Date().toISOString();
      const issuer = currentUser?.displayName ?? 'MDRRMO Officer';

      const newAlert: AlertRecord = {
        id: `alt-${Date.now()}`,
        lguId: payload.lguId,
        barangay: payload.barangay,
        level: payload.level,
        trigger: payload.trigger,
        advisoryText: payload.advisoryText,
        advisoryTextFil: payload.advisoryTextFil,
        smsText: payload.smsText,
        issuedBy: issuer,
        timestamp: nowIso,
        status: payload.status,
      };
      setAlerts((prev) => [newAlert, ...prev]);

      const matching = subscribers.filter(
        (s) =>
          s.lguId === payload.lguId &&
          (payload.status === 'Stand-down' || isLevelAtLeast(payload.level, s.minLevel))
      );

      try {
        await sendAlertStub(
          payload.lguId,
          payload.smsText,
          matching.map((m) => m.phone)
        );
      } catch {
        // Still record locally
      }

      let sirenLogged = false;
      try {
        const entry = await logSirenStub(
          payload.sirenNodeId,
          payload.lguId,
          payload.level,
          issuer
        );
        setSirenLogs((prev) => [entry, ...prev]);
        sirenLogged = true;
      } catch {
        const localEntry: SirenLog = {
          id: `srn-${Date.now()}`,
          nodeId: payload.sirenNodeId,
          lguId: payload.lguId,
          level: payload.level,
          triggeredBy: issuer,
          timestamp: nowIso,
        };
        setSirenLogs((prev) => [localEntry, ...prev]);
        sirenLogged = true;
      }

      if (matching.length > 0) {
        const logs: SmsLog[] = matching.map((sub, i) => ({
          id: `sms-${Date.now()}-${i}`,
          subscriberId: sub.id,
          phone: sub.phone,
          lguId: payload.lguId,
          text: payload.smsText,
          timestamp: nowIso,
          status: 'Pilot - Logged (No SMS Gateway)',
        }));
        setSmsLogs((prev) => [...logs, ...prev]);
      }

      return { smsCount: matching.length, sirenLogged };
    },
    [currentUser, subscribers]
  );

  if (route.page === 'ledwall') {
    return (
      <LedwallView
        lgus={lgus}
        alerts={alerts}
        lastSyncedAt={lastSyncedAt}
        onExit={() => {
          if (currentUser) {
            navigate(
              currentUser.role === 'admin'
                ? previousRoute.page === 'admin' ||
                  previousRoute.page === 'actions' ||
                  previousRoute.page === 'lgu' ||
                  previousRoute.page === 'registry'
                  ? previousRoute
                  : { page: 'admin' }
                : { page: 'lgu', lguId: currentUser.lguId! }
            );
          } else {
            navigate(previousRoute.page === 'register' ? { page: 'register' } : { page: 'login' });
          }
        }}
      />
    );
  }

  if (route.page === 'register') {
    return (
      <PublicRegisterView
        lgus={lgus}
        barangays={barangays}
        onRegister={handleRegisterSubscriber}
        onBackToLogin={() => navigate({ page: 'login' })}
        onOpenLedwall={() => navigate({ page: 'ledwall' })}
      />
    );
  }

  if (!currentUser && sessionChecking) {
    return (
      <div className="min-h-screen bg-[#060E18] flex items-center justify-center text-sm text-slate-400">
        Checking sign-in…
      </div>
    );
  }

  if (!currentUser) {
    return (
      <LoginView
        accounts={catalog.staffAccounts}
        lgus={lgus}
        onSignIn={handleSignIn}
        onOpenPublicSms={() => navigate({ page: 'register' })}
        onOpenLedwall={() => navigate({ page: 'ledwall' })}
      />
    );
  }

  if (currentUser.role === 'lgu' && currentUser.lguId) {
    const ownedLgu = lgus.find((l) => l.id === currentUser.lguId) ?? lgus[0];
    return (
      <LguOperatorView
        currentUser={currentUser}
        lgu={ownedLgu}
        allLgus={lgus}
        barangays={barangays}
        nodes={nodes}
        subscribers={subscribers}
        alerts={alerts}
        seismicEvents={seismicEvents}
        dataCoverage={dataCoverage}
        onBackToAdmin={() => {}}
        onOpenRegistry={() => {}}
        onLaunchLedwall={() => navigate({ page: 'ledwall' })}
        onSignOut={handleSignOut}
        onIssueAlert={handleIssueAlert}
      />
    );
  }

  if (route.page === 'registry') {
    return (
      <RegistryView
        currentUser={currentUser}
        lgus={lgus}
        barangays={barangays}
        subscribers={subscribers}
        smsLogs={smsLogs}
        sirenLogs={sirenLogs}
        onBackToAdmin={() => navigate({ page: 'admin' })}
        onOpenActions={() => navigate({ page: 'actions' })}
        onLaunchLedwall={() => navigate({ page: 'ledwall' })}
        onSignOut={handleSignOut}
      />
    );
  }

  if (route.page === 'lgu') {
    const selectedLgu = lgus.find((l) => l.id === route.lguId) ?? lgus[0];
    return (
      <LguOperatorView
        currentUser={currentUser}
        lgu={selectedLgu}
        allLgus={lgus}
        barangays={barangays}
        nodes={nodes}
        subscribers={subscribers}
        alerts={alerts}
        seismicEvents={seismicEvents}
        dataCoverage={dataCoverage}
        onBackToAdmin={() => navigate({ page: 'admin' })}
        onOpenActions={() => navigate({ page: 'actions' })}
        onOpenRegistry={() => navigate({ page: 'registry' })}
        onLaunchLedwall={() => navigate({ page: 'ledwall' })}
        onSignOut={handleSignOut}
        onIssueAlert={handleIssueAlert}
      />
    );
  }

  if (route.page === 'actions') {
    return (
      <NeedsActionView
        currentUser={currentUser}
        lgus={lgus}
        barangays={barangays}
        nodes={nodes}
        alerts={alerts}
        subscribers={subscribers}
        exceptionLog={exceptionLog}
        feedSources={feedSources}
        dataCoverage={dataCoverage}
        lastSyncedAt={lastSyncedAt}
        syncLoading={syncLoading}
        syncError={syncError}
        onRefreshFeeds={() => syncLiveTelemetry(true)}
        onSelectLgu={(lguId) => navigate({ page: 'lgu', lguId })}
        onOpenOverview={() => navigate({ page: 'admin' })}
        onOpenRegistry={() => navigate({ page: 'registry' })}
        onLaunchLedwall={() => navigate({ page: 'ledwall' })}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <AdminDashboardView
      currentUser={currentUser}
      lgus={lgus}
      nodes={nodes}
      subscribers={subscribers}
      alerts={alerts}
      agencyFeeds={agencyFeeds}
      seismicEvents={seismicEvents}
      dataCoverage={dataCoverage}
      lastSyncedAt={lastSyncedAt}
      syncLoading={syncLoading}
      syncError={syncError}
      onRefreshFeeds={() => syncLiveTelemetry(true)}
      onSelectLgu={(lguId) => navigate({ page: 'lgu', lguId })}
      onOpenRegistry={() => navigate({ page: 'registry' })}
      onOpenActions={() => navigate({ page: 'actions' })}
      onLaunchLedwall={() => navigate({ page: 'ledwall' })}
      onSignOut={handleSignOut}
    />
  );
}
