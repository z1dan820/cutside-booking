import { assertSupabaseConfigured, supabase } from '../lib/supabase';
import { generateUuid } from '../lib/format';
import { RpcError, unwrapRpcResult } from './bookingService';
import type {
  AdminActivityLog,
  Barber,
  BarberSchedule,
  BookingStatus,
  BookingWithDetails,
  BusinessHours,
  BusinessSettings,
  ScheduleBlackout,
  Service,
} from '../types/database';

const ALLOWED_ASSET_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const MAX_ASSET_BYTES = 5 * 1024 * 1024;

export async function fetchAdminBookings(filters?: {
  date?: string;
  status?: BookingStatus | '';
}): Promise<BookingWithDetails[]> {
  assertSupabaseConfigured();
  let query = supabase
    .from('bookings')
    .select(
      `
      *,
      barber:barbers ( id, name, monogram, position ),
      payment:payments ( * ),
      customer:profiles!bookings_customer_id_fkey ( id, full_name, phone )
    `,
    )
    .order('booking_date', { ascending: false })
    .order('start_time', { ascending: true });

  if (filters?.date) {
    query = query.eq('booking_date', filters.date);
  }
  if (filters?.status) {
    query = query.eq('status', filters.status);
  }

  const { data, error } = await query;
  if (error) throw error;

  return (data ?? []).map((row) => {
    const raw = row as Record<string, unknown>;
    const pay = Array.isArray(raw.payment) ? raw.payment[0] ?? null : raw.payment ?? null;
    const brb = Array.isArray(raw.barber) ? raw.barber[0] ?? null : raw.barber ?? null;
    const cst = Array.isArray(raw.customer) ? raw.customer[0] ?? null : raw.customer ?? null;
    return {
      ...(raw as unknown as BookingWithDetails),
      barber: brb as BookingWithDetails['barber'],
      payment: pay as BookingWithDetails['payment'],
      customer: cst as BookingWithDetails['customer'],
    };
  });
}

export async function getPaymentProofSignedUrl(storagePath: string): Promise<string> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.storage
    .from('payment-proofs')
    .createSignedUrl(storagePath, 120);
  if (error || !data?.signedUrl) throw error ?? new Error('SIGNED_URL_FAILED');
  return data.signedUrl;
}

export async function verifyPayment(params: {
  bookingId: string;
  decision: 'approve' | 'reject';
  reason?: string;
  reopenForReupload?: boolean;
}): Promise<void> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('admin_verify_payment', {
    p_booking_id: params.bookingId,
    p_decision: params.decision,
    p_reason: (params.reason ?? '').trim().slice(0, 300),
    p_reopen_for_reupload: Boolean(params.reopenForReupload),
  });
  if (error) throw error;
  unwrapRpcResult<{ ok: true }>(data);
}

export async function updateBookingStatus(params: {
  bookingId: string;
  newStatus: BookingStatus;
  reason?: string;
}): Promise<void> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('admin_update_booking_status', {
    p_booking_id: params.bookingId,
    p_new_status: params.newStatus,
    p_reason: (params.reason ?? '').trim().slice(0, 300),
  });
  if (error) throw error;
  unwrapRpcResult<{ ok: true }>(data);
}

// ---- Services CRUD ----
export async function fetchAllServices(): Promise<Service[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('services')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Service[];
}

export async function saveService(
  input: Omit<Service, 'id' | 'created_at' | 'updated_at'> & { id?: string },
): Promise<void> {
  assertSupabaseConfigured();
  const payload = {
    slug: input.slug.trim().toLowerCase(),
    name: input.name.trim(),
    description_en: input.description_en.trim(),
    description_id: input.description_id.trim(),
    price_idr: Math.max(0, Math.round(input.price_idr)),
    duration_minutes: Math.max(10, Math.min(480, Math.round(input.duration_minutes))),
    is_active: input.is_active,
    sort_order: Math.round(input.sort_order),
  };

  if (input.id) {
    const { error } = await supabase.from('services').update(payload).eq('id', input.id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from('services').insert(payload);
    if (error) throw error;
  }
}

export async function deleteService(id: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.from('services').delete().eq('id', id);
  if (error) throw error;
}

// ---- Barbers & Shifts CRUD ----
export async function fetchAllBarbers(): Promise<Barber[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('barbers')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Barber[];
}

export async function saveBarber(
  input: Omit<Barber, 'id' | 'created_at' | 'updated_at'> & { id?: string },
): Promise<string> {
  assertSupabaseConfigured();
  const payload = {
    name: input.name.trim(),
    position: input.position.trim(),
    specialty: input.specialty.trim(),
    bio_en: input.bio_en.trim(),
    bio_id: input.bio_id.trim(),
    avatar_url: input.avatar_url || null,
    monogram: input.monogram.trim().toUpperCase().slice(0, 3) || 'CS',
    is_active: input.is_active,
    sort_order: Math.round(input.sort_order),
  };

  if (input.id) {
    const { error } = await supabase.from('barbers').update(payload).eq('id', input.id);
    if (error) throw error;
    return input.id;
  }

  const { data, error } = await supabase.from('barbers').insert(payload).select('id').single();
  if (error) throw error;
  const newId = (data as { id: string }).id;

  // Initialize default Mon–Sat 10:00–21:00, Sun off shifts for new barbers
  const defaultShifts = [0, 1, 2, 3, 4, 5, 6].map((dow) => ({
    barber_id: newId,
    day_of_week: dow,
    start_time: '10:00',
    end_time: '21:00',
    is_day_off: dow === 0,
  }));
  await supabase.from('barber_schedules').upsert(defaultShifts, { onConflict: 'barber_id,day_of_week' });
  return newId;
}

export async function fetchBarberSchedules(barberId: string): Promise<BarberSchedule[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('barber_schedules')
    .select('*')
    .eq('barber_id', barberId)
    .order('day_of_week', { ascending: true });
  if (error) throw error;
  return (data ?? []) as BarberSchedule[];
}

export async function upsertBarberSchedules(
  barberId: string,
  shifts: Array<{ day_of_week: number; start_time: string; end_time: string; is_day_off: boolean }>,
): Promise<void> {
  assertSupabaseConfigured();
  const rows = shifts.map((s) => ({
    barber_id: barberId,
    day_of_week: s.day_of_week,
    start_time: s.start_time.slice(0, 5),
    end_time: s.end_time.slice(0, 5),
    is_day_off: s.is_day_off,
  }));
  const { error } = await supabase
    .from('barber_schedules')
    .upsert(rows, { onConflict: 'barber_id,day_of_week' });
  if (error) throw error;
}

// ---- Business Hours & Blackouts ----
export async function fetchAllBusinessHours(): Promise<BusinessHours[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('business_hours')
    .select('*')
    .order('day_of_week', { ascending: true });
  if (error) throw error;
  return (data ?? []) as BusinessHours[];
}

export async function updateBusinessHoursRow(row: BusinessHours): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase
    .from('business_hours')
    .update({
      open_time: row.open_time.slice(0, 5),
      close_time: row.close_time.slice(0, 5),
      is_closed: row.is_closed,
      slot_interval_minutes: row.slot_interval_minutes,
      max_capacity_per_slot: Math.max(1, Math.round(row.max_capacity_per_slot)),
    })
    .eq('id', row.id);
  if (error) throw error;
}

