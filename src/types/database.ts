export type AppRole = 'customer' | 'admin';

export type BookingStatus =
  | 'pending_payment'
  | 'payment_submitted'
  | 'confirmed'
  | 'completed'
  | 'cancelled'
  | 'expired';

export type PaymentStatus = 'pending' | 'submitted' | 'verified' | 'rejected';

export type PaymentProvider = 'manual_qris' | 'midtrans' | 'xendit' | 'stripe';

export interface Profile {
  id: string;
  full_name: string;
  phone: string | null;
  role: AppRole;
  created_at: string;
  updated_at: string;
}

export interface Service {
  id: string;
  slug: string;
  name: string;
  description_en: string;
  description_id: string;
  price_idr: number;
  duration_minutes: number;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface Barber {
  id: string;
  name: string;
  position: string;
  specialty: string;
  bio_en: string;
  bio_id: string;
  avatar_url: string | null;
  monogram: string;
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface BusinessHours {
  id: string;
  day_of_week: number; // 0=Sun..6=Sat
  open_time: string;
  close_time: string;
  is_closed: boolean;
  slot_interval_minutes: 15 | 30 | 45 | 60;
  max_capacity_per_slot: number;
  created_at: string;
  updated_at: string;
}

export interface BarberSchedule {
  id: string;
  barber_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  is_day_off: boolean;
  created_at: string;
  updated_at: string;
}

export interface ScheduleBlackout {
  id: string;
  barber_id: string | null;
  blackout_date: string;
  start_time: string | null;
  end_time: string | null;
  reason: string;
  created_at: string;
}

export interface ProofHistoryEntry {
  path: string;
  submitted_at: string | null;
  rejected_at: string;
  rejected_by: string | null;
  reason: string;
}

export interface Payment {
  id: string;
  booking_id: string;
  provider: PaymentProvider;
  external_reference: string | null;
  amount_idr: number;
  proof_storage_path: string | null;
  proof_history: ProofHistoryEntry[];
  status: PaymentStatus;
  submitted_at: string | null;
  rejection_reason: string | null;
  verified_by: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Booking {
  id: string;
  booking_code: string;
  customer_id: string;
  service_id: string;
  barber_id: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  start_minute: number;
  end_minute: number;
  service_name_snapshot: string;
  price_snapshot_idr: number;
  duration_snapshot_minutes: number;
  status: BookingStatus;
  notes: string;
  expires_at: string;
  cancelled_by: string | null;
  cancel_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookingWithDetails extends Booking {
  barber: Pick<Barber, 'id' | 'name' | 'monogram' | 'position'> | null;
  payment: Payment | null;
  customer?: Pick<Profile, 'id' | 'full_name' | 'phone'> | null;
}

export interface BusinessSettings {
  id: boolean;
  business_name: string;
  tagline: string;
  logo_url: string | null;
  address_line_1: string;
  address_line_2: string;
  whatsapp_number: string;
  instagram_handle: string;
  tiktok_handle: string;
  qris_image_url: string | null;
  qris_merchant_name: string;
  qris_instructions_en: string;
  qris_instructions_id: string;
  payment_expiry_minutes: number;
  cancellation_cutoff_hours: number;
  min_booking_lead_minutes: number;
  max_advance_booking_days: number;
  updated_at: string;
}

export interface AdminActivityLog {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  created_at: string;
  actor?: Pick<Profile, 'full_name'> | null;
}

export interface AvailableSlot {
  slot_time: string;
  end_time: string;
  available_barber_count: number;
  remaining_capacity: number;
  is_available: boolean;
}

export interface CreateBookingResult {
  ok: true;
  booking_id: string;
  payment_id: string;
  booking_code: string;
  barber_id: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  amount_idr: number;
  status: 'pending_payment';
  expires_at: string;
}

export interface RpcBusinessError {
  ok: false;
  error_code: string;
  booking_id?: string;
  status?: BookingStatus;
  message: string;
}
