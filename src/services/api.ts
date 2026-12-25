import type {
  AgencyFeedItem,
  AlertLevel,
  GeminiAdvisoryResult,
  GeminiRiskResult,
  Lgu,
  LiveTelemetryResponse,
  SirenLog,
  StaffAccount,
} from '../types/ews';

export async function fetchLiveTelemetry(force = false): Promise<LiveTelemetryResponse> {
  const res = await fetch(force ? '/api/telemetry/live?force=1' : '/api/telemetry/live');
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error || 'Unable to load live telemetry.');
  }
  return (await res.json()) as LiveTelemetryResponse;
}

export async function fetchAgencyFeeds(): Promise<AgencyFeedItem[]> {
  const res = await fetch('/api/feeds/live');
  if (!res.ok) throw new Error('Unable to load live agency feeds.');
  const data = (await res.json()) as { feeds: AgencyFeedItem[] };
  return data.feeds;
}

export async function requestGeminiRiskScore(lgu: Lgu): Promise<GeminiRiskResult> {
  const res = await fetch('/api/gemini/risk-score', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lguId: lgu.id,
      snapshot: {
        readings: lgu.readings,
        rainfallHistory: lgu.rainfallHistory,
      },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Partial<GeminiRiskResult> & { error?: string };
  if (!res.ok) {
    throw new Error(body.error || 'Risk assessment failed.');
  }
  return body as GeminiRiskResult;
}

export async function requestGeminiAdvisory(
  lgu: Lgu,
  barangay: string,
  hazard: string,
  level: AlertLevel
): Promise<GeminiAdvisoryResult> {
  const res = await fetch('/api/gemini/advisory', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lguId: lgu.id,
      barangay,
      hazard,
      level,
      snapshot: {
        readings: lgu.readings,
        rainfallHistory: lgu.rainfallHistory,
      },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as Partial<GeminiAdvisoryResult> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(body.error || 'Advisory drafting failed.');
  }
  return body as GeminiAdvisoryResult;
}

export async function sendAlertStub(
  lguId: string,
  text: string,
  numbers: string[]
): Promise<{ recipientCount: number; smsText: string; timestamp: string }> {
  const res = await fetch('/api/stubs/send-alert', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lguId, text, numbers }),
  });
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body?.error || 'SMS simulation stub failed.');
  }
  return body;
}

export async function logSirenStub(
  nodeId: string,
  lguId: string,
  level: AlertLevel,
  triggeredBy: string
): Promise<SirenLog> {
  const res = await fetch('/api/stubs/siren', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nodeId, lguId, level, triggeredBy }),
  });
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body?.error || 'Siren log stub failed.');
  }
  return body.entry as SirenLog;
}

export async function postReadingStub(
  lguId: string,
  metric: 'rainfall' | 'waterLevel' | 'seismic' | 'wind',
  value: number
) {
  const res = await fetch('/readings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lguId, metric, value }),
  });
  const body = await res.json();
  if (!res.ok) {
    throw new Error(body?.error || 'Telemetry ingest failed.');
  }
  return body;
}

// ---------------------------------------------------------------------
// Staff sign-in (HttpOnly session cookie set by the server)
// ---------------------------------------------------------------------
export async function loginStaff(username: string, password: string): Promise<StaffAccount> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.account) {
    throw new Error(body?.error || 'Sign-in failed. Try again.');
  }
  return body.account as StaffAccount;
}

export async function fetchCurrentStaff(): Promise<StaffAccount | null> {
  try {
    const res = await fetch('/api/auth/me');
    if (!res.ok) return null;
    const body = await res.json();
    return (body.account as StaffAccount) ?? null;
  } catch {
    return null;
  }
}

export async function logoutStaff(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
}
