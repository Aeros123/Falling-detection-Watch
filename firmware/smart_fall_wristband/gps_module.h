#pragma once
#include <Arduino.h>

struct GpsData {
  double   lat;
  double   lon;
  double   altitudeM;
  double   hdop;
  uint32_t satellites;
  uint32_t ageMs;
  uint32_t charsProcessed;
  uint32_t sentencesWithFix;
  bool     moduleAlive;   // True jika sudah ada data NMEA masuk dari GY-NEO6M V2
  bool     hasFix;        // True jika pernah mendapat koordinat valid (termasuk cache terakhir)
  bool     liveFix;       // True jika koordinat valid terbaru (<= GPS_STALE_MS)
  char     utcTime[12];   // Format "HH:MM:SS" UTC bila valid
};

class GpsModule {
public:
  void begin();
  void update(uint32_t nowMs);
  const GpsData& data() const { return _data; }

private:
  GpsData  _data{};
  uint32_t _startMs   = 0;
  uint32_t _lastFixMs = 0;
  bool     _diagWarned = false;
};
