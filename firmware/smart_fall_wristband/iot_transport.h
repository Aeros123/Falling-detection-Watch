#pragma once
#include <Arduino.h>

enum AlertLevel {
  ALERT_NORMAL = 0,
  ALERT_LEVEL1_WASPADA = 1,
  ALERT_LEVEL2_BAHAYA  = 2,
  ALERT_LEVEL3_DARURAT = 3
};

struct TelemetryPayload {
  AlertLevel level;
  float      svm;
  float      bpm;
  float      spo2;
  float      sbp;
  float      dbp;
  bool       contactOk;
  bool       vitalsValid;
  bool       bpmAbnormal;
  bool       bpAbnormal;
  double     lat;
  double     lon;
  double     gpsHdop;
  uint32_t   gpsSatellites;
  bool       gpsModuleAlive;
  bool       gpsFix;
  bool       gpsLive;
  uint32_t   uptimeSec;
};

// Callback ketika tombol cancel ditekan lewat Web / Blynk
typedef void (*CancelCallback)();

class IotTransport {
public:
  void begin(CancelCallback onCancel);
  void loop(const TelemetryPayload& latest);

  bool sendAlertNotification(const TelemetryPayload& p, const char* reasonNote);
  void sendTelemetry(const TelemetryPayload& p);
  bool isWifiConnected() const;
  String localIp() const;

private:
  bool sendTelegramMessage(const String& text);
  bool postWebWebhook(const TelemetryPayload& p, const char* eventType);
  String buildJson(const TelemetryPayload& p, const char* eventType) const;
  String urlEncode(const String& s) const;

  TelemetryPayload _latest{};
  CancelCallback   _onCancel = nullptr;
  uint32_t         _lastWifiAttemptMs = 0;
};
