// Ashwini ESP32 prototype. Optical estimates and surface temperature only.
// Do not use this prototype for clinical decisions.
#include <Wire.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "SurfaceProbe.h"
#include "LivePreview.h"
#include "OpticalSensor.h"
#include <time.h>
#include "keys.h"
#include "secrets.h"
#ifndef ASHWINI_DIRECT_WIFI
#include <WiFiManager.h>
#endif
#include <spo2_algorithm.h>

static_assert(sizeof(deviceToken) > 32, "A unique monitor token is required");
#ifdef ASHWINI_DIRECT_WIFI
static_assert(sizeof(wifiSsid) >= 2 && sizeof(wifiSsid) <= 33, "Invalid SSID length");
static_assert(sizeof(wifiPassword) >= 9 && sizeof(wifiPassword) <= 64, "Invalid Wi-Fi password length");
#else
static_assert(sizeof(setupPassword) >= 9 && sizeof(setupPassword) <= 64, "Invalid AP password");
const char *setupAP = "Ashwini-ESP32-Setup";
#endif
static_assert(sizeof(backendRootCA) > 600, "Supply the trusted root CA in secrets.h");

const String base = String(secret_serverUrl) + "/api/devices/" + secret_deviceId + "/";
Adafruit_SSD1306 oled(128, 64, &Wire, -1, 100000, 100000);
SurfaceProbe thermometer;
OpticalSensor pulse;
LivePreview live;
bool screenReady = false;
uint32_t infrared[100], red[100], sampledAt[100];
const char *captureHint = "";
uint32_t nextPoll = 0, reconnectAt = 0, holdScreenUntil = 0;
bool wasConnected = false;
uint32_t nextClockSync = 0;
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

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);
  Wire.setClock(100000);
  // Wait for all modules to respond after cold power-up.
  delay(200);
  for (int i = 0; i < 6 && !screenReady; ++i) {
    const uint8_t address = responds(0x3C) ? 0x3C : 0x3D;
    screenReady = responds(address) && oled.begin(SSD1306_SWITCHCAPVCC, address, false, false);
    if (!screenReady) delay(80);
  }
  Serial.printf("I2C OLED=%d OpticalID=0x%02X MLX90614=%d\n", screenReady, pulse.identify(), responds(0x5A));
  // A USB diagnostic is local-only. No patient or portal session is involved.
  // With no serial command, proceed automatically to normal Wi-Fi operation.
  const uint32_t boot = millis();
  while (millis() - boot < 2500) {
    const int key = Serial.available() ? Serial.read() : -1;
    if (key == 'T') {
      show("USB test only\nIR surface / case");
      uint16_t emissivity, config;
      if (thermometer.settings(emissivity, config))
        Serial.printf("IR settings emissivity=%.4f config=0x%04X\n", emissivity / 65535.0, config);
      else Serial.println("IR settings unavailable");
      surfaceTemperature(20000, true);
      Serial.println("IR test finished");
      break;
    }
    if (key == 'D') {
      pulse.diagnostic = true;
      int32_t bpm = 0, oxygen = 0;
      show("USB test only\nNo upload");
      delay(500);
      const char *failure = capture(30000, bpm, oxygen);
      pulse.stop();
      pulse.diagnostic = false;
      Serial.printf("USB test finished %s %s\n", failure ? failure : "signal pair", captureHint);
      break;
    }
    delay(10);
  }
  show("Connecting Wi-Fi");
#ifdef ASHWINI_DIRECT_WIFI
  // Use the private network on every boot, even if a different SSID was saved in NVS.
  WiFi.persistent(false);
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(wifiSsid, wifiPassword);
  reconnectAt = millis() + 15000;
#else
  WiFi.mode(WIFI_STA);
  WiFiManager manager;
  manager.setDebugOutput(false);
  manager.setAPCallback([](WiFiManager *) {
    show("Wi-Fi setup\n" + String(setupAP) + "\n192.168.4.1");
  });
  manager.setConfigPortalTimeout(180);
  if (!manager.autoConnect(setupAP, setupPassword)) {
    show("Wi-Fi setup timed out\nRestarting");
    delay(3000);
    ESP.restart();
  }
  WiFi.setAutoReconnect(true);
#endif
}

