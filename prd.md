# PRODUCT REQUIREMENTS DOCUMENT (PRD) — VOXSTUDIO
**AI Voice Studio Multi-Mode & Multi-Karakter (Next.js + Supabase)**
*Disusun oleh ZettBOT by Zettbos (v4.1) berdasarkan PRD FINAL v3 + Validasi Teknis*

---

# ZONA ATAS: SPESIFIKASI KEBUTUHAN PRODUK (BLUEPRINT AWAL)

## 1. Nama Projek & Problem Statement
- **Nama Aplikasi:** VoxStudio
- **Masalah yang Diselesaikan:** Kreator konten voiceover, storytelling seri, dan dialog multi-karakter sering kerepotan saat harus memecah naskah secara manual per tokoh, memilih ulang suara dan pengaturan di tiap episode, membetulkan pelafalan kata lokal/istilah teknis berulang kali, menggabungkan puluhan potongan MP3 secara manual di software editing, serta mencatat timestamp pembicara dari nol untuk video/animasi.
- **Solusi:** Aplikasi web AI Text-to-Speech (TTS) berbasis Next.js dan Supabase dengan model **BYOK (Bring Your Own Key)** dan arsitektur **Multi-Provider** (ElevenLabs implementasi penuh di MVP; struktur modular siap pakai untuk OpenAI TTS dan Google Gemini TTS). Pengguna cukup menempel satu naskah utuh (Tunggal, Narasi + Dialog, atau Dialog Multi-Karakter), sistem mendeteksi tokoh secara otomatis, menerapkan casting suara & kamus pelafalan yang konsisten antarepisode, merender 1 file MP3 utuh (44.1kHz, 128kbps) tanpa FFmpeg, sekaligus menyediakan ekspor timestamp `.SRT` & `.TXT` siap pakai.

## 2. Peran Pengguna
- **Kreator / Pemilik Studio (Authenticated User):**
  - Login menggunakan Email/Password atau Google OAuth (Supabase Auth).
  - Opsional dibatasi oleh `ALLOWED_EMAILS` (Mode Pribadi / Whitelist) agar pemakaian tahap awal tetap privat dan patuh pada ketentuan ElevenLabs terkait pembatasan generator TTS publik.
  - Memiliki isolasi data penuh via PostgreSQL Row Level Security (`auth.uid() = user_id`) dan private Storage folder (`{user_id}/*`).

## 3. Arsitektur & Lingkungan Kerja
- **Frontend & Backend:** Next.js (App Router) + TypeScript, Node.js Runtime (`maxDuration = 300` pada route render SSE untuk kompatibilitas Vercel Fluid Compute).
- **UI & Styling:** Tailwind CSS + Lucide React Icons (Clean Light Mode, 100% Responsif Desktop & Mobile, estetika manusiawi Anti-AI).
- **Database, Auth & Storage:** Supabase (PostgreSQL + RLS, Supabase Auth Email/Password & Google OAuth `/auth/callback`, Supabase Storage Private Bucket `audio-files` + Signed URL).
- **Keamanan & Enkripsi:** Node.js native `crypto` (AES-256-GCM + `ENCRYPTION_SECRET` 64-char hex), Zod validation pada seluruh payload API Route.
- **Pemrosesan Audio:** Native Node.js MP3 Buffer Stitching (`lib/audio/mp3-stitcher.ts`, 44.1kHz, 128kbps, nol dependensi FFmpeg — 100% serverless Vercel).
- **Struktur Modul Utama:**
  - `src/lib/crypto/api-key.ts` — enkripsi/dekripsi AES-256-GCM & masking (`sk_••••••••9f2a`)
  - `src/lib/supabase/{client,server,admin,middleware}.ts` — SSR auth & whitelist guard
  - `src/lib/tts/types.ts` — kontrak adapter seragam Multi-Provider
  - `src/lib/tts/catalog.ts` — katalog resmi model, batas input, estimasi tarif USD
  - `src/lib/tts/providers/{elevenlabs,openai,gemini}.ts` — adapter provider
  - `src/lib/script/{parser,glossary,normalizer}.ts` — parser 3 mode, kamus pelafalan non-destruktif, helper teks Indonesia
  - `src/lib/audio/{mp3-stitcher,timestamp-exporter}.ts` — pembersihan header ID3/Xing, frame hening presisi, kalkulasi durasi frame MPEG, ekspor `.SRT` & `.TXT`
  - `src/app/api/**` — Route Handlers tervalidasi Zod (keys, voices, favorites, series, glossary, projects, tts/generate SSE, tts/preview-segment, cron/cleanup-segments)

