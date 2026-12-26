export type AlertLevel = 'Normal' | 'Advisory' | 'Watch' | 'Alert' | 'Evacuate';

export type HazardZone = 'mayon_ring' | 'coastal' | 'inland_upland';

export type LguType = 'city' | 'municipality';

export type MetricKey = 'rainfall' | 'waterLevel' | 'seismic' | 'wind';

export type AlertStatus = 'Active' | 'Updated' | 'Stand-down';

export interface Threshold {
  metric: MetricKey;
  advisory: number;
  watch: number;
  alert: number;
  evacuate: number;
  unit: string;
  label: string;
}

export interface Reading {
  metric: MetricKey;
  value: number;
  unit: string;
  timestamp: string;
}

export interface SeismicEvent {
  id: string;
  mag: number;
  place: string;
  depthKm: number;
  distanceKm: number;
  time: string;
  url?: string;
}

export interface Lgu {
  id: string;
  name: string;
  type: LguType;
  lat: number;
  lng: number;
  zone: HazardZone;
  hazardProfile: string[];
  hasSeismic: boolean;
  currentLevel: AlertLevel;
  dominantHazard: string;
  readings: Record<MetricKey, number>;
  rainfallHistory: Reading[];
  lastUpdated: string;
  headlineEn: string;
  headlineFil: string;
  // Live telemetry provenance details
  riverDischargeM3s?: number | null;
  riverSource?: 'River discharge model' | 'Runoff model';
  windGustsKph?: number;
  humidityPct?: number;
  pressureHpa?: number;
  soilMoisture?: number;
  rainfall24hMm?: number;
  dataSourceLabel?: string;
}

export interface Barangay {
  id: string;
  lguId: string;
  name: string;
  population: number;
  status: AlertLevel;
  exposureNote: string;
}

export interface SensorNode {
  id: string;
  lguId: string;
  type: 'Rain Gauge' | 'Water Level' | 'Seismic (RSAM)' | 'Anemometer' | 'Siren Relay';
  location: string;
  lastSeen: string;
  battery: number | null;
  signal: number | null;
  online: boolean;
  source: string;
}

export interface Subscriber {
  id: string;
  name?: string;
  phone: string;
  lguId: string;
  barangayId: string;
  minLevel: AlertLevel;
  createdAt: string;
}

export interface AlertRecord {
  id: string;
  lguId: string;
  barangay: string;
  level: AlertLevel;
  trigger: string;
  advisoryText: string;
  advisoryTextFil?: string;
  smsText?: string;
  issuedBy: string;
  timestamp: string;
  status: AlertStatus;
}

export interface SmsLog {
  id: string;
  subscriberId: string;
  phone: string;
  lguId: string;
  text: string;
  timestamp: string;
  status: 'Pilot - Logged (No SMS Gateway)' | 'Queued';
}

/** Session log of level changes and station outages, used by the Needs action timeline. */
export interface ExceptionEvent {
  id: string;
  kind: 'level' | 'station';
  lguId: string;
  timestamp: string;
  from?: AlertLevel;
  to?: AlertLevel;
  nodeId?: string;
  online?: boolean;
}

export type FeedSources = LiveTelemetryResponse['sources'];

export interface SirenLog {
  id: string;
  nodeId: string;
  lguId: string;
  level: AlertLevel;
  triggeredBy: string;
  timestamp: string;
}

export interface StaffAccount {
  id: string;
  username: string;
  displayName: string;
  role: 'admin' | 'lgu';
  lguId?: string;
  group: 'Provincial' | 'Component cities' | 'Municipalities';
  office: string;
}

export interface AgencyFeedItem {
  id: string;
  agency: 'Weather feed' | 'River feed' | 'Earthquake feed' | 'Regional disaster feed';
  title: string;
  summary: string;
  severity: AlertLevel;
  updatedAt: string;
  url?: string;
}

/** The time span each live feed actually covers. ISO timestamps; null when that feed failed. */
export interface DataCoverage {
  /** Observed hourly weather (rain, wind, humidity): past 24 hours, no forecast hours. */
  weather: { from: string; to: string; backup: boolean } | null;
  /** Daily river discharge: the last 3 daily values (UTC calendar days). */
  river: { from: string; to: string; backup: boolean } | null;
  /** Earthquakes searched near Mayon. */
  seismic: { from: string; to: string; maxEvents: number; backup: boolean } | null;
  /** Regional disaster events active when checked. */
  regional: { asOf: string; backup: boolean } | null;
}

export type FeedStatus = 'ok' | 'backup' | 'error';

export interface LiveTelemetryResponse {
  fetchedAt: string;
  coverage: DataCoverage;
  cacheHit: boolean;
  sources: {
    /** ok = main feed, backup = main feed down and a backup answered, error = both down */
    weather: FeedStatus;
    river: FeedStatus;
    seismic: FeedStatus;
    regional: FeedStatus;
  };
  errors: string[];
  seismicIndexRsam: number;
  seismicEvents: SeismicEvent[];
  feeds: AgencyFeedItem[];
  lguTelemetry: Record<
    string,
    {
      rainfall: number;
      waterLevel: number;
      seismic: number;
      wind: number;
      windGustsKph: number;
      humidityPct: number;
      pressureHpa: number;
      soilMoisture: number;
      rainfall24hMm: number;
      riverDischargeM3s: number | null;
      riverSource: 'River discharge model' | 'Runoff model';
      rainfallHistory: Reading[];
      observedAt: string;
    }
  >;
}

export interface GeminiRiskResult {
  lguId: string;
  level: AlertLevel;
  reason: string;
  likelyToCross: string;
  generatedAt: string;
  toolUsed?: string;
}

export interface GeminiAdvisoryResult {
  lguId: string;
  barangay: string;
  hazard: string;
  level: AlertLevel;
  english: string;
  filipino: string;
  standDownEnglish: string;
  standDownFilipino: string;
  sms: string;
  generatedAt: string;
}
