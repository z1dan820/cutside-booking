-- ============================================================
-- CUTSIDE Booking PWA — 005: Official Cut Side Seed Data
-- ============================================================

-- 1. Singleton Business Settings
INSERT INTO public.business_settings (
  id,
  business_name,
  tagline,
  instagram_handle,
  tiktok_handle,
  qris_merchant_name,
  payment_expiry_minutes,
  cancellation_cutoff_hours,
  min_booking_lead_minutes,
  max_advance_booking_days
) VALUES (
  true,
  'Cut Side',
  'We Uphold Quality, and Your Self Confidence',
  '@cutside.id',
  '@cutside.id',
  'CUT SIDE',
  30,
  3,
  30,
  30
)
ON CONFLICT (id) DO NOTHING;

-- 2. Business Hours: Senin–Sabtu 10:00–21:00, Minggu Libur
-- Catatan: max_capacity_per_slot = 1 sesuai 1 kursi / 1 barber awal (Fahrul).
-- Saat menambahkan barber/kursi ke-2 atau ke-3, naikkan max_capacity_per_slot via Admin -> Schedules.
INSERT INTO public.business_hours (day_of_week, open_time, close_time, is_closed, slot_interval_minutes, max_capacity_per_slot)
VALUES
  (0, '10:00', '21:00', true,  30, 1), -- Sunday: Closed
  (1, '10:00', '21:00', false, 30, 1), -- Monday
  (2, '10:00', '21:00', false, 30, 1), -- Tuesday
  (3, '10:00', '21:00', false, 30, 1), -- Wednesday
  (4, '10:00', '21:00', false, 30, 1), -- Thursday
  (5, '10:00', '21:00', false, 30, 1), -- Friday
  (6, '10:00', '21:00', false, 30, 1)  -- Saturday
ON CONFLICT (day_of_week) DO NOTHING;

-- 3. Official 9 Services (sesuai studioConfig.ts cutside.id)
INSERT INTO public.services (slug, name, description_en, description_id, price_idr, duration_minutes, is_active, sort_order)
VALUES
  ('haircut-blow',      'Haircut & Blow',         'Precision haircut tailored to your style and growth pattern, finished with a clean blow-dry.',                'Potongan presisi sesuai gaya dan arah tumbuh rambut, ditutup dengan blow-dry rapi.',                    35000,  45, true, 1),
  ('haircut-wash-blow', 'Haircut, Wash & Blow',   'Complete haircut session including refreshing hair wash and structured blow-dry styling.',                    'Sesi potong rambut lengkap termasuk cuci rambut menyegarkan dan styling blow-dry terstruktur.',          45000,  60, true, 2),
  ('hair-treatment',    'Hair Treatment',         'Nourishing scalp and hair care session to restore moisture, strength, and natural shine.',                    'Perawatan kulit kepala dan rambut untuk mengembalikan kelembapan, kekuatan, dan kilau alami.',          80000,  45, true, 3),
  ('bleaching',         'Bleaching',              'Controlled lightening treatment prepared evenly for bright tones or custom color bases.',                     'Proses bleaching terkontrol dan merata sebagai dasar warna cerah atau pewarnaan kustom.',               50000,  60, true, 4),
  ('hair-colour',       'Hair Colour',            'Custom hair coloring tailored to your skin tone and preferred shade with even coverage.',                     'Pewarnaan rambut kustom menyesuaikan warna kulit dan nuansa pilihan dengan hasil merata.',             150000,  90, true, 5),
  ('perm',              'Perm',                   'Long-lasting curl or wave shaping to add natural volume, texture, and effortless movement.',                'Pembentukan ikal atau gelombang tahan lama untuk menambah volume, tekstur, dan gerak alami.',          350000, 150, true, 6),
  ('down-perm',         'Down Perm',              'Targeted side and back smoothing treatment to flatten protruding hair for a cleaner silhouette.',             'Perawatan perapian bagian samping dan belakang agar rambut lebih menempel dan siluet tampak bersih.',  250000,  90, true, 7),
  ('keratin',           'Keratin',                'Smoothing protein treatment designed to reduce frizz, soften texture, and improve manageability.',            'Perawatan protein untuk mengurangi rambut mengembang, melembutkan tekstur, dan lebih mudah diatur.',   250000, 120, true, 8),
  ('beard-trimming',    'Beard Trimming',         'Neat beard length trimming with clean cheek and neckline contours.',                                          'Perapian panjang janggut dengan garis kontur pipi dan leher yang bersih.',                              10000,  20, true, 9)
ON CONFLICT (slug) DO NOTHING;

-- 4. Lead Barber (Fahrul Hamzidan Pulungan) + jadwal default Mon–Sat 10:00–21:00
DO $$
DECLARE
  v_barber_id uuid;
BEGIN
  INSERT INTO public.barbers (name, position, specialty, monogram, is_active, sort_order)
  VALUES (
    'Fahrul Hamzidan Pulungan',
    'Creative Director & Master Barber',
    'Skin Fades · Editorial Crops',
    'FP',
    true,
    1
  )
  RETURNING id INTO v_barber_id;

  INSERT INTO public.barber_schedules (barber_id, day_of_week, start_time, end_time, is_day_off)
  VALUES
    (v_barber_id, 0, '10:00', '21:00', true),  -- Sunday off
    (v_barber_id, 1, '10:00', '21:00', false),
    (v_barber_id, 2, '10:00', '21:00', false),
    (v_barber_id, 3, '10:00', '21:00', false),
    (v_barber_id, 4, '10:00', '21:00', false),
    (v_barber_id, 5, '10:00', '21:00', false),
    (v_barber_id, 6, '10:00', '21:00', false);
END $$;
