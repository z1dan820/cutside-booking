-- ============================================================
-- CUTSIDE Booking PWA — 006: Security & Integrity Hardening
-- Corrective migration untuk database yang sudah menjalankan 001–005 v1
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. Additive column: payments.proof_history (arsip bukti ditolak)
-- ------------------------------------------------------------
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS proof_history jsonb NOT NULL DEFAULT '[]'::jsonb;

-- ------------------------------------------------------------
-- 2. Lock search_path on existing utility & trigger functions
-- ------------------------------------------------------------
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

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'admin'
    );
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name text;
BEGIN
  v_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1));

  INSERT INTO public.profiles (id, full_name, phone, role)
  VALUES (
    NEW.id,
    left(v_name, 100),
    NULLIF(trim(COALESCE(NEW.raw_user_meta_data ->> 'phone', '')), ''),
    'customer'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('postgres', 'supabase_admin', 'service_role') THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: role cannot be changed by non-admin users';
  END IF;

  RETURN NEW;
END;
$$;

-- ------------------------------------------------------------
-- 3. Defense-in-depth trigger: booking status & payment invariants
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_booking_status_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    -- Terminal states cannot be reopened directly
    IF OLD.status IN ('completed', 'cancelled', 'expired') THEN
      RAISE EXCEPTION 'TERMINAL_BOOKING_STATUS: %', OLD.status;
    END IF;

    -- Confirmed ALWAYS requires a verified payment record
    IF NEW.status = 'confirmed' THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.payments p
        WHERE p.booking_id = NEW.id
          AND p.status = 'verified'
      ) THEN
        RAISE EXCEPTION 'PAYMENT_NOT_VERIFIED';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_booking_status_integrity ON public.bookings;
CREATE TRIGGER trg_enforce_booking_status_integrity
  BEFORE UPDATE OF status ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_booking_status_integrity();

-- ------------------------------------------------------------
-- 4. Split public anon policies so anon never executes is_admin()
-- ------------------------------------------------------------
DROP POLICY IF EXISTS services_public_read_active ON public.services;
DROP POLICY IF EXISTS services_anon_read_active ON public.services;
DROP POLICY IF EXISTS services_auth_read_active_or_admin ON public.services;

CREATE POLICY services_anon_read_active ON public.services
  FOR SELECT TO anon
  USING (is_active = true);

CREATE POLICY services_auth_read_active_or_admin ON public.services
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin());

DROP POLICY IF EXISTS barbers_public_read_active ON public.barbers;
DROP POLICY IF EXISTS barbers_anon_read_active ON public.barbers;
DROP POLICY IF EXISTS barbers_auth_read_active_or_admin ON public.barbers;

CREATE POLICY barbers_anon_read_active ON public.barbers
  FOR SELECT TO anon
  USING (is_active = true);

CREATE POLICY barbers_auth_read_active_or_admin ON public.barbers
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin());

-- ------------------------------------------------------------
-- 5. Internal helpers (NOT callable by PUBLIC / anon / authenticated)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_slot_window(
  p_open_time time,
  p_close_time time,
  p_slot_interval_minutes integer,
  p_start_time time,
  p_duration_minutes integer
)
RETURNS TABLE (
  is_valid boolean,
  error_code text,
  start_min integer,
  end_min integer,
  computed_end_time time
)
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_open_min integer;
  v_close_min integer;
  v_start_min integer;
  v_end_min integer;
