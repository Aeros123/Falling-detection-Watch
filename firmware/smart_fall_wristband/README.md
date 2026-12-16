# Firmware Wemos D1 Mini — Smart Fall Detection & Emergency Alert

Firmware modular untuk Wemos D1 Mini (ESP8266) sesuai proposal dan PPT PKM-KC Kelompok 8, dengan pembaruan:
- **Sensor suhu (DS18B20) dihapus** dan diganti dengan **algoritma estimasi tensi (SBP/DBP) dari sinyal PPG MAX30102**.
- **GPS GY-NEO6M NEO-6 V2 (GY-GPS6MV2)** terintegrasi penuh dengan diagnostik UART NMEA, status *Live Fix* vs *Last-Known Cache*, jumlah satelit, HDOP, dan waktu UTC.
- **Eskalasi 3 Tingkat**:
  - **Tingkat 1 (Waspada)**: Deteksi jatuh (`SVM` jatuh bebas -> benturan -> perubahan orientasi & diam pasca-benturan) -> buzzer & LED aktif selama **30 detik** untuk memberi kesempatan batal lewat tombol.
  - **Tingkat 2 (Bahaya)**: Tidak dibatalkan -> kirim notifikasi Telegram (+ koordinat GPS, jumlah satelit, BPM, SpO₂, estimasi tensi). Jika hanya salah satu parameter abnormal, tetap di Tingkat 2 dan dicantumkan di pesan.
  - **Tingkat 3 (Darurat)**: Bila **Nadi (BPM) DAN Estimasi Tensi (SBP/DBP) sama-sama abnormal** -> kirim peringatan darurat berulang tiap 30 detik.
- **Siap Lanjut ke Web atau Blynk**: Layer komunikasi dipisah di `iot_transport.cpp` dengan Dashboard Web lokal + REST JSON (`/api/status`), Telegram Bot, webhook HTTP/HTTPS POST, dan slot virtual pin Blynk yang tinggal diaktifkan.

---

## 1. Pemetaan Pin Wemos D1 Mini

| Komponen | Pin Modul | Pin Wemos D1 Mini | Keterangan |
|---|---|---|---|
| MPU6050 (GY-521) & MAX30102 | `SCL` | `D1` (GPIO5) | Bus I²C (`0x68` & `0x57`), logika 3,3 V |
| MPU6050 (GY-521) & MAX30102 | `SDA` | `D2` (GPIO4) | Bus I²C |
| **GPS GY-NEO6M NEO-6 V2** | `VCC` | `5V` *(atau `3V3`)* | Modul memiliki regulator 3,3 V onboard |
| **GPS GY-NEO6M NEO-6 V2** | `GND` | `G` (GND) | Common ground |
| **GPS GY-NEO6M NEO-6 V2** | `TX` | `D5` (GPIO14) | SoftwareSerial RX (`9600 bps`, logika 3,3 V) |
| **GPS GY-NEO6M NEO-6 V2** | `RX` | `D6` (GPIO12) | SoftwareSerial TX (`9600 bps`, logika 3,3 V) |
| **GPS GY-NEO6M NEO-6 V2** | `PPS` | *Tidak dihubungkan* | Opsional |
| Tombol Pembatalan (NO) | kaki 1 & 2 | `D7` (GPIO13) & `GND` | `INPUT_PULLUP`, aktif `LOW` |
| Buzzer Aktif | `+` (via transistor/MOSFET) | `D8` (GPIO15) | Aman saat boot (ada pull-down internal) |
| LED Indikator | Anoda (+ resistor 220 Ω) | `D0` (GPIO16) | Aktif `HIGH` |

---

## 2. Catatan Pemasangan & Diagnostik GY-NEO6M NEO-6 V2

1. **Sensor MAX30102 (Tengah Bawah Gelang)**:
   - Pasang modul MAX30102 tepat di **tengah alas (`x = 0, y = 0`)** pada jendela `10 × 8 mm` dengan *pad* kontak ergonomis `0,6 mm` agar menempel stabil di pergelangan tangan tanpa harus mengikat tali terlalu kencang.
