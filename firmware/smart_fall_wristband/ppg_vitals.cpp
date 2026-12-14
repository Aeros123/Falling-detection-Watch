#include "ppg_vitals.h"
#include "config.h"
#include <Wire.h>
#include <MAX30105.h>
#include <math.h>

namespace {
MAX30105 particleSensor;
}

bool PpgVitals::begin() {
  if (!particleSensor.begin(Wire, I2C_SPEED_FAST)) {
    _data.sensorReady = false;
    return false;
  }

  // Konfigurasi optimal wearable PPG: 400 Hz internal / sampleAverage 4 = 100 Hz efektif
  byte ledBrightness = 60;  // 0..255 (~12 mA, hemat daya namun sinyal kuat)
  byte sampleAverage = 4;
  byte ledMode       = 2;   // 2 = Red + IR (untuk BPM, SpO2, & fitur gelombang PPG)
  int  sampleRate    = 400;
  int  pulseWidth    = 411; // 18-bit ADC
  int  adcRange      = 4096;

  particleSensor.setup(ledBrightness, sampleAverage, ledMode, sampleRate, pulseWidth, adcRange);
  particleSensor.setPulseAmplitudeRed(0x24);
  particleSensor.setPulseAmplitudeIR(0x24);

  _data.sensorReady = true;
  return true;
}

void PpgVitals::update(uint32_t nowMs) {
  if (!_data.sensorReady) return;

  particleSensor.check();
  while (particleSensor.available()) {
    uint32_t red = particleSensor.getFIFORed();
    uint32_t ir  = particleSensor.getFIFOIR();
    particleSensor.nextSample();
    processSample(ir, red, nowMs);
  }

  // Tandai kedaluwarsa jika > 6 detik tidak ada ketukan valid
  if (_data.vitalsValid && (nowMs - _lastBeatMs) > 6000UL) {
    _data.vitalsValid = false;
  }
}

void PpgVitals::processSample(uint32_t ir, uint32_t red, uint32_t nowMs) {
  _data.rawIr = ir;
  _data.rawRed = red;

  if (ir < PPG_IR_CONTACT_MIN) {
    _data.contactOk = false;
    _data.vitalsValid = false;
    _dcInitialized = false;
    _cycleLen = 0;
    _histCount = 0;
    return;
  }
  _data.contactOk = true;

  if (!_dcInitialized) {
    _irDc = (float)ir;
    _redDc = (float)red;
    _acSmooth = 0.0f;
    _prevAc = 0.0f;
    _prevPrevAc = 0.0f;
    _cycleStartMs = nowMs;
    _cycleLen = 0;
    _cycleMinAc = 0.0f;
    _cycleMaxAc = 0.0f;
    _dcInitialized = true;
    return;
  }

  // Ekstraksi komponen DC (EMA lambat) dan AC terbalik
  // Pada PPG reflektif, puncak volume darah sistolik menurunkan pantulan IR -> dibalik agar positif
  _irDc  = 0.96f * _irDc + 0.04f * (float)ir;
  _redDc = 0.96f * _redDc + 0.04f * (float)red;

  float irAcRaw  = _irDc - (float)ir;
  float redAcRaw = _redDc - (float)red;

  // Low-pass filter ringan untuk menghaluskan gelombang sebelum ekstraksi fitur
  _acSmooth = 0.65f * _acSmooth + 0.35f * irAcRaw;

  _irAcSqSum  += irAcRaw * irAcRaw;
  _redAcSqSum += redAcRaw * redAcRaw;
  _rmsCount++;

  if (_cycleLen < MAX_CYCLE_SAMPLES) {
    _cycleAc[_cycleLen] = _acSmooth;
    if (_acSmooth > _cycleMaxAc || _cycleLen == 0) {
      _cycleMaxAc = _acSmooth;
      _peakIdxInCycle = _cycleLen;
    }
    if (_acSmooth < _cycleMinAc || _cycleLen == 0) {
      _cycleMinAc = _acSmooth;
    }
    _cycleLen++;
  }

  // Deteksi lembah (foot) sebagai awal siklus baru setelah melewati puncak sistolik
  float amp = _cycleMaxAc - _cycleMinAc;
  bool localMinima = (_prevAc < _prevPrevAc) && (_prevAc <= _acSmooth);
  uint32_t dtCycle = nowMs - _cycleStartMs;

  if (localMinima && dtCycle >= 320UL && _peakIdxInCycle > 2 && amp > 25.0f) {
    if (dtCycle <= 1500UL) {
      analyzeCompletedBeat(_cycleStartMs, nowMs);
    }
    // Reset buffer untuk siklus ketukan berikutnya
    _cycleStartMs = nowMs;
    _cycleLen = 1;
    _cycleAc[0] = _acSmooth;
    _cycleMinAc = _acSmooth;
    _cycleMaxAc = _acSmooth;
    _peakIdxInCycle = 0;
  } else if (dtCycle > 1800UL) {
    // Timeout siklus jika sinyal terlalu datar
    _cycleStartMs = nowMs;
    _cycleLen = 0;
    _cycleMinAc = _acSmooth;
    _cycleMaxAc = _acSmooth;
    _peakIdxInCycle = 0;
  }

  _prevPrevAc = _prevAc;
  _prevAc = _acSmooth;
}

