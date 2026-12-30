# ESP32 monitor setup

This prototype estimates pulse and oxygen saturation from optical samples. Its optional infrared sensor measures object surface temperature. These readings have not been validated for clinical use. Use a test patient and compare results with independent reference equipment. Do not use this project for diagnosis or treatment. Blood pressure requires separate manual entry.

## Hardware and wiring

The sensor update targets a classic ESP32 Dev Module with 4 MB flash and the default partition scheme. Confirm the chip and flash capacity before using a binary. ESP32-S2, S3, C3 and other variants require a compatible build and pin map. The USB adapter model alone does not identify the microcontroller.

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
3. In `IoT-Integration/iot_integration_with_api`, create the ignored `secrets.h` from the example. Set the matching device token and PEM root certificates trusted for the backend hostname. Keep HTTPS verification enabled. Keep this header, any archive containing it and built firmware private.
   - For automatic connection, uncomment the three direct Wi-Fi lines in the private header and set the SSID and password for a 2.4 GHz network. With `ASHWINI_DIRECT_WIFI` defined, the ESP32 connects at boot, retries after a disconnect and skips the setup hotspot. A network change requires updating the private header and rebuilding.
   - For interactive setup, leave those lines commented out and supply a separate random setup password. This mode requires WiFiManager.
4. The tested build uses Arduino CLI 1.3.1, Espressif Arduino ESP32 2.0.17, board `esp32:esp32:esp32:PartitionScheme=default`, SparkFun MAX3010x Pulse and Proximity Sensor Library 1.1.2, ArduinoJson 7.4.2, WiFiManager 2.0.17 (interactive setup only), BusIO 1.17.4, SSD1306 2.5.18 and GFX 2.0.1. Keep all sketch headers together. The included `SurfaceProbe.h` reads the MLX90614 over Wire and verifies its packet error codes.
5. Compile with `arduino-cli compile --fqbn esp32:esp32:esp32:PartitionScheme=default IoT-Integration/iot_integration_with_api` in an environment with those dependencies. A combined ESP32 image includes the bootloader and partition table at their proper offsets. Use only a compatible board with a backup of existing firmware. Writing a combined image at 0x0 overwrites existing firmware and may reset stored settings.
6. When ready to program the board, use a USB data cable and the matching serial driver. A CP2102 interface uses the [Silicon Labs VCP driver](https://www.silabs.com/software-and-tools/usb-to-uart-bridge-vcp-drivers). Check the assigned COM port in Device Manager before upload.

## First capture

1. Watch the serial monitor at 115200 baud. Check for optical ID `0x11` or `0x15`. In direct mode, turn on the configured network. In interactive mode with no saved network, join **Ashwini-ESP32-Setup** with the private setup password and open http://192.168.4.1. Both modes need internet access with DNS, NTP and HTTPS. Wait for **Portal connected** and **Ready for capture**. If the display is blank, check the same messages in the serial monitor.
2. In reception, start a new or returning test visit. Open **Monitoring → Device**. A completed visit is excluded. An online indicator means the backend heard from a monitor recently. It does not verify sensor contact.
3. Cover the optical sensor with a still fingertip. Aim the optional infrared sensor at skin according to the breakout's field of view. Choose **Start device measurement**. The monitor checks a rolling four-second sample window once per second. It removes linear drift, smooths the two optical channels and checks that they vary together before running the Maxim estimator. It requires two consistent, non-overlapping windows supported by the intervening estimates. The server accepts a matching submission for up to 60 seconds.
4. Verify the patient identity, reading time and device source. If the signal is missing or unstable, repeat the capture. An unavailable temperature is omitted. Do not substitute an old reading. Complete the examination after reviewing the result.
5. Confirm the same values in the doctor view and patient history. Check a no-contact attempt separately. It should fail without creating a zero reading. Existing history stays visible with its original timestamp.

## Live preview in reception

During a scan the existing optical module supplies all four features. The ESP32 samples both channels at 25 Hz and queues an update roughly once per second. HTTPS and polling add latency. A slow network can skip updates. Final measurement upload works independently of preview delivery.

| Display | How to read it |
| --- | --- |
| Live PPG waveform | The latest four seconds of filtered, inverted infrared samples. Vertical scale adjusts to the samples. |
| Signal quality | A placement aid based on signal strength, red/IR agreement and consistent peak spacing. It cannot assess the patient's health. |
| Perfusion index | Estimated median peak-to-trough excursion divided by average infrared level, expressed as a percentage. This prototype lacks calibration against a reference device. |
| Pulse interval | Median time between detected optical peaks. Samples are 40 ms apart. This is unsuitable for ECG or diagnostic rhythm analysis. |

Keep the finger still through the optical scan. Missing or weak signals leave estimates blank. When the display switches to surface temperature, aim the silver IR window at bare skin. The firmware requires seven stable readings within 0.4 °C and at least 2 °C above the sensor temperature. This check can reject a valid target or accept another warm object. The result is a surface measurement only. The USB diagnostic command `T` during startup checks this sensor locally.

## Reading the display during a capture

The red emitter runs only while sampling. The OLED shows elapsed seconds and the raw infrared (IR) and red (R) sensor counts. These are signal diagnostics, not pulse or oxygen readings. On MAX30102/05 hardware the monitor adjusts the ADC range when the signal stays weak or near clipping. Each change discards the current set of samples.

| Message | Meaning |
| --- | --- |
| Cover sensor fully | The returned light is too weak. Check that the finger covers the optical window. |
| Adjusting range | Wait while the optical receiver settles. |
| Signal saturated | Reduce stray light and reposition the finger. |
| Check sample rate / Sample gap | Check power and I²C wiring. The monitor rejected a timing error. |
| Check contact | Both optical signals need a consistent shared waveform. Check placement and keep the finger still. |
| Pulse not clear / SpO2 not clear | The estimator could not resolve a signal. |
| Checking repeat / Readings varying | Hold still for another independent sample window. |

### Optional USB signal check

Open the serial monitor at 115200 baud. After reset, send a capital `D` during the first 2.5 seconds after module detection. This runs a local test for up to 30 seconds before Wi-Fi starts. The diagnostic stream includes raw optical data. Keep it private. The firmware discards the test result and reconnects to reception automatically. Use **Start device measurement** for a separate capture that can be saved to the selected visit.

## Troubleshooting

- **No recent heartbeat** means there has been no authenticated contact within 20 seconds. Check Wi-Fi, device ID, token and power. A sleeping web service can take longer to wake.
- **HTTP 401/403** indicates rejected credentials. **404** means the device or resource could not be found. **409** indicates an overlapping, expired, cancelled or mismatched request.
- **Negative HTTP status** indicates a connection or TLS error. Check clock synchronization and the current trusted roots.
- **No contact** or **unstable** means there was no reliable pair of windows. Check placement and wiring. Do not substitute random, stale or default values.

See the [integration contract](IOT_INTEGRATION.md) and [SparkFun sensor example](https://github.com/sparkfun/SparkFun_MAX3010x_Sensor_Library/blob/master/examples/Example8_SPO2/Example8_SPO2.ino).
