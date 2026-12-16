# Web Dashboard — Smart Fall Detection & Emergency Alert

Dashboard monitoring IoT real-time untuk menerima dan menampilkan seluruh data dari Wemos D1 Mini (`MPU6050`, `MAX30102`, `GY-NEO6M NEO-6 V2`, serta eskalasi peringatan 3 tingkat). Sudah mendukung **deploy langsung ke Vercel** (`server.js` + `public/` + **Supabase**) maupun dijalankan **secara lokal** (`npm start` → `node server.js`).

---

## 1. Deploy ke Vercel dengan Supabase (Disarankan)

1. **Siapkan Tabel di Supabase:**
   - Buka **Supabase Dashboard → SQL Editor → New Query**.
   - Salin isi file [supabase_schema.sql](supabase_schema.sql), lalu klik **Run** (ini membuat tabel `smart_fall_state` dan `smart_fall_logs`).
2. **Push proyek ke GitHub** (`git add . && git commit -m "Add Supabase support for Vercel" && git push`).
3. **Import di Vercel:**
   - Buka [vercel.com/new](https://vercel.com/new), pilih repositori GitHub Anda, lalu atur:
     - **Root Directory**: **`web-dashboard`** *(penting!)*
     - **Framework Preset**: `Node.js` (otomatis terdeteksi dari `server.js`)
4. **Isi Environment Variables di Vercel** (*Project Settings → Environment Variables*):
   - `SUPABASE_URL` = **Project URL** dari *Supabase → Project Settings → API* (`https://xxxx.supabase.co`)
   - `SUPABASE_SERVICE_ROLE_KEY` = **`service_role` secret key** dari *Supabase → Project Settings → API*
   - `WEB_API_KEY` *(opsional)* = kunci keamanan untuk `POST /api/telemetry` dari Wemos D1 Mini
   - *(Alternatif: gunakan **Upstash Redis** dari Vercel Marketplace dengan `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN`.)*
5. Klik **Deploy** (atau **Redeploy** setelah menambah Env Vars). Di pojok kanan atas dashboard akan tampil badge **`Live • Supabase`**.
6. **Hubungkan Wemos D1 Mini ke Vercel:**
   Di [config.h](../firmware/smart_fall_wristband/config.h):
   ```cpp
   #define ENABLE_WEB_WEBHOOK      1
   #define WEB_API_URL             "https://<nama-proyek-anda>.vercel.app/api/telemetry"
   #define WEB_API_KEY             "ISI_SAMA_DENGAN_ENV_VERCEL"
   ```
   *(Firmware di `iot_transport.cpp` sudah otomatis mendukung `https://` ke Vercel.)*

---

## 2. Menjalankan Secara Lokal

1. Pastikan dependensi terpasang lalu jalankan server:
   ```powershell
   cd web-dashboard
   npm install
   npm start
   ```
2. Buka browser ke **`http://localhost:3000`**.
3. Pada mode lokal Anda dapat memakai **Webhook Wemos**, **Poll Wemos** (masukkan IP lokal Wemos `192.168.x.x`), maupun **Mode Simulasi**.

---

## Fitur Utama
- **Kartu Metrik Real-time**: Denyut Nadi (BPM), SpO₂ (%), Estimasi Tensi (SBP/DBP mmHg), Resultan Gerak $SVM$ ($g$), status kontak kulit MAX30102, dan *uptime*.
- **Grafik Tren Langsung**: Grafik live Nadi, Sistolik, Diastolik, dan $SVM$ dengan garis ambang impak `2,40 g`.
- **Panel GPS GY-NEO6M V2**: Status *Live Fix / Cache / Mencari Satelit / No UART*, jumlah satelit, HDOP, peta OpenStreetMap tersemat, dan tautan Google Maps.
- **Riwayat Kejadian & Export CSV**: Tersimpan di **Upstash Redis** (saat di Vercel) atau `data/telemetry_history.json` (saat lokal), dan bisa diunduh lewat tombol **Export CSV** (`/api/export.csv`).