void PpgVitals::analyzeCompletedBeat(uint32_t cycleStartMs, uint32_t cycleEndMs) {
  float ibiMs = (float)(cycleEndMs - cycleStartMs);
  float bpm = 60000.0f / ibiMs;
  if (bpm < 35.0f || bpm > 210.0f || _cycleLen < 12) return;

  // Cari indeks minimum (foot) sebelum puncak sistolik pada siklus
  uint16_t peakIdx = _peakIdxInCycle;
  if (peakIdx >= _cycleLen || peakIdx == 0) return;

  uint16_t footIdx = 0;
  float footVal = _cycleAc[0];
  for (uint16_t i = 1; i < peakIdx; i++) {
    if (_cycleAc[i] < footVal) {
      footVal = _cycleAc[i];
      footIdx = i;
    }
  }
  float peakVal = _cycleAc[peakIdx];
  float amp = peakVal - footVal;
  if (amp < 25.0f || peakIdx <= footIdx) return;

  // 1. Crest Time (T_up) = waktu dari foot ke puncak sistolik
  float samplePeriodMs = ibiMs / (float)_cycleLen;
  float crestTimeMs = (float)(peakIdx - footIdx) * samplePeriodMs;
  float tupRatio = constrain(crestTimeMs / ibiMs, 0.08f, 0.50f);

  // 2. Pulse Width @ 50% amplitudo (W50)
  float halfLevel = footVal + 0.50f * amp;
  uint16_t aboveCount = 0;
  for (uint16_t i = 0; i < _cycleLen; i++) {
    if (_cycleAc[i] >= halfLevel) aboveCount++;
  }
  float pulseWidthMs = (float)aboveCount * samplePeriodMs;
  float pwRatio = constrain(pulseWidthMs / ibiMs, 0.15f, 0.75f);

  // 3. Perfusion Index & SpO2 dari rasio AC/DC
  _data.crestTimeMs  = crestTimeMs;
  _data.pulseWidthMs = pulseWidthMs;
  _data.perfusionPct = (_irDc > 1.0f) ? (amp / _irDc) * 100.0f : 0.0f;

  if (_rmsCount > 10 && _irAcSqSum > 1.0f && _redDc > 1.0f && _irDc > 1.0f) {
    float irRms  = sqrtf(_irAcSqSum / _rmsCount);
    float redRms = sqrtf(_redAcSqSum / _rmsCount);
    float R = (redRms / _redDc) / (irRms / _irDc);
    _data.spo2 = constrain(110.0f - 25.0f * R, 70.0f, 100.0f);
    _irAcSqSum = 0.0f;
    _redAcSqSum = 0.0f;
    _rmsCount = 0;
  }

  _lastBeatMs = cycleEndMs;
  updateBpEstimate(bpm, tupRatio, pwRatio);
}

void PpgVitals::updateBpEstimate(float bpm, float tupRatio, float pwRatio) {
  // Model regresi fitur morfologi PPG terkalibrasi (indikator non-medis):
  // Tekanan darah lebih tinggi cenderung berkorelasi dengan waktu naik lebih curam
  // (tupRatio lebih kecil), lebar pulsa berubah, dan peningkatan denyut jantung.
  float dBpm = bpm - CAL_BPM_BASE;
  float dTup = CAL_TUP_RATIO_BASE - tupRatio;
  float dPw  = pwRatio - CAL_PW_RATIO_BASE;

  float sbpRaw = CAL_SBP_BASE_MMHG + (0.45f * dBpm) + (180.0f * dTup) + (55.0f * dPw);
  float dbpRaw = CAL_DBP_BASE_MMHG + (0.28f * dBpm) + (105.0f * dTup) + (35.0f * dPw);

  sbpRaw = constrain(sbpRaw, 70.0f, 220.0f);
  dbpRaw = constrain(dbpRaw, 40.0f, 130.0f);
  if (sbpRaw < dbpRaw + 15.0f) sbpRaw = dbpRaw + 15.0f;

  _bpmHist[_histIdx] = bpm;
  _sbpHist[_histIdx] = sbpRaw;
  _dbpHist[_histIdx] = dbpRaw;
  _histIdx = (_histIdx + 1) % HIST_SIZE;
  if (_histCount < HIST_SIZE) _histCount++;

  _data.bpm  = medianOfBuffer(_bpmHist, _histCount);
  _data.sbp  = medianOfBuffer(_sbpHist, _histCount);
  _data.dbp  = medianOfBuffer(_dbpHist, _histCount);
  _data.vitalsValid = (_histCount >= 3);
}

float PpgVitals::medianOfBuffer(const float* buf, uint8_t count) const {
  if (count == 0) return 0.0f;
  float tmp[HIST_SIZE];
  for (uint8_t i = 0; i < count; i++) tmp[i] = buf[i];
  for (uint8_t i = 1; i < count; i++) {
    float key = tmp[i];
    int8_t j = (int8_t)i - 1;
    while (j >= 0 && tmp[j] > key) {
      tmp[j + 1] = tmp[j];
      j--;
    }
    tmp[j + 1] = key;
  }
  return tmp[count / 2];
}

bool PpgVitals::isBpmAbnormal() const {
  if (!_data.contactOk || !_data.vitalsValid) return false;
  return (_data.bpm < BPM_MIN_NORMAL) || (_data.bpm > BPM_MAX_NORMAL);
}

bool PpgVitals::isBpAbnormal() const {
  if (!_data.contactOk || !_data.vitalsValid) return false;
  bool sbpOut = (_data.sbp <= SBP_MIN_NORMAL) || (_data.sbp >= SBP_MAX_NORMAL);
  bool dbpOut = (_data.dbp <= DBP_MIN_NORMAL) || (_data.dbp >= DBP_MAX_NORMAL);
  return sbpOut || dbpOut;
}
