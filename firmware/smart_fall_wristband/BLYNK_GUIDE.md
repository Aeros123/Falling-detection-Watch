# Panduan & Konfigurasi Datastream Blynk 2.0 (Blynk IoT)

Firmware pada folder ini sudah siap terhubung langsung ke **Blynk 2.0 (`blynk.cloud`)** tanpa perlu mengubah file `.cpp`. Cukup siapkan **Template**, **Datastreams**, dan **Events** di Blynk Console sesuai tabel di bawah ini, lalu aktifkan `#define ENABLE_BLYNK 1` di [config.h](config.h).

---

## 1. Buat Template di Blynk Console

1. Login ke [blynk.cloud](https://blynk.cloud) → buka menu **Developer Zone** → **Templates** → **+ New Template**.
2. Isi:
   - **Name**: `SmartFallWristband`
   - **Hardware**: `ESP8266`
   - **Connection Type**: `WiFi`
3. Catat `BLYNK_TEMPLATE_ID`, `BLYNK_TEMPLATE_NAME`, dan `BLYNK_AUTH_TOKEN` (setelah membuat Device dari template ini).

---

## 2. Daftar Datastream (Virtual Pin `V0`–`V10`)

Buka tab **Datastreams** → **+ New Datastream** → pilih **Virtual Pin** (kecuali `V10` pilih **Location**):

| Virtual Pin | Name | Data Type | Units | Min | Max | Default | Fungsi |
|---|---|---|---|---|---|---|---|
| `V0` | `Alert Level` | `Integer` | *(None)* | `0` | `3` | `0` | `0`=Normal, `1`=Waspada, `2`=Bahaya, `3`=Darurat |
| `V1` | `Denyut Nadi` | `Double` | `BPM` | `0` | `250` | `0` | Denyut jantung dari MAX30102 |
| `V2` | `SpO2` | `Double` | `%` | `0` | `100` | `0` | Saturasi oksigen dari MAX30102 |
| `V3` | `Sistolik (Est)` | `Integer` | `mmHg` | `60` | `220` | `120` | Estimasi tekanan sistolik (PPG non-medis) |
| `V4` | `Diastolik (Est)` | `Integer` | `mmHg` | `40` | `140` | `80` | Estimasi tekanan diastolik (PPG non-medis) |
| `V5` | `GPS Latitude` | `Double` | *(None)* | `-90` | `90` | `0` | Garis lintang dari GY-NEO6M V2 |
| `V6` | `GPS Longitude` | `Double` | *(None)* | `-180` | `180` | `0` | Garis bujur dari GY-NEO6M V2 |
| `V7` | `Cancel Alarm` | `Integer` | *(None)* | `0` | `1` | `0` | Tombol pembatalan / reset alarm dari HP (`Push` = `1`) |
| `V8` | `Gerak SVM` | `Double` | `g` | `0` | `16` | `1` | Percepatan resultan dari MPU6050 |
| `V9` | `Ringkasan Status` | `String` | *(None)* | `-` | `-` | `NORMAL` | Status teks lengkap (level, kontak kulit, satelit GPS) |
| `V10` | `Peta Lokasi` | **`Location`** | *(None)* | `-` | `-` | `-` | Datastream khusus widget **Map** Blynk 2.0 (`lon, lat`) |

> **Penting:** Untuk `V10`, pastikan tipe datastream yang dipilih adalah **Location** (bukan *String* atau *Double*), karena firmware mengirim `Blynk.virtualWrite(V10, p.lon, p.lat);`.

---

## 3. Setup Events & Notifikasi Push ke HP

Buka tab **Events & Notifications** → **+ Add New Event** dan buat event berikut agar notifikasi otomatis muncul di aplikasi Blynk HP keluarga:

| Event Name | Event Code *(persis)* | Type | Aktifkan Push Notification? |
|---|---|---|---|
| `Bahaya Jatuh` | `bahaya` | `Warning` | Ya (ke Device Owner / Timeline) |
| `Darurat Medis` | `darurat` | `Critical` | Ya (ke Device Owner / Timeline) |
| `Waspada Jatuh` *(opsional)* | `waspada` | `Info` | Opsional |

*(Pastikan **Event Code** ditulis huruf kecil persis: `bahaya`, `darurat`, `waspada` sesuai panggilan `Blynk.logEvent(...)` di `iot_transport.cpp`.)*

---

## 4. Rekomendasi Tata Letak Widget Dashboard (Web & Mobile)

- **Label / Value Display** → hubungkan ke `V9` (*Ringkasan Status*) & `V0` (*Alert Level*).
- **Gauge / Value Display** → hubungkan ke `V1` (*Denyut Nadi*), `V2` (*SpO2*), `V3` (*Sistolik*), `V4` (*Diastolik*), dan `V8` (*Gerak SVM*).
- **SuperChart (Grafik)** → tambahkan seri `V1`, `V3`, `V4`, dan `V8` untuk memantau tren waktu nyata.
- **Map Widget** → hubungkan ke **`V10` (*Peta Lokasi*)** untuk melihat titik lokasi GPS GY-NEO6M V2.
- **Button Widget** → hubungkan ke **`V7` (*Cancel Alarm*)**, atur mode ke **`Push`** (`0` saat lepas, `1` saat ditekan) untuk membatalkan/mereset alarm gelang dari jarak jauh.

---

## 5. Mengaktifkan di Firmware Wemos D1 Mini

1. Di **Arduino IDE → Library Manager**, instal library **`Blynk`** (*by Volodymyr Shymanskyy*, versi 1.3.x+).
2. Buka [config.h](config.h), lalu ubah:
   ```cpp
   #define ENABLE_BLYNK            1
   #define BLYNK_TEMPLATE_ID       "TMPLxxxxxx"         // dari Blynk Console
   #define BLYNK_TEMPLATE_NAME     "SmartFallWristband" // dari Blynk Console
   #define BLYNK_AUTH_TOKEN        "TOKEN_DEVICE_ANDA"  // dari Device Info
   ```
3. Compile dan Upload ke **LOLIN(WEMOS) D1 R2 & mini**.
4. Saat Wemos terhubung Wi-Fi, Serial Monitor akan menampilkan `[Blynk] Konfigurasi Blynk 2.0 aktif.` dan status di Blynk akan berubah menjadi **Online**.
