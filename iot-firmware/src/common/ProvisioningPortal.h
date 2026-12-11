#pragma once

#include "ConfigStore.h"

#include <DNSServer.h>
#include <WebServer.h>

class ProvisioningPortal {
 public:
  bool start(const char* deviceName, const char* setupPassword, ConfigStore& store,
             const DeviceConfig* existingConfig = nullptr);
  void loop();
  bool isActive() const;
  bool restartRequested() const;

 private:
  void handleRoot();
  void handleSave();
  void handleCaptiveRedirect();
  String renderPage(const String& message, bool isError) const;
  String makeSetupSsid(const char* deviceName) const;

  WebServer server_{80};
  DNSServer dnsServer_;
  ConfigStore* store_ = nullptr;
  DeviceConfig existingConfig_;
  bool hasExistingConfig_ = false;
  bool active_ = false;
  bool restartRequested_ = false;
};
