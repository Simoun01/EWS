import type { AlertLevel, HazardZone, MetricKey, Threshold } from '../types/ews';

export const ALERT_LEVELS: AlertLevel[] = [
  'Normal',
  'Advisory',
  'Watch',
  'Alert',
  'Evacuate',
];

export const ALERT_RANK: Record<AlertLevel, number> = {
  Normal: 0,
  Advisory: 1,
  Watch: 2,
  Alert: 3,
  Evacuate: 4,
};

export interface AlertMeta {
  level: AlertLevel;
  rank: number;
  label: string;
  hex: string;
  textOnDark: string;
  fillBg: string;
  fillText: string;
  border: string;
  surfaceTint: string;
  actionSummary: string;
}

export const ALERT_META: Record<AlertLevel, AlertMeta> = {
  Normal: {
    level: 'Normal',
    rank: 0,
    label: 'Normal',
    hex: '#0C8A41',
    textOnDark: '#4ADE80',
    fillBg: '#0C8A41',
    fillText: '#FFFFFF',
    border: 'rgba(12, 138, 65, 0.55)',
    surfaceTint: 'rgba(12, 138, 65, 0.14)',
    actionSummary: 'Routine monitoring active',
  },
  Advisory: {
    level: 'Advisory',
    rank: 1,
    label: 'Advisory',
    hex: '#5B98C3',
    textOnDark: '#7DD3FC',
    fillBg: '#244E78',
    fillText: '#FFFFFF',
    border: 'rgba(91, 152, 195, 0.65)',
    surfaceTint: 'rgba(91, 152, 195, 0.16)',
    actionSummary: 'Stay informed; verify drainage & comms',
  },
  Watch: {
    level: 'Watch',
    rank: 2,
    label: 'Watch',
    hex: '#FFD701',
    textOnDark: '#FDE047',
    fillBg: '#FFD701',
    fillText: '#000000',
    border: 'rgba(255, 215, 1, 0.7)',
    surfaceTint: 'rgba(255, 215, 1, 0.12)',
    actionSummary: 'Be ready; monitor rivers and advisories',
  },
  Alert: {
    level: 'Alert',
    rank: 3,
    label: 'Alert',
    hex: '#F97316',
    textOnDark: '#FDBA74',
    fillBg: '#EA580C',
    fillText: '#FFFFFF',
    border: 'rgba(249, 115, 22, 0.72)',
    surfaceTint: 'rgba(249, 115, 22, 0.14)',
    actionSummary: 'Pre-emptive evacuation readiness',
  },
  Evacuate: {
    level: 'Evacuate',
    rank: 4,
    label: 'Evacuate',
    hex: '#DC2626',
    textOnDark: '#FCA5A5',
    fillBg: '#DC2626',
    fillText: '#FFFFFF',
    border: 'rgba(220, 38, 38, 0.85)',
    surfaceTint: 'rgba(220, 38, 38, 0.18)',
    actionSummary: 'Immediate evacuation to designated centers',
  },
};

export const DEFAULT_THRESHOLDS: Record<MetricKey, Threshold> = {
  rainfall: {
    metric: 'rainfall',
    advisory: 7.5,
    watch: 15,
    alert: 22.5,
    evacuate: 30,
    unit: 'mm/hr',
    label: 'Rainfall Intensity',
  },
  waterLevel: {
    metric: 'waterLevel',
    advisory: 1.5,
    watch: 2.5,
    alert: 3.5,
    evacuate: 4.5,
    unit: 'm',
    label: 'River Water Level',
  },
  seismic: {
    metric: 'seismic',
    advisory: 20,
    watch: 40,
    alert: 60,
    evacuate: 80,
    unit: 'RSAM',
    label: 'Seismic Activity',
  },
  wind: {
    metric: 'wind',
    advisory: 39,
    watch: 62,
    alert: 89,
    evacuate: 118,
    unit: 'kph',
    label: 'Sustained Wind',
  },
};

export function scoreMetric(value: number, threshold: Threshold): AlertLevel {
  if (value >= threshold.evacuate) return 'Evacuate';
  if (value >= threshold.alert) return 'Alert';
  if (value >= threshold.watch) return 'Watch';
  if (value >= threshold.advisory) return 'Advisory';
  return 'Normal';
}

