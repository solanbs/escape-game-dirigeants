#include "DoorEvents.h"

namespace {
constexpr char kDeviceId[] = "door-main";
}

GatewayHttpResult DoorEvents::sendState(const GatewayHttpClient& gateway,
                                        const DeviceConfig& config, DoorState state) {
  const char* stateText = state == DoorState::Open ? "open" : "closed";
  const String eventJson = String("{\"type\":\"door\",\"state\":\"") + stateText + "\"}";
  return gateway.postEvent(config, kDeviceId, eventJson);
}
