#pragma once

#include <Arduino.h>

struct DeviceConfig {
  String wifiSsid;
  String wifiPassword;
  String gatewayHost;
  uint16_t gatewayPort = 8080;
  String deviceToken;

  bool isValid(String* reason = nullptr) const;
};