## 4. Alur Kerja Aplikasi (User Flow)
1. **Autentikasi & Whitelist Guard:** Pengguna masuk lewat `/login` atau `/register` (Email/Password atau Google OAuth). Middleware memeriksa sesi Supabase Auth dan mencocokkan email terhadap `ALLOWED_EMAILS` (jika variabel diisi).
2. **Pengaturan API Key BYOK (`/settings`):** Pengguna memasukkan API Key ElevenLabs -> dienkripsi di server via AES-256-GCM -> tombol "Test Connection" mengecek `GET /v1/user/subscription` untuk menampilkan sisa kuota/karakter dan badge lisensi (Free vs Paid) di kiri bawah sidebar.
3. **Menyiapkan Seri & Kamus (Opsional, `/series` & `/glossary`):** Pengguna membuat Seri (mis. *"Seri Cantilan"*), menyimpan casting tokoh tetap + suara + model + slider, serta menambahkan aturan Kamus Pelafalan khusus seri atau global.
4. **Produksi Audio di Studio TTS (`/studio`):**
   - Pilih Seri aktif (opsional), ubah judul proyek secara inline, pilih mode: **Tunggal**, **Narasi**, atau **Custom**.
   - Tempel naskah utuh (atau klik *quick-start chip*). Naskah otomatis tersimpan sebagai **Auto-Save Draft** di browser agar tidak hilang saat refresh.
   - Beralih antara **Mode Paste Mentah** dan **Mode Kartu Segmen** (atur jeda per baris, edit baris, atau klik **Preview 1 Baris** untuk cek intonasi tokoh sebelum render penuh).
   - Cek panel kanan (**Settings**): pilih Provider, Model, Metode Render (Natural Dialogue vs Per-Baris + Smart Cache), tetapkan suara tokoh baru (status badge *"Pilih suara"* atau tombol *"Auto-Pilihkan Suara"*), dan klik *"Simpan ke Seri"* jika ingin permanen.
   - Cek toolbar bawah: jumlah karakter total, karakter baru vs hemat cache, estimasi biaya USD, toggle **Kamus Pelafalan Aktif**, dan tombol **Pratinjau Teks Terolah**.
   - Klik **Buat Audio** -> progres render tampil real-time via SSE (menampilkan status *Cache Hit* / *Generating* per adegan/baris).
5. **Putar, Pin & Ekspor (Sticky Audio Player & `/history`):**
   - Putar hasil 1 file MP3 utuh (mundur/maju 10 detik, seek bar interaktif).
   - Klik **Pin / Kunci Versi** agar tidak terhapus tidak sengaja.
   - Salin atau unduh **Export Timestamp** (`.TXT` Timeline Pembicara / `.SRT` SubRip Subtitle dengan opsi sertakan nama tokoh) dan **Download MP3**.

