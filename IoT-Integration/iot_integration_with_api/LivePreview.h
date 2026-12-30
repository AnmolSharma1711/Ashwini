#pragma once

#include <atomic>
#include <ArduinoJson.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <freertos/task.h>
#include <freertos/semphr.h>

int exchangeJSON(const String &path, const String &body, String &reply);

// The sampler never waits for HTTPS. A slow connection drops superseded
// snapshots instead of blocking I2C or replaying an old patient's waveform.
class LivePreview {
  struct Frame {
    uint32_t ir[100], red[100];
    uint32_t session, patient, sentAt;
    int32_t bpm, oxygen;
    const char *stage;
    uint16_t seq, count;
  };
  QueueHandle_t queue = nullptr;
  SemaphoreHandle_t network = nullptr;
  std::atomic<uint32_t> active{0};
  uint32_t patientId = 0;
  uint16_t sequence = 0;
  Frame pending{};

  static void worker(void *arg) {
    auto &self = *static_cast<LivePreview *>(arg);
    Frame frame{};
    for (;;) {
      if (xQueueReceive(self.queue, &frame, portMAX_DELAY) != pdTRUE) continue;
      if (xSemaphoreTake(self.network, pdMS_TO_TICKS(100)) != pdTRUE) continue;
      if (self.active.load() == frame.session && millis() - frame.sentAt < 1800 &&
          WiFi.status() == WL_CONNECTED) {
        JsonDocument json;
        json["session_id"] = frame.session;
        json["patient_id"] = frame.patient;
        json["sequence"] = frame.seq;
        json["stage"] = frame.stage;
        if (frame.count) {
          JsonArray ir = json["ir"].to<JsonArray>();
          JsonArray red = json["red"].to<JsonArray>();
          for (int i = 0; i < frame.count; ++i) {
            ir.add(frame.ir[i]);
            red.add(frame.red[i]);
          }
        }
        if (frame.bpm > 0 && frame.oxygen > 0) {
          json["heart_rate"] = frame.bpm;
          json["spo2"] = frame.oxygen;
        }
        if (!json.overflowed()) {
          String body, reply;
          serializeJson(json, body);
          const int code = exchangeJSON("preview/", body, reply);
          Serial.printf("Preview %u HTTP %d\n", frame.seq, code);
        }
      }
      xSemaphoreGive(self.network);
    }
  }

 public:
  void start(uint32_t session, uint32_t patient) {
    if (!queue) {
      queue = xQueueCreate(1, sizeof(Frame));
      network = xSemaphoreCreateMutex();
      if (!queue || !network ||
          xTaskCreate(worker, "optical-preview", 12288, this, 1, nullptr) != pdPASS) {
        if (queue) vQueueDelete(queue);
        if (network) vSemaphoreDelete(network);
        network = nullptr;
        queue = nullptr;
        Serial.println("Preview unavailable");
        return;
      }
    }
    sequence = 0;
    patientId = patient;
    active.store(session);
  }

  void send(const char *stage, int n = 0, const uint32_t *ir = nullptr,
            const uint32_t *red = nullptr, int32_t bpm = 0, int32_t oxygen = 0) {
    if (!active.load() || n > 100 || n < 0) return;
    pending.session = active.load();
    pending.patient = patientId;
    pending.seq = ++sequence;
    pending.stage = stage;
    pending.count = n;
    pending.bpm = bpm;
    pending.oxygen = oxygen;
    pending.sentAt = millis();
    if (n) {
      memcpy(pending.ir, ir, n * sizeof(uint32_t));
      memcpy(pending.red, red, n * sizeof(uint32_t));
    }
    xQueueOverwrite(queue, &pending);
  }

  void finish() {
    if (!active.exchange(0)) return;
    xQueueReset(queue);
    // Release the preview TLS connection before sending the final capture.
    if (xSemaphoreTake(network, pdMS_TO_TICKS(3500)) == pdTRUE)
      xSemaphoreGive(network);
  }
};
