#pragma once

#include "../common/DeviceConfig.h"
#include "../common/GatewayHttpClient.h"

class KeypadEvents {
 public:
  static GatewayHttpResult sendCode(const GatewayHttpClient& gateway,
                                    const DeviceConfig& config, const String& code);
};
