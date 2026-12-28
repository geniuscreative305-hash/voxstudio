# Panduan Setup Supabase & Environment — VoxStudio

Ikuti langkah-langkah berikut secara berurutan agar autentikasi, database, enkripsi BYOK, dan penyimpanan audio privat berjalan 100% lancar.

---

## 1. Buat Proyek di Supabase
1. Masuk ke [Supabase Dashboard](https://supabase.com/dashboard) dan klik **New Project**.
2. Pilih region terdekat (misalnya **Singapore / ap-southeast-1**) dan catat password database Anda.
3. Setelah proyek aktif, buka **Project Settings -> API** dan salin:
   - **Project URL** -> `NEXT_PUBLIC_SUPABASE_URL`
   - **anon / public key** -> `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role key** -> `SUPABASE_SERVICE_ROLE_KEY` *(Rahasia — jangan pernah taruh di `NEXT_PUBLIC_*`)*

---

## 2. Jalankan Skrip Migrasi Database & Storage (Safe Migration)
1. Di Supabase Dashboard, buka menu **SQL Editor -> New query**.
2. Salin seluruh isi berkas `supabase/migrations/001_voxstudio_init.sql` lalu tempel ke SQL Editor.
3. Klik **Run** (Ctrl/Cmd + Enter).
4. Skrip ini **100% idempoten & non-destruktif**:
   - Membuat 7 tabel utama (`user_provider_keys`, `favorite_voices`, `series`, `series_characters`, `pronunciation_glossary`, `projects`, `project_segments`) beserta seluruh index dan trigger `updated_at`.
   - Mengaktifkan Row Level Security (RLS) ketat `auth.uid() = user_id` pada semua tabel.
   - Otomatis membuat Private Bucket bernama **`audio-files`** (limit 50 MB, MIME `audio/mpeg`) beserta 4 RLS Storage Policies terbatas pada prefix `{user_id}/*`.

### Verifikasi Bucket Storage
1. Buka **Storage -> Buckets** dan pastikan bucket `audio-files` muncul dengan status **Private** (bukan Public).
2. Buka **Storage -> Policies** pada `audio-files` dan pastikan 4 policy (`audio_files_select_own`, `audio_files_insert_own`, `audio_files_update_own`, `audio_files_delete_own`) sudah aktif.

---

## 3. Aktifkan Autentikasi Email/Password & Google OAuth
### A. URL Redirect (Wajib untuk Localhost & Production)
1. Buka **Authentication -> URL Configuration**.
2. Isi **Site URL**:
   - Pengembangan lokal: `http://localhost:3000`
   - Produksi Vercel: `https://domain-anda.vercel.app`
3. Tambahkan ke **Redirect URLs**:
   - `http://localhost:3000/auth/callback`
   - `https://domain-anda.vercel.app/auth/callback`

### B. Aktifkan Provider Google OAuth
1. Buka [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
2. Buat **OAuth 2.0 Client ID** (tipe *Web application*).
3. Pada **Authorized redirect URIs**, masukkan Callback URL dari Supabase:
   ```text
   https://<PROJECT_REF>.supabase.co/auth/v1/callback
   ```
4. Salin **Client ID** dan **Client Secret** dari Google Cloud.
5. Kembali ke Supabase Dashboard -> **Authentication -> Providers -> Google**.
6. Aktifkan toggle **Enable Sign in with Google**, tempel **Client ID** dan **Client Secret**, lalu klik **Save**.

---

## 4. Konfigurasi `.env.local`
1. Salin `.env.example` menjadi `.env.local` di root proyek:
   ```bash
   cp .env.example .env.local
   ```
2. Buat `ENCRYPTION_SECRET` (64 karakter hex acak untuk AES-256-GCM) lewat terminal:
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
3. Buat `CRON_SECRET` acak untuk proteksi endpoint auto-clean cache harian:
   ```bash
   node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
   ```
4. Lengkapi `.env.local`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://xxxxx.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...
   SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOi...
   ENCRYPTION_SECRET=<64-char-hex-dari-langkah-2>
   CRON_SECRET=<secret-acak-dari-langkah-3>
   ALLOWED_EMAILS=emailanda@gmail.com
   ```
   > **Catatan Mode Pribadi (`ALLOWED_EMAILS`):** Isi daftar email dipisah koma (contoh: `saya@gmail.com,tim@gmail.com`) agar hanya email terdaftar yang dapat masuk ke VoxStudio. Kosongkan jika ingin membuka akses ke semua akun terdaftar.

---

## 5. Deploy ke Vercel & Auto-Clean Cache Harian
1. Push repositori ke GitHub (pastikan `.env.local` tidak ikut ter-commit; sudah masuk `.gitignore`).
2. Import repositori di Vercel dan masukkan seluruh variabel dari `.env.local` ke **Project Settings -> Environment Variables**.
3. File `vercel.json` sudah menyiapkan cron harian (`0 3 * * *`) ke `/api/cron/cleanup-segments`. Vercel otomatis mengirim header `Authorization: Bearer <CRON_SECRET>` saat menjalankan cron untuk membersihkan cache segmen yang kedaluwarsa (>7 hari) tanpa menyentuh file MP3 final maupun proyek yang di-pin.
4. Di dalam aplikasi, Anda juga dapat menekan tombol **"Bersihkan Cache Segmen"** kapan saja di halaman **Pengaturan API Key**.
