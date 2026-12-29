// Ashwini ESP32 prototype. Optical estimates and surface temperature only.
// Do not use this prototype for clinical decisions.
#include <Wire.h>
#include <WiFi.h>
#include <WiFiManager.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Adafruit_MLX90614.h>
#include <MAX30105.h>
#include <time.h>
#include "keys.h"
#include "secrets.h"
#include <spo2_algorithm.h>

static_assert(sizeof(deviceToken) > 32, "A unique monitor token is required");
static_assert(sizeof(setupPassword) >= 9 && sizeof(setupPassword) <= 64, "Invalid AP password");
static_assert(sizeof(backendRootCA) > 600, "Supply the trusted root CA in secrets.h");

const String base = String(secret_serverUrl) + "/api/devices/" + secret_deviceId + "/";
const char *setupAP = "Ashwini-ESP32-Setup";
Adafruit_SSD1306 oled(128, 64, &Wire, -1, 100000, 100000);
Adafruit_MLX90614 thermometer;
MAX30105 pulse;
bool screenReady = false;
uint32_t infrared[100], red[100];
uint32_t nextPoll = 0, reconnectAt = 0, holdScreenUntil = 0;
String previousMessage;

void show(const String &message) {
  if (previousMessage == message) return;
  previousMessage = message;
  Serial.println(message);
  if (!screenReady) return;
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setTextColor(SSD1306_WHITE);
  oled.setCursor(0, 0);
  oled.println("ASHWINI | PROTOTYPE");
  oled.println();
  oled.println(message);
  oled.display();
}

bool responds(uint8_t address) {
  Wire.beginTransmission(address);
  return Wire.endTransmission() == 0;
}

void configureAP(WiFiManager *) {
  show("Wi-Fi setup\n" + String(setupAP) + "\n192.168.4.1");
}

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);
  Wire.setClock(100000);
  const uint8_t address = responds(0x3C) ? 0x3C : 0x3D;
  screenReady = responds(address) && oled.begin(SSD1306_SWITCHCAPVCC, address, false, false);
  Serial.printf("I2C OLED=%d MAX3010x=%d MLX90614=%d\n", screenReady, responds(0x57), responds(0x5A));
  show("Connecting Wi-Fi");
  WiFi.mode(WIFI_STA);
  WiFiManager manager;
  manager.setDebugOutput(false);
  manager.setAPCallback(configureAP);
  manager.setConfigPortalTimeout(180);
  if (!manager.autoConnect(setupAP, setupPassword)) {
    show("Wi-Fi setup timed out\nRestarting");
    delay(3000);
    ESP.restart();
  }
  WiFi.setAutoReconnect(true);
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  show("Syncing clock");
}

// A verified TLS connection is required for both command and result requests.
int exchangeJSON(const String &path, const String &body, String &reply) {
  WiFiClientSecure client;
  client.setCACert(backendRootCA);
  client.setHandshakeTimeout(8);
  HTTPClient http;
  http.setConnectTimeout(7000);
  http.setTimeout(9000);
  if (!http.begin(client, base + path)) return -1;
  http.addHeader("X-Device-Token", deviceToken);
  http.addHeader("Accept", "application/json");
  int code;
  if (body.length()) {
    http.addHeader("Content-Type", "application/json");
    code = http.POST(body);
  } else {
    code = http.GET();
    if (code == 200) reply = http.getString();
  }
  http.end();
  return code;
}

// Read a fresh object temperature only. No previous value or ambient substitute.
float surfaceTemperature() {
  if (!responds(0x5A) || !thermometer.begin(0x5A, &Wire)) return NAN;
  float sum = 0;
  for (int i = 0; i < 3; ++i) {
    const float t = thermometer.readObjectTempC();
    if (!isfinite(t) || t <= -40 || t >= 125) return NAN;
    sum += t;
    delay(120);
  }
  return sum / 3;
}

