#include <Wire.h>
#include "config.h"
#include "fall_detector.h"
#include "ppg_vitals.h"
#include "gps_module.h"
#include "iot_transport.h"

FallDetector fallDetector;
PpgVitals    ppgVitals;
GpsModule    gpsModule;
IotTransport iot;

AlertLevel currentLevel      = ALERT_NORMAL;
uint32_t   levelEnterMs      = 0;
uint32_t   lastImuMs         = 0;
uint32_t   lastLevel3AlertMs = 0;
uint32_t   lastTelemetryMs   = 0;
uint32_t   lastLedToggleMs   = 0;
uint32_t   lastBuzzerToggleMs = 0;

bool ledState    = false;
bool buzzerState = false;

// Debounce tombol pembatalan alarm (aktif LOW dengan INPUT_PULLUP)
bool     lastBtnReading   = HIGH;
bool     stableBtnState   = HIGH;
uint32_t lastDebounceMs   = 0;
volatile bool remoteCancelRequested = false;

void onRemoteCancel() {
  remoteCancelRequested = true;
}

TelemetryPayload buildPayload() {
  const auto& imu = fallDetector.data();
  const auto& vit = ppgVitals.data();
  const auto& gps = gpsModule.data();

  TelemetryPayload p{};
  p.level       = currentLevel;
  p.svm         = imu.svm;
  p.bpm         = vit.bpm;
  p.spo2        = vit.spo2;
  p.sbp         = vit.sbp;
  p.dbp         = vit.dbp;
  p.contactOk   = vit.contactOk;
  p.vitalsValid = vit.vitalsValid;
  p.bpmAbnormal = ppgVitals.isBpmAbnormal();
  p.bpAbnormal  = ppgVitals.isBpAbnormal();
  p.lat            = gps.lat;
  p.lon            = gps.lon;
  p.gpsHdop        = gps.hdop;
  p.gpsSatellites  = gps.satellites;
  p.gpsModuleAlive = gps.moduleAlive;
  p.gpsFix         = gps.hasFix;
  p.gpsLive        = gps.liveFix;
  p.uptimeSec      = millis() / 1000UL;
  return p;
}

void setOutputs(bool led, bool buzzer) {
  ledState = led;
  buzzerState = buzzer;
  digitalWrite(PIN_STATUS_LED, led ? HIGH : LOW);
  digitalWrite(PIN_BUZZER, buzzer ? HIGH : LOW);
}

void enterState(AlertLevel next, uint32_t nowMs) {
  currentLevel = next;
  levelEnterMs = nowMs;
  lastLedToggleMs = nowMs;
  lastBuzzerToggleMs = nowMs;

  if (next == ALERT_NORMAL) {
    setOutputs(false, false);
    fallDetector.reset();
    Serial.println(F("[STATE] -> NORMAL"));
  } else if (next == ALERT_LEVEL1_WASPADA) {
    setOutputs(true, true);
    Serial.println(F("[STATE] -> TINGKAT 1 (WASPADA) - Jeda pembatalan 30 detik"));
    iot.sendTelemetry(buildPayload());
  } else if (next == ALERT_LEVEL2_BAHAYA) {
    Serial.println(F("[STATE] -> TINGKAT 2 (BAHAYA) - Mengirim notifikasi"));
    TelemetryPayload p = buildPayload();
    const char* note = "";
    if (p.bpmAbnormal && !p.bpAbnormal) note = "Denyut nadi abnormal, tensi masih normal.";
    else if (!p.bpmAbnormal && p.bpAbnormal) note = "Estimasi tensi abnormal, nadi masih normal.";
    else if (!p.vitalsValid) note = "Sensor PPG belum stabil/kontak longgar.";
    iot.sendAlertNotification(p, note);
  } else if (next == ALERT_LEVEL3_DARURAT) {
    Serial.println(F("[STATE] -> TINGKAT 3 (DARURAT) - Nadi & Tensi sama-sama abnormal!"));
    lastLevel3AlertMs = nowMs;
    TelemetryPayload p = buildPayload();
    iot.sendAlertNotification(p, "DARURAT: Nadi dan estimasi tensi sama-sama abnormal! Segera hubungi layanan darurat/112.");
  }
}

