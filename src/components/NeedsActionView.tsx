import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type {
  AlertLevel,
  AlertRecord,
  Barangay,
  ExceptionEvent,
  FeedSources,
  Lgu,
  MetricKey,
  SensorNode,
  StaffAccount,
  Subscriber,
  DataCoverage,
} from '../types/ews';
import { DataCoverageNote } from './DataCoverageNote';
import { ALERT_META, DEFAULT_THRESHOLDS, isLevelAtLeast, scoreMetric } from '../utils/thresholds';
import { AppHeader } from './AppHeader';
import { AlertLevelTag } from './AlertBadge';

/**
 * "Needs action" — the provincial duty officer's first screen.
 * Everything here is derived from live app state: LGU levels and readings,
 * issued advisories, sensor node status and the session exception log.
 */

// Pilot response deadlines. Replace with the PDRRMO's official SOP values.
const DEADLINES = {
  issueAlertMin: 30, // advisory due within 30 min of an LGU reaching Alert/Evacuate
  issueWatchMin: 60, // advisory due within 60 min of reaching Watch
  updateEveryMin: 180, // Watch+ advisories updated every 3 h
  standDownMin: 60, // stand-down due within 60 min of dropping below Watch
  stationMin: 120, // offline station looked at within 2 h
};
const STATION_GOAL = 2;
const TIMELINE_HOURS = 12;

// The app's emergency-operations palette (see src/index.css)
const C = {
  paper: '#060E18', // page canvas
  surface: '#102033', // cards, drawer, palette
  raised: '#162D48', // selected / hover
  ink: '#F5F7FA',
  muted: '#94A3B8',
  line: 'rgba(91, 152, 195, 0.25)',
  accent: ALERT_META.Alert.hex, // needs action
  accentText: ALERT_META.Alert.textOnDark,
  slate: '#7DD3FC', // information, links
  gold: '#FFD701',
  good: '#4ADE80',
  skeleton: '#1B3350',
};
const SERIF = 'var(--font-display)';
const MONO = 'var(--font-mono)';
const SANS = 'var(--font-sans)';
const card: CSSProperties = { background: C.surface, border: `1px solid ${C.line}`, borderRadius: 12 };

const METRIC_LABEL: Record<MetricKey, { en: string; fil: string }> = {
  rainfall: { en: 'Rainfall', fil: 'ulan' },
  waterLevel: { en: 'River level', fil: 'antas ng ilog' },
  seismic: { en: 'Volcanic quakes (RSAM)', fil: 'lindol ng bulkan (RSAM)' },
  wind: { en: 'Wind speed', fil: 'hangin' },
};
const ZONES = [
  ['all', 'All zones'],
  ['mayon_ring', 'Mayon ring'],
  ['coastal', 'Coastal'],
  ['inland_upland', 'Inland upland'],
] as const;
const ZONE_LABEL: Record<string, string> = { mayon_ring: 'Mayon ring', coastal: 'Coastal', inland_upland: 'Inland upland' };
const LEVELS: AlertLevel[] = ['Normal', 'Advisory', 'Watch', 'Alert', 'Evacuate'];
const RESOLVED_KEY = 'albay_ews_needs_action_resolved_v1';
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

type TaskType = 'threshold' | 'advisory' | 'station';
type TypeFilter = 'all' | TaskType;
type ZoneFilter = (typeof ZONES)[number][0];

interface Task {
  id: string;
  type: TaskType;
  lguId: string;
  title: string;
  owner: string;
  due: number; // epoch ms
  action: string;
}

type Drawer = { kind: 'lgu'; id: string } | { kind: 'task'; id: string } | { kind: 'event'; id: string } | null;

interface NeedsActionViewProps {
  currentUser: StaffAccount;
  lgus: Lgu[];
  barangays: Barangay[];
  nodes: SensorNode[];
  alerts: AlertRecord[];
  subscribers: Subscriber[];
  exceptionLog: ExceptionEvent[];
  feedSources: FeedSources | null;
  dataCoverage: DataCoverage | null;
  lastSyncedAt: string | null;
  syncLoading: boolean;
  syncError: string;
  onRefreshFeeds: () => void;
  onSelectLgu: (lguId: string) => void;
  onOpenOverview: () => void;
  onOpenRegistry: () => void;
  onLaunchLedwall: () => void;
  onSignOut: () => void;
}

