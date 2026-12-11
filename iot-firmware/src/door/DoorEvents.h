#pragma once

#include "../common/DeviceConfig.h"
#include "../common/GatewayHttpClient.h"

enum class DoorState {
  Open,
  Closed,
};

class DoorEvents {
 public:
  static GatewayHttpResult sendState(const GatewayHttpClient& gateway,
                                     const DeviceConfig& config, DoorState state);
};
