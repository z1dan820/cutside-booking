BEGIN;

-- Setup helper vars via temp table
CREATE TEMP TABLE _test_ctx (
  cust_a uuid,
  cust_b uuid,
  admin_u uuid,
  svc_id uuid,
  barber_id uuid,
  test_date date
);

INSERT INTO _test_ctx
SELECT
  '<CUSTOMER_A_UUID>'::uuid,
  '<CUSTOMER_B_UUID>'::uuid,
  '<ADMIN_UUID>'::uuid,
  (SELECT id FROM public.services WHERE slug = 'haircut-blow' LIMIT 1),
  (SELECT id FROM public.barbers WHERE is_active = true ORDER BY sort_order LIMIT 1),
  -- Pilih Senin berikutnya (pasti buka)
  (current_date + ((8 - EXTRACT(DOW FROM current_date)::int) % 7) + 7)::date;

-- TEST 1: Customer A tidak dapat menaikkan role dirinya sendiri
DO $$
DECLARE v_a uuid := (SELECT cust_a FROM _test_ctx);
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    UPDATE public.profiles SET role = 'admin' WHERE id = v_a;
    RAISE EXCEPTION 'FAIL: Customer A berhasil mengubah role menjadi admin!';
  EXCEPTION WHEN others THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS T1: Eskalasi role ditolak (%).', SQLERRM;
  END;
  RESET ROLE;
END $$;

-- TEST 2: Customer tidak bisa memanggil helper internal write_admin_log / expire_overdue_bookings
DO $$
DECLARE v_a uuid := (SELECT cust_a FROM _test_ctx);
BEGIN
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.write_admin_log('fake', 'booking', NULL, NULL, NULL);
    RAISE EXCEPTION 'FAIL: Customer berhasil memanggil write_admin_log!';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS T2a: write_admin_log diblokir.';
  END;
  BEGIN
    PERFORM public.expire_overdue_bookings();
    RAISE EXCEPTION 'FAIL: Customer berhasil memanggil expire_overdue_bookings!';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS T2b: expire_overdue_bookings diblokir.';
  END;
  RESET ROLE;
END $$;

-- TEST 3: Customer A membuat booking, Customer B tidak bisa membaca atau membatalkannya
DO $$
DECLARE
  v_ctx _test_ctx%ROWTYPE;
  v_res jsonb;
  v_bk_id uuid;
  v_cnt integer;
BEGIN
  SELECT * INTO v_ctx FROM _test_ctx;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ctx.cust_a, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_res := public.create_booking(v_ctx.svc_id, v_ctx.test_date, '10:00'::time, v_ctx.barber_id, 'Test A');
  v_bk_id := (v_res ->> 'booking_id')::uuid;
  RESET ROLE;

  -- Switch to Customer B
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ctx.cust_b, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  SELECT COUNT(*) INTO v_cnt FROM public.bookings WHERE id = v_bk_id;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: Customer B bisa melihat booking Customer A!'; END IF;
  RAISE NOTICE 'PASS T3a: Customer B tidak bisa melihat booking Customer A.';

  BEGIN
    PERFORM public.admin_verify_payment(v_bk_id, 'approve', '', false);
    RAISE EXCEPTION 'FAIL: Customer B berhasil memverifikasi pembayaran!';
  EXCEPTION WHEN others THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS T3b: Customer B ditolak saat verify payment (%).', SQLERRM;
  END;

  -- TEST 4: Overlap booking pada barber yang sama ditolak
  BEGIN
    PERFORM public.create_booking(v_ctx.svc_id, v_ctx.test_date, '10:30'::time, v_ctx.barber_id, 'Overlap Test');
    RAISE EXCEPTION 'FAIL: Overlap booking seharusnya ditolak!';
  EXCEPTION WHEN others THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS T4: Overlap booking ditolak (%).', SQLERRM;
  END;
  RESET ROLE;

  -- TEST 5: Admin tidak bisa mengonfirmasi booking belum bayar lewat admin_update_booking_status
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ctx.admin_u, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  BEGIN
    PERFORM public.admin_update_booking_status(v_bk_id, 'confirmed', 'Bypass test');
    RAISE EXCEPTION 'FAIL: Admin bisa melompat ke confirmed tanpa verifikasi!';
  EXCEPTION WHEN others THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS T5: Konfirmasi bypass ditolak (%).', SQLERRM;
  END;

  -- TEST 6: Admin tidak bisa menyetujui booking yang belum submitted / sudah expired
  RESET ROLE;
  UPDATE public.bookings SET expires_at = now() - interval '1 minute' WHERE id = v_bk_id;

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_ctx.admin_u, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;
  v_res := public.admin_verify_payment(v_bk_id, 'approve', '', false);
  IF (v_res ->> 'ok')::boolean IS NOT FALSE OR (v_res ->> 'error_code') <> 'BOOKING_EXPIRED' THEN
    RAISE EXCEPTION 'FAIL: Booking expired seharusnya tidak bisa disetujui! %', v_res;
  END IF;
  RAISE NOTICE 'PASS T6: Booking expired ditolak & status di-commit expired.';

  -- TEST 7: Terminal status (expired) tidak bisa dibuka kembali oleh admin
  BEGIN
    PERFORM public.admin_update_booking_status(v_bk_id, 'cancelled', 'Reopen expired');
    RAISE EXCEPTION 'FAIL: Booking expired berhasil diubah statusnya!';
  EXCEPTION WHEN others THEN
    IF SQLERRM LIKE 'FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS T7: Transisi dari status terminal ditolak (%).', SQLERRM;
  END;
  RESET ROLE;
END $$;

-- TEST 8: Interval relatif ke open_time (bukan tengah malam)
DO $$
DECLARE v_ok boolean;
BEGIN
  SELECT vw.is_valid INTO v_ok FROM public.validate_slot_window('10:15', '20:00', 30, '10:45', 45) vw;
  IF NOT v_ok THEN RAISE EXCEPTION 'FAIL: 10:45 seharusnya valid saat buka 10:15 interval 30!'; END IF;
  SELECT vw.is_valid INTO v_ok FROM public.validate_slot_window('10:15', '20:00', 30, '10:30', 45) vw;
  IF v_ok THEN RAISE EXCEPTION 'FAIL: 10:30 seharusnya ditolak saat buka 10:15 interval 30!'; END IF;
  RAISE NOTICE 'PASS T8: Validasi interval relatif terhadap open_time berhasil.';
END $$;

ROLLBACK;