// A verified TLS connection is required for both command and result requests.
int exchangeJSON(const String &path, const String &body, String &reply) {
  WiFiClientSecure client;
  client.setCACert(backendRootCA);
  const bool preview = path == "preview/";
  client.setHandshakeTimeout(preview ? 3 : 8);
  HTTPClient http;
  http.setConnectTimeout(preview ? 2500 : 7000);
  http.setTimeout(preview ? 2500 : 9000);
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

// Sample only after the optical emitter has stopped. The MLX90614 measures
// the surface in view. Never substitute the package temperature or add an offset.
float surfaceTemperature(uint32_t budgetMs, bool diagnostic) {
  const uint32_t started = millis();
  SurfaceWindow samples;
  if (!diagnostic && (!responds(0x5A) || budgetMs < 3500)) return NAN;
  if (!diagnostic) {
    show("Pulse captured\nAim silver IR sensor\nat bare skin\nHold still");
    delay(1200);
  }
  uint32_t lastUpdate = 0;
  while (millis() - started < budgetMs) {
    const uint32_t now = millis();
    float target = NAN, sensor = NAN;
    const bool ok = thermometer.read(target, sensor);
    const float stable = samples.add(target, sensor);
    const char *status = !ok ? "Check IR sensor" :
                         !samples.count ? "Aim IR at skin" :
                         isfinite(stable) ? "Stable surface" : "Hold still";
    if (diagnostic) {
      Serial.printf("TEMP %.2f %.2f %.2f %s\n", target, sensor, stable, status);
    }
    if (isfinite(stable) && !diagnostic) return stable;
    if (now - lastUpdate >= 750) {
      lastUpdate = now;
      String progress = diagnostic ? "USB test only" : "IR surface scan";
      progress += "\n" + String(status);
      if (diagnostic && ok) progress += "\nSurface " + String(target, 1) + " C";
      if (diagnostic && ok) progress += "\nSensor " + String(sensor, 1) + " C";
      show(progress);
    }
    delay(250);
  }
  return NAN;
}

// Remove slow changes in finger contact before looking for beats. Preserve
// each channel's mean because the Maxim estimator needs the DC light level.
// Work on copies so overlapping windows always start from unmodified samples.
bool filterChannel(const uint32_t *samples, uint32_t *out) {
  double trend = 0;
  for (int i = 0; i < 100; ++i) trend += (i - 49.5) * samples[i];
  const double slope = trend / 83325.0;  // sum of (i - 49.5)^2
  for (int i = 0; i < 100; ++i) {
    double level = samples[i];
    if (i >= 2 && i < 98) {
      level = (samples[i-2] + 4 * samples[i-1] + 6 * samples[i] +
               4 * samples[i+1] + samples[i+2]) / 16.0;
    }
    level -= slope * (i - 49.5);
    if (level <= 0 || level >= 262140) return false;
    out[i] = uint32_t(level + 0.5);
  }
  return true;
}

bool opticalWindow(int32_t &bpm, int32_t &oxygen, int8_t &validPulse, int8_t &validOxygen) {
  static uint32_t ir[100], visible[100];
  if (!filterChannel(infrared, ir) || !filterChannel(red, visible)) return false;
  double avgIr = 0, avgRed = 0;
  for (int i = 0; i < 100; ++i) {
    avgIr += ir[i];
    avgRed += visible[i];
  }
  avgIr /= 100;
  avgRed /= 100;
  double xx = 0, yy = 0, xy = 0;
  for (int i = 0; i < 100; ++i) {
    const double x = ir[i] - avgIr, y = visible[i] - avgRed;
    xx += x*x;
    yy += y*y;
    xy += x*y;
  }
  const double corr = xx && yy ? xy / sqrt(xx*yy) : 0;
  if (corr >= 0.7) {
    maxim_heart_rate_and_oxygen_saturation(ir, 100, visible, &oxygen, &validOxygen, &bpm, &validPulse);
  }
#ifdef ARDUINO
  if (pulse.diagnostic) {
    Serial.printf("Quality corr=%.2f irAC=%.1f redAC=%.1f valid=%d/%d\n",
                  corr, sqrt(xx/100), sqrt(yy/100), validPulse, validOxygen);
  }
#endif
  return corr >= 0.7;
}

// Re-evaluate the last four seconds every second. Compare only adjacent,
// non-overlapping four-second windows at the same offset, never shared samples.
const char *capture(uint32_t budgetMs, int32_t &bpm, int32_t &oxygen) {
  show("Measuring...\nKeep finger still\nAim IR at skin");
  if (!pulse.begin()) return "sensor_missing";
  const uint32_t started = millis();
  uint32_t lastSample = started, lastDisplay = started, lastFrame = started;
  int n = 0, offset = 0;
  int32_t priorPulse[4] = {}, priorOxygen[4] = {};
  bool contact = false;
  int retries = 0;
  const char *hint = "Hold still";
  while (millis() - started < budgetMs) {
    uint32_t ir = 0, r = 0;
    const auto result = pulse.next(ir, r);
    const bool timeout = result == OpticalSensor::Result::WAITING && millis() - lastSample > 1200;
    if (result == OpticalSensor::Result::IO_ERROR || timeout) {
#ifdef ARDUINO
      live.send("adjusting");
#endif
      captureHint = timeout ? "No fresh samples" : (*pulse.fault ? pulse.fault : "Sensor I2C");
      if (++retries > 3) return "sensor_error";
      // Never splice samples across a fault or retry.
      n = offset = 0;
      memset(priorPulse, 0, sizeof(priorPulse));
      pulse.stop();
      char reason[72];
      snprintf(reason, sizeof(reason), "Retry %d / 3\n%s", retries, captureHint);
      show(reason);
      delay(150);
      if (!pulse.begin()) return "sensor_error";
      lastSample = millis();
      continue;
    }
    if (result == OpticalSensor::Result::WAITING) {
      delay(4);
      continue;
    }
    const uint32_t now = millis();
    const bool gap = now - lastSample > 160;
    lastSample = now;
    if (gap || result != OpticalSensor::Result::SAMPLE) {
      n = offset = 0;
      memset(priorPulse, 0, sizeof(priorPulse));
      if (gap) hint = "Sample gap";
      else if (result == OpticalSensor::Result::ADJUSTING) hint = "Adjusting range";
      else if (result == OpticalSensor::Result::CLIPPED) hint = "Signal saturated";
      else hint = "Cover sensor fully";
    } else {
      contact = true;
      if (n == 0) hint = "Hold still";
      sampledAt[n] = now;
#ifdef ARDUINO
      if (pulse.diagnostic) Serial.printf("Optical %lu %lu %lu\n", now, ir, r);
#endif
      infrared[n] = ir;
      red[n++] = r;
#ifdef ARDUINO
      if ((n == 25 || n == 50 || n == 75) && now - lastFrame >= 700) {
        live.send("sampling", n, infrared, red);
        lastFrame = now;
      }
#endif
      if (n == 100) {
        const uint32_t elapsed = now - sampledAt[0];
        int8_t validOxygen = 0, validPulse = 0;
        const bool matched = elapsed >= 3600 && elapsed <= 4400 &&
                             opticalWindow(bpm, oxygen, validPulse, validOxygen);
        const bool valid = validPulse && bpm > 0 && validOxygen && oxygen > 0 && oxygen <= 100;
#ifdef ARDUINO
        if (elapsed >= 3600 && elapsed <= 4400)
          live.send("sampling", n, infrared, red, valid ? bpm : 0, valid ? oxygen : 0);
        else
          live.send("adjusting");
        lastFrame = now;
#endif
        if (!valid) {
          priorPulse[offset] = 0;
          hint = elapsed < 3600 || elapsed > 4400 ? "Check sample rate" :
                 !matched ? "Check contact" : !validPulse || bpm <= 0 ? "Pulse not clear" : "SpO2 not clear";
        } else {
          if (priorPulse[offset] && abs(bpm - priorPulse[offset]) <= 8 &&
              abs(oxygen - priorOxygen[offset]) <= 3) {
            // A window edge can add a spurious peak in both end windows.
            // Reject the pair if the intervening estimates do not support it.
            const int32_t pairPulse = (bpm + priorPulse[offset] + 1) / 2;
            const int32_t pairOxygen = (oxygen + priorOxygen[offset] + 1) / 2;
            int support = 0;
            for (int i = 0; i < 4; ++i) {
              if (i == offset || !priorPulse[i]) continue;
              const bool agrees = abs(pairPulse - priorPulse[i]) <= 8 &&
                                   abs(pairOxygen - priorOxygen[i]) <= 3;
              support += agrees ? 1 : -1;
            }
            if (support > 0) {
              bpm = pairPulse;
              oxygen = pairOxygen;
              return nullptr;
            }
          }
          hint = priorPulse[offset] ? "Readings varying" : "Checking repeat";
          priorPulse[offset] = bpm;
          priorOxygen[offset] = oxygen;
        }
        offset = (offset + 1) % 4;
        memmove(infrared, infrared + 25, 75 * sizeof(uint32_t));
        memmove(red, red + 25, 75 * sizeof(uint32_t));
        memmove(sampledAt, sampledAt + 25, 75 * sizeof(uint32_t));
        n = 75;
      }
    }
#ifdef ARDUINO
    if (!n && now - lastFrame >= 950) {
      live.send(result == OpticalSensor::Result::BAD_SIGNAL ? "no_contact" : "adjusting");
      lastFrame = now;
    }
#endif
    if (now - lastDisplay >= 1000) {
      lastDisplay = now;
      char progress[105];
      snprintf(progress, sizeof(progress), "Measuring... %lus\n%s\nIR %lu  R %lu\nKeep finger still",
               (unsigned long)((now - started) / 1000), hint, (unsigned long)ir, (unsigned long)r);
      show(progress);
    }
  }
  captureHint = hint;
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
  captureHint = "";
  if (budget && command["preview"] == true)
    live.start(command["session_id"].as<uint32_t>(), command["patient_id"].as<uint32_t>());
  const char *error = budget ? capture(budget, bpm, oxygen) : "unstable";
  pulse.stop();
  if (error) {
    payload["failure"] = error;
  } else {
    payload["heart_rate"] = bpm;
    payload["spo2"] = oxygen;
    const uint32_t elapsed = millis() - started;
    const uint32_t irTime = remaining > elapsed + 12000U ?
        min(remaining - elapsed - 12000U, 11000U) : 0;
    if (irTime >= 3500) live.send("temperature");
    const float temperature = surfaceTemperature(irTime, false);
    if (isfinite(temperature)) payload["temperature"] = roundf(temperature * 10) / 10;
  }
  live.finish();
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
    else summary += "\nIR not confirmed";
    show(summary);
  } else if (error && code == 200) {
    show("No reading saved\n" + String(error) + "\n" + captureHint);
  } else {
    show("Check station\nUpload status " + String(code));
  }
  holdScreenUntil = millis() + 8000;
}

