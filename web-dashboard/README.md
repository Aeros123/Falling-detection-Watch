# Web Dashboard — Smart Fall Detection & Emergency Alert

Dashboard monitoring IoT real-time untuk menerima dan menampilkan seluruh data dari Wemos D1 Mini (`MPU6050`, `MAX30102`, `GY-NEO6M NEO-6 V2`, serta eskalasi peringatan 3 tingkat).

## Cara Menjalankan

1. Masuk ke folder `web-dashboard` lalu jalankan server (tanpa perlu `npm install`, memakai modul bawaan Node.js):
   ```powershell
   cd web-dashboard
   node server.js
   ```
2. Buka browser ke **`http://localhost:3000`**.

## 3 Cara Menghubungkan Data ke Dashboard

1. **Webhook Otomatis dari Wemos (Disarankan saat jaringan sama / server online)**  
   Di [config.h](file:///c:/Users/sulta/Documents/Kuliah/semester%205/microprosessor/PJBL/firmware/smart_fall_wristband/config.h):
   ```cpp
   #define ENABLE_WEB_WEBHOOK 1
   #define WEB_API_URL "http://<IP_LAPTOP_ANDA>:3000/api/telemetry"
   ```
   Wemos akan mengirim data berkala tiap 5 detik dan langsung mengirim notifikasi darurat ketika jatuh terdeteksi.

2. **Polling Langsung ke IP Wemos**  
   Pastikan `ENABLE_LOCAL_WEBSERVER 1` pada `config.h`, lalu masukkan IP Wemos D1 Mini (yang tampil di Serial Monitor) pada kolom **IP Wemos** di kanan atas dashboard dan klik **Poll Wemos**.

3. **Mode Simulasi Demo (Tanpa Hardware)**  
   Gunakan tombol **Simulasi** di bagian bawah dashboard untuk menguji status **Normal**, **Tingkat 1 (Waspada 30 detik)**, **Tingkat 2 (Bahaya)**, dan **Tingkat 3 (Darurat)**.

## Fitur Utama
- **Kartu Metrik Real-time**: Denyut Nadi (BPM), SpO₂ (%), Estimasi Tensi (SBP/DBP mmHg), Resultan Gerak $SVM$ ($g$), status kontak kulit MAX30102, dan *uptime*.
- **Grafik Tren Langsung**: Grafik live Nadi, Sistolik, Diastolik, dan $SVM$ dengan garis ambang impak `2,40 g`.
- **Panel GPS GY-NEO6M V2**: Status *Live Fix / Cache / Mencari Satelit / No UART*, jumlah satelit, HDOP, peta OpenStreetMap tersemat, dan tautan Google Maps.
- **Riwayat Kejadian & Export CSV**: Tersimpan otomatis di `web-dashboard/data/telemetry_history.json` dan bisa diunduh lewat tombol **Export CSV** (`/api/export.csv`).
