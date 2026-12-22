export function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatShortTime(timeStr: string): string {
  if (!timeStr) return '';
  return timeStr.slice(0, 5);
}

export function formatWibDate(dateStr: string, lang: 'en' | 'id'): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatShortDate(dateStr: string, lang: 'en' | 'id'): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0));
  return new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatTimestampWib(iso: string | null | undefined, lang: 'en' | 'id'): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return (
    new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-US', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'Asia/Jakarta',
    }).format(dt) + ' WIB'
  );
}

export function getTodayWib(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function addDaysIso(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function getDayOfWeekFromIso(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0, 0)).getUTCDay();
}

export function formatCountdown(expiresAtIso: string, nowMs: number): { label: string; expired: boolean } {
  const diffMs = new Date(expiresAtIso).getTime() - nowMs;
  if (diffMs <= 0 || Number.isNaN(diffMs)) {
    return { label: '00:00', expired: true };
  }
  const totalSec = Math.floor(diffMs / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    label: hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`,
    expired: false,
  };
}

export function extractErrorCode(err: unknown): string {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : String(err ?? '');

  const knownCodes = [
    'SUPABASE_NOT_CONFIGURED',
    'AUTH_REQUIRED',
    'ADMIN_REQUIRED',
    'SERVICE_NOT_FOUND',
    'DATE_IN_PAST',
    'DATE_OUT_OF_RANGE',
    'STUDIO_CLOSED',
    'STUDIO_HOLIDAY',
    'OUTSIDE_BUSINESS_HOURS',
    'INVALID_SLOT_INTERVAL',
    'SLOT_TOO_SOON',
    'SLOT_CAPACITY_FULL',
    'SLOT_UNAVAILABLE',
    'NOTES_TOO_LONG',
    'BOOKING_NOT_FOUND',
    'PAYMENT_NOT_FOUND',
    'BOOKING_EXPIRED',
    'INVALID_BOOKING_STATUS',
    'INVALID_PAYMENT_STATUS',
    'PROOF_ALREADY_SUBMITTED',
    'INVALID_PROOF_PATH',
    'PROOF_PATH_REUSED',
    'PROOF_FILE_NOT_FOUND',
    'CANCELLATION_WINDOW_PASSED',
    'INVALID_DECISION',
    'MISSING_PAYMENT_PROOF',
    'PAYMENT_AMOUNT_MISMATCH',
    'PAYMENT_SUBMITTED_AFTER_EXPIRY',
    'APPOINTMENT_ALREADY_PASSED',
    'APPOINTMENT_ALREADY_STARTED',
    'REASON_REQUIRED',
    'NO_STATUS_CHANGE',
    'USE_PAYMENT_VERIFICATION_RPC',
    'TERMINAL_BOOKING_STATUS',
    'BOOKING_NOT_YET_EXPIRED',
    'INVALID_STATUS_TRANSITION',
    'PAYMENT_NOT_VERIFIED',
    'INVALID_FILE_TYPE',
    'FILE_TOO_LARGE',
  ];

  for (const code of knownCodes) {
    if (msg.includes(code)) return code;
  }
  return msg || 'UNKNOWN_ERROR';
}

export const DAY_NAMES: Record<'en' | 'id', string[]> = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  id: ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
};

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toLowerCase();
  }
  // RFC 4122 v4 fallback for older webviews
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