export function evaluateLguLevel(
  readings: Record<MetricKey, number>,
  hasSeismic: boolean,
  thresholds: Record<MetricKey, Threshold> = DEFAULT_THRESHOLDS
): {
  level: AlertLevel;
  metricLevels: Record<MetricKey, AlertLevel>;
  triggerMetric: MetricKey;
  triggerValue: number;
} {
  const keys: MetricKey[] = hasSeismic
    ? ['rainfall', 'waterLevel', 'seismic', 'wind']
    : ['rainfall', 'waterLevel', 'wind'];

  const metricLevels: Record<MetricKey, AlertLevel> = {
    rainfall: scoreMetric(readings.rainfall, thresholds.rainfall),
    waterLevel: scoreMetric(readings.waterLevel, thresholds.waterLevel),
    seismic: hasSeismic ? scoreMetric(readings.seismic, thresholds.seismic) : 'Normal',
    wind: scoreMetric(readings.wind, thresholds.wind),
  };

  let bestLevel: AlertLevel = 'Normal';
  let triggerMetric: MetricKey = 'rainfall';
  let bestRatio = -1;

  for (const key of keys) {
    const lvl = metricLevels[key];
    const ratio = readings[key] / thresholds[key].evacuate;
    if (ALERT_RANK[lvl] > ALERT_RANK[bestLevel]) {
      bestLevel = lvl;
      triggerMetric = key;
      bestRatio = ratio;
    } else if (ALERT_RANK[lvl] === ALERT_RANK[bestLevel] && ratio > bestRatio) {
      triggerMetric = key;
      bestRatio = ratio;
    }
  }

  return {
    level: bestLevel,
    metricLevels,
    triggerMetric,
    triggerValue: readings[triggerMetric],
  };
}

export function getDominantHazard(zone: HazardZone, triggerMetric: MetricKey): string {
  if (triggerMetric === 'seismic') return zone === 'mayon_ring' ? 'Lahar & Ashfall' : 'Seismic';
  if (triggerMetric === 'wind') return 'Typhoon';
  if (triggerMetric === 'waterLevel') return zone === 'coastal' ? 'Storm Surge & Flood' : 'Flood';
  if (zone === 'mayon_ring') return 'Lahar & Rainfall';
  if (zone === 'inland_upland') return 'Landslide & Flood';
  return 'Heavy Rainfall';
}

export function buildBaselineHeadlines(
  lguName: string,
  level: AlertLevel,
  dominantHazard: string,
  triggerMetric: MetricKey,
  triggerValue: number
): { en: string; fil: string } {
  const unit = DEFAULT_THRESHOLDS[triggerMetric].unit;
  const formatted = `${triggerValue.toFixed(1)} ${unit}`;

  if (level === 'Evacuate') {
    return {
      en: `${lguName}: EVACUATE low-lying & hazard zones due to ${dominantHazard} (${formatted}).`,
      fil: `${lguName}: LUMIKAS agad mula sa mapanganib na lugar dahil sa ${dominantHazard} (${formatted}).`,
    };
  }
  if (level === 'Alert') {
    return {
      en: `${lguName}: ALERT for ${dominantHazard} (${formatted}). Prepare for pre-emptive evacuation.`,
      fil: `${lguName}: ALERTO sa ${dominantHazard} (${formatted}). Maghanda sa maagang paglikas.`,
    };
  }
  if (level === 'Watch') {
    return {
      en: `${lguName}: WATCH active for ${dominantHazard} (${formatted}). Monitor river channels closely.`,
      fil: `${lguName}: MAGBANTAY sa ${dominantHazard} (${formatted}). Tutukan ang antas ng ilog.`,
    };
  }
  if (level === 'Advisory') {
    return {
      en: `${lguName}: Advisory issued for ${dominantHazard} (${formatted}). Keep emergency kits ready.`,
      fil: `${lguName}: Abiso para sa ${dominantHazard} (${formatted}). Ihanda ang emergency kit.`,
    };
  }
  return {
    en: `${lguName}: Conditions remain within normal baseline thresholds.`,
    fil: `${lguName}: Nasa normal na antas ang mga binabantayang sensor.`,
  };
}

export function isLevelAtLeast(actual: AlertLevel, minimum: AlertLevel): boolean {
  return ALERT_RANK[actual] >= ALERT_RANK[minimum];
}