// SparkFun MAX3010x Example8 / Maxim algorithm uses 100 samples at 25 Hz.
// Require two consecutive, agreeing windows. Never submit zero or synthetic data.
const char *capture(uint32_t budgetMs, int32_t &bpm, int32_t &oxygen) {
  if (!responds(0x57) || !pulse.begin(Wire, I2C_SPEED_STANDARD)) return "sensor_missing";
  pulse.setup(60, 4, 2, 100, 411, 4096);
  show("Cover red sensor\nKeep finger still\nAim IR at skin");
  delay(250);
  pulse.clearFIFO();
  while (pulse.available()) pulse.nextSample();
  uint32_t started = millis(), lastSample = started, windowStart = started;
  int n = 0;
  int32_t previousBpm = 0, previousOxygen = 0;
  bool contact = false;
  while (millis() - started < budgetMs) {
    pulse.check();
    if (!pulse.available()) {
      if (millis() - lastSample > 1200) return "sensor_error";
      delay(4);
      continue;
    }
    uint32_t now = millis();
    const uint32_t ir = pulse.getFIFOIR(), r = pulse.getFIFORed();
    pulse.nextSample();
    if (now - lastSample > 160 || ir < 50000 || r < 1000 || ir >= 262140 || r >= 262140) {
      n = previousBpm = 0;
      lastSample = now;
      continue;
    }
    contact = true;
    lastSample = now;
    if (n == 0) windowStart = now;
    infrared[n] = ir;
    red[n++] = r;
    if (n != 100) continue;
    n = 0;
    if (now - windowStart < 3600 || now - windowStart > 4400) {
      previousBpm = 0;
      continue;
    }
    int8_t validOxygen = 0, validPulse = 0;
    maxim_heart_rate_and_oxygen_saturation(infrared, 100, red, &oxygen, &validOxygen, &bpm, &validPulse);
    if (!validPulse || !validOxygen || bpm <= 0 || oxygen <= 0 || oxygen > 100) {
      previousBpm = 0;
      continue;
    }
    if (previousBpm && abs(bpm - previousBpm) <= 8 && abs(oxygen - previousOxygen) <= 3) {
      bpm = (bpm + previousBpm + 1) / 2;
      oxygen = (oxygen + previousOxygen + 1) / 2;
      return nullptr;
    }
    previousBpm = bpm;
    previousOxygen = oxygen;
  }
  return contact ? "unstable" : "no_contact";
}

void measure(JsonDocument &command) {
  const uint32_t remaining = command["remaining_ms"] | 0U;
  const uint32_t started = millis();
  JsonDocument payload;
  payload["patient_id"] = command["patient_id"].as<uint32_t>();
  payload["session_id"] = command["session_id"].as<uint32_t>();
  int32_t bpm = 0, oxygen = 0;
  const uint32_t budget = remaining > 14000 ? min(remaining - 12000U, 35000U) : 0;
  const char *error = budget ? capture(budget, bpm, oxygen) : "unstable";
  if (responds(0x57)) pulse.shutDown();
  if (error) {
    payload["failure"] = error;
  } else {
    payload["heart_rate"] = bpm;
    payload["spo2"] = oxygen;
    const float temperature = surfaceTemperature();
    if (isfinite(temperature)) payload["temperature"] = roundf(temperature * 10) / 10;
  }
  String body, reply;
  serializeJson(payload, body);
  int code = -1;
  for (int attempt = 0; attempt < 2 && millis() - started + 1000 < remaining; ++attempt) {
    code = exchangeJSON("measurements/", body, reply);
    if (code > 0 && code < 500) break;
    delay(500);
  }
  if (code == 201 && !error) {
    String summary = "Saved estimates\nPulse " + String(bpm) + " bpm\nSpO2 " + String(oxygen) + "%";
    if (payload["temperature"].is<float>()) summary += "\nSurface " + String(payload["temperature"].as<float>(), 1) + " C";
    else summary += "\nNo temperature";
    show(summary);
  } else if (error && code == 200) {
    show("No reading saved\n" + String(error));
  } else {
    show("Check station\nUpload status " + String(code));
  }
  holdScreenUntil = millis() + 8000;
}

void loop() {
  const uint32_t now = millis();
  if (WiFi.status() != WL_CONNECTED) {
    show("Wi-Fi disconnected");
    if (int32_t(now - reconnectAt) >= 0) {
      WiFi.reconnect();
      reconnectAt = now + 10000;
    }
    delay(200);
    return;
  }
  if (time(nullptr) < 1704067200) {
    show("Waiting for NTP");
    delay(500);
    return;
  }
  if (int32_t(now - nextPoll) < 0) { delay(50); return; }
  String reply;
  const int code = exchangeJSON("command/", "", reply);
  nextPoll = millis() + (code == 200 ? 3000 : 10000);
  if (code != 200) {
    show("Check HTTPS / token\nStatus " + String(code));
    return;
  }
  JsonDocument command;
  if (deserializeJson(command, reply)) { show("Invalid command"); return; }
  if (command["command"] == "measure" && command["patient_id"].as<uint32_t>() &&
      command["session_id"].as<uint32_t>()) {
    measure(command);
  } else if (int32_t(millis() - holdScreenUntil) >= 0) {
    show(!responds(0x57) ? "Check MAX3010x" :
         (responds(0x5A) ? "Connected\nReady for capture" : "Connected\nNo temperature sensor"));
  }
}
