/**
 * Validates and normalizes Philippine mobile numbers in 09XXXXXXXXX or +639XXXXXXXXX format.
 */
export function normalizePhPhone(raw: string): string | null {
  const compact = raw.replace(/[\s\-()]/g, '');
  if (/^09\d{9}$/.test(compact)) {
    return `+63${compact.slice(1)}`;
  }
  if (/^\+639\d{9}$/.test(compact)) {
    return compact;
  }
  return null;
}

export function isValidPhPhone(raw: string): boolean {
  return normalizePhPhone(raw) !== null;
}

export function formatPhTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString('en-PH', {
      timeZone: 'Asia/Manila',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return iso;
  }
}

export function formatShortDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-PH', {
      timeZone: 'Asia/Manila',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  } catch {
    return iso;
  }
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function truncateSms(text: string, maxLen = 160): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 3).trimEnd()}...`;
}