void handleCancelAction(uint32_t nowMs, bool notifyIfEscalated) {
  if (currentLevel == ALERT_NORMAL) return;

  bool wasEscalated = (currentLevel >= ALERT_LEVEL2_BAHAYA);
  Serial.println(F("[ACTION] Alarm dibatalkan oleh pengguna/pendamping."));
  enterState(ALERT_NORMAL, nowMs);

  // Bunyi konfirmasi singkat
  digitalWrite(PIN_BUZZER, HIGH);
  delay(80);
  digitalWrite(PIN_BUZZER, LOW);

  if (notifyIfEscalated && wasEscalated) {
    TelemetryPayload p = buildPayload();
    iot.sendAlertNotification(p, "Alarm darurat telah dibatalkan / ditangani secara manual.");
  }
}

void pollCancelButton(uint32_t nowMs) {
  bool reading = digitalRead(PIN_CANCEL_BTN);
  if (reading != lastBtnReading) {
    lastDebounceMs = nowMs;
    lastBtnReading = reading;
  }

  if ((nowMs - lastDebounceMs) > 40UL && reading != stableBtnState) {
    stableBtnState = reading;
    if (stableBtnState == LOW) {
      handleCancelAction(nowMs, true);
    }
  }

  if (remoteCancelRequested) {
    remoteCancelRequested = false;
    handleCancelAction(nowMs, false);
  }
}

void updateAlarmOutputs(uint32_t nowMs) {
  switch (currentLevel) {
    case ALERT_NORMAL: {
      // Kedip singkat tiap 3 detik sebagai tanda perangkat hidup
      uint32_t phase = nowMs % 3000UL;
      digitalWrite(PIN_STATUS_LED, (phase < 60UL) ? HIGH : LOW);
      digitalWrite(PIN_BUZZER, LOW);
      break;
    }
    case ALERT_LEVEL1_WASPADA: {
      // Bunyi tiap 500 ms selama 30 detik hitung mundur
      if ((nowMs - lastBuzzerToggleMs) >= 500UL) {
        lastBuzzerToggleMs = nowMs;
        buzzerState = !buzzerState;
        ledState = buzzerState;
        setOutputs(ledState, buzzerState);
      }
      break;
    }
    case ALERT_LEVEL2_BAHAYA: {
      // LED menyala terus, buzzer pola peringatan sedang (300 ms ON / 1200 ms OFF)
      uint32_t phase = (nowMs - levelEnterMs) % 1500UL;
      setOutputs(true, (phase < 300UL));
      break;
    }
    case ALERT_LEVEL3_DARURAT: {
      // Strobe cepat & bunyi darurat cepat (200 ms ON / 200 ms OFF)
      if ((nowMs - lastBuzzerToggleMs) >= 200UL) {
        lastBuzzerToggleMs = nowMs;
        buzzerState = !buzzerState;
        setOutputs(buzzerState, buzzerState);
      }
      break;
    }
  }
}

void setup() {
  Serial.begin(115200);
  delay(100);
  Serial.println(F("\n=== Smart Fall Detection & Emergency Alert (Wemos D1 Mini) ==="));

  pinMode(PIN_CANCEL_BTN, INPUT_PULLUP);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_STATUS_LED, OUTPUT);
  setOutputs(false, false);

  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  Wire.setClock(400000);

  if (fallDetector.begin()) {
    Serial.println(F("[IMU] MPU6050 siap (±16g, ±1000 deg/s)."));
  } else {
    Serial.println(F("[IMU] GAGAL mendeteksi MPU6050 di 0x68!"));
  }

  if (ppgVitals.begin()) {
    Serial.println(F("[PPG] MAX30102 siap (Nadi, SpO2, & Estimasi Tensi)."));
  } else {
    Serial.println(F("[PPG] GAGAL mendeteksi MAX30102 di 0x57!"));
  }

  gpsModule.begin();
  Serial.println(F("[GPS] GY-NEO6M NEO-6 V2 serial siap (9600 bps, D5=RX, D6=TX)."));

  iot.begin(onRemoteCancel);
  enterState(ALERT_NORMAL, millis());
}

