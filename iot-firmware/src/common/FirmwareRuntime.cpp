#include "FirmwareRuntime.h"

#include <WiFi.h>

namespace {
constexpr uint8_t kBootButtonPin = 9;
constexpr unsigned long kSetupButtonHoldMs = 3000;
constexpr unsigned long kMaximumWifiRetryMs = 30000;
}

void FirmwareRuntime::begin(const char* deviceName, const char* setupPassword) {
  Serial.begin(115200);
  delay(100);

  deviceName_ = deviceName == nullptr ? "device" : deviceName;
  setupPassword_ = setupPassword == nullptr ? "" : setupPassword;

  // Sur l'ESP32-C3 Super Mini, le bouton BOOT est relié à GPIO9.
  pinMode(kBootButtonPin, INPUT_PULLUP);

  hasConfig_ = configStore_.load(config_);
  if (!hasConfig_) {
    startPortal(nullptr);
    return;
  }
  startWifi();
}

void FirmwareRuntime::loop() {
  if (portal_.isActive()) {
    portal_.loop();
    if (portal_.restartRequested()) {
      delay(500);
      ESP.restart();
    }
    return;
  }

  handleSetupButton();
  if (portal_.isActive() || !hasConfig_) return;
  maintainWifi();
}

bool FirmwareRuntime::isWifiConnected() const {
  return WiFi.status() == WL_CONNECTED;
}

const DeviceConfig& FirmwareRuntime::config() const {
  return config_;
}

void FirmwareRuntime::startPortal(const DeviceConfig* existingConfig) {
  portal_.start(deviceName_.c_str(), setupPassword_.c_str(), configStore_, existingConfig);
}

void FirmwareRuntime::startWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.begin(config_.wifiSsid.c_str(), config_.wifiPassword.c_str());
  nextWifiAttemptAt_ = millis() + wifiRetryDelayMs_;
  Serial.println(F("Connexion au Wi-Fi en cours."));
}

void FirmwareRuntime::maintainWifi() {
  const unsigned long now = millis();
  const bool connected = WiFi.status() == WL_CONNECTED;
  if (connected) {
    if (!wifiWasConnected_) {
      Serial.println(F("Connexion Wi-Fi établie."));
      wifiWasConnected_ = true;
    }
    wifiRetryDelayMs_ = 1000;
    return;
  }

  if (wifiWasConnected_) {
    Serial.println(F("Wi-Fi indisponible ; reconnexion en cours."));
    wifiWasConnected_ = false;
  }
  if (static_cast<long>(now - nextWifiAttemptAt_) < 0) return;

  WiFi.disconnect(false, false);
  WiFi.begin(config_.wifiSsid.c_str(), config_.wifiPassword.c_str());
  nextWifiAttemptAt_ = now + wifiRetryDelayMs_;
  wifiRetryDelayMs_ = wifiRetryDelayMs_ < kMaximumWifiRetryMs / 2
                          ? wifiRetryDelayMs_ * 2
                          : kMaximumWifiRetryMs;
}

void FirmwareRuntime::handleSetupButton() {
  const bool pressed = digitalRead(kBootButtonPin) == LOW;
  const unsigned long now = millis();
  if (!pressed) {
    setupButtonTiming_ = false;
    setupButtonHandled_ = false;
    return;
  }

  if (!setupButtonTiming_) {
    setupButtonTiming_ = true;
    setupButtonPressedAt_ = now;
    return;
  }

  if (!setupButtonHandled_ && now - setupButtonPressedAt_ >= kSetupButtonHoldMs) {
    setupButtonHandled_ = true;
    Serial.println(F("Mode configuration demandé avec le bouton BOOT."));
    startPortal(hasConfig_ ? &config_ : nullptr);
  }
}