BEGIN
  v_open_min := EXTRACT(HOUR FROM p_open_time)::int * 60 + EXTRACT(MINUTE FROM p_open_time)::int;
  v_close_min := EXTRACT(HOUR FROM p_close_time)::int * 60 + EXTRACT(MINUTE FROM p_close_time)::int;
  v_start_min := EXTRACT(HOUR FROM p_start_time)::int * 60 + EXTRACT(MINUTE FROM p_start_time)::int;
  v_end_min := v_start_min + p_duration_minutes;

  IF EXTRACT(SECOND FROM p_start_time) <> 0 THEN
    RETURN QUERY SELECT false, 'INVALID_SLOT_INTERVAL'::text, v_start_min, v_end_min, NULL::time;
    RETURN;
  END IF;

  IF v_start_min < v_open_min OR v_end_min > v_close_min OR v_end_min > 1440 THEN
    RETURN QUERY SELECT false, 'OUTSIDE_BUSINESS_HOURS'::text, v_start_min, v_end_min, NULL::time;
    RETURN;
  END IF;

  -- Relative to business opening time, NOT midnight
  IF ((v_start_min - v_open_min) % p_slot_interval_minutes) <> 0 THEN
    RETURN QUERY SELECT false, 'INVALID_SLOT_INTERVAL'::text, v_start_min, v_end_min, NULL::time;
    RETURN;
  END IF;

  RETURN QUERY SELECT
    true,
    NULL::text,
    v_start_min,
    v_end_min,
    make_time(v_end_min / 60, v_end_min % 60, 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_peak_concurrent_bookings(
  p_booking_date date,
  p_start_min integer,
  p_end_min integer
)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(MAX(concurrent_count), 0)::int
  FROM (
    SELECT COUNT(*)::int AS concurrent_count
    FROM (
      SELECT p_start_min AS pt
      UNION
      SELECT bk.start_minute AS pt
      FROM public.bookings bk
      WHERE bk.booking_date = p_booking_date
        AND bk.status IN ('pending_payment', 'payment_submitted', 'confirmed')
        AND bk.start_minute > p_start_min
        AND bk.start_minute < p_end_min
    ) pts
    JOIN public.bookings b
      ON b.booking_date = p_booking_date
     AND b.status IN ('pending_payment', 'payment_submitted', 'confirmed')
     AND b.start_minute <= pts.pt
     AND b.end_minute > pts.pt
    GROUP BY pts.pt
  ) counts;
$$;

CREATE OR REPLACE FUNCTION public.expire_overdue_bookings()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count integer;
BEGIN
  UPDATE public.bookings
  SET status = 'expired',
      updated_at = now()
  WHERE status = 'pending_payment'
    AND expires_at <= now();

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.write_admin_log(
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_before jsonb,
  p_after jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.admin_activity_logs (actor_id, action, entity_type, entity_id, before_state, after_state)
  VALUES (auth.uid(), p_action, p_entity_type, p_entity_id, p_before, p_after);
END;
$$;

CREATE OR REPLACE FUNCTION public.list_orphaned_payment_proofs(
  p_older_than_minutes integer DEFAULT 60
)
RETURNS TABLE (
  object_name text,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT o.name AS object_name, o.created_at
  FROM storage.objects o
  WHERE o.bucket_id = 'payment-proofs'
    AND o.created_at < now() - make_interval(mins => GREATEST(p_older_than_minutes, 15))
    AND NOT EXISTS (
      SELECT 1
      FROM public.payments p
      WHERE p.proof_storage_path = o.name
         OR EXISTS (
           SELECT 1
           FROM jsonb_array_elements(COALESCE(p.proof_history, '[]'::jsonb)) elem
           WHERE elem ->> 'path' = o.name
         )
    )
  ORDER BY o.created_at ASC
  LIMIT 200;
$$;

CREATE OR REPLACE FUNCTION public.audit_admin_table_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.is_admin() THEN
    INSERT INTO public.admin_activity_logs (actor_id, action, entity_type, entity_id, before_state, after_state)
    VALUES (
      auth.uid(),
      lower(TG_OP) || '_' || TG_TABLE_NAME,
      TG_TABLE_NAME,
      CASE WHEN TG_TABLE_NAME = 'business_settings' THEN NULL ELSE COALESCE(NEW.id, OLD.id) END,
      CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) ELSE NULL END,
      CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) ELSE NULL END
    );
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- ------------------------------------------------------------
-- 6. Revised RPCs
-- ------------------------------------------------------------

-- 6.1 get_available_slots (DROP first because remaining_capacity column is added)
DROP FUNCTION IF EXISTS public.get_available_slots(uuid, date, uuid);

CREATE FUNCTION public.get_available_slots(
  p_service_id uuid,
  p_booking_date date,
  p_barber_id uuid DEFAULT NULL
)
RETURNS TABLE (
  slot_time time,
  end_time time,
  available_barber_count integer,
  remaining_capacity integer,
  is_available boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_service public.services%ROWTYPE;
  v_hours public.business_hours%ROWTYPE;
  v_settings public.business_settings%ROWTYPE;
  v_dow smallint;
  v_today date;
  v_now_min integer;
  v_open_min integer;
  v_close_min integer;
  v_cursor_min integer;
  v_slot_start time;
  v_slot_end time;
  v_valid boolean;
  v_err text;
  v_start_min integer;
  v_end_min integer;
  v_avail_barbers integer;
  v_peak_used integer;
  v_rem_cap integer;
  v_studio_full_closed boolean;
BEGIN
  PERFORM public.expire_overdue_bookings();

  SELECT * INTO v_settings FROM public.business_settings WHERE id = true;
  SELECT * INTO v_service FROM public.services WHERE id = p_service_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SERVICE_NOT_FOUND';
  END IF;

  v_today := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_now_min := EXTRACT(HOUR FROM (now() AT TIME ZONE 'Asia/Jakarta')::time)::int * 60
             + EXTRACT(MINUTE FROM (now() AT TIME ZONE 'Asia/Jakarta')::time)::int;

  IF p_booking_date < v_today OR p_booking_date > v_today + v_settings.max_advance_booking_days THEN
    RETURN;
  END IF;

  v_dow := EXTRACT(DOW FROM p_booking_date)::smallint;
  SELECT * INTO v_hours FROM public.business_hours WHERE day_of_week = v_dow;
  IF NOT FOUND OR v_hours.is_closed THEN
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.schedule_blackouts sb
    WHERE sb.barber_id IS NULL
      AND sb.blackout_date = p_booking_date
      AND sb.start_time IS NULL
  ) INTO v_studio_full_closed;

  IF v_studio_full_closed THEN
    RETURN;
  END IF;

  v_open_min := EXTRACT(HOUR FROM v_hours.open_time)::int * 60 + EXTRACT(MINUTE FROM v_hours.open_time)::int;
  v_close_min := EXTRACT(HOUR FROM v_hours.close_time)::int * 60 + EXTRACT(MINUTE FROM v_hours.close_time)::int;
  v_cursor_min := v_open_min;

  WHILE v_cursor_min + v_service.duration_minutes <= v_close_min LOOP
    v_slot_start := make_time(v_cursor_min / 60, v_cursor_min % 60, 0);

    SELECT vw.is_valid, vw.error_code, vw.start_min, vw.end_min, vw.computed_end_time
      INTO v_valid, v_err, v_start_min, v_end_min, v_slot_end
    FROM public.validate_slot_window(
      v_hours.open_time,
      v_hours.close_time,
      v_hours.slot_interval_minutes,
      v_slot_start,
      v_service.duration_minutes
    ) vw;

    IF NOT v_valid THEN
      v_avail_barbers := 0;
      v_rem_cap := 0;
    ELSIF p_booking_date = v_today AND v_start_min < v_now_min + v_settings.min_booking_lead_minutes THEN
      v_avail_barbers := 0;
      v_rem_cap := 0;
    ELSIF EXISTS (
      SELECT 1 FROM public.schedule_blackouts sb
      WHERE sb.barber_id IS NULL
        AND sb.blackout_date = p_booking_date
        AND sb.start_time IS NOT NULL
        AND int4range(
          EXTRACT(HOUR FROM sb.start_time)::int * 60 + EXTRACT(MINUTE FROM sb.start_time)::int,
          EXTRACT(HOUR FROM sb.end_time)::int * 60 + EXTRACT(MINUTE FROM sb.end_time)::int,
          '[)'
        ) && int4range(v_start_min, v_end_min, '[)')
    ) THEN
      v_avail_barbers := 0;
      v_rem_cap := 0;
    ELSE
      v_peak_used := public.get_peak_concurrent_bookings(p_booking_date, v_start_min, v_end_min);
      v_rem_cap := GREATEST(v_hours.max_capacity_per_slot - v_peak_used, 0);

      SELECT COUNT(*)::int INTO v_avail_barbers
      FROM public.barbers br
      JOIN public.barber_schedules bs
        ON bs.barber_id = br.id
       AND bs.day_of_week = v_dow
       AND bs.is_day_off = false
      WHERE br.is_active = true
        AND (p_barber_id IS NULL OR br.id = p_barber_id)
        AND v_slot_start >= bs.start_time
        AND v_slot_end <= bs.end_time
        AND NOT EXISTS (
          SELECT 1 FROM public.schedule_blackouts sb
          WHERE sb.barber_id = br.id
            AND sb.blackout_date = p_booking_date
            AND (
              sb.start_time IS NULL
              OR int4range(
                EXTRACT(HOUR FROM sb.start_time)::int * 60 + EXTRACT(MINUTE FROM sb.start_time)::int,
                EXTRACT(HOUR FROM sb.end_time)::int * 60 + EXTRACT(MINUTE FROM sb.end_time)::int,
                '[)'
              ) && int4range(v_start_min, v_end_min, '[)')
            )
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.bookings bk
          WHERE bk.barber_id = br.id
            AND bk.booking_date = p_booking_date
            AND bk.status IN ('pending_payment', 'payment_submitted', 'confirmed')
            AND int4range(bk.start_minute, bk.end_minute, '[)') && int4range(v_start_min, v_end_min, '[)')
        );
    END IF;

    slot_time := v_slot_start;
    end_time := v_slot_end;
    available_barber_count := v_avail_barbers;
    remaining_capacity := v_rem_cap;
    is_available := (v_avail_barbers > 0 AND v_rem_cap > 0);
    RETURN NEXT;

    v_cursor_min := v_cursor_min + v_hours.slot_interval_minutes;
  END LOOP;
END;
$$;

-- 6.2 create_booking (shared interval validator + advisory-locked studio capacity)
CREATE OR REPLACE FUNCTION public.create_booking(
  p_service_id uuid,
  p_booking_date date,
  p_start_time time,
  p_barber_id uuid DEFAULT NULL,
  p_notes text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_settings public.business_settings%ROWTYPE;
  v_service public.services%ROWTYPE;
  v_hours public.business_hours%ROWTYPE;
  v_dow smallint;
  v_today date;
  v_now_min integer;
  v_valid boolean;
  v_err text;
  v_start_min integer;
  v_end_min integer;
  v_end_time time;
  v_peak_used integer;
  v_chosen_barber_id uuid;
  v_booking_id uuid;
  v_payment_id uuid;
  v_booking_code text;
  v_expires_at timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  IF char_length(COALESCE(p_notes, '')) > 500 THEN
    RAISE EXCEPTION 'NOTES_TOO_LONG';
  END IF;

  -- Serialize concurrent bookings for the same date (prevents capacity race conditions)
  PERFORM pg_advisory_xact_lock(hashtextextended('cutside_booking_cap:' || p_booking_date::text, 0));

  PERFORM public.expire_overdue_bookings();

  SELECT * INTO v_settings FROM public.business_settings WHERE id = true;
  SELECT * INTO v_service FROM public.services WHERE id = p_service_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SERVICE_NOT_FOUND';
  END IF;

  v_today := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_now_min := EXTRACT(HOUR FROM (now() AT TIME ZONE 'Asia/Jakarta')::time)::int * 60
             + EXTRACT(MINUTE FROM (now() AT TIME ZONE 'Asia/Jakarta')::time)::int;

  IF p_booking_date < v_today THEN
    RAISE EXCEPTION 'DATE_IN_PAST';
  END IF;

  IF p_booking_date > v_today + v_settings.max_advance_booking_days THEN
    RAISE EXCEPTION 'DATE_OUT_OF_RANGE';
  END IF;

  v_dow := EXTRACT(DOW FROM p_booking_date)::smallint;
  SELECT * INTO v_hours FROM public.business_hours WHERE day_of_week = v_dow;
  IF NOT FOUND OR v_hours.is_closed THEN
    RAISE EXCEPTION 'STUDIO_CLOSED';
  END IF;

  -- Identical slot window validation relative to open_time
  SELECT vw.is_valid, vw.error_code, vw.start_min, vw.end_min, vw.computed_end_time
    INTO v_valid, v_err, v_start_min, v_end_min, v_end_time
  FROM public.validate_slot_window(
    v_hours.open_time,
    v_hours.close_time,
    v_hours.slot_interval_minutes,
    p_start_time,
    v_service.duration_minutes
  ) vw;

  IF NOT v_valid THEN
    RAISE EXCEPTION '%', v_err;
  END IF;

  IF p_booking_date = v_today AND v_start_min < v_now_min + v_settings.min_booking_lead_minutes THEN
    RAISE EXCEPTION 'SLOT_TOO_SOON';
  END IF;

  -- Studio-wide blackout check
  IF EXISTS (
    SELECT 1 FROM public.schedule_blackouts sb
    WHERE sb.barber_id IS NULL
      AND sb.blackout_date = p_booking_date
      AND (
        sb.start_time IS NULL
        OR int4range(
          EXTRACT(HOUR FROM sb.start_time)::int * 60 + EXTRACT(MINUTE FROM sb.start_time)::int,
          EXTRACT(HOUR FROM sb.end_time)::int * 60 + EXTRACT(MINUTE FROM sb.end_time)::int,
          '[)'
        ) && int4range(v_start_min, v_end_min, '[)')
      )
  ) THEN
    RAISE EXCEPTION 'STUDIO_HOLIDAY';
  END IF;

  -- Enforce studio-wide max_capacity_per_slot atomically under advisory lock
  v_peak_used := public.get_peak_concurrent_bookings(p_booking_date, v_start_min, v_end_min);
  IF v_peak_used >= v_hours.max_capacity_per_slot THEN
    RAISE EXCEPTION 'SLOT_CAPACITY_FULL';
  END IF;

  -- Pick & lock an eligible barber
  SELECT br.id INTO v_chosen_barber_id
  FROM public.barbers br
  JOIN public.barber_schedules bs
    ON bs.barber_id = br.id
   AND bs.day_of_week = v_dow
   AND bs.is_day_off = false
  WHERE br.is_active = true
    AND (p_barber_id IS NULL OR br.id = p_barber_id)
    AND p_start_time >= bs.start_time
    AND v_end_time <= bs.end_time
    AND NOT EXISTS (
      SELECT 1 FROM public.schedule_blackouts sb
      WHERE sb.barber_id = br.id
        AND sb.blackout_date = p_booking_date
        AND (
          sb.start_time IS NULL
          OR int4range(
            EXTRACT(HOUR FROM sb.start_time)::int * 60 + EXTRACT(MINUTE FROM sb.start_time)::int,
            EXTRACT(HOUR FROM sb.end_time)::int * 60 + EXTRACT(MINUTE FROM sb.end_time)::int,
            '[)'
          ) && int4range(v_start_min, v_end_min, '[)')
        )
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.bookings bk
      WHERE bk.barber_id = br.id
        AND bk.booking_date = p_booking_date
        AND bk.status IN ('pending_payment', 'payment_submitted', 'confirmed')
        AND int4range(bk.start_minute, bk.end_minute, '[)') && int4range(v_start_min, v_end_min, '[)')
    )
  ORDER BY br.sort_order ASC, br.created_at ASC
  LIMIT 1
  FOR UPDATE OF br SKIP LOCKED;

  IF v_chosen_barber_id IS NULL THEN
    RAISE EXCEPTION 'SLOT_UNAVAILABLE';
  END IF;

  v_booking_code := 'CS-' || to_char(p_booking_date, 'YYMMDD') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', '') FROM 1 FOR 5));
  v_expires_at := now() + make_interval(mins => v_settings.payment_expiry_minutes);

  INSERT INTO public.bookings (
    booking_code, customer_id, service_id, barber_id,
    booking_date, start_time, end_time,
    service_name_snapshot, price_snapshot_idr, duration_snapshot_minutes,
    status, notes, expires_at
  ) VALUES (
    v_booking_code, v_user_id, v_service.id, v_chosen_barber_id,
    p_booking_date, p_start_time, v_end_time,
    v_service.name, v_service.price_idr, v_service.duration_minutes,
    'pending_payment', trim(COALESCE(p_notes, '')), v_expires_at
  )
  RETURNING id INTO v_booking_id;

  INSERT INTO public.payments (booking_id, provider, amount_idr, status)
  VALUES (v_booking_id, 'manual_qris', v_service.price_idr, 'pending')
  RETURNING id INTO v_payment_id;

  RETURN jsonb_build_object(
    'ok', true,
    'booking_id', v_booking_id,
    'payment_id', v_payment_id,
    'booking_code', v_booking_code,
    'barber_id', v_chosen_barber_id,
    'booking_date', p_booking_date,
    'start_time', p_start_time,
    'end_time', v_end_time,
    'amount_idr', v_service.price_idr,
    'status', 'pending_payment',
    'expires_at', v_expires_at
  );
EXCEPTION
  WHEN unique_violation OR exclusion_violation THEN
    RAISE EXCEPTION 'SLOT_UNAVAILABLE';
END;
$$;

-- 6.3 submit_payment_proof (commits expiry, verifies storage object & immutability)
CREATE OR REPLACE FUNCTION public.submit_payment_proof(
  p_booking_id uuid,
  p_proof_storage_path text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_booking public.bookings%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_expected_regex text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  -- Lock booking then payment (consistent lock order)
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND OR v_booking.customer_id <> v_user_id THEN
    RAISE EXCEPTION 'BOOKING_NOT_FOUND';
  END IF;

  SELECT * INTO v_payment
  FROM public.payments
  WHERE booking_id = p_booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_NOT_FOUND';
  END IF;

  IF v_booking.status <> 'pending_payment' THEN
    RAISE EXCEPTION 'INVALID_BOOKING_STATUS';
  END IF;

  -- Return JSON error WITHOUT raising so the expired UPDATE commits cleanly
  IF v_booking.expires_at <= now() THEN
    UPDATE public.bookings
    SET status = 'expired', updated_at = now()
    WHERE id = p_booking_id;

    RETURN jsonb_build_object(
      'ok', false,
      'error_code', 'BOOKING_EXPIRED',
      'booking_id', p_booking_id,
      'status', 'expired',
      'message', 'Booking payment window has expired.'
    );
  END IF;

  -- Prevent overwriting an already-submitted or verified proof
  IF v_payment.status NOT IN ('pending', 'rejected') OR v_payment.proof_storage_path IS NOT NULL THEN
    RAISE EXCEPTION 'PROOF_ALREADY_SUBMITTED';
  END IF;

  -- Strict path pattern: {uid}/{booking_id}/{uuid}.{jpg|jpeg|png|webp}
  v_expected_regex := '^' || v_user_id::text || '/' || p_booking_id::text
    || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$';

  IF p_proof_storage_path IS NULL OR NOT (p_proof_storage_path ~* v_expected_regex) THEN
    RAISE EXCEPTION 'INVALID_PROOF_PATH';
  END IF;

  -- Prevent reusing any previously rejected proof path
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_payment.proof_history, '[]'::jsonb)) elem
    WHERE elem ->> 'path' = p_proof_storage_path
  ) THEN
    RAISE EXCEPTION 'PROOF_PATH_REUSED';
  END IF;

  -- Confirm uploaded object truly exists and belongs to caller
  IF NOT EXISTS (
    SELECT 1
    FROM storage.objects o
    WHERE o.bucket_id = 'payment-proofs'
      AND o.name = p_proof_storage_path
      AND (o.owner_id = v_user_id::text OR o.owner = v_user_id)
  ) THEN
    RAISE EXCEPTION 'PROOF_FILE_NOT_FOUND';
  END IF;

  UPDATE public.payments
  SET proof_storage_path = p_proof_storage_path,
      status = 'submitted',
      submitted_at = now(),
      rejection_reason = NULL
  WHERE booking_id = p_booking_id;

  UPDATE public.bookings
  SET status = 'payment_submitted'
  WHERE id = p_booking_id;

  RETURN jsonb_build_object(
    'ok', true,
    'booking_id', p_booking_id,
    'status', 'payment_submitted',
    'payment_status', 'submitted',
    'message', 'Awaiting studio verification'
  );