// ---------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------
const pad = (n: number) => String(Math.floor(n)).padStart(2, '0');
function phTime(ms: number, seconds = false): string {
  return new Date(ms).toLocaleTimeString('en-PH', {
    timeZone: 'Asia/Manila',
    hour: '2-digit',
    minute: '2-digit',
    ...(seconds ? { second: '2-digit' } : {}),
    hour12: false,
  });
}
function duration(ms: number): string {
  const mins = Math.abs(ms) / 60000;
  if (mins >= 60) return `${Math.floor(mins / 60)}h ${pad(mins % 60)}m`;
  return `${Math.floor(mins)}m ${pad((Math.abs(ms) / 1000) % 60)}s`;
}
function officeFor(lgu: Lgu | undefined): string {
  if (!lgu) return 'PDRRMO duty desk';
  return `${lgu.name.replace(' City', '')} ${lgu.type === 'city' ? 'CDRRMO' : 'MDRRMO'}`;
}
function listJoin(xs: string[], and: string): string {
  return xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${and} ${xs[xs.length - 1]}`;
}
function readResolved(): string[] {
  try {
    const raw = window.localStorage.getItem(RESOLVED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

interface MetricView {
  key: MetricKey;
  value: number;
  unit: string;
  level: AlertLevel;
  limitLevel: AlertLevel; // the level whose limit we compare against
  limit: number;
  over: boolean;
  pct: number;
}

/** The metric closest to (or furthest past) a limit drives the LGU's row. */
function drivingMetric(lgu: Lgu): MetricView {
  const keys: MetricKey[] = lgu.hasSeismic ? ['rainfall', 'waterLevel', 'seismic', 'wind'] : ['rainfall', 'waterLevel', 'wind'];
  const views = keys.map((key) => {
    const t = DEFAULT_THRESHOLDS[key];
    const value = lgu.readings[key] ?? 0;
    const level = scoreMetric(value, t);
    const steps: Array<[AlertLevel, number]> = [['Advisory', t.advisory], ['Watch', t.watch], ['Alert', t.alert], ['Evacuate', t.evacuate]];
    // over the limit of the level it is at, else compare with the next limit
    const reached = steps.filter(([, v]) => value >= v).pop();
    const next = steps.find(([, v]) => value < v);
    // Watch or higher: how far past that limit. Below Watch: how far to the next limit.
    const [limitLevel, limit] = reached && isLevelAtLeast(reached[0], 'Watch') ? reached : next ?? steps[3];
    const over = value >= limit;
    return { key, value, unit: t.unit, level, limitLevel, limit, over, pct: Math.round(((value - limit) / limit) * 100) };
  });
  return views.sort((a, b) => LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level) || b.value / b.limit - a.value / a.limit)[0];
}

// ---------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------
export function NeedsActionView(props: NeedsActionViewProps) {
  const { lgus, barangays, nodes, alerts, subscribers, exceptionLog, feedSources, lastSyncedAt, syncLoading, syncError } = props;
  const [now, setNow] = useState(() => Date.now());
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [zone, setZone] = useState<ZoneFilter>('all');
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [resolved, setResolved] = useState<string[]>(readResolved);
  const [lastResolved, setLastResolved] = useState<string | null>(null);
  const [bannerHidden, setBannerHidden] = useState(false);
  const paletteInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    try {
      window.localStorage.setItem(RESOLVED_KEY, JSON.stringify(resolved.slice(-300)));
    } catch {
      /* ignore quota */
    }
  }, [resolved]);
  // Cmd/Ctrl+K opens the command palette; Escape closes overlays
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen(true);
        setQuery('');
      } else if (e.key === 'Escape') {
        setPaletteOpen(false);
        setDrawer(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => {
    if (paletteOpen) paletteInput.current?.focus();
  }, [paletteOpen]);
  useEffect(() => setBannerHidden(false), [lastSyncedAt]);

  const loading = syncLoading && !lastSyncedAt;
  const lguById = useMemo(() => new Map(lgus.map((l) => [l.id, l])), [lgus]);
  const inZone = (lguId: string) => zone === 'all' || lguById.get(lguId)?.zone === zone;
  const inType = (t: TaskType) => typeFilter === 'all' || typeFilter === t;

  // When did each LGU reach its current level? (from the exception log)
  const levelSince = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lgus) {
      const ev = exceptionLog.find((e) => e.kind === 'level' && e.lguId === l.id && e.to === l.currentLevel);
      m.set(l.id, ev ? new Date(ev.timestamp).getTime() : new Date(l.lastUpdated).getTime());
    }
    return m;
  }, [lgus, exceptionLog]);

  // ---------------- Tasks (triage queue) ----------------
  const allTasks = useMemo<Task[]>(() => {
    const tasks: Task[] = [];
    for (const l of lgus) {
      const since = levelSince.get(l.id) ?? now;
      const latest = alerts
        .filter((a) => a.lguId === l.id)
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];
      const latestAt = latest ? new Date(latest.timestamp).getTime() : 0;
      const latestActive = latest && latest.status !== 'Stand-down';
      const office = officeFor(l);
      const exposed = barangays.filter((b) => b.lguId === l.id).map((b) => b.name);
      const subs = subscribers.filter((s) => s.lguId === l.id && isLevelAtLeast(l.currentLevel, s.minLevel)).length;

      if (isLevelAtLeast(l.currentLevel, 'Watch')) {
        const needsIssue = !latestActive || latestAt < since || !isLevelAtLeast(latest!.level, l.currentLevel);
        if (needsIssue) {
          const isAlert = isLevelAtLeast(l.currentLevel, 'Alert');
          tasks.push({
            id: `issue-${l.id}-${l.currentLevel}-${since}`,
            type: 'threshold',
            lguId: l.id,
            title: `Issue ${l.currentLevel} advisory · ${l.name}`,
            owner: `${office} duty desk`,
            due: since + (isAlert ? DEADLINES.issueAlertMin : DEADLINES.issueWatchMin) * 60000,
            action: `Draft and confirm the bilingual ${l.currentLevel} advisory for ${listJoin(exposed.slice(0, 3), 'and')}. It will be logged to ${subs} matching SMS subscriber${subs === 1 ? '' : 's'}.`,
          });
        } else {
          tasks.push({
            id: `update-${latest!.id}`,
            type: 'advisory',
            lguId: l.id,
            title: `Update ${latest!.level} advisory · ${l.name}`,
            owner: `${office} duty desk`,
            due: latestAt + DEADLINES.updateEveryMin * 60000,
            action: `Conditions are still at ${l.currentLevel} (${l.dominantHazard}). Re-issue the advisory with current readings before the 3-hour update is due.`,
          });
        }
      } else if (latestActive && isLevelAtLeast(latest!.level, 'Watch')) {
        tasks.push({
          id: `standdown-${latest!.id}`,
          type: 'advisory',
          lguId: l.id,
          title: `Issue stand-down · ${l.name}`,
          owner: `${office} duty desk`,
          due: Math.max(since, latestAt) + DEADLINES.standDownMin * 60000,
          action: `${l.name} has dropped to ${l.currentLevel}, but its ${latest!.level} advisory is still active. Confirm conditions and issue a stand-down.`,
        });
      }
    }

    // Stations: group by data source when several go down together
    const offline = nodes.filter((n) => n.type !== 'Siren Relay' && !n.online);
    const bySource = new Map<string, SensorNode[]>();
    offline.forEach((n) => bySource.set(n.source, [...(bySource.get(n.source) ?? []), n]));
    for (const [source, list] of bySource) {
      const lastSeen = Math.min(...list.map((n) => new Date(n.lastSeen).getTime()));
      if (list.length > 2) {
        tasks.push({
          id: `feed-${source}-${lastSeen}`,
          type: 'station',
          lguId: list[0].lguId,
          title: `Restore ${source} (${list.length} stations)`,
          owner: 'PDRRMO ICT desk',
          due: lastSeen + DEADLINES.stationMin * 60000,
          action: `${list.length} stations using ${source} stopped reporting. Check the service status, then switch affected LGUs to manual reports by radio if it stays down.`,
        });
      } else {
        list.forEach((n) =>
          tasks.push({
            id: `node-${n.id}-${n.lastSeen}`,
            type: 'station',
            lguId: n.lguId,
            title: `Check station ${n.id}`,
            owner: `${officeFor(lguById.get(n.lguId))} · PDRRMO ICT`,
            due: new Date(n.lastSeen).getTime() + DEADLINES.stationMin * 60000,
            action: `${n.type} at ${n.location} (${source}) is not reporting. Ask the LGU to read the manual gauge and report by radio.`,
          })
        );
      }
    }
    return tasks;
    // `now` is intentionally left out: tasks change with data, not with the clock
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lgus, alerts, nodes, barangays, subscribers, levelSince, lguById]);

  const openTasks = allTasks.filter((t) => !resolved.includes(t.id));
  const shownTasks = openTasks.filter((t) => inType(t.type) && inZone(t.lguId)).sort((a, b) => a.due - b.due);
  const resolveTask = (id: string) => {
    setResolved((prev) => [...prev, id]);
    setLastResolved(id);
    setDrawer(null);
  };

  // ---------------- Counters ----------------
  const watchPlus = lgus.filter((l) => isLevelAtLeast(l.currentLevel, 'Watch'));
  const lateAdvisories = openTasks.filter((t) => t.type !== 'station' && t.due < now);
  const sensorNodes = nodes.filter((n) => n.type !== 'Siren Relay');
  const offlineNodes = sensorNodes.filter((n) => !n.online);
  const worst = [...lgus].sort((a, b) => LEVELS.indexOf(b.currentLevel) - LEVELS.indexOf(a.currentLevel))[0];
  const counters: Array<{ key: TaskType; label: string; hint: string; value: number; of: string; goal: string; delta: string; bad: boolean; badColor: string }> = [
    {
      key: 'threshold',
      label: 'LGUs at Watch or higher',
      hint: 'Over the limit',
      value: watchPlus.length,
      of: `of ${lgus.length}`,
      goal: '0',
      delta: watchPlus.length ? `highest: ${worst.name} (${worst.currentLevel})` : 'goal met',
      bad: watchPlus.length > 0,
      badColor: ALERT_META[worst.currentLevel].textOnDark,
    },
    {
      key: 'advisory',
      label: 'Late advisories',
      hint: 'Advisories',
      value: lateAdvisories.length,
      of: `of ${openTasks.filter((t) => t.type !== 'station').length} due`,
      goal: '0',
      delta: lateAdvisories.length ? `${lateAdvisories.length} over goal` : 'goal met',
      bad: lateAdvisories.length > 0,
      badColor: ALERT_META.Alert.textOnDark,
    },
    {
      key: 'station',
      label: 'Stations not reporting',
      hint: 'Stations',
      value: offlineNodes.length,
      of: `of ${sensorNodes.length}`,
      goal: `${STATION_GOAL} or fewer`,
      delta: offlineNodes.length > STATION_GOAL ? `${offlineNodes.length - STATION_GOAL} over goal` : 'goal met',
      bad: offlineNodes.length > STATION_GOAL,
      badColor: ALERT_META.Watch.textOnDark,
    },
  ];

  // ---------------- Bilingual summary ----------------
  const atAlert = lgus.filter((l) => isLevelAtLeast(l.currentLevel, 'Alert'));
  const atWatch = lgus.filter((l) => l.currentLevel === 'Watch');
  const filName = (n: string) => (n.endsWith(' City') ? `Lungsod ng ${n.replace(' City', '')}` : n);
  let summaryEn = `All ${lgus.length} LGUs are below Watch. No action is needed right now.`;
  let summaryFil = `Lahat ng ${lgus.length} LGU ay mas mababa sa Watch. Walang kailangang aksyon sa ngayon.`;
  if (atAlert.length || atWatch.length) {
    summaryEn = [
      atAlert.length ? `${listJoin(atAlert.map((l) => l.name), 'and')} ${atAlert.length > 1 ? 'are' : 'is'} at ${atAlert.length > 1 ? 'Alert or higher' : atAlert[0].currentLevel}.` : '',
      atWatch.length ? `${listJoin(atWatch.map((l) => l.name), 'and')} ${atWatch.length > 1 ? 'are' : 'is'} at Watch.` : '',
    ].filter(Boolean).join(' ');
    summaryFil = [
      atAlert.length ? `Nasa ${atAlert.length > 1 ? 'Alert o mas mataas' : atAlert[0].currentLevel} ang ${listJoin(atAlert.map((l) => filName(l.name)), 'at')}.` : '',
      atWatch.length ? `Nasa Watch ang ${listJoin(atWatch.map((l) => filName(l.name)), 'at')}.` : '',
    ].filter(Boolean).join(' ');
  }

  // ---------------- Variance table ----------------
  const rows = lgus
    .filter((l) => inZone(l.id))
    .map((l) => ({ lgu: l, m: drivingMetric(l) }))
    .filter(({ lgu, m }) => lgu.currentLevel !== 'Normal' || m.value / m.limit >= 0.6)
    .sort((a, b) => LEVELS.indexOf(b.lgu.currentLevel) - LEVELS.indexOf(a.lgu.currentLevel) || b.m.value / b.m.limit - a.m.value / a.m.limit);
  const quietCount = lgus.filter((l) => inZone(l.id)).length - rows.length;

  // ---------------- Timeline ----------------
  const windowStart = now - TIMELINE_HOURS * 3600_000;
  const xPct = (ms: number) => Math.max(0, Math.min(100, ((ms - windowStart) / (TIMELINE_HOURS * 3600_000)) * 100));
  type TLEvent = { id: string; lane: TaskType; at: number; label: string; breach: boolean; lguId: string };
  const tlEvents: TLEvent[] = [];
  for (const e of exceptionLog) {
    const at = new Date(e.timestamp).getTime();
    if (at < windowStart || !inZone(e.lguId)) continue;
    const name = lguById.get(e.lguId)?.name ?? e.lguId;
    if (e.kind === 'level' && e.to) {
      tlEvents.push({ id: e.id, lane: 'threshold', at, label: `${name} → ${e.to}`, breach: isLevelAtLeast(e.to, 'Watch'), lguId: e.lguId });
    } else if (e.kind === 'station') {
      tlEvents.push({ id: e.id, lane: 'station', at, label: `${e.nodeId} ${e.online ? 'back online' : 'stopped reporting'}`, breach: !e.online, lguId: e.lguId });
    }
  }
  for (const a of alerts) {
    const at = new Date(a.timestamp).getTime();
    if (at < windowStart || !inZone(a.lguId)) continue;
    const name = lguById.get(a.lguId)?.name ?? a.lguId;
    tlEvents.push({ id: `adv-${a.id}`, lane: 'advisory', at, label: `${name} ${a.status === 'Stand-down' ? 'stand-down' : `${a.level} advisory`} issued`, breach: false, lguId: a.lguId });
  }
  for (const t of openTasks) {
    if (t.type === 'station' || t.due > now || t.due < windowStart || !inZone(t.lguId)) continue;
    tlEvents.push({ id: `miss-${t.id}`, lane: 'advisory', at: t.due, label: `${t.title.split(' · ')[1] ?? ''} deadline missed`, breach: true, lguId: t.lguId });
  }
  // Annotate breaches where there is room: up to 2 rows of notes per lane
  const LANE_PX = 640;
  const laneNotes = new Map<string, { row: number; right: boolean }>();
  (['threshold', 'advisory', 'station'] as TaskType[]).forEach((lane) => {
    const rowsEnd = [-Infinity, -Infinity];
    tlEvents
      .filter((e) => e.lane === lane && e.breach)
      .sort((a, b) => a.at - b.at)
      .forEach((e) => {
        const x = (xPct(e.at) / 100) * LANE_PX;
        const w = e.label.length * 6.2 + 40;
        const right = x + w > LANE_PX;
        const start = right ? x - w : x;
        const row = rowsEnd.findIndex((end) => start > end + 8);
        if (row >= 0) {
          rowsEnd[row] = right ? x : x + w;
          laneNotes.set(e.id, { row, right });
        }
      });
  });

  // ---------------- Map ----------------
  const lats = lgus.map((l) => l.lat);
  const lngs = lgus.map((l) => l.lng);
  const [minLat, maxLat, minLng, maxLng] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  const MAP_W = 320;
  const MAP_H = 190;
  const mx = (lng: number) => 14 + ((lng - minLng) / (maxLng - minLng || 1)) * (MAP_W - 28);
  const my = (lat: number) => 12 + ((maxLat - lat) / (maxLat - minLat || 1)) * (MAP_H - 30);
  const placed: Array<[number, number, number, number]> = [];
  const mapDots = lgus.map((l) => {
    const x = mx(l.lng);
    const y = my(l.lat);
    let label: { left: number; top: number } | null = null;
    const anyRaised = lgus.some((o) => isLevelAtLeast(o.currentLevel, 'Watch'));
    if (isLevelAtLeast(l.currentLevel, 'Watch') || (!anyRaised && l.type === 'city')) {
      const w = l.name.replace(' City', '').length * 6.4;
      const candidates = [
        { left: x + 9, top: y - 8 },
        { left: x - 9 - w, top: y - 8 },
        { left: x - w / 2, top: y + 8 },
        { left: x - w / 2, top: y - 22 },
      ];
      label =
        candidates.find(
          (c) =>
            c.left >= 0 &&
            c.left + w <= MAP_W &&
            !placed.some(([l2, t2, w2, h2]) => c.left < l2 + w2 && c.left + w > l2 && c.top < t2 + h2 && c.top + 14 > t2) &&
            !lgus.some((o) => o.id !== l.id && Math.abs(mx(o.lng) - (c.left + w / 2)) < w / 2 + 4 && Math.abs(my(o.lat) - (c.top + 7)) < 9)
        ) ?? null;
      if (label) placed.push([label.left, label.top, w, 14]);
    }
    return { l, x, y, label, dim: zone !== 'all' && l.zone !== zone };
  });

  // ---------------- Sync banner ----------------
  const sourceNames: Record<string, string> = { weather: 'Weather', river: 'River', seismic: 'Earthquake', regional: 'Regional disaster' };
  const downSources = feedSources ? Object.entries(feedSources).filter(([, v]) => v === 'error').map(([k]) => sourceNames[k] ?? k) : [];
  const backupSources = feedSources ? Object.entries(feedSources).filter(([, v]) => v === 'backup').map(([k]) => sourceNames[k] ?? k) : [];
  const showBanner = !loading && !bannerHidden && (downSources.length > 0 || backupSources.length > 0 || Boolean(syncError));
  const okSources = feedSources ? Object.values(feedSources).filter((v) => v !== 'error').length : 0;

  // ---------------- Command palette ----------------
  const commands = [
    ...(['threshold', 'advisory', 'station'] as TaskType[]).map((k) => ({
      label: `Show: ${{ threshold: 'Over the limit', advisory: 'Advisories', station: 'Stations' }[k]}`,
      group: 'Filter',
      run: () => setTypeFilter(k),
    })),
    ...lgus.map((l) => ({ label: `Open ${l.name}`, group: l.currentLevel, run: () => props.onSelectLgu(l.id) })),
    ...offlineNodes.map((n) => ({ label: `Station ${n.id}`, group: 'Station', run: () => setDrawer({ kind: 'lgu', id: n.lguId }) })),
    { label: 'Overview map', group: 'Go to', run: props.onOpenOverview },
    { label: 'Subscriber registry & SMS log', group: 'Go to', run: props.onOpenRegistry },
    { label: 'Launch LED wall', group: 'Go to', run: props.onLaunchLedwall },
    { label: 'Refresh live data', group: 'Action', run: props.onRefreshFeeds },
  ];
  const q = query.trim().toLowerCase();
  const shownCommands = commands.filter((c) => !q || c.label.toLowerCase().includes(q)).slice(0, 9);
  const runCommand = (c: (typeof commands)[number]) => {
    setPaletteOpen(false);
    setQuery('');
    c.run();
  };

  // ---------------- Drawer content ----------------
  const drawerLgu: Lgu | undefined =
    drawer?.kind === 'lgu'
      ? lguById.get(drawer.id)
      : drawer?.kind === 'task'
        ? lguById.get(allTasks.find((t) => t.id === drawer.id)?.lguId ?? '')
        : drawer?.kind === 'event'
          ? lguById.get(tlEvents.find((e) => e.id === drawer.id)?.lguId ?? '')
          : undefined;
  const drawerTask: Task | undefined =
    drawer?.kind === 'task'
      ? allTasks.find((t) => t.id === drawer.id)
      : drawerLgu
        ? openTasks.find((t) => t.lguId === drawerLgu.id)
        : undefined;
  const drawerEvent = drawer?.kind === 'event' ? tlEvents.find((e) => e.id === drawer.id) : undefined;

  const chip = (on: boolean): CSSProperties => ({
    minHeight: 36,
    padding: '0 14px',
    border: `1px solid ${on ? C.gold : 'rgba(91, 152, 195, 0.35)'}`,
    borderRadius: 8,
    background: on ? '#244E78' : C.surface,
    color: on ? '#FFFFFF' : '#CBD5E1',
    fontSize: 13,
    fontWeight: 500,
    cursor: 'pointer',
  });
  const levelMark = (lv: AlertLevel, size = 9): CSSProperties => ({
    display: 'inline-block',
    width: size,
    height: size,
    boxSizing: 'border-box',
    flex: 'none',
    ...(lv === 'Advisory'
      ? { border: `2px solid ${ALERT_META.Advisory.hex}`, background: C.paper }
      : { background: ALERT_META[lv].hex }),
  });
  const thStyle: CSSProperties = { textAlign: 'left', fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.03em', color: C.muted, padding: '10px 8px 8px', borderBottom: `1px solid ${C.line}` };
  const td: CSSProperties = { padding: '9px 8px', borderBottom: `1px solid ${C.line}`, verticalAlign: 'top' };
  const h2: CSSProperties = { margin: 0, fontFamily: SERIF, fontSize: 18, fontWeight: 700 };
  const resolvedTask = lastResolved ? allTasks.find((t) => t.id === lastResolved) : undefined;

  return (
    <div style={{ minHeight: '100vh', background: C.paper, color: C.ink, fontFamily: SANS, fontSize: 13, lineHeight: 1.45 }}>
      <AppHeader
        currentUser={props.currentUser}
        activePage="actions"
        subtitle="Provincial Operations Center · Needs action"
        onNavigateActions={() => {}}
        onNavigateAdmin={props.onOpenOverview}
        onNavigateRegistry={props.onOpenRegistry}
        onLaunchLedwall={props.onLaunchLedwall}
        onSignOut={props.onSignOut}
      />

      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 pb-14">
        {/* Title */}
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2 mb-4">
          <div>
            <p style={{ margin: '0 0 4px', fontSize: 12, fontWeight: 600, color: '#E6AE46' }}>Province of Albay · PDRRMO Duty Officer</p>
            <h1 style={{ margin: 0, fontFamily: SERIF, fontSize: 30, fontWeight: 700, letterSpacing: '-0.01em', lineHeight: 1.15 }}>What needs action now</h1>
            <p style={{ margin: '6px 0 0', color: C.muted, fontFamily: MONO, fontSize: 12 }}>
              Now {phTime(now, true)} PHT · {syncLoading ? 'Updating live data…' : lastSyncedAt ? `Live data ${phTime(new Date(lastSyncedAt).getTime())} · ${okSources} of 4 sources` : 'Waiting for data'} · {lgus.length} LGUs · {sensorNodes.length} stations
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => { setPaletteOpen(true); setQuery(''); }}
              aria-label="Open command palette"
              className="flex items-center gap-2.5 px-3 text-left cursor-pointer rounded-lg hover:bg-[#162D48]"
              style={{ minHeight: 42, minWidth: 260, background: C.surface, border: `1px solid ${C.line}`, color: '#CBD5E1', fontSize: 13 }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              <span className="flex-1">Jump to LGU, station or action</span>
              <kbd style={{ fontFamily: MONO, fontSize: 11, border: `1px solid ${C.line}`, padding: '1px 6px', borderRadius: 4, color: C.ink }}>{IS_MAC ? '⌘K' : 'Ctrl K'}</kbd>
            </button>
            <button
              type="button"
              onClick={props.onRefreshFeeds}
              disabled={syncLoading}
              className="rounded-lg hover:bg-[#162D48] disabled:opacity-60 cursor-pointer"
              style={{ minHeight: 42, padding: '0 14px', background: C.surface, border: `1px solid ${C.line}`, color: C.ink, fontSize: 13, fontWeight: 500 }}
            >
              {syncLoading ? 'Updating…' : 'Refresh live data'}
            </button>
          </div>
        </div>

        {/* Bilingual summary */}
        <div className="flex flex-wrap gap-x-7 gap-y-2 mb-4" style={{ ...card, padding: '12px 18px', borderLeft: `4px solid ${atAlert.length ? ALERT_META[atAlert[0].currentLevel].hex : atWatch.length ? ALERT_META.Watch.hex : ALERT_META.Normal.hex}` }}>
          <p style={{ margin: 0, flex: '1 1 380px', fontSize: 15 }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', color: C.slate, marginRight: 8 }}>EN</span>
            {loading ? 'Loading live readings…' : summaryEn}
          </p>
          <p lang="fil" style={{ margin: 0, flex: '1 1 380px', fontSize: 15 }}>
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', color: C.slate, marginRight: 8 }}>FIL</span>
            {loading ? 'Kinukuha ang live na datos…' : summaryFil}
          </p>
        </div>

        {/* Partial-sync / error banner */}
        {showBanner && (
          <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-4" style={{ padding: '10px 14px', border: '1px solid rgba(230, 174, 70, 0.55)', background: 'rgba(230, 174, 70, 0.12)', borderRadius: 8, color: '#FDE68A' }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#E6AE46" strokeWidth="2" aria-hidden="true"><path d="M12 3l9 16H3z" /><path d="M12 10v4M12 17v.5" /></svg>
            <span style={{ flex: '1 1 360px' }}>
              <strong style={{ fontWeight: 600 }}>{downSources.length ? 'Some data is missing.' : 'Running on backup data.'}</strong>{' '}
              {downSources.length > 0 &&
                `${listJoin(downSources, 'and')} data did not arrive in the last update. Readings that depend on it may be estimates or out of date. `}
              {backupSources.length > 0 &&
                `The main ${listJoin(backupSources.map((s) => s.toLowerCase()), 'and')} feed${backupSources.length > 1 ? 's are' : ' is'} down, so a backup feed is in use. See "Data covers" for what it includes.`}
              {!downSources.length && !backupSources.length && syncError}
            </span>
            <button type="button" onClick={props.onRefreshFeeds} disabled={syncLoading} style={{ minHeight: 34, padding: '0 12px', background: C.gold, color: '#000', border: 0, borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
              {syncLoading ? 'Trying…' : 'Try again'}
            </button>
            <button type="button" onClick={() => setBannerHidden(true)} style={{ minHeight: 34, padding: '0 10px', background: 'transparent', border: '1px solid rgba(230, 174, 70, 0.55)', borderRadius: 8, color: '#FDE68A', fontSize: 12, cursor: 'pointer' }}>Dismiss</button>
          </div>
        )}

        {/* Decision header: 3 counters + map */}
        <div className="mb-4">
          <DataCoverageNote coverage={props.dataCoverage} />
        </div>

        <section aria-label="What needs action" className="flex flex-wrap mb-4 overflow-hidden" style={card}>
          {counters.map((c, i) => {
            const on = typeFilter === c.key;
            return (
              <button
                key={c.key}
                type="button"
                aria-pressed={on}
                onClick={() => setTypeFilter(on ? 'all' : c.key)}
                className="flex flex-col text-left cursor-pointer"
                style={{
                  flex: '1 1 240px',
                  minHeight: 120,
                  padding: '16px 20px',
                  background: on ? C.raised : 'transparent',
                  border: 0,
                  borderLeft: i > 0 ? `1px solid ${C.line}` : 0,
                  boxShadow: on ? `inset 0 -3px 0 ${C.gold}` : 'none',
                  color: C.ink,
                }}
              >
                <span className="flex justify-between items-baseline gap-3 w-full">
                  <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.02em', textTransform: 'uppercase', color: C.muted }}>{c.label}</span>
                  <span style={{ fontSize: 11, color: C.muted }}>{c.hint}</span>
                </span>
                {loading ? (
                  <>
                    <span style={{ display: 'block', height: 44, width: 96, background: C.skeleton, margin: '10px 0 8px' }} />
                    <span style={{ display: 'block', height: 12, width: '70%', background: C.skeleton }} />
                  </>
                ) : (
                  <>
                    <span className="flex items-baseline gap-3 mt-1.5">
                      <span style={{ fontFamily: MONO, fontSize: 46, fontWeight: 600, lineHeight: 1, fontVariantNumeric: 'tabular-nums', color: c.bad ? c.badColor : C.good }}>{c.value}</span>
                      <span style={{ fontFamily: MONO, fontSize: 13 }}>{c.of}</span>
                    </span>
                    <span className="flex flex-wrap gap-x-3.5 mt-1" style={{ fontFamily: MONO, fontSize: 12 }}>
                      <span style={c.bad ? { color: c.badColor, fontWeight: 600 } : { color: C.good }}>{c.delta}</span>
                      <span style={{ color: C.slate }}>goal {c.goal}</span>
                    </span>
                  </>
                )}
              </button>
            );
          })}
          <div style={{ flex: '1 1 340px', padding: '16px 20px 14px', borderLeft: `1px solid ${C.line}` }}>
            <div className="flex justify-between items-baseline gap-3">
              <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '0.02em', textTransform: 'uppercase', color: C.muted }}>Where</span>
              <span style={{ fontSize: 11, color: C.muted }}>select a dot</span>
            </div>
            <div style={{ position: 'relative', width: MAP_W, maxWidth: '100%', height: MAP_H, marginTop: 6 }}>
              <svg width={MAP_W} height={MAP_H} aria-hidden="true" style={{ position: 'absolute', inset: 0 }}>
                <circle cx={mx(123.6861)} cy={my(13.2548)} r="10" fill="none" stroke="#E6AE46" strokeWidth="1" strokeDasharray="2 2" />
                <path d={`M ${mx(123.6861)} ${my(13.2548) - 5} l 5 8 l -10 0 z`} fill="#E6AE46" />
              </svg>
              <span aria-hidden="true" style={{ position: 'absolute', left: mx(123.6861) - 15, top: my(13.2548) - 24, fontSize: 10, color: '#E6AE46', fontWeight: 600 }}>Mayon</span>
              {mapDots.map(({ l, x, y, label, dim }) => {
                const size = { Evacuate: 14, Alert: 13, Watch: 11, Advisory: 10, Normal: 8 }[l.currentLevel];
                return (
                  <span key={l.id}>
                    <button
                      type="button"
                      onClick={() => setDrawer({ kind: 'lgu', id: l.id })}
                      aria-label={`${l.name}: ${l.currentLevel}`}
                      style={{ position: 'absolute', left: x - 11, top: y - 11, width: 22, height: 22, padding: 0, background: 'none', border: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: dim ? 0.3 : 1 }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          ...levelMark(l.currentLevel, size),
                          borderRadius: '50%',
                          boxShadow: isLevelAtLeast(l.currentLevel, 'Watch') ? `0 0 0 3px ${ALERT_META[l.currentLevel].surfaceTint}` : undefined,
                        }}
                      />
                    </button>
                    {label && (
                      <span aria-hidden="true" style={{ position: 'absolute', left: label.left, top: label.top, fontSize: 11, fontWeight: 600, whiteSpace: 'nowrap', opacity: dim ? 0.3 : 1, pointerEvents: 'none', color: isLevelAtLeast(l.currentLevel, 'Watch') ? ALERT_META[l.currentLevel].textOnDark : '#CBD5E1' }}>
                        {l.name.replace(' City', '')}
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1" style={{ fontSize: 11, color: C.muted }}>
              {(['Evacuate', 'Alert', 'Watch', 'Advisory', 'Normal'] as AlertLevel[]).map((lv) => (
                <span key={lv} className="inline-flex items-center gap-1">
                  <span aria-hidden="true" style={{ ...levelMark(lv, 8), borderRadius: '50%' }} />
                  {lv}
                </span>
              ))}
            </div>
          </div>
        </section>

        {/* Filter chips */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-5">
          <div role="group" aria-label="What to show" className="flex flex-wrap gap-1.5">
            {([['all', 'All'], ['threshold', 'Over the limit'], ['advisory', 'Advisories'], ['station', 'Stations']] as Array<[TypeFilter, string]>).map(([k, label]) => (
              <button key={k} type="button" aria-pressed={typeFilter === k} onClick={() => setTypeFilter(k)} style={chip(typeFilter === k)}>
                {label}{' '}
                <span style={{ fontFamily: MONO, opacity: 0.8 }}>{openTasks.filter((t) => (k === 'all' || t.type === k) && inZone(t.lguId)).length}</span>
              </button>
            ))}
          </div>
          <span aria-hidden="true" style={{ width: 1, height: 22, background: C.line }} />
          <div role="group" aria-label="Hazard zone" className="flex flex-wrap gap-1.5">
            {ZONES.map(([k, label]) => (
              <button key={k} type="button" aria-pressed={zone === k} onClick={() => setZone(k)} style={chip(zone === k)}>{label}</button>
            ))}
          </div>
          {(typeFilter !== 'all' || zone !== 'all') && (
            <button type="button" onClick={() => { setTypeFilter('all'); setZone('all'); }} style={{ minHeight: 32, background: 'none', border: 0, color: C.slate, fontSize: 12, textDecoration: 'underline', cursor: 'pointer' }}>Clear filters</button>
          )}
        </div>

        {/* 65 / 35 split; on phones the queue comes first */}
        <div className="flex flex-col lg:flex-row gap-8 items-stretch lg:items-start">
          <div className="flex flex-col gap-7 min-w-0 order-2 lg:order-1 lg:basis-[65%]">
            {/* Timeline */}
            <section aria-labelledby="tl-h" style={{ ...card, padding: '16px 20px' }}>
              <div className="flex justify-between items-baseline gap-3" style={{ borderBottom: `1px solid ${C.line}`, paddingBottom: 8 }}>
                <h2 id="tl-h" style={h2}>What happened in the last {TIMELINE_HOURS} hours</h2>
                <span style={{ fontSize: 12, color: C.muted }}>{tlEvents.length} events</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <div style={{ minWidth: 744, paddingTop: 6 }}>
                  {loading ? (
                    <div className="flex flex-col justify-around" style={{ height: 196 }}>
                      {[92, 78, 85].map((w) => <div key={w} style={{ height: 14, width: `${w}%`, background: C.skeleton }} />)}
                    </div>
                  ) : (
                    <>
                      {(['threshold', 'advisory', 'station'] as TaskType[]).map((lane) => (
                        <div key={lane} className="flex" style={{ opacity: inType(lane) ? 1 : 0.32 }}>
                          <div style={{ width: 104, flex: 'none', fontSize: 12, fontWeight: 600, paddingTop: 14 }}>
                            {{ threshold: 'Over the limit', advisory: 'Advisories', station: 'Stations' }[lane]}
                          </div>
                          <div style={{ flex: 1, position: 'relative', height: 62, borderBottom: `1px solid ${C.line}` }}>
                            <div aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, right: 0, borderLeft: `2px solid ${C.gold}` }} />
                            {tlEvents.filter((e) => e.lane === lane).map((e) => {
                              const note = laneNotes.get(e.id);
                              return (
                                <button
                                  key={e.id}
                                  type="button"
                                  onClick={() => setDrawer({ kind: 'event', id: e.id })}
                                  aria-label={`${phTime(e.at)} ${e.label}`}
                                  style={{ position: 'absolute', top: 10, left: `calc(${xPct(e.at)}% - 9px)`, minWidth: 18, minHeight: 18, padding: 4, background: 'none', border: 0, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}
                                >
                                  <span aria-hidden="true" style={{ display: 'block', width: 10, height: 10, boxSizing: 'border-box', borderRadius: 2, ...(e.breach ? { background: C.accent } : { border: `2px solid ${C.slate}`, background: C.surface }) }} />
                                  {note && (
                                    <span style={{ display: 'block', marginTop: note.row ? 18 : 4, fontSize: 11, lineHeight: 1.25, whiteSpace: 'nowrap', textAlign: 'left', color: C.ink, transform: note.right ? 'translateX(calc(-100% + 10px))' : undefined }}>
                                      <span style={{ fontFamily: MONO }}>{phTime(e.at)}</span> {e.label}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                      <div className="flex">
                        <div style={{ width: 104, flex: 'none' }} />
                        <div style={{ flex: 1, position: 'relative', height: 30, fontFamily: MONO, fontSize: 11, color: C.muted }}>
                          {Array.from({ length: 7 }, (_, i) => windowStart + i * 2 * 3600_000).map((t, i) => (
                            <span key={t} style={{ position: 'absolute', top: 6, left: `${(i / 6) * 100}%`, transform: i === 6 ? 'translateX(-100%)' : i === 0 ? undefined : 'translateX(-50%)', color: i === 6 ? C.gold : C.muted, fontWeight: i === 6 ? 600 : 400 }}>
                              {i === 6 ? 'now' : phTime(t)}
                            </span>
                          ))}
                        </div>
                      </div>
                      {tlEvents.length === 0 && (
                        <p style={{ margin: '4px 0 0 104px', color: C.muted }}>No level changes, advisories or outages in the last {TIMELINE_HOURS} hours. Changes are recorded from when this screen first loaded data.</p>
                      )}
                    </>
                  )}
                </div>
              </div>
              <p style={{ margin: '6px 0 0', fontSize: 12, color: C.muted }}>
                <span style={{ display: 'inline-block', width: 8, height: 8, background: C.accent, verticalAlign: 'middle', marginRight: 6 }} />needs action
                <span style={{ display: 'inline-block', width: 8, height: 8, border: `2px solid ${C.slate}`, boxSizing: 'border-box', verticalAlign: 'middle', margin: '0 6px 0 16px' }} />for information
              </p>
            </section>

            {/* Variance table */}
            <section aria-labelledby="vt-h" style={{ ...card, padding: '16px 20px 6px' }}>
              <div className="flex justify-between items-baseline gap-3" style={{ paddingBottom: 8, borderBottom: `1px solid ${C.line}` }}>
                <h2 id="vt-h" style={h2}>How close each LGU is to the next level</h2>
                <span style={{ fontSize: 12, color: C.muted }}>Dashed line in the chart = the limit</span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', minWidth: 640, borderCollapse: 'separate', borderSpacing: 0 }}>
                  <thead>
                    <tr>
                      <th scope="col" style={{ ...thStyle, width: '20%', paddingLeft: 0 }}>LGU</th>
                      <th scope="col" style={{ ...thStyle, width: '17%' }}>Reading</th>
                      <th scope="col" style={{ ...thStyle, width: '12%', textAlign: 'right' }}>Now</th>
                      <th scope="col" style={{ ...thStyle, width: '15%', textAlign: 'right' }}>Gap to limit</th>
                      <th scope="col" style={{ ...thStyle, width: '20%', paddingLeft: 16 }}>Last 6 hours</th>
                      <th scope="col" style={{ ...thStyle, width: '16%', paddingRight: 0 }}>Level</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading &&
                      [88, 72, 80, 64, 76].map((w) => (
                        <tr key={w}>
                          {Array.from({ length: 6 }, (_, i) => (
                            <td key={i} style={{ ...td, padding: '14px 8px 14px 0' }}><div style={{ height: 12, width: `${w}%`, background: C.skeleton }} /></td>
                          ))}
                        </tr>
                      ))}
                    {!loading &&
                      rows.map(({ lgu, m }) => {
                        const series = m.key === 'rainfall' ? lgu.rainfallHistory.slice(-7).map((r) => r.value) : [];
                        const max = Math.max(...series, m.value, m.limit) * 1.12 || 1;
                        const y = (v: number) => (26 - (v / max) * 24).toFixed(1);
                        const pts = series.map((v, i) => `${(i * (116 / Math.max(series.length - 1, 1)) + 2).toFixed(0)},${y(v)}`).join(' ');
                        const selected = drawer?.kind === 'lgu' && drawer.id === lgu.id;
                        return (
                          <tr key={lgu.id} onClick={() => setDrawer({ kind: 'lgu', id: lgu.id })} className="hover:bg-[#162D48]" style={{ cursor: 'pointer', background: selected ? C.raised : 'transparent' }}>
                            <th scope="row" style={{ ...td, textAlign: 'left', paddingLeft: 0 }}>
                              <button type="button" onClick={(e) => { e.stopPropagation(); setDrawer({ kind: 'lgu', id: lgu.id }); }} style={{ background: 'none', border: 0, padding: 0, fontWeight: 600, color: C.ink, cursor: 'pointer', textAlign: 'left' }}>{lgu.name}</button>
                              <span style={{ display: 'block', fontWeight: 400, fontSize: 11, color: C.muted }}>{ZONE_LABEL[lgu.zone]}</span>
                            </th>
                            <td style={td}>{METRIC_LABEL[m.key].en}</td>
                            <td style={{ ...td, textAlign: 'right', fontFamily: MONO, fontVariantNumeric: 'tabular-nums' }}>
                              {m.value} <span style={{ color: C.muted, fontSize: 11 }}>{m.unit}</span>
                            </td>
                            <td style={{ ...td, textAlign: 'right', fontFamily: MONO, fontVariantNumeric: 'tabular-nums' }}>
                              <span style={m.over ? { color: ALERT_META[m.limitLevel].textOnDark, fontWeight: 600 } : undefined}>{Math.abs(m.pct)}% {m.over ? 'over' : 'below'}</span>
                              <span style={{ display: 'block', fontSize: 11, color: C.muted }}>{m.limitLevel} limit</span>
                            </td>
                            <td style={{ ...td, paddingLeft: 16 }}>
                              {series.length > 1 ? (
                                <svg width="120" height="28" viewBox="0 0 120 28" role="img" aria-label={`Rainfall over the last ${series.length} hours, from ${series[0]} to ${series[series.length - 1]} mm/hr; ${m.limitLevel} limit ${m.limit}`}>
                                  <line x1="0" x2="120" y1={y(m.limit)} y2={y(m.limit)} stroke={ALERT_META[m.limitLevel].hex} strokeWidth="1" strokeDasharray="3 3" />
                                  <polyline points={pts} fill="none" stroke={C.slate} strokeWidth="1.5" />
                                  <circle cx="118" cy={y(series[series.length - 1])} r="2.5" fill={m.over ? ALERT_META[m.limitLevel].hex : C.slate} />
                                </svg>
                              ) : (
                                <span style={{ fontSize: 11, color: C.muted }}>No history for this reading</span>
                              )}
                            </td>
                            <td style={{ ...td, paddingRight: 0 }}>
                              <AlertLevelTag level={lgu.currentLevel} size="sm" />
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
              {!loading && (
                <p style={{ margin: 0, padding: '10px 0', color: C.muted, fontSize: 12 }}>
                  {rows.length === 0 ? 'No LGU in this zone is close to a limit.' : `${quietCount} other LGU${quietCount === 1 ? ' is' : 's are'} well below every limit.`}
                </p>
              )}
            </section>
          </div>

          {/* Triage queue */}
          <aside aria-labelledby="tq-h" className="min-w-0 order-1 lg:order-2 lg:basis-[35%]" style={{ ...card, padding: '4px 20px 16px' }}>
            <div className="flex justify-between items-baseline gap-3" style={{ padding: '12px 0 10px', borderBottom: `1px solid ${C.line}` }}>
              <h2 id="tq-h" style={h2}>To do</h2>
              <span style={{ fontFamily: MONO, fontSize: 12, color: C.muted }}>
                {loading ? 'loading' : `${shownTasks.length} to do · ${shownTasks.filter((t) => t.due < now).length} late`}
              </span>
            </div>
            {loading &&
              [88, 72, 80, 64].map((w) => (
                <div key={w} style={{ padding: '14px 0', borderBottom: `1px solid ${C.line}` }}>
                  <div style={{ height: 13, width: `${w}%`, background: C.skeleton, marginBottom: 8 }} />
                  <div style={{ height: 10, width: '40%', background: C.skeleton }} />
                </div>
              ))}
            {!loading &&
              shownTasks.map((t) => {
                const left = t.due - now;
                const late = left < 0;
                return (
                  <div key={t.id} className="flex gap-3 items-start" style={{ padding: '12px 0', borderBottom: `1px solid ${C.line}` }}>
                    <span aria-hidden="true" style={{ flex: 'none', width: 8, height: 8, marginTop: 6, boxSizing: 'border-box', borderRadius: 2, ...(late || t.title.startsWith('Issue Alert') || t.title.startsWith('Issue Evacuate') ? { background: C.accent } : { border: `2px solid ${C.slate}` }) }} />
                    <button type="button" onClick={() => setDrawer({ kind: 'task', id: t.id })} className="flex-1 min-w-0 text-left cursor-pointer" style={{ background: 'none', border: 0, padding: 0, color: C.ink }}>
                      <span style={{ display: 'block', fontWeight: 600, lineHeight: 1.3 }}>{t.title}</span>
                      <span style={{ display: 'block', fontSize: 12, color: C.muted, marginTop: 2 }}>{t.owner}</span>
                      <span style={{ display: 'block', fontFamily: MONO, fontSize: 12, marginTop: 4, ...(late ? { color: C.accentText, fontWeight: 600 } : left < 30 * 60000 ? { fontWeight: 600 } : { color: C.slate }) }}>
                        {late ? `${duration(left)} late · was due ${phTime(t.due)}` : `${duration(left)} left · due ${phTime(t.due)}`}
                      </span>
                    </button>
                    <button type="button" onClick={() => resolveTask(t.id)} aria-label={`Mark done: ${t.title}`} style={{ flex: 'none', minHeight: 34, padding: '0 10px', background: C.raised, border: '1px solid rgba(91, 152, 195, 0.45)', borderRadius: 8, fontSize: 12, fontWeight: 600, color: C.ink, cursor: 'pointer' }}>
                      Done
                    </button>
                  </div>
                );
              })}
            {resolvedTask && (
              <div role="status" className="flex justify-between items-center gap-3" style={{ padding: '10px 0', borderBottom: `1px solid ${C.line}`, fontSize: 12, color: C.muted }}>
                <span>Marked done: {resolvedTask.title}</span>
                <button type="button" onClick={() => { setResolved((prev) => prev.filter((x) => x !== lastResolved)); setLastResolved(null); }} style={{ minHeight: 32, background: 'none', border: 0, color: C.slate, fontSize: 12, fontWeight: 600, textDecoration: 'underline', cursor: 'pointer' }}>
                  Undo
                </button>
              </div>
            )}
            {!loading && shownTasks.length === 0 && (
              <div style={{ padding: '36px 0 28px', borderBottom: `1px solid ${C.line}` }}>
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke={C.good} strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M8 12.5l2.5 2.5L16 9.5" /></svg>
                <p style={{ margin: '10px 0 4px', fontFamily: SERIF, fontSize: 22, fontWeight: 700, color: C.good }}>All clear</p>
                <p style={{ margin: 0, color: C.muted, maxWidth: 320 }}>
                  {openTasks.length === 0
                    ? `No LGU at Watch or higher, every advisory up to date, and ${sensorNodes.length - offlineNodes.length} of ${sensorNodes.length} stations reporting.`
                    : 'Nothing to do for this filter. Clear filters to see the rest.'}
                </p>
              </div>
            )}
            <p style={{ margin: '12px 0 0', fontSize: 12, color: C.muted }}>
              Pilot deadlines: issue an advisory within {DEADLINES.issueAlertMin} minutes of an Alert and {DEADLINES.issueWatchMin} of a Watch, and update Watch-level advisories every {DEADLINES.updateEveryMin / 60} hours.
            </p>
          </aside>
        </div>
      </main>

      {/* Detail drawer */}
      {drawer && drawerLgu && (
        <>
          <div onClick={() => setDrawer(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.55)', zIndex: 40 }} />
          <aside role="dialog" aria-modal="true" aria-labelledby="dr-h" style={{ position: 'fixed', top: 0, right: 0, bottom: 0, width: 'min(440px, 100%)', background: C.surface, borderLeft: `1px solid ${C.line}`, zIndex: 41, overflowY: 'auto', boxSizing: 'border-box', padding: '22px 26px 32px' }}>
            <div className="flex justify-between items-start gap-3">
              <span style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.03em', color: C.muted }}>
                {drawerEvent ? `Timeline · ${phTime(drawerEvent.at)}` : drawer.kind === 'task' ? 'To do' : `LGU · ${ZONE_LABEL[drawerLgu.zone]}`}
              </span>
              <button type="button" onClick={() => setDrawer(null)} aria-label="Close details" style={{ width: 36, height: 36, margin: '-8px -10px 0 0', background: 'none', border: 0, cursor: 'pointer' }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            <div style={{ marginTop: 6 }}><AlertLevelTag level={drawerLgu.currentLevel} size="sm" /></div>
            <h2 id="dr-h" style={{ margin: '8px 0 6px', fontFamily: SERIF, fontSize: 24, fontWeight: 700, lineHeight: 1.2 }}>
              {drawerEvent ? drawerEvent.label : drawer.kind === 'task' && drawerTask ? drawerTask.title : `${drawerLgu.name} · ${drawerLgu.currentLevel}`}
            </h2>
            <p style={{ margin: '0 0 14px', color: C.muted }}>{drawer.kind === 'task' && drawerTask ? drawerTask.owner : drawerLgu.dominantHazard}</p>
            <div style={{ borderTop: `1px solid ${C.line}`, padding: '10px 0 12px' }}>
              <p style={{ margin: '0 0 6px' }}><span style={{ fontSize: 11, fontWeight: 700, color: C.slate, marginRight: 8 }}>EN</span>{drawerLgu.headlineEn}</p>
              <p lang="fil" style={{ margin: 0 }}><span style={{ fontSize: 11, fontWeight: 700, color: C.slate, marginRight: 8 }}>FIL</span>{drawerLgu.headlineFil}</p>
            </div>
            <dl className="grid grid-cols-2" style={{ margin: 0, borderTop: `1px solid ${C.line}` }}>
              {(() => {
                const m = drivingMetric(drawerLgu);
                const facts: Array<[string, string]> = [
                  [METRIC_LABEL[m.key].en, `${m.value} ${m.unit}`],
                  [`${m.limitLevel} limit`, `${m.limit} ${m.unit}`],
                  ['Rain, last 24 h', `${drawerLgu.rainfall24hMm ?? 0} mm`],
                  ['Last reading', phTime(new Date(drawerLgu.lastUpdated).getTime())],
                ];
                if (drawerTask) facts.push([drawerTask.due < now ? 'Late by' : 'Time left', duration(drawerTask.due - now)]);
                if (drawerTask) facts.push(['Due', phTime(drawerTask.due)]);
                return facts.map(([k, v]) => (
                  <div key={k} style={{ padding: '10px 8px 10px 0', borderBottom: `1px solid ${C.line}` }}>
                    <dt style={{ fontSize: 11, color: C.muted }}>{k}</dt>
                    <dd style={{ margin: '2px 0 0', fontFamily: MONO, fontSize: 14, fontWeight: 500 }}>{v}</dd>
                  </div>
                ));
              })()}
            </dl>
            <h3 style={{ margin: '22px 0 6px', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.03em', color: C.muted }}>Exposed barangays</h3>
            <p style={{ margin: 0 }}>
              {barangays.filter((b) => b.lguId === drawerLgu.id).map((b) => `${b.name} (${b.population.toLocaleString('en-PH')}) – ${b.exposureNote}`).join('; ')}
            </p>
            <h3 style={{ margin: '20px 0 6px', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.03em', color: C.muted }}>What to do next</h3>
            <p style={{ margin: 0 }}>{drawerTask ? drawerTask.action : 'No open action for this LGU. Keep monitoring.'}</p>
            <div className="flex flex-wrap gap-2 mt-6">
              {drawerTask && !resolved.includes(drawerTask.id) && (
                <button type="button" onClick={() => resolveTask(drawerTask.id)} style={{ minHeight: 40, padding: '0 16px', background: C.raised, color: C.ink, border: '1px solid rgba(91, 152, 195, 0.45)', borderRadius: 8, fontWeight: 600, cursor: 'pointer' }}>Mark done</button>
              )}
              <button type="button" onClick={() => props.onSelectLgu(drawerLgu.id)} style={{ minHeight: 40, padding: '0 16px', border: 0, borderRadius: 8, background: C.gold, color: '#000', fontWeight: 600, cursor: 'pointer' }}>
                Open {drawerLgu.name} to issue advisory
              </button>
            </div>
          </aside>
        </>
      )}

      {/* Command palette */}
      {paletteOpen && (
        <>
          <div onClick={() => setPaletteOpen(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.55)', zIndex: 50 }} />
          <div role="dialog" aria-modal="true" aria-label="Command palette" style={{ position: 'fixed', top: '12vh', left: '50%', transform: 'translateX(-50%)', width: 'min(560px, calc(100% - 32px))', background: C.surface, border: '1px solid rgba(91, 152, 195, 0.45)', borderRadius: 12, overflow: 'hidden', zIndex: 51, boxShadow: '0 18px 40px rgba(0, 0, 0, 0.45)' }}>
            <label htmlFor="cmdk" className="sr-only">Search commands</label>
            <input
              id="cmdk"
              ref={paletteInput}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && shownCommands[0]) runCommand(shownCommands[0]);
              }}
              placeholder="Type an LGU, station ID or action…"
              style={{ width: '100%', boxSizing: 'border-box', height: 52, padding: '0 16px', border: 0, borderBottom: `1px solid ${C.line}`, background: 'transparent', fontSize: 15, color: C.ink, outline: 'none' }}
            />
            <div style={{ maxHeight: 340, overflowY: 'auto', padding: '6px 0' }}>
              {shownCommands.map((c) => (
                <button key={c.label} type="button" onClick={() => runCommand(c)} className="w-full flex justify-between items-center gap-3 text-left cursor-pointer hover:bg-[#162D48]" style={{ minHeight: 40, padding: '0 16px', background: 'none', border: 0, color: C.ink }}>
                  <span>{c.label}</span>
                  <span style={{ fontSize: 11, color: C.muted }}>{c.group}</span>
                </button>
              ))}
              {shownCommands.length === 0 && <p style={{ margin: 0, padding: '14px 16px', color: C.muted }}>No match. Try an LGU name, a station ID or “LED wall”.</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
