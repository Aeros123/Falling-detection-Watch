#include "gps_module.h"
#include "config.h"
#include <SoftwareSerial.h>
#include <TinyGPSPlus.h>
#include <stdio.h>

namespace {
SoftwareSerial gpsSerial(PIN_GPS_RX, PIN_GPS_TX);
TinyGPSPlus gps;
}

void GpsModule::begin() {
  gpsSerial.begin(GPS_BAUD);
  _data = GpsData{};
  snprintf(_data.utcTime, sizeof(_data.utcTime), "--:--:--");
  _startMs = millis();
  _diagWarned = false;
}

void GpsModule::update(uint32_t nowMs) {
  while (gpsSerial.available() > 0) {
    char c = (char)gpsSerial.read();
    if (gps.encode(c)) {
      if (gps.location.isValid() && gps.location.age() < 3000UL) {
        _data.lat = gps.location.lat();
        _data.lon = gps.location.lng();
        _data.hasFix = true;
        _data.liveFix = true;
        _lastFixMs = nowMs;
      }
      if (gps.satellites.isValid()) {
        _data.satellites = gps.satellites.value();
      }
      if (gps.hdop.isValid()) {
        _data.hdop = gps.hdop.hdop();
      }
      if (gps.altitude.isValid()) {
        _data.altitudeM = gps.altitude.meters();
      }
      if (gps.time.isValid()) {
        snprintf(_data.utcTime, sizeof(_data.utcTime), "%02u:%02u:%02u",
                 gps.time.hour(), gps.time.minute(), gps.time.second());
      }
    }
  }

  _data.charsProcessed   = gps.charsProcessed();
  _data.sentencesWithFix = gps.sentencesWithFix();
  _data.moduleAlive      = (_data.charsProcessed > 0);

  if (_data.hasFix) {
    _data.ageMs = nowMs - _lastFixMs;
    _data.liveFix = (_data.ageMs <= GPS_STALE_MS);
  } else {
    _data.liveFix = false;
  }

  if (!_diagWarned && (nowMs - _startMs) >= GPS_DIAG_TIMEOUT_MS) {
    _diagWarned = true;
    if (_data.charsProcessed < 10) {
      Serial.println(F("[GPS] PERINGATAN: Tidak ada data NMEA dari GY-NEO6M V2! Periksa kabel TX->D5, RX->D6, dan catu daya."));
    } else {
      Serial.printf("[GPS] GY-NEO6M V2 aktif (%lu bytes NMEA diterima), menunggu kunci satelit...\n",
                    (unsigned long)_data.charsProcessed);
    }
  }
}