2. **Antena Keramik (`25 × 25 × 8,5 mm`)**:
   - Pasang antena pada ceruk & bibir penahan di sisi dalam tutup casing (`gelang_lid.stl`, sisi `-x`) dengan sisi keramik menghadap ke atas (langit), dan keluarkan kabel koaksial IPEX/U.FL lewat celah samping menuju PCB GY-NEO6M V2.
   - Pastikan **tidak ada PCB, baterai, atau logam** di atas antena keramik.
3. **Indikator LED Fix GPS**:
   - Modul GY-NEO6M V2 memiliki LED biru/merah onboard: menyala terus saat mencari satelit, dan **berkedip 1 Hz** ketika sudah mengunci posisi (*3D fix*). Lubang intip `Ø 2,5 mm` pada tutup casing memudahkan pemantauan LED ini.
4. **Troubleshooting UART**:
   - Jika pada Serial Monitor muncul `[GPS] PERINGATAN: Tidak ada data NMEA dari GY-NEO6M V2!` atau `NO_UART`, tukar kabel `TX` dan `RX` pada pin `D5`/`D6`, lalu pastikan `VCC` dan `GND` tersambung baik.
   - Penguncian satelit pertama (*cold start*) umumnya butuh 30–120 detik di area terbuka / dekat jendela.

---

## 3. Library Arduino IDE yang Dibutuhkan

Instal melalui **Board Manager** & **Library Manager** di Arduino IDE:
1. Board: **esp8266** by *ESP8266 Community* → pilih board **LOLIN(WEMOS) D1 R2 & mini**.
2. **SparkFun MAX3010x Pulse and Proximity Sensor Library** (untuk `MAX30105.h`).
3. **TinyGPSPlus** by *Mikal Hart*.
4. *(Opsional untuk nanti)* **Blynk** by *Volodymyr Shymanskyy* saat mengaktifkan `ENABLE_BLYNK 1`.

*(MPU6050 diakses langsung lewat I²C register di `fall_detector.cpp` agar rentang `±16g` aktif tanpa benturan library.)*

---

## 4. Catatan & Kalibrasi Estimasi Tensi (MAX30102)

> **Catatan Teknis Penting:** MAX30102 adalah sensor PPG optik satu titik (tanpa ECG), sehingga estimasi tekanan darah (`sbp`/`dbp`) berbasis fitur morfologi gelombang PPG (*Crest Time ratio* dan *Pulse Width 50%*) bersifat **indikator pendukung non-medis**, bukan pengganti tensimeter klinis.

Langkah kalibrasi per pengguna sebelum pengujian:
1. Ukur tensi pengguna dengan tensimeter manset digital standar (misal `125/82 mmHg`) dan catat BPM-nya.
2. Buka Serial Monitor (`115200 baud`), lihat nilai BPM dan sesuaikan `CAL_SBP_BASE_MMHG`, `CAL_DBP_BASE_MMHG`, `CAL_BPM_BASE` di `config.h`.
3. Jika dibutuhkan akurasi lebih tinggi pada relawan uji, sesuaikan koefisien regresi di `PpgVitals::updateBpEstimate()` (`ppg_vitals.cpp`) menggunakan data perbandingan terhadap tensimeter referensi.

---

## 5. Pengembangan Lanjutan ke Web / Blynk

- **Menuju Web Dashboard (Eksternal / Vercel / Node / Python)**:
  - Sudah tersedia endpoint lokal `GET http://<IP_WEMOS>/api/status` dan `POST http://<IP_WEMOS>/api/cancel` (`ENABLE_LOCAL_WEBSERVER 1`).
  - Untuk mengirim ke server cloud/Web Anda, ubah `#define ENABLE_WEB_WEBHOOK 1` dan isi `WEB_API_URL` di `config.h`.
- **Menuju Blynk 2.0 (`blynk.cloud`)**:
  - Pasang library `Blynk` (*by Volodymyr Shymanskyy*), isi `BLYNK_TEMPLATE_ID`, `BLYNK_TEMPLATE_NAME`, dan `BLYNK_AUTH_TOKEN` di `config.h`, lalu ubah `#define ENABLE_BLYNK 1` (kode di `iot_transport.cpp` sudah otomatis aktif tanpa perlu meng-uncomment manual).
  - Buat Datastream `V0`–`V10` dan Events (`bahaya`, `darurat`) di Blynk Console sesuai panduan lengkap di [BLYNK_GUIDE.md](BLYNK_GUIDE.md).
