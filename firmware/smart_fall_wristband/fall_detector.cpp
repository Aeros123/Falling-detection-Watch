#include "fall_detector.h"
#include "config.h"
#include <Wire.h>
#include <math.h>

namespace {
constexpr uint8_t MPU_ADDR         = 0x68;
constexpr uint8_t REG_PWR_MGMT_1   = 0x6B;
constexpr uint8_t REG_SMPLRT_DIV   = 0x19;
constexpr uint8_t REG_CONFIG       = 0x1A;
constexpr uint8_t REG_GYRO_CONFIG  = 0x1B;
constexpr uint8_t REG_ACCEL_CONFIG = 0x1C;
constexpr uint8_t REG_ACCEL_XOUT_H = 0x3B;

// Skala untuk AFS_SEL = 3 (±16g) dan FS_SEL = 2 (±1000 deg/s)
constexpr float ACCEL_LSB_PER_G   = 2048.0f;
constexpr float GYRO_LSB_PER_DPS  = 32.8f;
} // namespace

void FallDetector::writeReg(uint8_t reg, uint8_t val) {
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(reg);
  Wire.write(val);
  Wire.endTransmission();
}

bool FallDetector::begin() {
  Wire.beginTransmission(MPU_ADDR);
  if (Wire.endTransmission() != 0) {
    _data.imuReady = false;
    return false;
  }

  writeReg(REG_PWR_MGMT_1, 0x01);   // Wake up, clock PLL X-gyro
  delay(50);
  writeReg(REG_SMPLRT_DIV, 0x09);   // 1 kHz / (1 + 9) = 100 Hz
  writeReg(REG_CONFIG, 0x03);       // DLPF ~44 Hz
  writeReg(REG_GYRO_CONFIG, 0x10);  // ±1000 deg/s
  writeReg(REG_ACCEL_CONFIG, 0x18); // ±16 g (penting agar puncak benturan tidak jenuh)

  _data.imuReady = true;
  reset();
  return true;
}

void FallDetector::reset() {
  _stage = IMU_IDLE;
  _stillSamples = 0;
  _totalSamples = 0;
}

bool FallDetector::readRawMpu6050() {
  Wire.beginTransmission(MPU_ADDR);
  Wire.write(REG_ACCEL_XOUT_H);
  if (Wire.endTransmission(false) != 0) return false;

  uint8_t received = Wire.requestFrom(MPU_ADDR, (uint8_t)14, (uint8_t)true);
  if (received < 14) return false;

  auto read16 = []() -> int16_t {
    return (int16_t)((Wire.read() << 8) | Wire.read());
  };

  int16_t rawAx = read16();
  int16_t rawAy = read16();
  int16_t rawAz = read16();
  (void)read16(); // suhu internal MPU6050 diabaikan
  int16_t rawGx = read16();
  int16_t rawGy = read16();
  int16_t rawGz = read16();

  _data.ax = rawAx / ACCEL_LSB_PER_G;
  _data.ay = rawAy / ACCEL_LSB_PER_G;
  _data.az = rawAz / ACCEL_LSB_PER_G;

  _data.gx = rawGx / GYRO_LSB_PER_DPS;
  _data.gy = rawGy / GYRO_LSB_PER_DPS;
  _data.gz = rawGz / GYRO_LSB_PER_DPS;

  _data.svm = sqrtf(_data.ax * _data.ax + _data.ay * _data.ay + _data.az * _data.az);
  _data.gyroMag = sqrtf(_data.gx * _data.gx + _data.gy * _data.gy + _data.gz * _data.gz);
  return true;
}

float FallDetector::computeAngleDeg(const float v1[3], const float v2[3]) const {
  float n1 = sqrtf(v1[0] * v1[0] + v1[1] * v1[1] + v1[2] * v1[2]);
  float n2 = sqrtf(v2[0] * v2[0] + v2[1] * v2[1] + v2[2] * v2[2]);
  if (n1 < 0.1f || n2 < 0.1f) return 0.0f;

  float dot = (v1[0] * v2[0] + v1[1] * v2[1] + v1[2] * v2[2]) / (n1 * n2);
  dot = constrain(dot, -1.0f, 1.0f);
  return acosf(dot) * 57.2957795f;
}

bool FallDetector::update(uint32_t nowMs) {
  if (!_data.imuReady || !readRawMpu6050()) return false;

  switch (_stage) {
    case IMU_IDLE: {
      // Lacak rata-rata vektor gravitasi sebelum jatuh (hanya saat relatif tenang)
      if (fabsf(_data.svm - 1.0f) < 0.35f) {
        _avgVec[0] = 0.90f * _avgVec[0] + 0.10f * _data.ax;
        _avgVec[1] = 0.90f * _avgVec[1] + 0.10f * _data.ay;
        _avgVec[2] = 0.90f * _avgVec[2] + 0.10f * _data.az;
      }

      if (_data.svm < FALL_FREEFALL_G) {
        _preFallVec[0] = _avgVec[0];
        _preFallVec[1] = _avgVec[1];
        _preFallVec[2] = _avgVec[2];
        _freefallTimeMs = nowMs;
        _stage = IMU_FREEFALL_ARMED;
      } else if (_data.svm > FALL_IMPACT_DIRECT_G && _data.gyroMag > FALL_GYRO_DPS) {
        // Pengaman jika fase jatuh bebas di pergelangan sangat singkat
        _preFallVec[0] = _avgVec[0];
        _preFallVec[1] = _avgVec[1];
        _preFallVec[2] = _avgVec[2];
        _stageStartMs = nowMs;
        _stage = IMU_IMPACT_SETTLE;
      }
      break;
    }

    case IMU_FREEFALL_ARMED: {
      if (_data.svm > FALL_IMPACT_G && _data.gyroMag > (FALL_GYRO_DPS * 0.7f)) {
        _stageStartMs = nowMs;
        _stage = IMU_IMPACT_SETTLE;
      } else if ((nowMs - _freefallTimeMs) > FALL_FREEFALL_WINDOW_MS) {
        _stage = IMU_IDLE;
      }
      break;
    }

    case IMU_IMPACT_SETTLE: {
      if ((nowMs - _stageStartMs) >= FALL_SETTLE_MS) {
        _stageStartMs = nowMs;
        _stillSamples = 0;
        _totalSamples = 0;
        _stage = IMU_POST_FALL_STILL;
      }
      break;
    }

    case IMU_POST_FALL_STILL: {
      _totalSamples++;
      bool isStill = (fabsf(_data.svm - 1.0f) < FALL_STILL_TOL_G) &&
                     (_data.gyroMag < FALL_STILL_GYRO_DPS);
      if (isStill) _stillSamples++;

      if ((nowMs - _stageStartMs) >= FALL_IMMOBILITY_MS) {
        float postVec[3] = {_data.ax, _data.ay, _data.az};
        _data.deltaAngleDeg = computeAngleDeg(_preFallVec, postVec);
        float stillRatio = (_totalSamples > 0) ? ((float)_stillSamples / _totalSamples) : 0.0f;

        reset();
        // Terkonfirmasi jatuh bila diam >= 75% jendela cek & terjadi perubahan orientasi
        if (stillRatio >= 0.75f && _data.deltaAngleDeg >= FALL_ANGLE_CHANGE_DEG) {
          return true;
        }
      }
      break;
    }
  }

  return false;
}
