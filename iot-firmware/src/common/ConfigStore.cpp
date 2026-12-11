#include "ConfigStore.h"

#include <Preferences.h>

namespace {
constexpr char kNamespace[] = "escape_iot";
}

bool ConfigStore::load(DeviceConfig& config) {
  Preferences preferences;
  if (!preferences.begin(kNamespace, true)) return false;

  config.wifiSsid = preferences.getString("ssid", "");
  config.wifiPassword = preferences.getString("wifi_pass", "");
  config.gatewayHost = preferences.getString("gateway_host", "");
  config.gatewayPort = preferences.getUShort("gateway_port", 8080);
  config.deviceToken = preferences.getString("token", "");
  preferences.end();
  return config.isValid();
}

bool ConfigStore::save(const DeviceConfig& config) {
  if (!config.isValid()) return false;

  Preferences preferences;
  if (!preferences.begin(kNamespace, false)) return false;

  const bool saved = preferences.putString("ssid", config.wifiSsid) > 0 &&
                     preferences.putString("wifi_pass", config.wifiPassword) > 0 &&
                     preferences.putString("gateway_host", config.gatewayHost) > 0 &&
                     preferences.putUShort("gateway_port", config.gatewayPort) > 0 &&
                     preferences.putString("token", config.deviceToken) > 0;
  preferences.end();
  return saved;
}

void ConfigStore::clear() {
  Preferences preferences;
  if (!preferences.begin(kNamespace, false)) return;
  preferences.clear();
  preferences.end();
}