## 5. Desain Basis Data (Supabase PostgreSQL + Safe Migration)
Seluruh migrasi ditulis idempoten & non-destruktif (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`; nol `DROP`/`TRUNCATE`) di `supabase/migrations/001_voxstudio_init.sql`. RLS aktif di semua tabel (`auth.uid() = user_id`).

| Tabel | Kolom Utama | Constraint & Index |
| :--- | :--- | :--- |
| `user_provider_keys` | `id`, `user_id`, `provider`, `encrypted_key`, `iv`, `auth_tag`, `key_hint`, `plan_tier`, `is_valid`, `last_checked_at`, `created_at`, `updated_at` | `UNIQUE (user_id, provider)` |
| `favorite_voices` | `id`, `user_id`, `provider`, `voice_id`, `voice_name`, `preview_url`, `labels_json`, `created_at` | `UNIQUE (user_id, provider, voice_id)` |
| `series` | `id`, `user_id`, `name`, `description`, `default_provider`, `default_model_id`, `created_at`, `updated_at` | `INDEX (user_id, created_at DESC)` |
| `series_characters` | `id`, `series_id`, `user_id`, `character_name`, `is_narrator`, `color_hex`, `provider`, `voice_id`, `voice_name`, `model_id`, `voice_settings` (jsonb), `created_at`, `updated_at` | `UNIQUE (series_id, lower(character_name))` |
| `pronunciation_glossary` | `id`, `user_id`, `series_id` (nullable = global), `source_term`, `replacement_text`, `is_case_sensitive`, `is_active`, `notes`, `created_at`, `updated_at` | `INDEX (user_id, series_id, is_active)` |
| `projects` | `id`, `user_id`, `series_id` (set null), `title`, `mode` (`single`/`narration`/`custom_dialog`), `render_method` (`dialogue_api`/`per_segment_cache`), `provider`, `model_id`, `raw_script`, `use_glossary`, `default_pause_ms`, `final_audio_path`, `total_chars`, `billed_chars`, `estimated_cost_usd`, `duration_sec`, `is_pinned`, `status`, `error_message`, `created_at`, `updated_at` | `INDEX (user_id, created_at DESC)`, `INDEX (user_id, is_pinned)` |
| `project_segments` | `id`, `project_id`, `user_id`, `order_index`, `chunk_group`, `speaker_name`, `text_content`, `processed_text`, `voice_id`, `voice_name`, `voice_settings` (jsonb), `pause_after_ms`, `content_hash`, `segment_audio_path`, `start_time_sec`, `end_time_sec`, `duration_sec`, `cache_expires_at`, `status`, `created_at` | `INDEX (user_id, content_hash)`, `INDEX (cache_expires_at)`, `INDEX (project_id, order_index)` |

- **Supabase Storage (`audio-files`, Private Bucket):**
  - RLS policy terbatas pada prefix `{user_id}/*`.
  - `{user_id}/segments/{content_hash}.mp3` — cache segmen sementara (kedaluwarsa 7 hari).
  - `{user_id}/finals/{project_id}.mp3` — file MP3 final permanen.
  - Endpoint `/api/cron/cleanup-segments` (dilindungi `CRON_SECRET`) + tombol manual *"Bersihkan Cache Segmen"* di Pengaturan untuk menghapus file segmen kedaluwarsa tanpa menyentuh file final atau proyek ter-pin.

## 6. Aturan Validasi & Logika Khusus
1. **Zero Plain-Text Exposure BYOK:** API Key tidak pernah disimpan plain-text dan tidak pernah dikirim balik ke browser (hanya mask `sk_••••••••9f2a`). Tidak ada rahasia di `NEXT_PUBLIC_*`.
2. **Kepatuhan Suara & Lisensi:** Hanya suara dari katalog resmi provider (tanpa upload voice cloning). Badge sidebar otomatis:
   - Free tier -> `"Nonkomersial - Cantumkan elevenlabs.io atau 11.ai saat publikasi"`
   - Paid tier -> `"Commercial License Aktif"` (catatan hindari fitur beta untuk produksi komersial)
3. **Katalog Model ElevenLabs & Guardrail UI:**
   - `eleven_v4` (Eleven v4) — default kualitas puncak; ID & Sunda; Text to Dialogue & audio tags; batas 100.000 char; estimasi \$0.08 / 1.000 char.
   - `eleven_v4_turbo` (Eleven v4 Turbo) — default hemat/draf cepat; ID & Sunda; Text to Dialogue & audio tags; batas 100.000 char; estimasi \$0.04 / 1.000 char.
   - `eleven_v3` (Eleven v3) — audio tags (`[laughs]`, `[whispers]`, `[sighs]`, `[curious]`); batas 5.000 char; estimasi \$0.08 / 1.000 char; **slider Speed WAJIB nonaktif otomatis**.
   - `eleven_multilingual_v2` (Eleven Multilingual v2) — stabil untuk narasi ID; batas 10.000 char; estimasi \$0.08 / 1.000 char; **peringatan halus otomatis jika naskah mengandung audio tags `[...]`**.
   - `eleven_flash_v2_5` (Eleven Flash v2.5) — cepat & ekonomis ID; batas 40.000 char; estimasi \$0.04 / 1.000 char.
4. **Parser 3 Mode & Edge-Case:**
   - **Tunggal (`single`):** 1 segmen utuh, 1 pengisi suara.
   - **Narasi (`narration`):** Baris tanpa label `Nama:` otomatis dibaca **Narator**; baris berlabel `Nama: dialog` dibaca suara tokoh terkait.
   - **Custom (`custom_dialog`):** Hanya titik dua pertama di awal baris dengan pola label tokoh valid (bukan jam seperti `10:30` atau URL `http://`) yang memisahkan tokoh. Deduplikasi tokoh case-insensitive.
   - **Baris Lanjutan Tanpa Label di Mode Custom (Keputusan User):** Default **otomatis digabung ke pembicara sebelumnya dengan penanda info tipis**, disertai toggle di editor untuk beralih ke **mode peringatan merah** (wajib diberi label sebelum render).
   - **Rapikan Format:** Membersihkan tanda kutip pembungkus, spasi ganda, baris kosong berlebih, dan menormalisasi `[Nama]:` -> `Nama:`.
5. **Kamus Pelafalan Non-Destruktif:**
   - Prioritas: aturan Seri aktif -> aturan Global aktif (hanya yang `is_active = true`).
   - Pencocokan kata utuh (*word-boundary*) dengan opsi `is_case_sensitive`.
   - Diterapkan sebelum kalkulasi `content_hash` dan sebelum kirim ke API TTS; `raw_script` & ekspor `.SRT`/`.TXT` tetap memakai ejaan asli yang rapi.
6. **Dual Render Engine & Smart Caching:**
   - **Metode A (`dialogue_api` — Default v4/v3):** Menggunakan `POST /v1/text-to-dialogue/with-timestamps` (fallback ke `/v1/text-to-dialogue`). Auto-chunking aman pada batas baris dialog: **maks 2.000 karakter** dan **maks 10 voice_id unik** per adegan, lalu digabung menjadi 1 MP3 final.
   - **Metode B (`per_segment_cache`):** Per baris/paragraf via Text to Speech API dengan `content_hash = SHA-256(processed_text + provider + model_id + voice_id + sorted_voice_settings)`. Cache Hit memakai buffer dari Supabase Storage tanpa memotong kredit API.
   - **Preview 1 Baris (Tambahan Terpilih):** Di Mode Kartu Segmen, pengguna bisa klik ikon Play/Test pada 1 baris untuk menguji intonasi suara tokoh dan otomatis menyimpannya ke cache segmen (`content_hash`), sehingga saat render penuh baris tersebut langsung *Cache Hit*.
7. **Native MP3 Stitching & Timestamp:**
   - Kunci format `mp3_44100_128`. Hapus header ID3v2 awal, tag ID3v1 akhir, dan frame Xing/Info/VBRI agar bebas klik/pop.
   - Sisipkan frame MP3 hening presisi (`~26.1224ms/frame`) sesuai `pause_after_ms` (0–3000ms).
   - Hitung durasi akurat per segmen/adegan dari jumlah frame MPEG valid + alignment Dialogue API (jika tersedia) -> simpan `start_time_sec` & `end_time_sec` ke `project_segments`.
8. **Auto-Save Draft (Tambahan Terpilih):** Draft editor (judul, mode, seri, naskah, metode render, jeda) tersimpan otomatis secara debounced ke `localStorage` per user dan dipulihkan saat refresh jika belum disimpan.
9. **Performa & Anti-Lag:**
   - Halaman Riwayat (`/history`) & panel kanan tab History menggunakan **Server-Side Pagination (`limit` & `offset`) + Server-Side Search & Filter** (judul, seri, mode, pin).
   - **Client-Side Cache** untuk katalog Voice (di sesi browser) + **Optimistic UI** untuk rename judul, bintang favorit, pin riwayat, toggle kamus pelafalan, dan simpan casting.
   - Wajib Modal & Toast kustom (nol `alert`/`confirm` bawaan browser).

## 7. Rencana Antarmuka (Clean Light Mode — Identitas VoxStudio)
- **Palet & Tipografi:** Latar editor & panel kanan `#FFFFFF`, sidebar & surface sekunder `#F9FAFB` / `#F3F4F6`, border `1px solid #E5E7EB`, teks primer `#111827`, sekunder `#6B7280`, placeholder `#9CA3AF`, tombol utama solid `#111827` teks `#FFFFFF` (hover `#1F2937`). Radius tombol/input `8px`, kartu/dropdown `12px`, tombol Play & badge `9999px`. Font `Inter` / `Plus Jakarta Sans`, teks editor `16px–18px` dengan `line-height: 1.7`.
- **Halaman & Navigasi:**
  1. `/login` & `/register` — Auth bersih (Email/Password + Google OAuth) + `/auth/callback`.
  2. `/studio` (Utama) — Layout 3 kolom + Sticky Audio Player bawah (`~72px`):
     - Sidebar Kiri (`240px` desktop, slide-in drawer mobile): Logo **VoxStudio**, menu: *Studio TTS*, *Seri & Tokoh*, *Kamus Pelafalan*, *Suara Favorit*, *Riwayat Audio*, *Pengaturan API Key*, serta kartu *Status Kuota & Paket Lisensi* di bawah.
     - Workspace Tengah: Top bar (pemilih Seri, judul inline-editable, switcher 3 mode `Tunggal | Narasi | Custom`), kanvas editor + quick-start chips + toggle *Paste Mentah / Kartu Segmen*, toolbar bawah (karakter, estimasi biaya USD & hemat cache, toggle Kamus + Pratinjau Teks Terolah, sisip jeda/audio tag, Auto-Normalizer ID, Rapikan Format, tombol **Buat Audio**).
     - Panel Kanan (`340px` desktop, drawer/tab mobile): Tab **Settings** (Provider, Model, Voice/Casting Tokoh + tombol *Auto-Pilihkan* + *Simpan ke Seri*, Metode Render, Language, Jeda, Slider dinamis) & Tab **History** (server-side search/filter/pagination).
     - Sticky Audio Player Bawah: Judul + badge mode/seri (kiri), -10s / Play-Pause bulat hitam / +10s + seek bar + durasi (tengah), Pin Versi + Export Timestamp `.SRT`/`.TXT`/Copy + Download MP3 (kanan).
  3. `/series` — Manajemen Seri & Casting Tokoh permanen.
  4. `/glossary` — Manajemen Kamus Pelafalan Global & per Seri (search, filter, toggle aktif Optimistic UI, test preview).
  5. `/voices` — Katalog Suara ElevenLabs (search, filter bahasa/gender, Play Preview, bintang Favorit Optimistic UI).
  6. `/history` — Riwayat Audio lengkap (server-side pagination, search, filter seri/mode/pin, putar di sticky player, pin, export `.SRT`/`.TXT`/Copy, download MP3, muat ulang ke editor, hapus via modal konfirmasi).
  7. `/settings` — Pengaturan BYOK API Key (mask, Test Connection, status paket & kuota), pembersihan manual Cache Segmen kedaluwarsa, info akun & logout.
- **Batasan Ketat (Anti-Feature-Creep):** DILARANG membuat menu/fitur di luar PRD (tidak ada Voice Isolator, Voice Changer, Sound Effects, Music, Dubbing, Speech to Text, Audiobooks, Image & Video, Talking Video, Invite Team Members, atau upload Voice Cloning).

## 8. Kriteria Pengujian (Checklist Pengguna)
- [ ] Login Email/Password & Google OAuth berhasil; email di luar `ALLOWED_EMAILS` ditolak dengan pesan jelas.
- [ ] Simpan API Key ElevenLabs di `/settings` tersimpan terenkripsi (tidak ada plain-text di DB/network response), Test Connection menampilkan sisa karakter & badge paket (Free/Paid).
- [ ] Mode Tunggal, Narasi (paragraf Narator + dialog tokoh), dan Custom (dialog multi-karakter + deduplikasi tokoh + penanganan `10:30` & baris lanjutan) mem-parsing naskah dengan tepat.
- [ ] Kamus Pelafalan menerapkan aturan Seri lalu Global di preprocessing & Pratinjau Teks Terolah tanpa mengubah `raw_script` maupun teks ekspor `.SRT`/`.TXT`.
- [ ] Pilih `Eleven v3` otomatis menonaktifkan slider Speed; pilih `Eleven Multilingual v2` memunculkan peringatan halus jika ada `[audio tag]`.
- [ ] Preview 1 Baris di Mode Kartu Segmen memutar audio 1 baris & menyimpannya ke cache segmen.
- [ ] Render Metode A (Natural Dialogue + auto-chunking maks 2000 char & 10 suara) dan Metode B (Per-Baris + Smart Segment Cache Hit) menghasilkan 1 file MP3 mulus tanpa klik/pop dengan progres SSE real-time.
- [ ] Sticky Audio Player & `/history` mendukung Play/Pause, ±10s, Pin Versi, Download MP3, Copy Timestamp, dan Download `.TXT` / `.SRT` (dengan opsi sertakan nama tokoh).
- [ ] `npm run build` / `tsc --noEmit` lulus tanpa error, tampilan responsif rapi di Desktop & Mobile.

---

# ZONA BAWAH: MASTER CONTEXT & LOGIKA SISTEM TERKINI (LIVING CONTEXT)

## Status Arsitektur & Lingkungan Aktif
- **Fase:** Implementasi v1.2 Selesai & Terverifikasi (`tsc --noEmit`, uji unit parser, & `npm run build` lulus 100%, 26 rute + middleware).
- **Stack:** Next.js 15.5 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + Lucide React + Supabase (`@supabase/ssr`, `@supabase/supabase-js`) + Zod + Node.js native `crypto`, Native MP3 Stitcher & `@breezystack/lamejs` (konversi PCM 24kHz Gemini → MP3 44.1kHz 128kbps tanpa FFmpeg).
- **Desain UI/UX & Mobile (`ui-ux-pro-max`):** Classic Clean Colored Audio Studio (Putih `#FFFFFF`, Porcelain `#F8FAFC`, Deep Slate Navy `#0F172A`, aksen Royal Cobalt `#2563EB`, Warm Amber `#D97706`, Emerald `#059669`, font `Plus Jakarta Sans` + `Inter`), Mobile-First Android & iOS (5-tab Bottom Nav Bar + drawer *Lainnya*, `viewport-fit=cover` safe-area insets, touch target ≥44px–48px, input `16px` anti auto-zoom iOS, Compact Mobile Mini-Player + expanded sheet).
- **Performa & Zero-Delay Navigation:** Single-trip `/api/bootstrap` (`Promise.all`), Stale-While-Revalidate cache memori + `sessionStorage` untuk seluruh 6 menu termasuk Riwayat halaman 1 (0ms load), route prefetching semua 6 rute utama, dan Optimistic UI penuh.
- **Provider TTS Aktif:** **ElevenLabs** (`eleven_v4`, `eleven_v4_turbo`, `eleven_v3`, `eleven_multilingual_v2`, `eleven_flash_v2_5`) dan **Google Gemini TTS** (`gemini-2.5-flash-preview-tts`, `gemini-2.5-pro-preview-tts`, 30 suara prebuilt resmi) dapat disimpan & digunakan berdampingan. Adapter `openai.ts` siap diaktifkan pada rilis berikutnya.
- **Target Hosting:** Vercel Serverless (Node.js runtime + Fluid Compute `maxDuration = 300` pada `/api/tts/generate`, cron harian `vercel.json` ke `/api/cron/cleanup-segments`).
- **Rute Aplikasi Aktif:** `/login`, `/register`, `/unauthorized`, `/auth/callback`, `/studio`, `/series`, `/glossary`, `/voices`, `/history`, `/settings`.
- **Rute API Aktif:** `/api/bootstrap`, `/api/keys`, `/api/keys/test`, `/api/voices`, `/api/favorites`, `/api/series`, `/api/series/[id]`, `/api/series/[id]/characters`, `/api/glossary`, `/api/glossary/[id]`, `/api/projects`, `/api/projects/[id]`, `/api/projects/[id]/download`, `/api/tts/cache-check`, `/api/tts/preview-segment`, `/api/tts/generate` (SSE), `/api/cron/cleanup-segments`.

## Skema Kolom Database Terkini
- `user_provider_keys(id, user_id, provider, encrypted_key, iv, auth_tag, key_hint, plan_tier, is_valid, last_checked_at, created_at, updated_at)`
- `favorite_voices(id, user_id, provider, voice_id, voice_name, preview_url, labels_json, created_at)`
- `series(id, user_id, name, description, default_provider, default_model_id, created_at, updated_at)`
- `series_characters(id, series_id, user_id, character_name, is_narrator, color_hex, provider, voice_id, voice_name, model_id, voice_settings, created_at, updated_at)`
- `pronunciation_glossary(id, user_id, series_id, source_term, replacement_text, is_case_sensitive, is_active, notes, created_at, updated_at)`
- `projects(id, user_id, series_id, title, mode, render_method, provider, model_id, raw_script, use_glossary, default_pause_ms, final_audio_path, total_chars, billed_chars, estimated_cost_usd, duration_sec, is_pinned, status, error_message, created_at, updated_at)`
- `project_segments(id, project_id, user_id, order_index, chunk_group, speaker_name, text_content, processed_text, voice_id, voice_name, voice_settings, pause_after_ms, content_hash, segment_audio_path, start_time_sec, end_time_sec, duration_sec, cache_expires_at, status, created_at)`
- Storage Bucket: `audio-files` (private, RLS prefix `{user_id}/*`, subfolder `segments/` TTL 7 hari & `finals/` permanen).

## Logika Bisnis & Formula Hitung yang Berlaku Saat Ini
- **Content Hash Cache:** `SHA-256(JSON.stringify({ processedText, provider, modelId, voiceId, voiceSettings: sortKeys(voiceSettings), styleInstruction? }))`
- **Format Parser Sutradara:** Mendukung `[00:01] Nama (ekspresi): dialog` (timestamp diabaikan dari bacaan, baris efek suara murni seperti `[01:27] [SFX: ...]` otomatis dilewati, nama tokoh ter-deduplikasi bersih, `styleInstruction` diteruskan sebagai style prompt ke Gemini TTS & dipetakan aman ke audio tag ElevenLabs v3/v4, tidak mengotori `.SRT`/`.TXT`).
- **Proteksi Suara Free API ElevenLabs:** Helper `isVoiceBlockedOnFreeApi()` otomatis menandai suara non-`premade` (Voice Library/Professional) sebagai `Paid API` saat akun ElevenLabs berstatus `FREE`, mengaktifkan filter *Hanya Gratis API (Premade)*, menjaga *Auto-Pilihkan Suara* tetap memakai `premade`, dan menampilkan tombol 1-klik *Ganti Otomatis ke Premade* (otomatis terbuka penuh jika akun upgrade ke Paid).
- **Estimasi Biaya USD:** `(billed_chars / 1000) * model.pricePer1kCharsUsd` (`eleven_v4`: \$0.08, `eleven_v4_turbo`: \$0.04, `eleven_v3`: \$0.08, `eleven_multilingual_v2`: \$0.08, `eleven_flash_v2_5`: \$0.04, `gemini-2.5-flash-preview-tts`: \$0.01, `gemini-2.5-pro-preview-tts`: \$0.02)
- **Durasi Frame MPEG-1 Layer 3 (44.1kHz, 128kbps):** `1152 / 44100 = 0.026122449 detik/frame (~26.1224ms/frame)`
- **Auto-Chunking Natural Dialogue:** Maks 2.000 karakter; maks 10 `voice_id` unik per chunk (ElevenLabs) atau maks 2 `voice_id` unik per chunk (Google Gemini native multi-speaker), dipecah bersih pada batas baris dialog.
- **Konversi Audio Gemini TTS & Native MP3 Stitcher:** Output raw PCM 16-bit 24kHz di-resample linear ke 44.1kHz dan di-encode ke MP3 **Mono 128kbps** via `src/lib/audio/pcm-to-mp3.ts` (`@breezystack/lamejs`, nol FFmpeg), dilengkapi auto-retry halus `429`/`503`. Frame hening jeda di `src/lib/audio/mp3-stitcher.ts` dihasilkan menggunakan encoder LAME asli dengan mode channel (`mono`/`stereo`) yang otomatis mencocokkan frame segmen input agar bebas macet di dekoder browser.
- **Baris Lanjutan Mode Custom:** Default otomatis gabung ke pembicara sebelumnya dengan penanda info tipis, plus toggle editor ke mode peringatan merah.
- **Fitur Tambahan MVP:** Preview 1 Baris di Mode Kartu Segmen (terhubung ke cache segmen) + Auto-Save Draft ke `localStorage`.

## Log Pembaruan Resmi
- **2026-12-28 (v1.0 Blueprint):** Inisialisasi `ZettBOT.md` dan penyusunan dokumen `prd.md` 2-Zona berdasarkan PRD FINAL v3 VoxStudio + keputusan edge-case Mode Custom + fitur Preview 1 Baris & Auto-Save Draft.
- **2026-12-28 (v1.0 Implemented):** Seluruh kode MVP VoxStudio selesai dibangun (migrasi SQL Safe Migration `001_voxstudio_init.sql`, `SETUP_SUPABASE.md`, core libs crypto/TTS/parser/glossary/normalizer/MP3 stitcher/timestamp exporter, 14 API Route Handlers + SSR whitelist middleware, serta 6 halaman utama Clean Light Mode + Sticky Audio Player) dan lulus `npx tsc --noEmit` & `npm run build` tanpa error.
- **2026-12-29 (v1.1 Multi-Provider Gemini TTS + SQL GRANT):** Mengaktifkan penuh provider **Google Gemini TTS** (`gemini-2.5-flash-preview-tts` & `gemini-2.5-pro-preview-tts`, 30 suara resmi, preview on-demand ter-cache, konversi PCM 24kHz → MP3 44.1kHz 128kbps via `@breezystack/lamejs` tanpa FFmpeg, auto-retry 429) berdampingan dengan ElevenLabs di Pengaturan, Suara Favorit, Seri & Tokoh, dan Studio TTS; serta menyelaraskan blok `GRANT` non-destruktif pada seluruh 7 tabel di `001_voxstudio_init.sql`.
- **2026-12-29 (v1.2 Director Script Parser + Classic Clean Colored UI/UX + Mobile Android/iOS + 0ms SWR Cache):** Upgrade parser untuk format `[00:01] Nama (ekspresi): dialog` + style prompting Gemini TTS & ElevenLabs; redesain palet klasik berwarna (`ui-ux-pro-max`: Deep Slate Navy + Royal Cobalt + Warm Amber + Emerald) dengan Mobile Bottom Tab Bar 5-tab, safe-area insets Android/iOS, touch targets ≥44px, Compact Mobile Mini-Player; serta optimasi kecepatan lewat `/api/bootstrap` single-trip + SWR `sessionStorage` cache (termasuk Riwayat) + route prefetching.
- **2026-12-29 (v1.2.1 Audio Stitch Fix):** Memperbaiki bug audio terhenti di detik sambungan pertama (`0:03`) dengan menyelaraskan encoder Gemini ke Mono 44.1kHz 128kbps (`pcm-to-mp3.ts`), mengganti frame hening manual `0x64` di `mp3-stitcher.ts` dengan frame hening LAME asli yang otomatis mencocokkan mode channel segmen, dan merapikan dependency `<audio>` di `StickyAudioPlayer.tsx`.
- **2026-12-30 (v1.3 ElevenLabs Free API Guard + SFX Skip):** Menambahkan deteksi & badge `Paid API` untuk suara Voice Library pada akun ElevenLabs Free (`catalog.ts`, `VoicePickerModal.tsx`, `voices/page.tsx`, `StudioWorkspace.tsx`), filter *Hanya Gratis API (Premade)*, 1-klik *Ganti Otomatis ke Premade*, serta pengabaian otomatis baris catatan `[SFX: ...]` di `parser.ts`.
- **2026-12-30 (v1.3.1 Direct MP3 Download + INTRO/OUTRO Skip):** Menambahkan endpoint same-origin `/api/projects/[id]/download` dengan header `Content-Disposition: attachment` sehingga klik tombol **MP3** di Sticky Audio Player maupun Riwayat Audio langsung mengunduh file `<Judul Proyek>.mp3` tanpa membuka tab baru, plus menambahkan skip otomatis `[INTRO:/OUTRO:]` di `parser.ts`.