END;
$$;

-- 6.4 cancel_my_booking (commits expiry if already overdue)
CREATE OR REPLACE FUNCTION public.cancel_my_booking(
  p_booking_id uuid,
  p_reason text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_booking public.bookings%ROWTYPE;
  v_settings public.business_settings%ROWTYPE;
  v_appt_ts timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED';
  END IF;

  SELECT * INTO v_settings FROM public.business_settings WHERE id = true;
  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;

  IF NOT FOUND OR v_booking.customer_id <> v_user_id THEN
    RAISE EXCEPTION 'BOOKING_NOT_FOUND';
  END IF;

  IF v_booking.status IN ('completed', 'cancelled', 'expired') THEN
    RAISE EXCEPTION 'INVALID_BOOKING_STATUS';
  END IF;

  IF v_booking.status = 'pending_payment' AND v_booking.expires_at <= now() THEN
    UPDATE public.bookings SET status = 'expired' WHERE id = p_booking_id;
    RETURN jsonb_build_object(
      'ok', false,
      'error_code', 'BOOKING_EXPIRED',
      'booking_id', p_booking_id,
      'status', 'expired',
      'message', 'Booking has already expired.'
    );
  END IF;

  IF v_booking.status = 'confirmed' THEN
    v_appt_ts := ((v_booking.booking_date + v_booking.start_time) AT TIME ZONE 'Asia/Jakarta');
    IF v_appt_ts - now() < make_interval(hours => v_settings.cancellation_cutoff_hours) THEN
      RAISE EXCEPTION 'CANCELLATION_WINDOW_PASSED';
    END IF;
  END IF;

  UPDATE public.bookings
  SET status = 'cancelled',
      cancelled_by = v_user_id,
      cancel_reason = left(trim(COALESCE(p_reason, '')), 300)
  WHERE id = p_booking_id;

  RETURN jsonb_build_object(
    'ok', true,
    'booking_id', p_booking_id,
    'status', 'cancelled'
  );
END;
$$;

-- 6.5 admin_verify_payment (strict state, expiry, repeat-guard & proof archive)
CREATE OR REPLACE FUNCTION public.admin_verify_payment(
  p_booking_id uuid,
  p_decision text,
  p_reason text DEFAULT '',
  p_reopen_for_reupload boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_settings public.business_settings%ROWTYPE;
  v_new_booking_status public.booking_status;
  v_new_payment_status public.payment_status;
  v_clean_reason text := left(trim(COALESCE(p_reason, '')), 300);
  v_archived_entry jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  IF p_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'INVALID_DECISION';
  END IF;

  SELECT * INTO v_settings FROM public.business_settings WHERE id = true;

  -- Consistent lock order: booking -> payment
  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'BOOKING_NOT_FOUND';
  END IF;

  SELECT * INTO v_payment FROM public.payments WHERE booking_id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_NOT_FOUND';
  END IF;

  -- If unpaid booking is overdue, persist expired state cleanly
  IF v_booking.status = 'pending_payment' AND v_booking.expires_at <= now() THEN
    UPDATE public.bookings SET status = 'expired' WHERE id = p_booking_id;
    RETURN jsonb_build_object(
      'ok', false,
      'error_code', 'BOOKING_EXPIRED',
      'booking_id', p_booking_id,
      'status', 'expired',
      'message', 'Booking expired before payment submission.'
    );
  END IF;

  -- Only payment_submitted bookings may be verified/rejected
  IF v_booking.status <> 'payment_submitted' THEN
    RAISE EXCEPTION 'INVALID_BOOKING_STATUS: %', v_booking.status;
  END IF;

  -- Prevent repeated verification or verifying non-submitted payments
  IF v_payment.status <> 'submitted' THEN
    RAISE EXCEPTION 'INVALID_PAYMENT_STATUS: %', v_payment.status;
  END IF;

  IF v_payment.proof_storage_path IS NULL THEN
    RAISE EXCEPTION 'MISSING_PAYMENT_PROOF';
  END IF;

  IF v_payment.amount_idr <> v_booking.price_snapshot_idr THEN
    RAISE EXCEPTION 'PAYMENT_AMOUNT_MISMATCH';
  END IF;

  IF p_decision = 'approve' THEN
    IF v_payment.submitted_at IS NULL OR v_payment.submitted_at > v_booking.expires_at THEN
      RAISE EXCEPTION 'PAYMENT_SUBMITTED_AFTER_EXPIRY';
    END IF;

    IF ((v_booking.booking_date + v_booking.end_time) AT TIME ZONE 'Asia/Jakarta') < now() THEN
      RAISE EXCEPTION 'APPOINTMENT_ALREADY_PASSED';
    END IF;

    v_new_payment_status := 'verified';
    v_new_booking_status := 'confirmed';

    -- Update payment FIRST so trg_enforce_booking_status_integrity passes
    UPDATE public.payments
    SET status = v_new_payment_status,
        verified_by = auth.uid(),
        verified_at = now(),
        rejection_reason = NULL
    WHERE booking_id = p_booking_id;

    UPDATE public.bookings
    SET status = v_new_booking_status
    WHERE id = p_booking_id;
  ELSE
    IF char_length(v_clean_reason) < 3 THEN
      RAISE EXCEPTION 'REASON_REQUIRED';
    END IF;

    IF p_reopen_for_reupload
       AND ((v_booking.booking_date + v_booking.start_time) AT TIME ZONE 'Asia/Jakarta') <= now() THEN
      RAISE EXCEPTION 'APPOINTMENT_ALREADY_STARTED';
    END IF;

    v_archived_entry := jsonb_build_object(
      'path', v_payment.proof_storage_path,
      'submitted_at', v_payment.submitted_at,
      'rejected_at', now(),
      'rejected_by', auth.uid(),
      'reason', v_clean_reason
    );

    v_new_payment_status := 'rejected';
    v_new_booking_status := CASE WHEN p_reopen_for_reupload THEN 'pending_payment' ELSE 'cancelled' END;

    UPDATE public.payments
    SET status = v_new_payment_status,
        verified_by = auth.uid(),
        verified_at = now(),
        rejection_reason = v_clean_reason,
        proof_history = COALESCE(proof_history, '[]'::jsonb) || v_archived_entry,
        proof_storage_path = CASE WHEN p_reopen_for_reupload THEN NULL ELSE proof_storage_path END
    WHERE booking_id = p_booking_id;

    UPDATE public.bookings
    SET status = v_new_booking_status,
        expires_at = CASE
          WHEN p_reopen_for_reupload THEN now() + make_interval(mins => v_settings.payment_expiry_minutes)
          ELSE expires_at
        END,
        cancelled_by = CASE WHEN p_reopen_for_reupload THEN NULL ELSE auth.uid() END,
        cancel_reason = CASE WHEN p_reopen_for_reupload THEN NULL ELSE v_clean_reason END
    WHERE id = p_booking_id;
  END IF;

  PERFORM public.write_admin_log(
    'payment_' || p_decision,
    'booking',
    p_booking_id,
    jsonb_build_object('booking_status', v_booking.status, 'payment_status', v_payment.status),
    jsonb_build_object(
      'booking_status', v_new_booking_status,
      'payment_status', v_new_payment_status,
      'reason', v_clean_reason,
      'reopened_for_reupload', p_reopen_for_reupload
    )
  );

  RETURN jsonb_build_object(
    'ok', true,
    'booking_id', p_booking_id,
    'status', v_new_booking_status,
    'payment_status', v_new_payment_status
  );
END;
$$;

-- 6.6 admin_update_booking_status (strict state transition matrix)
CREATE OR REPLACE FUNCTION public.admin_update_booking_status(
  p_booking_id uuid,
  p_new_status public.booking_status,
  p_reason text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_clean_reason text := left(trim(COALESCE(p_reason, '')), 300);
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'ADMIN_REQUIRED';
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'BOOKING_NOT_FOUND';
  END IF;

  SELECT * INTO v_payment FROM public.payments WHERE booking_id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'PAYMENT_NOT_FOUND';
  END IF;

  IF p_new_status = v_booking.status THEN
    RAISE EXCEPTION 'NO_STATUS_CHANGE';
  END IF;

  -- Confirmations MUST go through admin_verify_payment()
  IF p_new_status = 'confirmed' THEN
    RAISE EXCEPTION 'USE_PAYMENT_VERIFICATION_RPC';
  END IF;

  -- Terminal states cannot transition anywhere
  IF v_booking.status IN ('completed', 'cancelled', 'expired') THEN
    RAISE EXCEPTION 'TERMINAL_BOOKING_STATUS: %', v_booking.status;
  END IF;

  -- Explicit allowed transitions
  IF v_booking.status = 'pending_payment' THEN
    IF p_new_status = 'expired' THEN
      IF v_booking.expires_at > now() THEN
        RAISE EXCEPTION 'BOOKING_NOT_YET_EXPIRED';
      END IF;
    ELSIF p_new_status = 'cancelled' THEN
      NULL; -- allowed
    ELSE
      RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: % -> %', v_booking.status, p_new_status;
    END IF;
  ELSIF v_booking.status = 'payment_submitted' THEN
    IF p_new_status = 'cancelled' THEN
      IF char_length(v_clean_reason) < 3 THEN
        RAISE EXCEPTION 'REASON_REQUIRED';
      END IF;
    ELSE
      RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: % -> %', v_booking.status, p_new_status;
    END IF;
  ELSIF v_booking.status = 'confirmed' THEN
    IF p_new_status = 'completed' THEN
      IF v_payment.status <> 'verified' THEN
        RAISE EXCEPTION 'PAYMENT_NOT_VERIFIED';
      END IF;
    ELSIF p_new_status = 'cancelled' THEN
      IF char_length(v_clean_reason) < 3 THEN
        RAISE EXCEPTION 'REASON_REQUIRED';
      END IF;
    ELSE
      RAISE EXCEPTION 'INVALID_STATUS_TRANSITION: % -> %', v_booking.status, p_new_status;
    END IF;
  END IF;

  UPDATE public.bookings
  SET status = p_new_status,
      cancelled_by = CASE WHEN p_new_status = 'cancelled' THEN auth.uid() ELSE cancelled_by END,
      cancel_reason = CASE WHEN p_new_status = 'cancelled' THEN v_clean_reason ELSE cancel_reason END
  WHERE id = p_booking_id;

  PERFORM public.write_admin_log(
    'booking_status_changed',
    'booking',
    p_booking_id,
    jsonb_build_object('status', v_booking.status, 'payment_status', v_payment.status),
    jsonb_build_object('status', p_new_status, 'reason', v_clean_reason)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'booking_id', p_booking_id,
    'status', p_new_status
  );
END;
$$;

-- ------------------------------------------------------------
-- 7. Explicit Function Permissions (least privilege)
-- ------------------------------------------------------------
-- Internal / trigger helpers: revoke from PUBLIC, anon, authenticated
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.populate_booking_minutes() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prevent_profile_role_escalation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_booking_status_integrity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.audit_admin_table_change() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validate_slot_window(time, time, integer, time, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_peak_concurrent_bookings(date, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.write_admin_log(text, text, uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;

-- Scheduler / maintenance helpers: service_role (and owner postgres) ONLY
REVOKE ALL ON FUNCTION public.expire_overdue_bookings() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_overdue_bookings() TO service_role;

REVOKE ALL ON FUNCTION public.list_orphaned_payment_proofs(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_orphaned_payment_proofs(integer) TO service_role;

-- Admin check: authenticated ONLY (anon policies split above)
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- Public slot browsing (no PII)
REVOKE ALL ON FUNCTION public.get_available_slots(uuid, date, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_available_slots(uuid, date, uuid) TO anon, authenticated;

-- Authenticated customer RPCs
REVOKE ALL ON FUNCTION public.create_booking(uuid, date, time, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_booking(uuid, date, time, uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.submit_payment_proof(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_payment_proof(uuid, text) TO authenticated;

REVOKE ALL ON FUNCTION public.cancel_my_booking(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_my_booking(uuid, text) TO authenticated;

-- Admin RPCs (granted to authenticated; internally gated by public.is_admin())
REVOKE ALL ON FUNCTION public.admin_verify_payment(uuid, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_verify_payment(uuid, text, text, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_booking_status(uuid, public.booking_status, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_booking_status(uuid, public.booking_status, text) TO authenticated;

-- ------------------------------------------------------------
-- 8. Hardened Storage Policy: payment-proofs
-- ------------------------------------------------------------
DROP POLICY IF EXISTS payment_proofs_insert_own ON storage.objects;

CREATE POLICY payment_proofs_insert_own ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'payment-proofs'
    AND array_length(storage.foldername(name), 1) = 2
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND lower(storage.extension(name)) IN ('jpg', 'jpeg', 'png', 'webp')
    AND storage.filename(name) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'
    AND EXISTS (
      SELECT 1
      FROM public.bookings b
      JOIN public.payments p ON p.booking_id = b.id
      WHERE b.id::text = (storage.foldername(name))[2]
        AND b.customer_id = auth.uid()
        AND b.status = 'pending_payment'
        AND b.expires_at > now()
        AND p.status IN ('pending', 'rejected')
        AND p.proof_storage_path IS NULL
    )
  );

-- Explicit safety reminder: NO UPDATE policy is created for payment-proofs,
-- ensuring previously uploaded receipt files cannot be overwritten.

COMMIT;
