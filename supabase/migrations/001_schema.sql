-- ============================================================
-- CUTSIDE Booking PWA — 001: Schema, Enums & Constraints
-- Timezone standar operasional studio: Asia/Jakarta (WIB)
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. Enum Types
CREATE TYPE public.app_role AS ENUM ('customer', 'admin');

CREATE TYPE public.booking_status AS ENUM (
  'pending_payment',
  'payment_submitted',
  'confirmed',
  'completed',
  'cancelled',
  'expired'
);

CREATE TYPE public.payment_status AS ENUM (
  'pending',
  'submitted',
  'verified',
  'rejected'
);

CREATE TYPE public.payment_provider AS ENUM (
  'manual_qris',
  'midtrans',
  'xendit',
  'stripe'
);

-- 2. Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- ============================================================
-- 3. Core Tables (9 Core + 1 Blackout Override Table)
-- ============================================================

-- 3.1 profiles (extends auth.users)
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) >= 2),
  phone text CHECK (phone IS NULL OR phone ~ '^[0-9+\-\s()]{8,20}$'),
  role public.app_role NOT NULL DEFAULT 'customer',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3.2 services
CREATE TABLE public.services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  description_en text NOT NULL DEFAULT '',
  description_id text NOT NULL DEFAULT '',
  price_idr integer NOT NULL CHECK (price_idr >= 0),
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 10 AND 480),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_services_updated_at
  BEFORE UPDATE ON public.services
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3.3 barbers
CREATE TABLE public.barbers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) >= 2),
  position text NOT NULL DEFAULT '',
  specialty text NOT NULL DEFAULT '',
  bio_en text NOT NULL DEFAULT '',
  bio_id text NOT NULL DEFAULT '',
  avatar_url text,
  monogram text NOT NULL DEFAULT 'CS' CHECK (char_length(monogram) BETWEEN 1 AND 3),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_barbers_updated_at
  BEFORE UPDATE ON public.barbers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3.4 business_hours (0 = Sunday .. 6 = Saturday)
CREATE TABLE public.business_hours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  day_of_week smallint NOT NULL UNIQUE CHECK (day_of_week BETWEEN 0 AND 6),
  open_time time NOT NULL DEFAULT '10:00',
  close_time time NOT NULL DEFAULT '21:00',
  is_closed boolean NOT NULL DEFAULT false,
  slot_interval_minutes integer NOT NULL DEFAULT 30 CHECK (slot_interval_minutes IN (15, 30, 45, 60)),
  max_capacity_per_slot integer NOT NULL DEFAULT 1 CHECK (max_capacity_per_slot >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (is_closed OR close_time > open_time)
);

CREATE TRIGGER trg_business_hours_updated_at
  BEFORE UPDATE ON public.business_hours
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3.5 barber_schedules (weekly shifts per barber)
CREATE TABLE public.barber_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id uuid NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  day_of_week smallint NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  start_time time NOT NULL DEFAULT '10:00',
  end_time time NOT NULL DEFAULT '21:00',
  is_day_off boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (barber_id, day_of_week),
  CHECK (is_day_off OR end_time > start_time)
);

CREATE TRIGGER trg_barber_schedules_updated_at
  BEFORE UPDATE ON public.barber_schedules
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3.6 schedule_blackouts (studio holidays & barber leave by date)
CREATE TABLE public.schedule_blackouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id uuid REFERENCES public.barbers(id) ON DELETE CASCADE, -- NULL = studio-wide holiday
  blackout_date date NOT NULL,
  start_time time, -- NULL = full day blackout
  end_time time,
  reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (start_time IS NULL AND end_time IS NULL) OR
    (start_time IS NOT NULL AND end_time IS NOT NULL AND end_time > start_time)
  )
);

CREATE INDEX idx_schedule_blackouts_date ON public.schedule_blackouts (blackout_date, barber_id);

-- 3.7 bookings
CREATE TABLE public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_code text NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE RESTRICT,
  barber_id uuid NOT NULL REFERENCES public.barbers(id) ON DELETE RESTRICT,
  booking_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  -- Integer minutes populated by trigger for rock-solid GiST overlap checks
  start_minute integer NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute integer NOT NULL CHECK (end_minute BETWEEN 1 AND 1440 AND end_minute > start_minute),
  service_name_snapshot text NOT NULL,
  price_snapshot_idr integer NOT NULL CHECK (price_snapshot_idr >= 0),
  duration_snapshot_minutes integer NOT NULL CHECK (duration_snapshot_minutes > 0),
  status public.booking_status NOT NULL DEFAULT 'pending_payment',
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
  expires_at timestamptz NOT NULL,
  cancelled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  cancel_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_time > start_time)
);

