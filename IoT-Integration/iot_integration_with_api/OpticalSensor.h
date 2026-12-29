#pragma once

#include <Wire.h>
#include <MAX30105.h>

// Both families acknowledge 0x57, but their FIFO layouts and controls differ.
// MAX30100 registers follow the Analog Devices datasheet, tables 1 through 6.
class OpticalSensor {
 public:
  enum class Result { WAITING, SAMPLE, BAD_SIGNAL, IO_ERROR };

  uint8_t identify() {
    uint8_t id = 0;
    if (!readRegisters(0xFF, &id, 1)) return 0;
    return id;
  }

  bool begin() {
    part = identify();
    if (part == 0x15) {
      if (!modern.begin(Wire, I2C_SPEED_STANDARD)) return false;
      modern.setup(60, 4, 2, 100, 411, 4096);
      modern.clearFIFO();
      while (modern.available()) modern.nextSample();
      return true;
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
      modern.check();
      if (!modern.available()) return Result::WAITING;
      ir = modern.getFIFOIR();
      redValue = modern.getFIFORed();
      modern.nextSample();
      if (ir < 50000 || redValue < 1000 || ir >= 262140 || redValue >= 262140)
        return Result::BAD_SIGNAL;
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
  MAX30105 modern;

  bool writeRegister(uint8_t reg, uint8_t value) {
    Wire.beginTransmission(0x57);
    Wire.write(reg);
    Wire.write(value);
    return Wire.endTransmission() == 0;
  }

  bool readRegisters(uint8_t reg, uint8_t *data, size_t length) {
    Wire.beginTransmission(0x57);
    Wire.write(reg);
    if (Wire.endTransmission(false) != 0) return false;
    if (Wire.requestFrom(uint8_t(0x57), length, true) != length) return false;
    for (size_t i = 0; i < length; ++i) data[i] = Wire.read();
    return true;
  }
};
