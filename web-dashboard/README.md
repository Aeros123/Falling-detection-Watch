# Web Dashboard — Smart Fall Detection & Emergency Alert

Dashboard monitoring IoT real-time untuk menerima dan menampilkan seluruh data dari Wemos D1 Mini (`MPU6050`, `MAX30102`, `GY-NEO6M NEO-6 V2`, serta eskalasi peringatan 3 tingkat). Sudah mendukung **deploy langsung ke Vercel** (`public/` + `api/*.js` + **Upstash Redis**) maupun dijalankan **secara lokal** (`node server.js`).

---

## 1. Deploy ke Vercel (Disarankan)

1. Push proyek ini ke GitHub (`git add . && git commit -m "Ready for Vercel" && git push`).
2. Buka [vercel.com/new](https://vercel.com/new), pilih repositori GitHub Anda, lalu atur:
   - **Root Directory**: **`web-dashboard`** *(penting!)*
   - **Framework Preset**: `Other`
3. Klik **Deploy**.
4. **Hubungkan Penyimpanan Persisten (Upstash Redis — Gratis di Vercel Marketplace):**
   - Di halaman proyek Vercel Anda, buka tab **Storage** (atau **Marketplace**) → tambahkan **Upstash Redis** (atau jalankan `vercel integration add upstash` via Vercel CLI).
   - Variabel `UPSTASH_REDIS_REST_URL` dan `UPSTASH_REDIS_REST_TOKEN` otomatis ditambahkan ke proyek; lakukan **Redeploy** sekali.
   - *(Opsional keamanan)* Tambahkan Environment Variable `WEB_API_KEY` di Vercel Project Settings → Environment Variables, lalu samakan nilainya dengan `WEB_API_KEY` di `config.h` Wemos.
5. **Hubungkan Wemos D1 Mini ke Vercel:**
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