CREATE OR REPLACE FUNCTION public.populate_booking_minutes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.start_minute := EXTRACT(HOUR FROM NEW.start_time)::int * 60 + EXTRACT(MINUTE FROM NEW.start_time)::int;
  NEW.end_minute := EXTRACT(HOUR FROM NEW.end_time)::int * 60 + EXTRACT(MINUTE FROM NEW.end_time)::int;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_bookings_minutes
  BEFORE INSERT OR UPDATE OF start_time, end_time ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.populate_booking_minutes();

CREATE TRIGGER trg_bookings_updated_at
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Anti-Double-Booking Layer 1: Exact start-slot uniqueness for active bookings
CREATE UNIQUE INDEX idx_bookings_unique_active_slot
  ON public.bookings (barber_id, booking_date, start_time)
  WHERE status IN ('pending_payment', 'payment_submitted', 'confirmed');

-- Anti-Double-Booking Layer 2: Overlap exclusion across full service duration
ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_no_time_overlap
  EXCLUDE USING gist (
    barber_id WITH =,
    booking_date WITH =,
    int4range(start_minute, end_minute, '[)') WITH &&
  )
  WHERE (status IN ('pending_payment', 'payment_submitted', 'confirmed'));

CREATE INDEX idx_bookings_customer ON public.bookings (customer_id, booking_date DESC);
CREATE INDEX idx_bookings_date_status ON public.bookings (booking_date, status);
CREATE INDEX idx_bookings_expiry ON public.bookings (expires_at) WHERE status = 'pending_payment';

-- 3.8 payments (payment-gateway ready)
CREATE TABLE public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE CASCADE,
  provider public.payment_provider NOT NULL DEFAULT 'manual_qris',
  external_reference text,
  amount_idr integer NOT NULL CHECK (amount_idr >= 0),
  proof_storage_path text,
  proof_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  status public.payment_status NOT NULL DEFAULT 'pending',
  submitted_at timestamptz,
  rejection_reason text,
  verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX idx_payments_status ON public.payments (status, created_at DESC);

-- 3.9 business_settings (singleton row, id = true)
CREATE TABLE public.business_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id = true),
  business_name text NOT NULL DEFAULT 'Cut Side',
  tagline text NOT NULL DEFAULT 'We Uphold Quality, and Your Self Confidence',
  logo_url text,
  address_line_1 text NOT NULL DEFAULT '',
  address_line_2 text NOT NULL DEFAULT '',
  whatsapp_number text NOT NULL DEFAULT '',
  instagram_handle text NOT NULL DEFAULT '@cutside.id',
  tiktok_handle text NOT NULL DEFAULT '@cutside.id',
  qris_image_url text,
  qris_merchant_name text NOT NULL DEFAULT 'CUT SIDE',
  qris_instructions_en text NOT NULL DEFAULT 'Scan the QRIS code, transfer the exact total shown, and upload your receipt screenshot below. Our team will verify your payment manually.',
  qris_instructions_id text NOT NULL DEFAULT 'Pindai kode QRIS, transfer sesuai nominal tepat yang tertera, lalu unggah bukti pembayaran di bawah. Tim kami akan memverifikasi pembayaran secara manual.',
  payment_expiry_minutes integer NOT NULL DEFAULT 30 CHECK (payment_expiry_minutes BETWEEN 10 AND 1440),
  cancellation_cutoff_hours integer NOT NULL DEFAULT 3 CHECK (cancellation_cutoff_hours BETWEEN 0 AND 72),
  min_booking_lead_minutes integer NOT NULL DEFAULT 30 CHECK (min_booking_lead_minutes BETWEEN 0 AND 1440),
  max_advance_booking_days integer NOT NULL DEFAULT 30 CHECK (max_advance_booking_days BETWEEN 1 AND 180),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_business_settings_updated_at
  BEFORE UPDATE ON public.business_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3.10 admin_activity_logs (append-only audit trail)
CREATE TABLE public.admin_activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid,
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_admin_logs_created_at ON public.admin_activity_logs (created_at DESC);
CREATE INDEX idx_admin_logs_entity ON public.admin_activity_logs (entity_type, entity_id);
