#pragma once

#include <Wire.h>
#include <MAX30105.h>

// Both families acknowledge 0x57, but their FIFO layouts and controls differ.
// MAX30100 registers follow the Analog Devices datasheet, tables 1 through 6.
class OpticalSensor {
 public:
  enum class Result { WAITING, SAMPLE, BAD_SIGNAL, CLIPPED, ADJUSTING, IO_ERROR };

  const char *fault = "";
  bool diagnostic = false;
  uint8_t identify() {
    uint8_t id = 0;
    if (!readRegisters(0xFF, &id, 1)) return 0;
    return id;
  }

  bool begin() {
    fault = "";
    for (int tries = 0; tries < 5; ++tries) {
      part = identify();
      if (part == 0x11 || part == 0x15) break;
      delay(50);
    }
    if (part == 0x15) {
      if (!modern.begin(Wire, I2C_SPEED_STANDARD)) return false;
      range = 4096;
      weak = bright = 0;
      return configureModern();
    }
    if (part != 0x11) return false;
    // MAX30100 has no hardware averaging. Collect four 100 Hz samples per pair.
    if (!writeRegister(0x06, 0x40)) return false;
    uint8_t mode = 0x40;
    for (int i = 0; i < 20 && (mode & 0x40); ++i) {
      delay(5);
      if (!readRegisters(0x06, &mode, 1)) return false;
    }
    if (mode & 0x40) return false;
    return writeRegister(0x07, 0x47) &&  // high resolution, 100 Hz, 16 bit
           writeRegister(0x09, 0x44) &&  // red and IR current
           writeRegister(0x02, 0) && writeRegister(0x03, 0) && writeRegister(0x04, 0) &&
           writeRegister(0x06, 0x03);    // red + IR
  }

  Result next(uint32_t &ir, uint32_t &redValue) {
    if (part == 0x15) {
      // Read each pointer independently, as in the SparkFun driver.
      // Make a fresh transaction for FIFO data, with a STOP after its address.
      uint8_t wr, rd, lost = 0, raw[6];
      if (!readRegisters(0x06, &rd, 1) || !readRegisters(0x04, &wr, 1))
        return fail("Pointer I2C");
      // On this module 0x05 reports 1 on the very first fresh sample,
      // even 22 ms after a FIFO reset. A 32-deep FIFO at 25 Hz cannot
      // overflow in that time. Verify sequence, occupancy and timing directly.
      wr &= 31;
      rd &= 31;
      const uint8_t pending = (wr - rd) & 31;
      if (rd != expectedRead || pending > 5 || millis() - lastDrain > 200)
        return fail("FIFO discontinuity");
      if (!pending) return Result::WAITING;
      if (diagnostic && settling && !readRegisters(0x05, &lost, 1))
        return fail("Counter I2C");
      if (!readRegisters(0x07, raw, sizeof(raw), true)) return fail("Data I2C");
      expectedRead = (rd + 1) & 31;
      lastDrain = millis();
      redValue = unpack(raw);
      ir = unpack(raw + 3);
#ifdef ARDUINO
      if (diagnostic && settling)
        Serial.printf("Sample %lu wr=%u rd=%u lost=%u red=%lu ir=%lu\n", millis(), wr, rd, lost, redValue, ir);
#endif
      if (settling) { --settling; return Result::ADJUSTING; }

      // Change ADC range only after a persistent excursion. Discard every
      // window spanning a gain change. Never increase LED drive.
      bright = (ir > 235000 || redValue > 235000) ? bright + 1 : 0;
      weak = (ir >= 12000 && ir < 50000 && redValue < 100000) ? weak + 1 : 0;
      if ((bright >= 8 && range < 16384) || (weak >= 8 && range > 2048)) {
        range = bright >= 8 ? range * 2 : range / 2;
        weak = bright = 0;
        return configureModern() ? Result::ADJUSTING : fail("Range setup");
      }
      if (ir >= 262140 || redValue >= 262140) return Result::CLIPPED;
      if (ir < 50000 || redValue < 1000) return Result::BAD_SIGNAL;
      return Result::SAMPLE;
    }
    if (part != 0x11) return Result::IO_ERROR;
    uint8_t pointers[3];
    if (!readRegisters(0x02, pointers, 3) || pointers[1] != 0) return Result::IO_ERROR;
    if (((pointers[0] - pointers[2]) & 0x0F) < 4) return Result::WAITING;
    uint8_t data[16];
    if (!readRegisters(0x05, data, sizeof(data))) return Result::IO_ERROR;
    ir = redValue = 0;
    for (int i = 0; i < 16; i += 4) {
      uint16_t iSample = (uint16_t(data[i]) << 8) | data[i + 1];
      uint16_t rSample = (uint16_t(data[i + 2]) << 8) | data[i + 3];
      if (iSample < 5000 || rSample < 500 || iSample >= 65530 || rSample >= 65530)
        return Result::BAD_SIGNAL;
      ir += iSample;
      redValue += rSample;
    }
    ir /= 4;
    redValue /= 4;
    return Result::SAMPLE;
  }

  void stop() {
    if (part == 0x15) modern.shutDown();
    if (part == 0x11) writeRegister(0x06, 0x80);
    part = 0;
  }

 private:
  uint8_t part = 0;
  Result fail(const char *message) {
    fault = message;
    return Result::IO_ERROR;
  }
  MAX30105 modern;
  uint32_t lastDrain = 0;
  uint8_t expectedRead = 0;
  int range = 4096, weak = 0, bright = 0, settling = 0;

  static uint32_t unpack(const uint8_t *p) {
    return (uint32_t(p[0] & 3) << 16) | (uint32_t(p[1]) << 8) | p[2];
  }

  bool configureModern() {
    modern.setup(60, 4, 2, 100, 411, range);
    delay(10);
    modern.clearFIFO();
    lastDrain = millis();
    expectedRead = 0;
    settling = 6;
    uint8_t cfg[3];
    if (!readRegisters(0x08, cfg, 1) || !readRegisters(0x09, cfg+1, 1) ||
        !readRegisters(0x0A, cfg+2, 1)) return false;
#ifdef ARDUINO
    if (diagnostic)
      Serial.printf("Config FIFO=%02x mode=%02x pulse=%02x at %lu\n", cfg[0], cfg[1], cfg[2], millis());
#endif
    // Four samples averaged, SpO2 mode, 100 Hz, 18 bit.
    return (cfg[0] & 0xE0) == 0x40 && (cfg[1] & 0xC7) == 3 &&
           (cfg[2] & 0x1F) == 7;
  }

  bool writeRegister(uint8_t reg, uint8_t value) {
    Wire.beginTransmission(0x57);
    Wire.write(reg);
    Wire.write(value);
    return Wire.endTransmission() == 0;
  }

  bool readRegisters(uint8_t reg, uint8_t *data, size_t length, bool stop = false) {
    Wire.beginTransmission(0x57);
    Wire.write(reg);
    if (Wire.endTransmission(stop) != 0) return false;
    if (Wire.requestFrom(uint8_t(0x57), length, true) != length) return false;
    for (size_t i = 0; i < length; ++i) data[i] = Wire.read();
    return true;
  }
};
