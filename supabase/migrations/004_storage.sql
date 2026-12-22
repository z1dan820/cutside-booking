-- ============================================================
-- CUTSIDE Booking PWA — 004: Storage Buckets & Policies
-- • payment-proofs: PRIVATE, max 5 MB, JPEG/PNG/WebP only
-- • brand-assets: PUBLIC read, admin write, raster only
-- ============================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'payment-proofs',
    'payment-proofs',
    false,
    5242880, -- 5 MB
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'brand-assets',
    'brand-assets',
    true,
    5242880, -- 5 MB
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  )
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- payment-proofs: customer uploads strictly into {uid}/{booking_id}/{uuid}.{ext}
-- only while booking is pending_payment, unexpired, and payment expects a proof.
-- Intentionally NO UPDATE policy so previously uploaded proofs cannot be overwritten.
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

-- payment-proofs: customer reads own files; admin reads all via signed URLs
CREATE POLICY payment_proofs_select_own_or_admin ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'payment-proofs'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_admin()
    )
  );

-- payment-proofs: admin-only delete (customers cannot tamper with submitted proof history)
CREATE POLICY payment_proofs_delete_admin ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'payment-proofs'
    AND public.is_admin()
  );

-- brand-assets: public read, admin-only write/update/delete (logo & QRIS image)
CREATE POLICY brand_assets_public_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'brand-assets');

CREATE POLICY brand_assets_admin_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'brand-assets' AND public.is_admin());

CREATE POLICY brand_assets_admin_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'brand-assets' AND public.is_admin())
  WITH CHECK (bucket_id = 'brand-assets' AND public.is_admin());

CREATE POLICY brand_assets_admin_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'brand-assets' AND public.is_admin());
