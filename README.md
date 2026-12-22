# CUTSIDE Booking PWA (`cutside-booking`)

Aplikasi **Progressive Web App (PWA)** mandiri untuk sistem reservasi pelanggan & dashboard admin **Cut Side**. Terpisah dari website company profile **`https://cutside.vercel.app`**, menggunakan **React 19 + Vite + Tailwind CSS v4 + Supabase** dan siap di-deploy gratis ke **`*.vercel.app`** tanpa perlu membeli custom domain terlebih dahulu.

## Fitur Utama

- **Customer Booking Flow (6 Langkah)**: pilih layanan → pilih barber (atau barber mana saja) → pilih tanggal (Minggu & libur otomatis tertutup) → pilih slot server-side sesuai kapasitas kursi → isi catatan & konfirmasi → unggah bukti transfer **QRIS manual** (status menjadi *Menunggu verifikasi studio*, tidak pernah auto-confirm).
- **Auth & Akun Pelanggan**: register, login, logout, lupa password, reset password, edit profil, riwayat booking, pembaruan status **Realtime**, dan pembatalan sesuai batas waktu studio.
- **Admin Dashboard (`/admin`)**: dilindungi pengecekan role server-side (`getUser()` + RLS/RPC), verifikasi bukti QRIS via Signed URL privat, reject dengan alasan (+ opsi buka ulang untuk unggah ulang bukti), ubah status sesuai state machine ketat, CRUD layanan, barber & shift mingguan, jam operasional + kapasitas kursi + blackout/libur, upload QRIS & pengaturan studio, serta audit log append-only.
- **Bilingual EN / ID**: seluruh antarmuka dan pesan error RPC tersedia dalam Bahasa Inggris dan Bahasa Indonesia.
- **PWA Ready**: installable di Android/Desktop/iOS Safari, indikator offline, tombol install in-app, serta cache Workbox yang aman (**`NetworkOnly`** untuk `/admin` dan seluruh endpoint `*.supabase.co`).

---

## Ringkasan Keamanan

1. **Integritas Status & Pembayaran di Server**: booking tidak dapat menjadi `confirmed` tanpa verifikasi pembayaran admin lewat `admin_verify_payment()`, nominal selalu dihitung dari database, dan bukti QRIS disimpan di bucket privat tanpa izin timpa (`UPDATE`) atau hapus pelanggan.
2. **Anti Double-Booking & Kapasitas Kursi Atomik**: constraint GiST PostgreSQL mencegah jadwal overlap per barber, dan `pg_advisory_xact_lock` menjaga `max_capacity_per_slot` saat banyak permintaan masuk bersamaan.
3. **Hak Akses Least-Privilege**: fungsi internal (`write_admin_log`, `expire_overdue_bookings`, `list_orphaned_payment_proofs`, trigger) ditutup dari `PUBLIC`/`anon`/`authenticated`; `service_role` **tidak pernah** dipakai di frontend.

---

## Quickstart (Siap Push & Deploy)

### 1. Setup Supabase Baru
1. Buat project baru di [Supabase Dashboard](https://supabase.com/dashboard) (region disarankan: **Southeast Asia — Singapore**).
2. Buka **SQL Editor → New Query**, jalankan file berikut **secara berurutan**:
   - `supabase/migrations/001_schema.sql`
   - `supabase/migrations/002_rls_and_auth.sql`
   - `supabase/migrations/003_rpcs_and_audit.sql`
   - `supabase/migrations/004_storage.sql`
   - `supabase/migrations/005_seed_cutside.sql`
   *(Gunakan `006_security_hardening.sql` hanya jika database sebelumnya sudah menjalankan migrasi v1.)*
3. Aktifkan **Realtime** pada tabel `bookings` dan `payments` di **Database → Publications**.
4. *(Opsional)* Deploy Edge Function `supabase/functions/cleanup-orphan-proofs/index.ts` untuk pembersihan file bukti yatim terjadwal.

### 2. Push ke GitHub Repository Baru
Buat repository GitHub baru (misal: `cutside-booking`), lalu jalankan dari dalam folder ini:

```bash
git init
git add .
git commit -m "Initial Cut Side Booking PWA"
git branch -M main
git remote add origin https://github.com/USERNAME/cutside-booking.git
git push -u origin main
```

### 3. Deploy Gratis di Vercel (`*.vercel.app`)
1. Buka [Vercel Dashboard](https://vercel.com/dashboard) → **Add New → Project** → pilih repo `cutside-booking`.
2. Framework Preset: **Vite** | Build Command: `npm run build` | Output Directory: `dist`.
3. Tambahkan Environment Variables (salin nilai dari **Supabase → Project Settings → API**):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_MAIN_WEBSITE_URL` = `https://cutside.vercel.app`
4. Klik **Deploy** dan catat URL gratis otomatis (contoh: `https://cutside-booking.vercel.app`).

### 4. Konfigurasi Auth & Promosi Admin Pertama
1. Di **Supabase → Authentication → URL Configuration**:
   - **Site URL**: `https://[URL-VERCEL-ANDA].vercel.app`
   - **Redirect URLs**:
     - `https://[URL-VERCEL-ANDA].vercel.app/dashboard`
     - `https://[URL-VERCEL-ANDA].vercel.app/reset-password`
     - `http://localhost:5173/dashboard`
     - `http://localhost:5173/reset-password`
2. Daftar akun admin melalui halaman `/auth` di aplikasi PWA.
3. Promosikan akun tersebut menjadi `admin` lewat **Supabase SQL Editor**:
   ```sql
   UPDATE public.profiles p
   SET role = 'admin'
   FROM auth.users u
   WHERE p.id = u.id
     AND lower(u.email) = lower('EMAIL_ADMIN_ANDA@example.com');
   ```
4. Login sebagai admin, buka **Admin → Settings** untuk mengunggah gambar QRIS resmi, alamat, dan nomor WhatsApp studio.

### 5. Uji Keamanan
- Jalankan `supabase/tests/privilege_audit.sql` di SQL Editor.
- Jalankan `supabase/tests/security_tests.sql` di database staging/test (aman, diakhiri `ROLLBACK`) setelah mengganti placeholder UUID user uji.

### 6. Migrasi ke Custom Domain Nanti *(Opsional, Tanpa Rebuild)*
Saat domain `cutside.id` sudah dibeli, cukup hubungkan `booking.cutside.id` di pengaturan **Domains** Vercel dan perbarui **Site URL / Redirect URLs** di Supabase. Kode PWA menggunakan `window.location.origin` dan path manifest relatif sehingga tidak memerlukan rebuild ataupun perubahan database.
