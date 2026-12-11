#include "GatewayHttpClient.h"

#include <HTTPClient.h>
#include <WiFi.h>

namespace {
constexpr uint16_t kConnectTimeoutMs = 2500;
constexpr uint16_t kRequestTimeoutMs = 3500;
constexpr size_t kMaximumEventBytes = 512;

String hostForUrl(const String& host) {
  if (host.indexOf(':') >= 0 && !host.startsWith("[")) {
    return '[' + host + ']';
  }
  return host;
}

String encodePathSegment(const String& value) {
  String encoded;
  encoded.reserve(value.length());
  for (size_t i = 0; i < value.length(); ++i) {
    const char character = value[i];
    const bool safe = (character >= 'a' && character <= 'z') ||
                      (character >= 'A' && character <= 'Z') ||
                      (character >= '0' && character <= '9') || character == '-' ||
                      character == '_' || character == '.' || character == '~';
    if (safe) {
      encoded += character;
    } else {
      char escaped[4];
      snprintf(escaped, sizeof(escaped), "%%%02X", static_cast<unsigned char>(character));
      encoded += escaped;
    }
  }
  return encoded;
}

}  // namespace

GatewayHttpResult GatewayHttpClient::postEvent(const DeviceConfig& config,
                                               const String& deviceId,
                                               const String& eventJson) const {
  if (WiFi.status() != WL_CONNECTED || !config.isValid() || deviceId.isEmpty() ||
      eventJson.isEmpty() || eventJson.length() > kMaximumEventBytes) {
    return {};
  }

  HTTPClient http;
  http.setConnectTimeout(kConnectTimeoutMs);
  http.setTimeout(kRequestTimeoutMs);
  if (!http.begin(makeUrl(config, deviceId))) return {};

  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Token", config.deviceToken);
  const int statusCode = http.POST(eventJson);
  http.end();
  return {statusCode == 202, statusCode};
}

String GatewayHttpClient::makeUrl(const DeviceConfig& config, const String& deviceId) const {
  return String("http://") + hostForUrl(config.gatewayHost) + ':' + config.gatewayPort +
         "/devices/" + encodePathSegment(deviceId) + "/events";
}
