#pragma once

#include "ConfigStore.h"
#include "ProvisioningPortal.h"

class FirmwareRuntime {
 public:
  void begin(const char* deviceName, const char* setupPassword);
  void loop();

  bool isWifiConnected() const;
  const DeviceConfig& config() const;

 private:
  void startPortal(const DeviceConfig* existingConfig);
  void startWifi();
  void maintainWifi();
  void handleSetupButton();

  ConfigStore configStore_;
  ProvisioningPortal portal_;
  DeviceConfig config_;
  String deviceName_;
  String setupPassword_;
  bool hasConfig_ = false;
  bool wifiWasConnected_ = false;
  bool setupButtonTiming_ = false;
  bool setupButtonHandled_ = false;
  unsigned long setupButtonPressedAt_ = 0;
  unsigned long nextWifiAttemptAt_ = 0;
  unsigned long wifiRetryDelayMs_ = 1000;
};
