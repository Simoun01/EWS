import type { AlertRecord, Barangay, Lgu, MetricKey } from '../types/ews';
import {
  ALERT_RANK,
  buildBaselineHeadlines,
  evaluateLguLevel,
  getDominantHazard,
} from './thresholds';
import { clamp, truncateSms } from './validation';

export interface SimulationTickResult {
  lgus: Lgu[];
  barangays: Barangay[];
  newAlerts: AlertRecord[];
  activeStormLguIds: string[];
}

/**
 * Advances all 18 LGUs by one telemetry tick using deterministic threshold scoring.
 * Accepts an optional rng function for deterministic unit testing.
 */
export function stepSimulationTick(
  lgus: Lgu[],
  barangays: Barangay[],
  tickCount: number,
  nowIso: string,
  rng: () => number = Math.random
): SimulationTickResult {
  const newAlerts: AlertRecord[] = [];
  // Occasional localized storm pulse affecting 2-3 LGUs
  const stormActive = tickCount % 12 >= 3 && tickCount % 12 <= 7;
  const stormOffset = Math.floor(tickCount / 12) % lgus.length;
  const activeStormLguIds = stormActive
    ? [
        lgus[stormOffset % lgus.length].id,
        lgus[(stormOffset + 4) % lgus.length].id,
      ]
    : [];

  const nextLgus = lgus.map((lgu) => {
    const inStorm = activeStormLguIds.includes(lgu.id);
    const rainDelta = inStorm ? 1.8 + rng() * 2.4 : (rng() - 0.51) * 1.4;
    const waterDelta = inStorm ? 0.14 + rng() * 0.18 : (rng() - 0.51) * 0.11;
    const windDelta = inStorm ? 4.2 + rng() * 5.0 : (rng() - 0.51) * 3.0;
    const seismicDelta = lgu.hasSeismic
      ? (inStorm ? 1.8 + rng() * 2.2 : (rng() - 0.5) * 3.6)
      : 0;

    // Gentle mean reversion so the simulation stays lively without pinning everything at max
    const rainTarget = lgu.zone === 'mayon_ring' ? 16 : 9;
    const pullRain = (rainTarget - lgu.readings.rainfall) * 0.035;
    const pullWater = ((lgu.zone === 'coastal' ? 1.7 : 2.1) - lgu.readings.waterLevel) * 0.03;
    const pullWind = (42 - lgu.readings.wind) * 0.04;
    const pullSeismic = lgu.hasSeismic ? (48 - lgu.readings.seismic) * 0.03 : 0;

    const nextReadings: Record<MetricKey, number> = {
      rainfall: Number(clamp(lgu.readings.rainfall + rainDelta + pullRain, 1.2, 42).toFixed(1)),
      waterLevel: Number(clamp(lgu.readings.waterLevel + waterDelta + pullWater, 0.4, 5.4).toFixed(2)),
      seismic: lgu.hasSeismic
        ? Number(clamp(lgu.readings.seismic + seismicDelta + pullSeismic, 8, 96).toFixed(1))
        : 0,
      wind: Number(clamp(lgu.readings.wind + windDelta + pullWind, 12, 134).toFixed(1)),
    };

    const evalRes = evaluateLguLevel(nextReadings, lgu.hasSeismic);
    const dominantHazard = getDominantHazard(lgu.zone, evalRes.triggerMetric);
    const headlines = buildBaselineHeadlines(
      lgu.name,
      evalRes.level,
      dominantHazard,
      evalRes.triggerMetric,
      evalRes.triggerValue
    );

    if (ALERT_RANK[evalRes.level] > ALERT_RANK[lgu.currentLevel]) {
      const leadBarangay = barangays.find((b) => b.lguId === lgu.id)?.name ?? 'Poblacion';
      const triggerLabel =
        evalRes.triggerMetric === 'rainfall'
          ? `Rainfall ${nextReadings.rainfall.toFixed(1)} mm/hr`
          : evalRes.triggerMetric === 'waterLevel'
            ? `Water Level ${nextReadings.waterLevel.toFixed(2)} m`
            : evalRes.triggerMetric === 'seismic'
              ? `Seismic ${nextReadings.seismic.toFixed(1)} RSAM`
              : `Wind ${nextReadings.wind.toFixed(1)} kph`;

      newAlerts.push({
        id: `alt-auto-${Date.now()}-${lgu.id}-${tickCount}`,
        lguId: lgu.id,
        barangay: leadBarangay,
        level: evalRes.level,
        trigger: triggerLabel,
        advisoryText: headlines.en,
        advisoryTextFil: headlines.fil,
        smsText: truncateSms(`ALBAY PDRRMO [${evalRes.level.toUpperCase()}] ${lgu.name}: ${triggerLabel}. Check advisory. (SIM)`),
        issuedBy: 'Threshold Engine (Auto)',
        timestamp: nowIso,
        status: 'Active',
      });
    }

    const nextHistory = [
      ...lgu.rainfallHistory.slice(-23),
      {
        metric: 'rainfall' as const,
        value: nextReadings.rainfall,
        unit: 'mm/hr',
        timestamp: nowIso,
      },
    ];

    return {
      ...lgu,
      readings: nextReadings,
      currentLevel: evalRes.level,
      dominantHazard,
      rainfallHistory: nextHistory,
      lastUpdated: nowIso,
      headlineEn: headlines.en,
      headlineFil: headlines.fil,
    };
  });

  const levelMap = new Map(nextLgus.map((l) => [l.id, l.currentLevel]));
  const nextBarangays = barangays.map((b, idx) => {
    const parent = levelMap.get(b.lguId) ?? 'Normal';
    const slot = idx % 4;
    let status = parent;
    if (slot === 3 && parent === 'Evacuate') status = 'Alert';
    else if (slot === 3 && parent === 'Alert') status = 'Watch';
    else if (slot >= 2 && parent === 'Watch') status = 'Advisory';
    else if (slot === 3 && parent === 'Advisory') status = 'Normal';
    return { ...b, status };
  });

  return {
    lgus: nextLgus,
    barangays: nextBarangays,
    newAlerts,
    activeStormLguIds,
  };
}
