# Smart Fall Detection & Emergency Alert (PKM-KC Kelompok 8)

Gelang pintar berbasis IoT (*wearable*) untuk mendeteksi insiden jatuh pada lanjut usia secara otomatis, memantau parameter fisiologis (**denyut nadi, SpO₂, dan estimasi tensi non-medis via PPG**), mengambil koordinat lokasi **GPS GY-NEO6M NEO-6 V2**, serta mengirimkan peringatan darurat bertingkat (**3 Tingkat**) ke keluarga/pendamping dan dashboard web.

---

## Struktur Repositori

- **[firmware/smart_fall_wristband/](firmware/smart_fall_wristband/)** — Kode firmware modular Wemos D1 Mini (ESP8266 / Arduino IDE):
  - `smart_fall_wristband.ino`: State machine utama & eskalasi 3 tingkat (Waspada 30 detik → Bahaya → Darurat).
  - `fall_detector.h/.cpp`: Pembacaan MPU6050 (`±16g`, `±1000 °/s`, 100 Hz) dengan algoritma $SVM$, jatuh bebas, benturan, perubahan orientasi, dan cek diam pasca-benturan.
  - `ppg_vitals.h/.cpp`: Pengolahan sinyal PPG MAX30102 untuk BPM, SpO₂, dan estimasi tekanan darah (`sbp`/`dbp`) berbasis fitur gelombang PPG terkalibrasi.
  - `gps_module.h/.cpp`: Parser NMEA `TinyGPSPlus` untuk modul **GY-NEO6M NEO-6 V2** (live fix vs cache, satelit, HDOP, altitude, waktu UTC).
  - `iot_transport.h/.cpp`: Notifikasi **Telegram Bot**, **Dashboard Web Lokal** (`/`, `/api/status`, `/api/cancel`), **Webhook HTTP/HTTPS POST**, dan slot siap pakai untuk **Blynk**.
  - `config.h`: Pemetaan pin, ambang deteksi, baseline kalibrasi, serta kredensial Wi-Fi & IoT.
- **[web-dashboard/](web-dashboard/)** — Backend Node.js (*zero-dependency*) dan antarmuka Web Dashboard real-time (SSE, grafik tren, peta GPS OpenStreetMap, mode simulasi, dan ekspor CSV).
- **[htdocs/](htdocs/)** — Versi **PHP + Apache** siap upload langsung ke folder **`htdocs`** di **InfinityFree** (atau cPanel/XAMPP/Laragon), berisi `index.php`, `styles.css`, `app.js`, dan API PHP di `htdocs/api/` dengan tema dan fitur yang identik.
- **[gelang_case.py](gelang_case.py)**, **[gelang_base.stl](gelang_base.stl)**, **[gelang_lid.stl](gelang_lid.stl)** — Desain 3D parametrik casing gelang ergonomis (`68 × 38 × 19,9 mm`, jendela MAX30102 di tengah bawah + dudukan antena keramik GPS `25 × 25 mm`).
- **[PKM-KC_Smart_Fall_Detection.pptx](PKM-KC_Smart_Fall_Detection.pptx)** & **[Proposal_PKM-KC_Smart_Fall_Detection_Kelompok 8.pdf](Proposal_PKM-KC_Smart_Fall_Detection_Kelompok%208.pdf)** — Materi presentasi dan dokumen proposal PKM-KC.

---

## Ringkasan Pemetaan Pin (Wemos D1 Mini)

| Komponen | Pin Modul | Pin Wemos D1 Mini |
|---|---|---|
| MPU6050 & MAX30102 | `SCL` / `SDA` | `D1` (GPIO5) / `D2` (GPIO4) |
| GPS GY-NEO6M NEO-6 V2 | `TX` / `RX` | `D5` (GPIO14) / `D6` (GPIO12) |
| Tombol Pembatalan (NO) | Kaki 1 & 2 | `D7` (GPIO13) & `GND` |
| Buzzer Aktif (via transistor) | Basis/Gate | `D8` (GPIO15) |
| LED Status (+ resistor 220 Ω) | Anoda | `D0` (GPIO16) |

---

## Menjalankan Web Dashboard

```bash
cd web-dashboard
npm start
```
Buka **`http://localhost:3000`** di browser.

> **Catatan Deploy:**
> - **Hosting Node.js (`web-dashboard/`):** Gunakan platform yang mendukung Node.js seperti **Render**, **Railway**, atau **VPS** agar webhook Wemos (`/api/telemetry`) dan SSE (`/api/stream`) berjalan penuh.
> - **InfinityFree (`htdocs/`):** Upload **seluruh isi folder `htdocs/`** (bukan folder induknya) ke dalam folder `/htdocs` di File Manager/FTP InfinityFree. Dashboard (`index.php`), simulasi 3 tingkat, grafik, peta GPS, dan ekspor CSV langsung berjalan. *(Catatan: subdomain gratis InfinityFree menerapkan proteksi anti-bot JS `aes.js`, sehingga request langsung dari `ESP8266HTTPClient` ke subdomain gratis InfinityFree umumnya tertahan challenge JS tersebut; untuk push langsung dari Wemos D1 Mini disarankan memakai Node.js di Render/Railway atau hosting tanpa JS challenge.)*

---

## Catatan Keamanan Sebelum Push ke GitHub

Pastikan Anda **tidak** meng-commit password Wi-Fi, token Telegram, atau Auth Token Blynk asli di `firmware/smart_fall_wristband/config.h` ke repositori publik.
