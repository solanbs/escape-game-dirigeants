#pragma once

#include "DeviceConfig.h"

struct GatewayHttpResult {
  bool accepted = false;
  int statusCode = 0;
};

// Transport HTTP commun : il connaît le bus du gateway, pas les événements des devices.
class GatewayHttpClient {
 public:
  GatewayHttpResult postEvent(const DeviceConfig& config, const String& deviceId,
                              const String& eventJson) const;

 private:
  String makeUrl(const DeviceConfig& config, const String& deviceId) const;
};
