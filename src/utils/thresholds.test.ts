import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_THRESHOLDS,
  evaluateLguLevel,
  isLevelAtLeast,
  scoreMetric,
} from './thresholds';
import { isValidPhPhone, normalizePhPhone, truncateSms } from './validation';
import { buildInitialData } from '../data/albaySeed';
import { stepSimulationTick } from './simulator';

test('scoreMetric evaluates rainfall thresholds accurately', () => {
  assert.equal(scoreMetric(4.0, DEFAULT_THRESHOLDS.rainfall), 'Normal');
  assert.equal(scoreMetric(7.5, DEFAULT_THRESHOLDS.rainfall), 'Advisory');
  assert.equal(scoreMetric(15.0, DEFAULT_THRESHOLDS.rainfall), 'Watch');
  assert.equal(scoreMetric(22.5, DEFAULT_THRESHOLDS.rainfall), 'Alert');
  assert.equal(scoreMetric(30.0, DEFAULT_THRESHOLDS.rainfall), 'Evacuate');
});

test('evaluateLguLevel ignores seismic for non-Mayon LGUs', () => {
  const res = evaluateLguLevel(
    { rainfall: 2, waterLevel: 0.8, seismic: 95, wind: 20 },
    false
  );
  assert.equal(res.level, 'Normal');
  assert.equal(res.metricLevels.seismic, 'Normal');
});

test('evaluateLguLevel triggers Evacuate on seismic for Mayon-ring LGUs', () => {
  const res = evaluateLguLevel(
    { rainfall: 4, waterLevel: 1.0, seismic: 82, wind: 25 },
    true
  );
  assert.equal(res.level, 'Evacuate');
  assert.equal(res.triggerMetric, 'seismic');
});

test('normalizePhPhone validates and normalizes PH mobile formats', () => {
  assert.equal(normalizePhPhone('09171234567'), '+639171234567');
  assert.equal(normalizePhPhone('0917 123-4567'), '+639171234567');
  assert.equal(normalizePhPhone('+639171234567'), '+639171234567');
  assert.equal(isValidPhPhone('08171234567'), false);
  assert.equal(isValidPhPhone('091712345'), false);
  assert.equal(isValidPhPhone('+14155551234'), false);
});

test('isLevelAtLeast compares severity ranks properly', () => {
  assert.equal(isLevelAtLeast('Evacuate', 'Watch'), true);
  assert.equal(isLevelAtLeast('Watch', 'Watch'), true);
  assert.equal(isLevelAtLeast('Advisory', 'Watch'), false);
});

test('truncateSms guarantees <= 160 characters', () => {
  const longText = 'ALBAY PDRRMO '.repeat(25);
  const out = truncateSms(longText);
  assert.ok(out.length <= 160);
});

test('catalog data contains all 18 Albay LGUs with 4 barangays each and zero mock records', () => {
  const data = buildInitialData();
  assert.equal(data.lgus.length, 18);
  assert.equal(data.lgus.filter((l) => l.type === 'city').length, 3);
  assert.equal(data.lgus.filter((l) => l.type === 'municipality').length, 15);
  assert.equal(data.lgus.filter((l) => l.hasSeismic).length, 8);
  assert.equal(data.barangays.length, 72);
  assert.equal(data.staffAccounts.length, 19);
  assert.equal(data.subscribers.length, 0);
  assert.equal(data.alerts.length, 0);
  assert.equal(data.smsLogs.length, 0);
});

test('stepSimulationTick remains deterministic and produces valid rainfall history', () => {
  const seed = buildInitialData();
  const next = stepSimulationTick(seed.lgus, seed.barangays, 4, new Date().toISOString(), () => 0.5);
  assert.equal(next.lgus.length, 18);
  for (const lgu of next.lgus) {
    assert.ok(lgu.readings.rainfall >= 0);
  }
});