void loop() {
  const uint32_t now = millis();
  if (WiFi.status() != WL_CONNECTED) {
    if (wasConnected) {
      wasConnected = false;
      reconnectAt = now + 10000;
      show("Wi-Fi lost\nReconnecting...");
    }
    if (int32_t(now - reconnectAt) >= 0) {
      show("Wi-Fi not connected\nCheck 2.4 GHz network\nRetrying...");
#ifdef ASHWINI_DIRECT_WIFI
      WiFi.begin(wifiSsid, wifiPassword);
#else
      WiFi.reconnect();
#endif
      reconnectAt = now + 15000;
    }
    delay(200);
    return;
  }
  if (!wasConnected) {
    wasConnected = true;
    nextClockSync = nextPoll = holdScreenUntil = now;
    show("Wi-Fi connected\nChecking server");
  }
  if (time(nullptr) < 1704067200) {
    if (int32_t(now - nextClockSync) >= 0) {
      configTime(0, 0, "pool.ntp.org", "time.google.com", "time.cloudflare.com");
      nextClockSync = now + 30000;
    }
    show("Wi-Fi connected\nSyncing clock (NTP)");
    delay(500);
    return;
  }
  if (int32_t(now - nextPoll) < 0) { delay(50); return; }
  String reply;
  const int code = exchangeJSON("command/", "", reply);
  nextPoll = millis() + (code == 200 ? 3000 : 10000);
  if (code != 200) {
    if (code < 0) show("Server unavailable\nCheck internet / TLS\nRetrying...");
    else if (code == 401 || code == 403) show("Check device token");
    else if (code == 404) show("Monitor not found\nCheck device ID");
    else show("Server status " + String(code) + "\nRetrying...");
    return;
  }
  JsonDocument command;
  if (deserializeJson(command, reply)) { show("Invalid command"); return; }
  if (command["command"] == "measure" && command["patient_id"].as<uint32_t>() &&
      command["session_id"].as<uint32_t>()) {
    measure(command);
  } else if (int32_t(millis() - holdScreenUntil) >= 0) {
    const uint8_t part = pulse.identify();
    if (part != 0x11 && part != 0x15) {
      show("Portal connected\nCheck pulse sensor\nSDA 21 / SCL 22");
    } else {
      String sensor = part == 0x11 ? "MAX30100" : "MAX30102/05";
      show("Portal connected\n" + sensor + (responds(0x5A) ? " + IR" : " (no temp)") + "\nReady for capture");
    }
  }
}
