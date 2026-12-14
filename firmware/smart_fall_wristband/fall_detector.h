#pragma once
#include <Arduino.h>

enum FallStage {
  IMU_IDLE = 0,
  IMU_FREEFALL_ARMED,
  IMU_IMPACT_SETTLE,
  IMU_POST_FALL_STILL
};

struct ImuData {
  float ax, ay, az;       // g
  float gx, gy, gz;       // deg/s
  float svm;              // Resultan percepatan (g)
  float gyroMag;          // Resultan kecepatan sudut (deg/s)
  float deltaAngleDeg;    // Perubahan orientasi dari sebelum jatuh
  bool  imuReady;
};

class FallDetector {
public:
  bool begin();
  // Panggil setiap IMU_SAMPLE_MS (10 ms). Mengembalikan true tepat saat jatuh terkonfirmasi.
  bool update(uint32_t nowMs);
  void reset();

  const ImuData& data() const { return _data; }
  FallStage stage() const { return _stage; }

private:
  bool readRawMpu6050();
  void writeReg(uint8_t reg, uint8_t val);
  float computeAngleDeg(const float v1[3], const float v2[3]) const;

  ImuData   _data{};
  FallStage _stage = IMU_IDLE;

  uint32_t _freefallTimeMs = 0;
  uint32_t _stageStartMs   = 0;
  uint32_t _stillSamples   = 0;
  uint32_t _totalSamples   = 0;

  float _preFallVec[3] = {0.0f, 0.0f, 1.0f};
  float _avgVec[3]     = {0.0f, 0.0f, 1.0f};
};
