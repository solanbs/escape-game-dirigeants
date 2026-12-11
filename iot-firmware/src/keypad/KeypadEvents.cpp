#include "KeypadEvents.h"

#include "../common/Json.h"

namespace {
constexpr char kDeviceId[] = "keypad-main";
constexpr size_t kMaximumCodeLength = 64;
}

GatewayHttpResult KeypadEvents::sendCode(const GatewayHttpClient& gateway,
                                         const DeviceConfig& config,
                                         const String& code) {
  if (code.isEmpty() || code.length() > kMaximumCodeLength) return {};

  const String eventJson = String("{\"type\":\"code\",\"code\":") + jsonString(code) + "}";
  return gateway.postEvent(config, kDeviceId, eventJson);
}
