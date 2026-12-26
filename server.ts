import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { buildInitialData, MAYON_COORDS } from './src/data/albaySeed.js';
import { DEFAULT_THRESHOLDS, evaluateLguLevel, scoreMetric } from './src/utils/thresholds.js';
import { normalizePhPhone, truncateSms } from './src/utils/validation.js';
import { authBackend, canActOnLgu, registerAuthRoutes, requireStaff } from './server/auth.js';
import type {
  AgencyFeedItem,
  AlertLevel,
  LiveTelemetryResponse,
  MetricKey,
  Reading,
  SeismicEvent,
} from './src/types/ews.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.use(express.json({ limit: '1mb' }));

registerAuthRoutes(app);

// Factual Province of Albay catalog
const catalog = buildInitialData();
const telemetryStore = new Map(catalog.lgus.map((l) => [l.id, l]));
const sirenLogStore: Array<{
  id: string;
  nodeId: string;
  lguId: string;
  level: string;
  triggeredBy: string;
  timestamp: string;
}> = [];

// Live telemetry cache (60s TTL to stay fast and courteous to public APIs)
let liveCache: { data: LiveTelemetryResponse; expiresAt: number } | null = null;
const CACHE_TTL_MS = 60_000;

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Provider details stay in the server logs; the browser only sees the feed's generic name. */
function logFeedFailure(feed: string, result: PromiseSettledResult<unknown>) {
  console.error(`[feeds] ${feed} feed failed:`, result.status === 'rejected' ? result.reason : 'empty response');
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Albay-EWS-Dashboard/1.0' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

interface OpenMeteoEntry {
  current?: {
    time?: string;
    precipitation?: number;
    rain?: number;
    relative_humidity_2m?: number;
    surface_pressure?: number;
    wind_speed_10m?: number;
    wind_gusts_10m?: number;
    soil_moisture_0_to_7cm?: number;
  };
  hourly?: {
    time?: string[];
    precipitation?: Array<number | null>;
  };
}

interface FloodEntry {
  daily?: {
    time?: string[];
    river_discharge?: Array<number | null>;
  };
}

interface UsgsResponse {
  features?: Array<{
    id: string;
    properties: {
      mag?: number;
      place?: string;
      time?: number;
      url?: string;
    };
    geometry?: {
      coordinates?: [number, number, number];
    };
  }>;
}

interface GdacsResponse {
  features?: Array<{
    properties?: {
      eventtype?: string;
      eventid?: number;
      name?: string;
      description?: string;
      alertlevel?: string;
      country?: string;
      todate?: string;
      url?: { report?: string };
    };
    geometry?: {
      coordinates?: [number, number];
    };
  }>;
}

/**
 * Fetches REAL live meteorological, flood-discharge, earthquake, and regional disaster data
 * from Open-Meteo, GloFAS, USGS FDSN, and GDACS public APIs (no API keys required).
 */
// ---------------------------------------------------------------------------
// Backup feeds. Each one is tried only when its main feed fails, and its data is
// converted into the main feed's shape so everything downstream stays the same.
// The browser is told only "backup", never which provider answered.
// ---------------------------------------------------------------------------

/** Testing aid: EWS_FORCE_BACKUP=weather,river,seismic,regional skips those main feeds. */
const FORCED_BACKUP = new Set(
  (process.env.EWS_FORCE_BACKUP ?? '').split(',').map((v) => v.trim()).filter(Boolean)
);
function mainOrSkip<T>(feed: string, run: () => Promise<T>): Promise<T> {
  return FORCED_BACKUP.has(feed) ? Promise.reject(new Error('main feed skipped (EWS_FORCE_BACKUP)')) : run();
}

interface MetNoResponse {
  properties?: {
    timeseries?: Array<{
      time: string;
      data?: {
        instant?: { details?: Record<string, number | undefined> };
        next_1_hours?: { details?: { precipitation_amount?: number } };
      };
    }>;
  };
}

/** Backup weather: current conditions and next-hour rain per LGU (no past-24-hour series). */
async function fetchBackupWeather(lgus: Array<{ lat: number; lng: number }>): Promise<OpenMeteoEntry[]> {
  const results = await Promise.all(
    lgus.map((l) =>
      fetchJsonWithTimeout<MetNoResponse>(
        `https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${l.lat.toFixed(4)}&lon=${l.lng.toFixed(4)}`,
        9000
      )
    )
  );
  return results.map((r) => {
    const now = Date.now();
    const series = r.properties?.timeseries ?? [];
    // The latest step that is not in the future = the current hour
    const step = [...series].reverse().find((t) => Date.parse(t.time) <= now) ?? series[0];
    if (!step) throw new Error('backup weather returned no time steps');
    const d = step.data?.instant?.details ?? {};
    const rainNextHourMm = step.data?.next_1_hours?.details?.precipitation_amount ?? 0;
    const windMs = d.wind_speed ?? 0;
    return {
      current: {
        time: step.time,
        // Main feed reports 15-minute rain; downstream multiplies by 4 for mm/hr
        precipitation: rainNextHourMm / 4,
        relative_humidity_2m: d.relative_humidity,
        surface_pressure: d.air_pressure_at_sea_level,
        wind_speed_10m: windMs * 3.6,
        wind_gusts_10m: (d.wind_speed_of_gust ?? windMs) * 3.6,
      },
      hourly: { time: [], precipitation: [] },
    };
  });
}

interface EmscResponse {
  features?: Array<{
    id?: string;
    geometry?: { coordinates?: [number, number, number] };
    properties?: { time?: string; mag?: number; flynn_region?: string; depth?: number; lat?: number; lon?: number };
  }>;
}

const titleCase = (v: string) => v.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** Backup earthquakes: a second international catalogue, same 30-day window and radius. */
async function fetchBackupQuakes(fromIso: string): Promise<UsgsResponse> {
  const maxRadiusDeg = (180 / 111.2).toFixed(2); // 180 km in degrees
  const r = await fetchJsonWithTimeout<EmscResponse>(
    `https://www.seismicportal.eu/fdsnws/event/1/query?format=json&lat=${MAYON_COORDS.lat}&lon=${MAYON_COORDS.lng}&maxradius=${maxRadiusDeg}&starttime=${fromIso.slice(0, 19)}&limit=${QUAKE_MAX_EVENTS}&orderby=time`,
    9000
  );
  return {
    features: (r.features ?? []).map((f, i) => {
      const p = f.properties ?? {};
      const lon = p.lon ?? f.geometry?.coordinates?.[0] ?? MAYON_COORDS.lng;
      const lat = p.lat ?? f.geometry?.coordinates?.[1] ?? MAYON_COORDS.lat;
      return {
        id: f.id ?? `b${i}`,
        properties: {
          mag: p.mag,
          place: p.flynn_region ? titleCase(p.flynn_region) : undefined,
          time: p.time ? Date.parse(p.time) : undefined,
        },
        geometry: { coordinates: [lon, lat, Math.abs(p.depth ?? 10)] },
      };
    }),
  };
}

/** Backup regional alerts: the same regional service's RSS channel, which runs separately from its API. */
async function fetchBackupRegional(): Promise<GdacsResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  let xml: string;
  try {
    const res = await fetch('https://www.gdacs.org/xml/rss.xml', {
      signal: controller.signal,
      headers: { 'User-Agent': 'Albay-EWS-Dashboard/1.0' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    xml = await res.text();
  } finally {
    clearTimeout(timer);
  }
  const tag = (item: string, name: string) => {
    const m = item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
    return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : undefined;
  };
  const wanted = new Set(['TC', 'FL', 'VO', 'EQ']);
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  if (items.length === 0) throw new Error('backup regional feed returned no items');
  return {
    features: items
      .filter((it) => wanted.has(tag(it, 'gdacs:eventtype') ?? '') && tag(it, 'gdacs:iscurrent') !== 'false')
      .slice(0, 40)
      .map((it) => {
        const toDate = tag(it, 'gdacs:todate');
        return {
          properties: {
            eventtype: tag(it, 'gdacs:eventtype'),
            eventid: Number(tag(it, 'gdacs:eventid')) || undefined,
            name: tag(it, 'title'),
            description: tag(it, 'description'),
            alertlevel: tag(it, 'gdacs:alertlevel'),
            country: tag(it, 'gdacs:country'),
            todate: toDate && !Number.isNaN(Date.parse(toDate)) ? new Date(toDate).toISOString() : undefined,
          },
          geometry: { coordinates: [Number(tag(it, 'geo:long')), Number(tag(it, 'geo:lat'))] as [number, number] },
        };
      }),
  };
}

/** Runs the backup and reports whether it worked, logging only on the server. */
async function tryBackup<T>(feed: string, run: () => Promise<T>): Promise<T | null> {
  try {
    const value = await run();
    console.warn(`[feeds] ${feed}: main feed down, backup feed answered`);
    return value;
  } catch (err) {
    console.error(`[feeds] ${feed} backup feed failed:`, err);
    return null;
  }
}

const QUAKE_WINDOW_DAYS = 30;
const QUAKE_MAX_EVENTS = 8;

/** Weather times come back in Manila local time without an offset ("2026-12-26T09:00"); river days as "2026-12-26". */
function manilaIso(local: string | undefined): string | null {
  if (!local) return null;
  // Daily river dates are UTC calendar days: pin them to midday so they print as the same date in PHT.
  const withZone = local.length <= 10 ? `${local}T12:00:00Z` : `${local.length === 16 ? `${local}:00` : local}+08:00`;
  const d = new Date(withZone);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

async function fetchLiveAlbayTelemetry(force = false): Promise<LiveTelemetryResponse> {
  if (!force && liveCache && Date.now() < liveCache.expiresAt) {
    return { ...liveCache.data, cacheHit: true };
  }

  const lguList = catalog.lgus;
  const lats = lguList.map((l) => l.lat.toFixed(4)).join(',');
  const lngs = lguList.map((l) => l.lng.toFixed(4)).join(',');

  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lngs}&current=precipitation,rain,relative_humidity_2m,surface_pressure,wind_speed_10m,wind_gusts_10m,soil_moisture_0_to_7cm&hourly=precipitation&past_hours=24&forecast_hours=0&timezone=Asia%2FManila`;
  const floodUrl = `https://flood-api.open-meteo.com/v1/flood?latitude=${lats}&longitude=${lngs}&daily=river_discharge&past_days=2&forecast_days=1`;
  const quakeFrom = new Date(Date.now() - QUAKE_WINDOW_DAYS * 86_400_000).toISOString();
  const usgsUrl = `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude=${MAYON_COORDS.lat}&longitude=${MAYON_COORDS.lng}&maxradiuskm=180&orderby=time&limit=${QUAKE_MAX_EVENTS}&starttime=${quakeFrom}`;
  const gdacsUrl =
    'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC;FL;VO;EQ&limit=20';

  const sources: LiveTelemetryResponse['sources'] = {
    weather: 'error',
    river: 'error',
    seismic: 'error',
    regional: 'error',
  };
  const errors: string[] = [];

  const [weatherRes, floodRes, usgsRes, gdacsRes] = await Promise.allSettled([
    mainOrSkip('weather', () => fetchJsonWithTimeout<OpenMeteoEntry[] | OpenMeteoEntry>(weatherUrl, 9000)),
    mainOrSkip('river', () => fetchJsonWithTimeout<FloodEntry[] | FloodEntry>(floodUrl, 9000)),
    mainOrSkip('seismic', () => fetchJsonWithTimeout<UsgsResponse>(usgsUrl, 9000)),
    mainOrSkip('regional', () => fetchJsonWithTimeout<GdacsResponse>(gdacsUrl, 9000)),
  ]);

  let weatherEntries: OpenMeteoEntry[] =
    weatherRes.status === 'fulfilled'
      ? Array.isArray(weatherRes.value)
        ? weatherRes.value
        : [weatherRes.value]
      : [];
  if (weatherRes.status === 'fulfilled' && weatherEntries.length > 0) {
    sources.weather = 'ok';
  } else {
    logFeedFailure('weather', weatherRes);
    const backup = await tryBackup('weather', () => fetchBackupWeather(lguList));
    if (backup && backup.length === lguList.length) {
      weatherEntries = backup;
      sources.weather = 'backup';
      errors.push('Weather feed on backup: current conditions only, no past-24-hour rainfall');
    } else {
      errors.push('Weather feed unavailable');
    }
  }

  const floodEntries: FloodEntry[] =
    floodRes.status === 'fulfilled'
      ? Array.isArray(floodRes.value)
        ? floodRes.value
        : [floodRes.value]
      : [];
  if (floodRes.status === 'fulfilled' && floodEntries.length > 0) {
    sources.river = 'ok';
  } else {
    logFeedFailure('river', floodRes);
    if (sources.weather !== 'error') {
      // Backup: estimate river stage from rainfall and soil moisture (the runoff model below)
      sources.river = 'backup';
      errors.push('River feed on backup: water level estimated from rainfall');
    } else {
      errors.push('River feed unavailable');
    }
  }

  let seismicEvents: SeismicEvent[] = [];
  let seismicIndexRsam = 0;
  let quakeData: UsgsResponse | null = usgsRes.status === 'fulfilled' ? usgsRes.value : null;
  if (quakeData) {
    sources.seismic = 'ok';
  } else {
    logFeedFailure('earthquake', usgsRes);
    quakeData = await tryBackup('earthquake', () => fetchBackupQuakes(quakeFrom));
    if (quakeData) {
      sources.seismic = 'backup';
      errors.push('Earthquake feed on backup');
    }
  }
  if (quakeData) {
    const nowMs = Date.now();
    seismicEvents = (quakeData.features ?? []).map((f, i) => {
      const coords = f.geometry?.coordinates ?? [MAYON_COORDS.lng, MAYON_COORDS.lat, 10];
      const distKm = haversineKm(MAYON_COORDS.lat, MAYON_COORDS.lng, coords[1], coords[0]);
      const eventTimeMs = f.properties.time ?? nowMs;
      return {
        id: `eq-${f.properties.time ?? nowMs}-${i}`,
        mag: Number((f.properties.mag ?? 0).toFixed(1)),
        place: f.properties.place ?? 'Bicol Region, Philippines',
        depthKm: Number((coords[2] ?? 0).toFixed(1)),
        distanceKm: Math.round(distKm),
        time: new Date(eventTimeMs).toISOString(),
      };
    });

    // Transparent derived seismic proxy index from REAL USGS regional events (recency + magnitude + proximity decay)
    let rawEnergy = 0;
    for (const ev of seismicEvents) {
      const ageDays = Math.max(0.1, (nowMs - new Date(ev.time).getTime()) / 86_400_000);
      const energy = Math.pow(10, ev.mag * 0.42) / (ageDays * 0.9 + distScale(ev.distanceKm));
      rawEnergy += energy;
    }
    seismicIndexRsam = Number(Math.min(95, rawEnergy * 0.48).toFixed(1));
  } else {
    errors.push('Earthquake feed unavailable');
  }

  const lguTelemetry: LiveTelemetryResponse['lguTelemetry'] = {};
  let maxRain = 0;
  let maxRainLgu = '';
  let maxWind = 0;
  let maxWindLgu = '';

  const fetchedAt = new Date().toISOString();

  lguList.forEach((lgu, idx) => {
    const w = weatherEntries[idx];
    const f = floodEntries[idx];
    const cur = w?.current;
    const precipMm = Number((cur?.precipitation ?? cur?.rain ?? 0).toFixed(2));
    // Open-Meteo current precipitation is 15-min accumulation (mm/15min -> approximate mm/hr intensity)
    const rainRateMmHr = Number((precipMm * 4).toFixed(1));
    const windKph = Number((cur?.wind_speed_10m ?? 0).toFixed(1));
    const windGustsKph = Number((cur?.wind_gusts_10m ?? windKph).toFixed(1));
    const humidityPct = Math.round(cur?.relative_humidity_2m ?? 0);
    const pressureHpa = Number((cur?.surface_pressure ?? 0).toFixed(1));
    const soilMoisture = Number((cur?.soil_moisture_0_to_7cm ?? 0).toFixed(3));

    const hourlyTimes = w?.hourly?.time ?? [];
    const hourlyPrecip = w?.hourly?.precipitation ?? [];
    const rainfallHistory: Reading[] = hourlyTimes.slice(-24).map((t, i) => {
      const val = Number((hourlyPrecip[hourlyPrecip.length - 24 + i] ?? 0).toFixed(1));
      // Open-Meteo Manila timezone timestamp string like "2026-12-25T14:00"
      const iso = t.includes('Z') || t.includes('+') ? t : `${t}:00+08:00`;
      return {
        metric: 'rainfall',
        value: val,
        unit: 'mm/hr',
        timestamp: iso,
      };
    });

    const rainfall24hMm = Number(
      rainfallHistory.reduce((sum, r) => sum + r.value, 0).toFixed(1)
    );

    // Real GloFAS river discharge (when non-null for inland river grid cells)
    const dischargeSeries = f?.daily?.river_discharge ?? [];
    const latestDischarge = [...dischargeSeries]
      .reverse()
      .find((v): v is number => typeof v === 'number' && Number.isFinite(v));

    let waterLevelM: number;
    let riverSource: 'River discharge model' | 'Runoff model';
    if (latestDischarge !== undefined) {
      riverSource = 'River discharge model';
      // Transparent logarithmic baseline conversion from discharge (m³/s) to relative gauge stage (m)
      waterLevelM = Number(Math.min(5.5, 0.35 + Math.log10(1 + latestDischarge) * 1.15).toFixed(2));
    } else {
      riverSource = 'Runoff model';
      // Derived from real 24h accumulated rainfall + live soil saturation on coastal cells
      waterLevelM = Number(
        Math.min(5.5, 0.2 + soilMoisture * 1.35 + rainfall24hMm * 0.045 + rainRateMmHr * 0.06).toFixed(2)
      );
    }

    const observedAt = cur?.time
      ? cur.time.includes('Z') || cur.time.includes('+')
        ? cur.time
        : `${cur.time}:00+08:00`
      : fetchedAt;

    if (rainRateMmHr >= maxRain) {
      maxRain = rainRateMmHr;
      maxRainLgu = lgu.name;
    }
    if (windKph >= maxWind) {
      maxWind = windKph;
      maxWindLgu = lgu.name;
    }

    const seismic = lgu.hasSeismic ? seismicIndexRsam : 0;

    lguTelemetry[lgu.id] = {
      rainfall: rainRateMmHr,
      waterLevel: waterLevelM,
      seismic,
      wind: windKph,
      windGustsKph,
      humidityPct,
      pressureHpa,
      soilMoisture,
      rainfall24hMm,
      riverDischargeM3s: latestDischarge !== undefined ? Number(latestDischarge.toFixed(2)) : null,
      riverSource,
      rainfallHistory,
      observedAt,
    };

    // Update server telemetry store used by Gemini function calling getReadings(lguId)
    const evalRes = evaluateLguLevel(
      { rainfall: rainRateMmHr, waterLevel: waterLevelM, seismic, wind: windKph },
      lgu.hasSeismic
    );
    telemetryStore.set(lgu.id, {
      ...lgu,
      readings: { rainfall: rainRateMmHr, waterLevel: waterLevelM, seismic, wind: windKph },
      currentLevel: evalRes.level,
      rainfallHistory,
      lastUpdated: observedAt,
      riverDischargeM3s: latestDischarge !== undefined ? Number(latestDischarge.toFixed(2)) : null,
      riverSource,
      windGustsKph,
      humidityPct,
      pressureHpa,
      soilMoisture,
      rainfall24hMm,
    });
  });

  // Build real agency feeds from Open-Meteo, USGS, and GDACS
  const feeds: AgencyFeedItem[] = [];
  if (sources.weather !== 'error') {
    const worstMetricSeverity =
      scoreMetric(maxRain, DEFAULT_THRESHOLDS.rainfall) === 'Normal'
        ? scoreMetric(maxWind, DEFAULT_THRESHOLDS.wind)
        : scoreMetric(maxRain, DEFAULT_THRESHOLDS.rainfall);

    feeds.push({
      id: 'live-weather',
      agency: 'Weather feed',
      title: 'Albay Live Weather Snapshot',
      summary: `Peak rain rate ${maxRain.toFixed(1)} mm/hr (${maxRainLgu || 'Albay'}); peak sustained wind ${maxWind.toFixed(1)} kph (${maxWindLgu || 'Albay'}).`,
      severity: worstMetricSeverity,
      updatedAt: fetchedAt,
    });
  }

  if (sources.seismic !== 'error') {
    if (seismicEvents.length > 0) {
      const top = seismicEvents[0];
      feeds.push({
        id: `quake-${top.id}`,
        agency: 'Earthquake feed',
        title: `M${top.mag.toFixed(1)} — ${top.place}`,
        summary: `Depth ${top.depthKm} km · ${top.distanceKm} km from Mayon Volcano. Official volcano alert levels come from PHIVOLCS.`,
        severity: top.mag >= 5.5 ? 'Alert' : top.mag >= 4.0 ? 'Advisory' : 'Normal',
        updatedAt: top.time,
      });
    } else {
      feeds.push({
        id: 'quake-quiet',
        agency: 'Earthquake feed',
        title: 'No Recent M2.5+ Events (180 km Radius)',
        summary: 'No significant earthquakes reported near Mayon Volcano in the latest earthquake feed window.',
        severity: 'Normal',
        updatedAt: fetchedAt,
      });
    }
  }

  let regionalData: GdacsResponse | null = gdacsRes.status === 'fulfilled' ? gdacsRes.value : null;
  if (regionalData) {
    sources.regional = 'ok';
  } else {
    logFeedFailure('regional', gdacsRes);
    regionalData = await tryBackup('regional', fetchBackupRegional);
    if (regionalData) {
      sources.regional = 'backup';
      errors.push('Regional disaster feed on backup');
    }
  }
  if (regionalData) {
    const features = regionalData.features ?? [];
    const phEvents = features.filter((feat) => {
      const p = feat.properties;
      const c = feat.geometry?.coordinates;
      const inPhCountry = (p?.country ?? '').toLowerCase().includes('philippines');
      const inPar =
        Array.isArray(c) &&
        c[1] >= 4 &&
        c[1] <= 26 &&
        c[0] >= 115 &&
        c[0] <= 136;
      return inPhCountry || inPar;
    });

    if (phEvents.length > 0) {
      const topEv = phEvents[0].properties!;
      const levelRaw = (topEv.alertlevel ?? 'Green').toLowerCase();
      const severity: AlertLevel =
        levelRaw === 'red' ? 'Alert' : levelRaw === 'orange' ? 'Watch' : 'Advisory';
      feeds.push({
        id: `regional-${topEv.eventid ?? Date.now()}`,
        agency: 'Regional disaster feed',
        title: topEv.name ?? 'Regional Disaster Event',
        summary: (topEv.description ?? 'Active Philippine Area of Responsibility event reported by the regional disaster feed.').replace(/GDACS/gi, 'regional feed').slice(0, 180),
        severity,
        updatedAt: topEv.todate ?? fetchedAt,
      });
    } else {
      feeds.push({
        id: 'regional-clear',
        agency: 'Regional disaster feed',
        title: 'No Active Red/Orange PAR Alerts',
        summary: `Checked ${features.length} live global disaster events; none currently centered in the Philippine Area of Responsibility.`,
        severity: 'Normal',
        updatedAt: fetchedAt,
      });
    }
  } else {
    errors.push('Regional disaster feed unavailable');
  }

  const weatherTimes = (weatherEntries[0]?.hourly?.time ?? []).slice(-24);
  const riverDays = floodEntries[0]?.daily?.time ?? [];
  const backupWeatherTime = sources.weather === 'backup' ? weatherEntries[0]?.current?.time : undefined;
  const weatherFrom = backupWeatherTime ?? manilaIso(weatherTimes[0]);
  const weatherTo = backupWeatherTime ?? manilaIso(weatherTimes[weatherTimes.length - 1]);
  const riverFrom = manilaIso(riverDays[0]);
  const riverTo = manilaIso(riverDays[riverDays.length - 1]);
  const coverage: LiveTelemetryResponse['coverage'] = {
    weather: sources.weather !== 'error' && weatherFrom && weatherTo ? { from: weatherFrom, to: weatherTo, backup: sources.weather === 'backup' } : null,
    river:
      sources.river === 'ok' && riverFrom && riverTo
        ? { from: riverFrom, to: riverTo, backup: false }
        : sources.river === 'backup' && weatherFrom && weatherTo
          ? { from: weatherFrom, to: weatherTo, backup: true }
          : null,
    seismic: sources.seismic !== 'error' ? { from: quakeFrom, to: fetchedAt, maxEvents: QUAKE_MAX_EVENTS, backup: sources.seismic === 'backup' } : null,
    regional: sources.regional !== 'error' ? { asOf: fetchedAt, backup: sources.regional === 'backup' } : null,
  };

  const payload: LiveTelemetryResponse = {
    fetchedAt,
    coverage,
    cacheHit: false,
    sources,
    errors,
    seismicIndexRsam,
    seismicEvents,
    feeds,
    lguTelemetry,
  };

  liveCache = { data: payload, expiresAt: Date.now() + CACHE_TTL_MS };
  return payload;
}

function distScale(distanceKm: number): number {
  return Math.max(1, distanceKm / 40);
}

// GET /api/telemetry/live — real Open-Meteo + GloFAS + USGS + GDACS data
app.get('/api/telemetry/live', async (req, res) => {
  try {
    const force = req.query.force === '1';
    const data = await fetchLiveAlbayTelemetry(force);
    return res.json(data);
  } catch (err) {
    return res.status(502).json({
      error: `Failed to fetch live telemetry: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
});

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getReadingsToolDeclaration() {
  return {
    type: 'function' as const,
    name: 'getReadings',
    description:
      'Fetch live weather, rainfall, wind, river stage, and earthquake-derived seismic proxy readings for a Province of Albay LGU.',
    parameters: {
      type: 'object',
      properties: {
        lguId: {
          type: 'string',
          description: 'Lowercase LGU identifier, e.g. legazpi, camalig, guinobatan.',
        },
      },
      required: ['lguId'],
    },
  };
}

function buildSnapshotPayload(lguId: string, clientSnapshot?: Record<string, unknown>) {
  const base = telemetryStore.get(lguId);
  if (!base) return null;

  const readings =
    clientSnapshot && typeof clientSnapshot.readings === 'object' && clientSnapshot.readings !== null
      ? (clientSnapshot.readings as Record<MetricKey, number>)
      : base.readings;

  const rainfallHistory = Array.isArray(clientSnapshot?.rainfallHistory)
    ? (clientSnapshot.rainfallHistory as Array<{ value: number; timestamp: string }>)
    : base.rainfallHistory;

  const antecedentSum = rainfallHistory.reduce(
    (sum, item) => sum + (typeof item?.value === 'number' ? item.value : 0),
    0
  );
  const evaluation = evaluateLguLevel(readings, base.hasSeismic);

  return {
    lguId: base.id,
    lguName: base.name,
    zone: base.zone,
    hazardProfile: base.hazardProfile,
    hasSeismic: base.hasSeismic,
    readings,
    riverSource: base.riverSource,
    riverDischargeM3s: base.riverDischargeM3s,
    dataSources: 'Live weather, river and earthquake feeds',
    thresholds: {
      rainfall: DEFAULT_THRESHOLDS.rainfall,
      waterLevel: DEFAULT_THRESHOLDS.waterLevel,
      seismic: base.hasSeismic ? DEFAULT_THRESHOLDS.seismic : null,
      wind: DEFAULT_THRESHOLDS.wind,
    },
    deterministicFloorLevel: evaluation.level,
    triggerMetric: evaluation.triggerMetric,
    triggerValue: evaluation.triggerValue,
    antecedentRainfall24Window: Number(antecedentSum.toFixed(1)),
    recentRainfallSeries: rainfallHistory.slice(-8).map((r) => r.value),
    lastUpdated: base.lastUpdated,
  };
}

function extractGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|401|403|PERMISSION_DENIED/i.test(raw)) {
    return {
      status: 403,
      message: 'Gemini API key is missing or invalid. Please check your key in Settings > Secrets.',
    };
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    return {
      status: 429,
      message: 'Gemini API quota limit reached. Please retry shortly or check Settings > Secrets.',
    };
  }
  return {
    status: 502,
    message: `Gemini request failed: ${raw.slice(0, 220)}`,
  };
}

async function runWithGetReadings<T>(
  ai: GoogleGenAI,
  systemInstruction: string,
  userPrompt: string,
  lguId: string,
  clientSnapshot: Record<string, unknown> | undefined,
  schema: Record<string, unknown>
): Promise<{ data: T; toolUsed: string }> {
  const tools = [getReadingsToolDeclaration()];
  let toolUsed = 'getReadings';

  const turn1 = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: userPrompt,
    tools,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
    store: false,
  });

  const functionCalls = (turn1.steps ?? []).filter(
    (step): step is Extract<typeof step, { type: 'function_call' }> =>
      step.type === 'function_call'
  );

  let finalText = turn1.output_text?.trim() ?? '';

  if (functionCalls.length > 0) {
    const resultSteps = functionCalls.map((call) => {
      const requestedId =
        call.arguments && typeof call.arguments === 'object' && 'lguId' in call.arguments
          ? String((call.arguments as { lguId: unknown }).lguId)
          : lguId;
      const snapshot = buildSnapshotPayload(
        telemetryStore.has(requestedId) ? requestedId : lguId,
        clientSnapshot
      );
      toolUsed = `getReadings(${requestedId})`;
      return {
        type: 'function_result' as const,
        call_id: call.id,
        name: call.name,
        result: JSON.stringify(snapshot ?? { error: 'LGU not found' }),
      };
    });

    const turn2 = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: systemInstruction,
      input: [
        { type: 'user_input', content: [{ type: 'text', text: userPrompt }] },
        ...(turn1.steps ?? []),
        ...resultSteps,
      ],
      tools,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      store: false,
    });
    finalText = turn2.output_text?.trim() ?? '';
  }

  if (!finalText) {
    throw new Error('Model returned an empty structured response.');
  }

  return {
    data: JSON.parse(finalText) as T,
    toolUsed,
  };
}

// POST /api/gemini/risk-score
app.post('/api/gemini/risk-score', requireStaff, async (req, res) => {
  const { lguId, snapshot } = req.body ?? {};
  if (typeof lguId !== 'string' || !telemetryStore.has(lguId)) {
    return res.status(400).json({ error: 'Valid lguId is required.' });
  }

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error:
        'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to run live AI risk assessments.',
    });
  }

  const schema = {
    type: 'object',
    properties: {
      level: {
        type: 'string',
        enum: ['Normal', 'Advisory', 'Watch', 'Alert', 'Evacuate'],
      },
      reason: { type: 'string' },
      likelyToCross: { type: 'string' },
    },
    required: ['level', 'reason', 'likelyToCross'],
  };

  try {
    const result = await runWithGetReadings<{
      level: AlertLevel;
      reason: string;
      likelyToCross: string;
    }>(
      ai,
      'You are an advisory risk analyst supporting the Albay Provincial Disaster Risk Reduction and Management Office (PDRRMO). First call getReadings(lguId) to inspect live weather, river and earthquake telemetry. Never name the data providers; call them the weather, river or earthquake feed. Never auto-issue evacuations; provide a calm, factual assessment citing real numbers and noting that official Mayon alerts come from PHIVOLCS.',
      `Evaluate the current risk level for Albay LGU "${lguId}". Call getReadings("${lguId}") first, then return structured JSON with level, reason, and likelyToCross.`,
      lguId,
      typeof snapshot === 'object' && snapshot !== null ? (snapshot as Record<string, unknown>) : undefined,
      schema
    );

    return res.json({
      lguId,
      level: result.data.level,
      reason: result.data.reason,
      likelyToCross: result.data.likelyToCross,
      toolUsed: result.toolUsed,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    const info = extractGeminiError(err);
    return res.status(info.status).json({ error: info.message });
  }
});

// POST /api/gemini/advisory
app.post('/api/gemini/advisory', requireStaff, async (req, res) => {
  const { lguId, barangay, hazard, level, snapshot } = req.body ?? {};
  if (typeof lguId !== 'string' || !telemetryStore.has(lguId)) {
    return res.status(400).json({ error: 'Valid lguId is required.' });
  }
  const safeBarangay =
    typeof barangay === 'string' && barangay.trim() ? barangay.trim().slice(0, 80) : 'Poblacion';
  const safeHazard =
    typeof hazard === 'string' && hazard.trim() ? hazard.trim().slice(0, 80) : 'Rainfall & Flood';
  const safeLevel: AlertLevel =
    ['Normal', 'Advisory', 'Watch', 'Alert', 'Evacuate'].includes(level) ? level : 'Watch';

  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error:
        'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to generate AI-drafted bilingual advisories.',
    });
  }

  const schema = {
    type: 'object',
    properties: {
      english: { type: 'string' },
      filipino: { type: 'string' },
      standDownEnglish: { type: 'string' },
      standDownFilipino: { type: 'string' },
      sms: { type: 'string' },
    },
    required: ['english', 'filipino', 'standDownEnglish', 'standDownFilipino', 'sms'],
  };

  try {
    const result = await runWithGetReadings<{
      english: string;
      filipino: string;
      standDownEnglish: string;
      standDownFilipino: string;
      sms: string;
    }>(
      ai,
      'You draft calm, clear bilingual (English and Filipino) public disaster advisories for an Albay MDRRMO/CDRRMO officer to review before issuance. Always call getReadings(lguId) first to cite exact live readings. Never name the data providers; call them the weather, river or earthquake feed. Keep sms under 160 characters and include "(PILOT)" if no carrier SMS gateway is connected.',
      `Draft a ${safeLevel} level advisory for LGU "${lguId}", focusing on barangay "${safeBarangay}" and hazard "${safeHazard}". First call getReadings("${lguId}").`,
      lguId,
      typeof snapshot === 'object' && snapshot !== null ? (snapshot as Record<string, unknown>) : undefined,
      schema
    );

    return res.json({
      lguId,
      barangay: safeBarangay,
      hazard: safeHazard,
      level: safeLevel,
      english: result.data.english,
      filipino: result.data.filipino,
      standDownEnglish: result.data.standDownEnglish,
      standDownFilipino: result.data.standDownFilipino,
      sms: truncateSms(result.data.sms, 160),
      toolUsed: result.toolUsed,
      generatedAt: new Date().toISOString(),
    });
  } catch (err) {
    const info = extractGeminiError(err);
    return res.status(info.status).json({ error: info.message });
  }
});

// PILOT STUB: POST /readings telemetry ingestion endpoint
function handlePostReadings(req: express.Request, res: express.Response) {
  const { lguId, metric, value } = req.body ?? {};
  const validMetrics: MetricKey[] = ['rainfall', 'waterLevel', 'seismic', 'wind'];
  if (
    typeof lguId !== 'string' ||
    !telemetryStore.has(lguId) ||
    !validMetrics.includes(metric as MetricKey) ||
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0
  ) {
    return res.status(400).json({
      error: 'Expected { lguId, metric: rainfall|waterLevel|seismic|wind, value: non-negative number }.',
    });
  }

  const lgu = telemetryStore.get(lguId)!;
  const typedMetric = metric as MetricKey;
  const updatedReadings = { ...lgu.readings, [typedMetric]: value };
  const evaluation = evaluateLguLevel(updatedReadings, lgu.hasSeismic);

  telemetryStore.set(lguId, {
    ...lgu,
    readings: updatedReadings,
    currentLevel: evaluation.level,
    lastUpdated: new Date().toISOString(),
  });

  return res.status(201).json({
    ok: true,
    stub: true,
    lguId,
    metric: typedMetric,
    value,
    evaluatedLevel: evaluation.level,
    triggerMetric: evaluation.triggerMetric,
    timestamp: new Date().toISOString(),
  });
}

app.post('/readings', handlePostReadings);
app.post('/api/readings', handlePostReadings);

// PILOT STUB: SMS dispatch logger (no telecom gateway connected)
app.post('/api/stubs/send-alert', requireStaff, (req, res) => {
  const { lguId, text, numbers } = req.body ?? {};
  if (typeof lguId !== 'string' || !telemetryStore.has(lguId)) {
    return res.status(400).json({ error: 'Valid lguId is required.' });
  }
  if (!canActOnLgu(req.staff, lguId)) {
    return res.status(403).json({ error: 'You can only send alerts for your own LGU.' });
  }
  if (typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({ error: 'Message text is required.' });
  }
  const phoneList = Array.isArray(numbers)
    ? numbers
        .map((n) => (typeof n === 'string' ? normalizePhPhone(n) : null))
        .filter((n): n is string => n !== null)
    : [];

  return res.json({
    ok: true,
    stub: true,
    note: 'Pilot log only — no carrier SMS gateway connected.',
    lguId,
    smsText: truncateSms(text, 160),
    recipientCount: phoneList.length,
    acceptedNumbers: phoneList,
    timestamp: new Date().toISOString(),
  });
});

// PILOT STUB: Siren relay logger
app.post('/api/stubs/siren', requireStaff, (req, res) => {
  const { nodeId, lguId, level } = req.body ?? {};
  if (typeof nodeId !== 'string' || !nodeId.trim()) {
    return res.status(400).json({ error: 'nodeId is required.' });
  }
  if (!canActOnLgu(req.staff, lguId)) {
    return res.status(403).json({ error: 'You can only trigger sirens for your own LGU.' });
  }
  const entry = {
    id: `srn-${Date.now()}`,
    nodeId: nodeId.trim().slice(0, 40),
    lguId: typeof lguId === 'string' ? lguId : 'unknown',
    level: typeof level === 'string' ? level : 'Alert',
    triggeredBy: req.staff!.displayName,
    timestamp: new Date().toISOString(),
  };
  sirenLogStore.unshift(entry);
  if (sirenLogStore.length > 50) sirenLogStore.pop();

  return res.json({
    ok: true,
    stub: true,
    note: 'Pilot log only — hardware siren relay not connected.',
    entry,
  });
});

// Live agency feeds endpoint (also mounted at /api/stubs/agency-feeds for compatibility)
async function handleAgencyFeeds(_req: express.Request, res: express.Response) {
  try {
    const live = await fetchLiveAlbayTelemetry(false);
    return res.json({
      ok: true,
      stub: false,
      note: 'Live weather, river, earthquake and regional disaster feeds.',
      feeds: live.feeds,
      seismicEvents: live.seismicEvents,
      fetchedAt: live.fetchedAt,
    });
  } catch (err) {
    return res.status(502).json({
      error: `Failed to fetch live feeds: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}

app.get('/api/feeds/live', handleAgencyFeeds);
app.get('/api/stubs/agency-feeds', handleAgencyFeeds);

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    mode: 'live-public-telemetry',
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    sirenLogsCount: sirenLogStore.length,
    cacheWarm: Boolean(liveCache),
    authBackend: authBackend(),
    sessionSecretConfigured: (process.env.SESSION_SECRET?.trim().length ?? 0) >= 32,
    sessionSecretLength: process.env.SESSION_SECRET?.trim().length ?? 0,
    deployment: process.env.VERCEL_ENV ?? 'local',
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Albay EWS server listening on http://localhost:${PORT}`);
  });
}

// On Vercel the app is served as a serverless function (see api/index.ts);
// static files come from the Vite build in dist/, so no listener is started.
if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export default app;
