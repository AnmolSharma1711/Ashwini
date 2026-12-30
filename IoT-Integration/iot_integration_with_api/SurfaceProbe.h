#pragma once

#include <Wire.h>
#include <math.h>

// Melexis MLX90614, default SMBus address. Verify packet error codes before
// using either channel. Reading RAM does not alter emissivity or calibration.
class SurfaceProbe {
 public:
  bool read(float &target, float &sensor) {
    target = sensor = NAN;
    float ambient, object;
    if (!word(0x06, ambient) || !word(0x07, object)) return false;
    sensor = ambient;
    target = object;
    return true;
  }

  // Read-only diagnostic. No EEPROM writes, including on a bad packet.
  bool settings(uint16_t &emissivity, uint16_t &config) {
    return rawWord(0x24, emissivity) && rawWord(0x25, config);
  }

  static uint8_t pec(uint8_t reg, uint8_t low, uint8_t high) {
    const uint8_t bytes[] = {0xB4, reg, 0xB5, low, high};
    uint8_t crc = 0;
    for (uint8_t b : bytes) {
      crc ^= b;
      for (int bit = 0; bit < 8; ++bit)
        crc = uint8_t((crc << 1) ^ ((crc & 0x80) ? 0x07 : 0));
    }
    return crc;
  }

 private:
  bool word(uint8_t reg, float &out) {
    uint16_t raw;
    if (!rawWord(reg, raw) || (raw & 0x8000)) return false;
    out = raw * 0.02f - 273.15f;
    return out > -40 && out < 125;
  }

  bool rawWord(uint8_t reg, uint16_t &out) {
    for (int attempt = 0; attempt < 3; ++attempt) {
      if (attempt) delay(10);
      Wire.beginTransmission(0x5A);
      Wire.write(reg);
      if (Wire.endTransmission(false) != 0) continue;
      if (Wire.requestFrom(uint8_t(0x5A), size_t(3), true) != 3) continue;
      const uint8_t lo = Wire.read(), hi = Wire.read(), check = Wire.read();
      if (check != pec(reg, lo, hi)) continue;
      out = (uint16_t(hi) << 8) | lo;
      return true;
    }
    return false;
  }
};

// A warm-target and stability check for this prototype. It cannot identify
// skin, infer core temperature or distinguish a person from another warm object.
struct SurfaceWindow {
  uint8_t count = 0;
  float values[7] = {};

  float add(float target, float sensor) {
    // If the target cannot be distinguished from the sensor surroundings,
    // omit the surface number rather than saving an unattended room reading.
    if (!isfinite(target) || !isfinite(sensor) || target - sensor < 2.0f) {
      count = 0;
      return NAN;
    }
    if (count == 7) {
      for (int i = 1; i < 7; ++i) values[i-1] = values[i];
      --count;
    }
    values[count++] = target;
    if (count < 7) return NAN;
    float low = values[0], high = low, total = 0;
    for (float value : values) {
      low = fminf(low, value);
      high = fmaxf(high, value);
      total += value;
    }
    if (high - low > 0.4f) return NAN;
    return (total - high - low) / 5;
  }
};
