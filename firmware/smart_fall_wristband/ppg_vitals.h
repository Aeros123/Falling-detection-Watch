#pragma once
#include <Arduino.h>

struct VitalsData {
  float    bpm;           // Denyut nadi (BPM)
  float    spo2;          // Saturasi oksigen (%)
  float    sbp;           // Estimasi tekanan sistolik (mmHg) - indikator non-medis
  float    dbp;           // Estimasi tekanan diastolik (mmHg) - indikator non-medis
  float    crestTimeMs;   // Waktu naik gelombang PPG (foot -> systolic peak)
  float    pulseWidthMs;  // Lebar pulsa 50% (ms)
  float    perfusionPct;  // Indeks perfusi (%)
  uint32_t rawIr;
  uint32_t rawRed;
  bool     sensorReady;
  bool     contactOk;     // True jika sensor menempel baik pada kulit
  bool     vitalsValid;   // True jika sudah ada >= 3 ketukan valid terbaru
};

class PpgVitals {
public:
  bool begin();
  // Panggil sesering mungkin (FIFO MAX30102 dibaca non-blocking)
  void update(uint32_t nowMs);

  const VitalsData& data() const { return _data; }
  bool isBpmAbnormal() const;
  bool isBpAbnormal() const;

private:
  void processSample(uint32_t ir, uint32_t red, uint32_t nowMs);
  void analyzeCompletedBeat(uint32_t cycleStartMs, uint32_t cycleEndMs);
  void updateBpEstimate(float bpm, float tupRatio, float pwRatio);
  float medianOfBuffer(const float* buf, uint8_t count) const;

  VitalsData _data{};

  // Pelacakan komponen DC & AC sinyal PPG
  float _irDc = 0.0f;
  float _redDc = 0.0f;
  float _acSmooth = 0.0f;
  float _prevAc = 0.0f;
  float _prevPrevAc = 0.0f;
  bool  _dcInitialized = false;

  // Buffer 1 siklus detak (100 Hz -> maks ~2.0 detik = 200 sampel)
  static constexpr uint16_t MAX_CYCLE_SAMPLES = 200;
  float    _cycleAc[MAX_CYCLE_SAMPLES]{};
  uint16_t _cycleLen = 0;

  // Pelacak ketukan & RMS AC untuk SpO2
  float    _irAcSqSum = 0.0f;
  float    _redAcSqSum = 0.0f;
  uint16_t _rmsCount = 0;

  uint32_t _lastBeatMs   = 0;
  uint32_t _cycleStartMs = 0;
  float    _cycleMinAc = 0.0f;
  float    _cycleMaxAc = 0.0f;
  uint16_t _peakIdxInCycle = 0;

  // Filter median 5 ketukan terakhir
  static constexpr uint8_t HIST_SIZE = 5;
  float   _bpmHist[HIST_SIZE]{};
  float   _sbpHist[HIST_SIZE]{};
  float   _dbpHist[HIST_SIZE]{};
  uint8_t _histCount = 0;
  uint8_t _histIdx   = 0;
};