export async function fetchAllBlackouts(): Promise<ScheduleBlackout[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('schedule_blackouts')
    .select('*')
    .order('blackout_date', { ascending: true });
  if (error) throw error;
  return (data ?? []) as ScheduleBlackout[];
}

export async function createBlackout(input: {
  barber_id: string | null;
  blackout_date: string;
  start_time: string | null;
  end_time: string | null;
  reason: string;
}): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.from('schedule_blackouts').insert({
    barber_id: input.barber_id || null,
    blackout_date: input.blackout_date,
    start_time: input.start_time ? input.start_time.slice(0, 5) : null,
    end_time: input.end_time ? input.end_time.slice(0, 5) : null,
    reason: input.reason.trim(),
  });
  if (error) throw error;
}

export async function deleteBlackout(id: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.from('schedule_blackouts').delete().eq('id', id);
  if (error) throw error;
}

// ---- Settings & Brand Assets ----
export async function fetchBusinessSettings(): Promise<BusinessSettings> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.from('business_settings').select('*').eq('id', true).single();
  if (error) throw error;
  return data as BusinessSettings;
}

export async function updateBusinessSettings(patch: Partial<BusinessSettings>): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase
    .from('business_settings')
    .update({
      business_name: patch.business_name,
      tagline: patch.tagline,
      address_line_1: patch.address_line_1,
      address_line_2: patch.address_line_2,
      whatsapp_number: patch.whatsapp_number,
      instagram_handle: patch.instagram_handle,
      tiktok_handle: patch.tiktok_handle,
      qris_image_url: patch.qris_image_url,
      qris_merchant_name: patch.qris_merchant_name,
      qris_instructions_en: patch.qris_instructions_en,
      qris_instructions_id: patch.qris_instructions_id,
      payment_expiry_minutes: patch.payment_expiry_minutes,
      cancellation_cutoff_hours: patch.cancellation_cutoff_hours,
      min_booking_lead_minutes: patch.min_booking_lead_minutes,
      max_advance_booking_days: patch.max_advance_booking_days,
    })
    .eq('id', true);
  if (error) throw error;
}

export async function uploadBrandAsset(folder: 'qris' | 'barbers' | 'logo', file: File): Promise<string> {
  assertSupabaseConfigured();
  const ext = ALLOWED_ASSET_MIME[file.type];
  if (!ext) throw new RpcError('INVALID_FILE_TYPE');
  if (file.size <= 0 || file.size > MAX_ASSET_BYTES) throw new RpcError('FILE_TOO_LARGE');

  const path = `${folder}/${generateUuid()}.${ext}`;
  const { error } = await supabase.storage.from('brand-assets').upload(path, file, {
    cacheControl: '3600',
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;

  const { data } = supabase.storage.from('brand-assets').getPublicUrl(path);
  return data.publicUrl;
}

// ---- Audit Logs ----
export async function fetchAuditLogs(limit = 100): Promise<AdminActivityLog[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('admin_activity_logs')
    .select(
      `
      *,
      actor:profiles!admin_activity_logs_actor_id_fkey ( full_name )
    `,
    )
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;

  return (data ?? []).map((row) => {
    const raw = row as Record<string, unknown>;
    const actor = Array.isArray(raw.actor) ? raw.actor[0] ?? null : raw.actor ?? null;
    return {
      ...(raw as unknown as AdminActivityLog),
      actor: actor as AdminActivityLog['actor'],
    };
  });
}

export function subscribeToAdminBookings(onChange: () => void): () => void {
  const channel = supabase
    .channel('admin-bookings-feed')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'bookings' }, onChange)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, onChange)
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
