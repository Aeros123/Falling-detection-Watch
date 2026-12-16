#pragma once
#include <Arduino.h>

// ============================================================================
// KONFIGURASI UTAMA - SMART FALL DETECTION & EMERGENCY ALERT (WEMOS D1 MINI)
// ============================================================================

// --- 1. Kredensial Wi-Fi ---
#define WIFI_SSID               "NAMA_WIFI_ANDA"
#define WIFI_PASSWORD           "PASSWORD_WIFI_ANDA"
#define WIFI_CONNECT_TIMEOUT_MS 15000UL

// --- 2. Kanal Notifikasi & IoT (Aktifkan 1 = aktif, 0 = nonaktif) ---
#define ENABLE_TELEGRAM         1
#define ENABLE_LOCAL_WEBSERVER  1   // Dashboard Web lokal + GET /api/status
#define ENABLE_WEB_WEBHOOK      0   // HTTP POST JSON ke server Web (Vercel/API Anda)
#define ENABLE_BLYNK            0   // Aktifkan saat integrasi ke Blynk Cloud

// Konfigurasi Telegram Bot
#define TELEGRAM_BOT_TOKEN      "ISI_BOT_TOKEN_TELEGRAM"
#define TELEGRAM_CHAT_ID        "ISI_CHAT_ID_KELUARGA"

// Konfigurasi Web Backend / Webhook (jika ENABLE_WEB_WEBHOOK = 1)
#define WEB_API_URL             "http://domain-anda.com/api/telemetry"
#define WEB_API_KEY             "ISI_API_KEY_OPSIONAL"

// Konfigurasi Blynk 2.0 (jika ENABLE_BLYNK = 1)
// Catatan: Isi Template ID, Template Name & Auth Token dari Blynk Console,
// lalu ubah ENABLE_BLYNK di atas menjadi 1 (lihat BLYNK_GUIDE.md untuk setup Datastream).
#define BLYNK_TEMPLATE_ID       "TMPLxxxxxx"
#define BLYNK_TEMPLATE_NAME     "SmartFallWristband"
#define BLYNK_AUTH_TOKEN        "ISI_BLYNK_AUTH_TOKEN"

// --- 3. Pemetaan Pin Wemos D1 Mini (ESP8266) ---
// I2C Bus (MPU6050 0x68 + MAX30102 0x57)
#define PIN_I2C_SCL             D1  // GPIO5
#define PIN_I2C_SDA             D2  // GPIO4

// GPS GY-NEO6M NEO-6 V2 / GY-GPS6MV2 (UART SoftwareSerial)
// Pinout modul: VCC (3.3-5V), GND, TX -> D5, RX -> D6, PPS (opsional/tidak dipakai)
#define PIN_GPS_RX              D5  // GPIO14 -> hubungkan ke pin TX modul GY-NEO6M V2
#define PIN_GPS_TX              D6  // GPIO12 -> hubungkan ke pin RX modul GY-NEO6M V2
#define GPS_BAUD                9600
#define GPS_STALE_MS            10000UL // Batas usia fix agar dianggap "Live Fix"
#define GPS_DIAG_TIMEOUT_MS     5000UL  // Peringatan Serial jika belum ada byte NMEA masuk

// Antarmuka Pengguna (Tombol, Buzzer, LED)
// Catatan boot ESP8266: D7 aman INPUT_PULLUP; D0 & D8 aman sebagai OUTPUT aktif-HIGH
#define PIN_CANCEL_BTN          D7  // GPIO13 -> Push button NO ke GND (aktif LOW)
#define PIN_BUZZER              D8  // GPIO15 -> Buzzer aktif (disarankan via transistor/MOSFET)
#define PIN_STATUS_LED          D0  // GPIO16 -> LED indikator (+ resistor pembatas arus)

// --- 4. Parameter Deteksi Jatuh (MPU6050 @ 100 Hz) ---
#define IMU_SAMPLE_MS           10      // 100 Hz
#define FALL_FREEFALL_G         0.65f   // Ambang jatuh bebas (SVM < 0.65 g)
#define FALL_IMPACT_G           2.40f   // Ambang benturan (SVM > 2.40 g)
#define FALL_IMPACT_DIRECT_G    3.20f   // Benturan sangat kuat meski fase jatuh bebas singkat di tangan
#define FALL_GYRO_DPS           150.0f  // Ambang kecepatan sudut saat jatuh (deg/s)
#define FALL_FREEFALL_WINDOW_MS 700UL   // Batas waktu antara jatuh bebas dan benturan
#define FALL_SETTLE_MS          1000UL  // Jeda redaman benturan
#define FALL_IMMOBILITY_MS      3000UL  // Durasi cek tidak bergerak pasca-benturan
#define FALL_STILL_TOL_G        0.30f   // Toleransi |SVM - 1.0g| saat diam
#define FALL_STILL_GYRO_DPS     45.0f   // Batas gerak sudut saat diam (deg/s)
#define FALL_ANGLE_CHANGE_DEG   35.0f   // Perubahan orientasi minimum (derajat)

// --- 5. Parameter Fisiologis MAX30102 (Nadi, SpO2, & Estimasi Tensi) ---
#define PPG_SAMPLE_MS           10      // Efektif 100 Hz (400 Hz internal / avg 4)
#define PPG_IR_CONTACT_MIN      45000UL // Di bawah nilai ini = sensor tidak menempel kulit

// Kalibrasi Baseline Individu untuk Estimasi Tensi (Non-Medis)
// Ubah nilai ini setelah membandingkan dengan tensimeter manset standar!
#define CAL_SBP_BASE_MMHG       120.0f
#define CAL_DBP_BASE_MMHG       80.0f
#define CAL_BPM_BASE            75.0f
#define CAL_TUP_RATIO_BASE      0.22f   // Rasio waktu naik sistolik (Crest Time / IBI)
#define CAL_PW_RATIO_BASE       0.42f   // Rasio lebar pulsa 50% (W50 / IBI)

// Ambang Abnormalitas untuk Eskalasi Tingkat 2 vs Tingkat 3
#define BPM_MIN_NORMAL          50.0f
#define BPM_MAX_NORMAL          110.0f
#define SBP_MIN_NORMAL          90.0f
#define SBP_MAX_NORMAL          160.0f
#define DBP_MIN_NORMAL          60.0f
#define DBP_MAX_NORMAL          100.0f

// --- 6. Parameter Eskalasi Peringatan ---
#define ALERT_CANCEL_WINDOW_MS  30000UL // Tingkat 1 (Waspada): 30 detik jeda pembatalan
#define LEVEL3_REPEAT_MS        30000UL // Tingkat 3 (Darurat): ulang notifikasi tiap 30 detik
#define IOT_TELEMETRY_MS        5000UL  // Interval kirim data IoT berkala saat normal
