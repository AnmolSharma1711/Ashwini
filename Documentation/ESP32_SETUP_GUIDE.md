# ESP32 monitor setup

This prototype estimates pulse and oxygen saturation from optical samples. Its optional infrared sensor measures object surface temperature. These readings have not been validated for clinical use. Use a test patient and compare results with independent reference equipment. Do not use this project for diagnosis or treatment. Blood pressure requires separate manual entry.

## Hardware and wiring

The supplied build targets a classic ESP32 Dev Module with 4 MB flash. Confirm the chip and flash capacity before using a binary. ESP32-S2, S3, C3 and other variants require a compatible build and pin map. The USB adapter model alone does not identify the microcontroller.

Disconnect power before wiring. The sketch uses the 3.3 V I²C bus at 100 kHz with SDA on GPIO 21, SCL on GPIO 22 and a common ground. Follow each breakout board's supply and logic specifications. Do not connect a 5 V pull-up to an ESP32 GPIO.

| Component | Address | Role |
| --- | --- | --- |
| MAX30100 breakout | 0x57 | Red and infrared samples, part ID 0x11 |
| MAX30102 or MAX30105 breakout | 0x57 | Red and infrared samples, part ID 0x15 |
| MLX90614 | 0x5A | Optional surface temperature |
| SSD1306 128 × 64 OLED | 0x3C or 0x3D | Optional status display |

The firmware reads register 0xFF and selects a separate FIFO driver for [MAX30100](https://www.analog.com/media/en/technical-documentation/data-sheets/MAX30100.pdf) versus MAX30102/MAX30105. The serial log shows the observed ID. Other IDs are rejected. Both paths supply 25 paired samples per second to the estimator. No hardware-specific calibration has been performed.

## Provisioning

1. Apply migrations. Sign in to the Django admin and open **Devices**. Use a unique hardware ID matching `secret_deviceId` in `keys.h`. Enable the device. Use the numeric database key for `REACT_APP_DEVICE_ID` in reception (default 1).
2. Generate a different random token for each board, for example with `python -c "import secrets; print(secrets.token_urlsafe(32))"`. Enter it in **New token**. A blank field on later edits keeps the current token. Existing environment-managed tokens take precedence.
3. In `IoT-Integration/iot_integration_with_api`, create the ignored `secrets.h` from the example. Use the matching device token, a separate random Wi-Fi setup password, and PEM root certificates trusted for the backend hostname. Keep HTTPS verification enabled. Do not publish this header or a built firmware image.
4. The tested build uses Arduino CLI 1.3.1, Espressif Arduino ESP32 2.0.17, board `esp32:esp32:esp32:PartitionScheme=huge_app`, SparkFun MAX3010x Pulse and Proximity Sensor Library 1.1.2, ArduinoJson 7.4.2, WiFiManager 2.0.17, Adafruit MLX90614 2.1.7, BusIO 1.17.4, SSD1306 2.5.18 and GFX 2.0.1.
5. Compile with `arduino-cli compile --fqbn esp32:esp32:esp32:PartitionScheme=huge_app IoT-Integration/iot_integration_with_api` in an environment with those dependencies. A combined ESP32 image includes the bootloader and partition table at their proper offsets. Use only a compatible board with a backup of existing firmware. Writing a combined image at 0x0 overwrites existing firmware and may reset stored settings.
6. When ready to program the board, use a USB data cable and the matching serial driver. A CP2102 interface uses the [Silicon Labs VCP driver](https://www.silabs.com/software-and-tools/usb-to-uart-bridge-vcp-drivers). Check the assigned COM port in Device Manager before upload.

## First capture

1. Watch the serial monitor at 115200 baud. Confirm the optical sensor is detected. If no network is saved, join **Ashwini-ESP32-Setup** with the private setup password and open http://192.168.4.1. Select a 2.4 GHz network with DNS, NTP and HTTPS access. Wait for clock synchronization and the connected message.
2. In reception, start a new or returning test visit. Open **Monitoring → Device**. A completed visit is excluded. An online indicator means the backend heard from a monitor recently. It does not verify sensor contact.
3. Cover the optical sensor with a still fingertip. Aim the optional infrared sensor at skin according to the breakout's field of view. Choose **Start device measurement**. The monitor needs two consistent four-second sample windows. The server accepts a matching submission for up to 60 seconds.
4. Verify the patient identity, reading time and device source. If the signal is missing or unstable, repeat the capture. An unavailable temperature is omitted. Do not substitute an old reading. Complete the examination after reviewing the result.
5. Confirm the same values in the doctor view and patient history. Check a no-contact attempt separately. It should fail without creating a zero reading. Existing history stays visible with its original timestamp.

## Troubleshooting

- **No recent heartbeat** means there has been no authenticated contact within 20 seconds. Check Wi-Fi, device ID, token and power. A sleeping web service can take longer to wake.
- **HTTP 401/403** indicates rejected credentials. **404** means the device or resource could not be found. **409** indicates an overlapping, expired, cancelled or mismatched request.
- **Negative HTTP status** indicates a connection or TLS error. Check clock synchronization and the current trusted roots.
- **No contact** or **unstable** means there was no reliable pair of windows. Check placement and wiring. Do not substitute random, stale or default values.

See the [integration contract](IOT_INTEGRATION.md) and [SparkFun sensor example](https://github.com/sparkfun/SparkFun_MAX3010x_Sensor_Library/blob/master/examples/Example8_SPO2/Example8_SPO2.ino).
