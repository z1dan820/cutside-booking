-- ============================================================
-- CUTSIDE Booking PWA — 002: Auth Sync, Role Guard & RLS
-- ============================================================

-- 1. Admin check helper (SECURITY DEFINER + locked search_path, authenticated only)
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

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- 2. Auto-create profile row on signup — ALWAYS force role = 'customer'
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

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Prevent non-admin users from escalating their own role via UPDATE
CREATE OR REPLACE FUNCTION public.prevent_profile_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  -- Allow SQL Editor / migration runner / service_role promotions
  IF current_user IN ('postgres', 'supabase_admin', 'service_role') THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: role cannot be changed by non-admin users';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_profile_role_escalation() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_prevent_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_role_escalation();

-- 3b. Defense-in-depth trigger: booking status & verified payment invariants
CREATE OR REPLACE FUNCTION public.enforce_booking_status_integrity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status IN ('completed', 'cancelled', 'expired') THEN
      RAISE EXCEPTION 'TERMINAL_BOOKING_STATUS: %', OLD.status;
    END IF;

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

REVOKE ALL ON FUNCTION public.enforce_booking_status_integrity() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_enforce_booking_status_integrity
  BEFORE UPDATE OF status ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_booking_status_integrity();

-- 4. Enable RLS on EVERY table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barber_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schedule_blackouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_activity_logs ENABLE ROW LEVEL SECURITY;

-- 5. Policies: profiles
CREATE POLICY profiles_select_own_or_admin ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_admin());

CREATE POLICY profiles_update_own_non_role ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (
      id = auth.uid()
      AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
    )
  );

-- 6. Policies: services (anon split so anon never invokes is_admin())
CREATE POLICY services_anon_read_active ON public.services
  FOR SELECT TO anon
  USING (is_active = true);

CREATE POLICY services_auth_read_active_or_admin ON public.services
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin());

CREATE POLICY services_admin_all ON public.services
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 7. Policies: barbers (anon split so anon never invokes is_admin())
CREATE POLICY barbers_anon_read_active ON public.barbers
  FOR SELECT TO anon
  USING (is_active = true);

CREATE POLICY barbers_auth_read_active_or_admin ON public.barbers
  FOR SELECT TO authenticated
  USING (is_active = true OR public.is_admin());

CREATE POLICY barbers_admin_all ON public.barbers
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 8. Policies: business_hours (public read, admin write)
CREATE POLICY business_hours_public_read ON public.business_hours
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY business_hours_admin_all ON public.business_hours
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 9. Policies: barber_schedules (public read, admin write)
CREATE POLICY barber_schedules_public_read ON public.barber_schedules
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY barber_schedules_admin_all ON public.barber_schedules
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 10. Policies: schedule_blackouts (public read, admin write)
CREATE POLICY schedule_blackouts_public_read ON public.schedule_blackouts
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY schedule_blackouts_admin_all ON public.schedule_blackouts
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 11. Policies: business_settings (public read, admin write)
CREATE POLICY business_settings_public_read ON public.business_settings
  FOR SELECT TO anon, authenticated
  USING (true);

CREATE POLICY business_settings_admin_update ON public.business_settings
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 12. Policies: bookings
-- Customers can ONLY read their own bookings. All writes go through SECURITY DEFINER RPCs.
CREATE POLICY bookings_select_own_or_admin ON public.bookings
  FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.is_admin());

-- 13. Policies: payments
-- Customers can ONLY read payments linked to their own bookings. All writes go through RPCs.
CREATE POLICY payments_select_own_or_admin ON public.payments
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = payments.booking_id
        AND b.customer_id = auth.uid()
    )
  );

-- 14. Policies: admin_activity_logs (admin read-only; written only by SECURITY DEFINER RPCs/triggers)
CREATE POLICY admin_logs_select_admin_only ON public.admin_activity_logs
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- Revoke direct DML on bookings, payments, and admin_activity_logs from browser roles
REVOKE INSERT, UPDATE, DELETE ON public.bookings FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.payments FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.admin_activity_logs FROM anon, authenticated;