void loop() {
  uint32_t nowMs = millis();

  // 1. Baca tombol batal & sensor non-blocking
  pollCancelButton(nowMs);
  ppgVitals.update(nowMs);
  gpsModule.update(nowMs);

  // 2. Sampling MPU6050 pada 100 Hz
  if ((nowMs - lastImuMs) >= IMU_SAMPLE_MS) {
    lastImuMs = nowMs;
    bool fallTriggered = fallDetector.update(nowMs);
    if (fallTriggered && currentLevel == ALERT_NORMAL) {
      enterState(ALERT_LEVEL1_WASPADA, nowMs);
    }
  }

  // 3. Logika eskalasi 3 tingkat
  if (currentLevel == ALERT_LEVEL1_WASPADA) {
    if ((nowMs - levelEnterMs) >= ALERT_CANCEL_WINDOW_MS) {
      // Jeda 30 detik habis -> cek kondisi fisiologis (Nadi & Tensi)
      bool bothAbnormal = ppgVitals.isBpmAbnormal() && ppgVitals.isBpAbnormal();
      enterState(bothAbnormal ? ALERT_LEVEL3_DARURAT : ALERT_LEVEL2_BAHAYA, nowMs);
    }
  } else if (currentLevel == ALERT_LEVEL2_BAHAYA) {
    // Auto-eskalasi ke Tingkat 3 jika kemudian nadi & tensi sama-sama abnormal
    if (ppgVitals.isBpmAbnormal() && ppgVitals.isBpAbnormal()) {
      enterState(ALERT_LEVEL3_DARURAT, nowMs);
    }
  } else if (currentLevel == ALERT_LEVEL3_DARURAT) {
    // Kirim notifikasi berulang tiap LEVEL3_REPEAT_MS
    if ((nowMs - lastLevel3AlertMs) >= LEVEL3_REPEAT_MS) {
      lastLevel3AlertMs = nowMs;
      TelemetryPayload p = buildPayload();
      iot.sendAlertNotification(p, "PENGULANGAN DARURAT: Kondisi nadi & tensi masih abnormal!");
    }
  }

  // 4. Perbarui indikator buzzer & LED
  updateAlarmOutputs(nowMs);

  // 5. Layanan IoT (WebServer lokal, reconnect Wi-Fi, & telemetri berkala)
  TelemetryPayload latest = buildPayload();
  iot.loop(latest);

  if ((nowMs - lastTelemetryMs) >= IOT_TELEMETRY_MS) {
    lastTelemetryMs = nowMs;
    iot.sendTelemetry(latest);

    const auto& v = ppgVitals.data();
    const auto& im = fallDetector.data();
    const auto& g = gpsModule.data();
    const char* gpsState = g.liveFix ? "LIVE" : (g.hasFix ? "CACHE" : (g.moduleAlive ? "WAIT" : "NO_UART"));
    Serial.printf("[MON] Lvl:%d | SVM:%.2fg | Contact:%d | Valid:%d | BPM:%.0f | SpO2:%.0f%% | BP:%.0f/%.0f | GPS:%s(%lu sat)\n",
                  (int)currentLevel, im.svm, v.contactOk, v.vitalsValid, v.bpm, v.spo2, v.sbp, v.dbp,
                  gpsState, (unsigned long)g.satellites);
  }
}
