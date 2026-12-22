import { assertSupabaseConfigured, supabase } from '../lib/supabase';
import { generateUuid } from '../lib/format';
import type {
  AvailableSlot,
  Barber,
  BookingWithDetails,
  BusinessHours,
  BusinessSettings,
  CreateBookingResult,
  RpcBusinessError,
  ScheduleBlackout,
  Service,
} from '../types/database';

const ALLOWED_PROOF_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const MAX_PROOF_BYTES = 5 * 1024 * 1024;

export class RpcError extends Error {
  public readonly code: string;
  constructor(code: string, message?: string) {
    super(message || code);
    this.name = 'RpcError';
    this.code = code;
  }
}

export function unwrapRpcResult<T extends { ok: true }>(data: unknown): T {
  const payload = data as (T | RpcBusinessError | null);
  if (payload && typeof payload === 'object' && 'ok' in payload && payload.ok === false) {
    throw new RpcError(payload.error_code || 'RPC_FAILED', payload.message);
  }
  return payload as T;
}

export interface StudioCatalog {
  services: Service[];
  barbers: Barber[];
  businessHours: BusinessHours[];
  blackouts: ScheduleBlackout[];
  settings: BusinessSettings | null;
}

export async function fetchCatalog(): Promise<StudioCatalog> {
  assertSupabaseConfigured();
  const [svcRes, brbRes, hrsRes, blkRes, setRes] = await Promise.all([
    supabase.from('services').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
    supabase.from('barbers').select('*').eq('is_active', true).order('sort_order', { ascending: true }),
    supabase.from('business_hours').select('*').order('day_of_week', { ascending: true }),
    supabase.from('schedule_blackouts').select('*').order('blackout_date', { ascending: true }),
    supabase.from('business_settings').select('*').eq('id', true).maybeSingle(),
  ]);

  if (svcRes.error) throw svcRes.error;
  if (brbRes.error) throw brbRes.error;
  if (hrsRes.error) throw hrsRes.error;
  if (blkRes.error) throw blkRes.error;
  if (setRes.error) throw setRes.error;

  return {
    services: (svcRes.data ?? []) as Service[],
    barbers: (brbRes.data ?? []) as Barber[],
    businessHours: (hrsRes.data ?? []) as BusinessHours[],
    blackouts: (blkRes.data ?? []) as ScheduleBlackout[],
    settings: (setRes.data ?? null) as BusinessSettings | null,
  };
}

export async function fetchAvailableSlots(
  serviceId: string,
  bookingDate: string,
  barberId: string | null,
): Promise<AvailableSlot[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('get_available_slots', {
    p_service_id: serviceId,
    p_booking_date: bookingDate,
    p_barber_id: barberId,
  });
  if (error) throw error;
  return (data ?? []) as AvailableSlot[];
}

export async function createBooking(params: {
  serviceId: string;
  bookingDate: string;
  startTime: string;
  barberId: string | null;
  notes?: string;
}): Promise<CreateBookingResult> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('create_booking', {
    p_service_id: params.serviceId,
    p_booking_date: params.bookingDate,
    p_start_time: params.startTime,
    p_barber_id: params.barberId,
    p_notes: (params.notes ?? '').trim().slice(0, 500),
  });
  if (error) throw error;
  return unwrapRpcResult<CreateBookingResult>(data);
}

export function validateProofFile(file: File): string {
  const ext = ALLOWED_PROOF_MIME[file.type];
  if (!ext) {
    throw new RpcError('INVALID_FILE_TYPE');
  }
  if (file.size <= 0 || file.size > MAX_PROOF_BYTES) {
    throw new RpcError('FILE_TOO_LARGE');
  }
  return ext;
}

export async function uploadAndSubmitPaymentProof(params: {
  userId: string;
  bookingId: string;
  file: File;
}): Promise<{ ok: true; booking_id: string; status: 'payment_submitted'; payment_status: 'submitted' }> {
  assertSupabaseConfigured();
  const ext = validateProofFile(params.file);
  const objectPath = `${params.userId}/${params.bookingId}/${generateUuid()}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from('payment-proofs')
    .upload(objectPath, params.file, {
      cacheControl: '3600',
      contentType: params.file.type,
      upsert: false,
    });

  if (uploadError) throw uploadError;

  const { data, error } = await supabase.rpc('submit_payment_proof', {
    p_booking_id: params.bookingId,
    p_proof_storage_path: objectPath,
  });
  if (error) throw error;

  return unwrapRpcResult<{ ok: true; booking_id: string; status: 'payment_submitted'; payment_status: 'submitted' }>(
    data,
  );
}

export async function fetchMyBookings(): Promise<BookingWithDetails[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('bookings')
    .select(
      `
      *,
      barber:barbers ( id, name, monogram, position ),
      payment:payments ( * )
    `,
    )
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data ?? []).map((row) => {
    const raw = row as Record<string, unknown>;
    const pay = Array.isArray(raw.payment) ? raw.payment[0] ?? null : raw.payment ?? null;
    const brb = Array.isArray(raw.barber) ? raw.barber[0] ?? null : raw.barber ?? null;
    return {
      ...(raw as unknown as BookingWithDetails),
      barber: brb as BookingWithDetails['barber'],
      payment: pay as BookingWithDetails['payment'],
    };
  });
}

export async function cancelMyBooking(bookingId: string, reason = ''): Promise<void> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('cancel_my_booking', {
    p_booking_id: bookingId,
    p_reason: reason.trim().slice(0, 300),
  });
  if (error) throw error;
  unwrapRpcResult<{ ok: true }>(data);
}

export async function updateMyProfile(userId: string, fullName: string, phone: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: fullName.trim(),
      phone: phone.trim() ? phone.trim() : null,
    })
    .eq('id', userId);
  if (error) throw error;
}

export function subscribeToCustomerBookings(userId: string, onChange: () => void): () => void {
  const channel = supabase
    .channel(`customer-bookings-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'bookings', filter: `customer_id=eq.${userId}` },
      onChange,
    )
    .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, onChange)
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
