#include "ProvisioningPortal.h"

#include <WiFi.h>

namespace {
constexpr uint16_t kDnsPort = 53;
const IPAddress kPortalIp(192, 168, 4, 1);
const IPAddress kPortalMask(255, 255, 255, 0);

String htmlEscape(const String& input) {
  String output;
  output.reserve(input.length());
  for (size_t i = 0; i < input.length(); ++i) {
    switch (input[i]) {
      case '&': output += F("&amp;"); break;
      case '<': output += F("&lt;"); break;
      case '>': output += F("&gt;"); break;
      case '"': output += F("&quot;"); break;
      case '\'': output += F("&#39;"); break;
      default: output += input[i]; break;
    }
  }
  return output;
}

bool isConfiguredSetupPassword(const String& password) {
  return password.length() >= 8 && password.length() <= 63 &&
         !password.startsWith("DEV-") &&
         !password.startsWith("REMPLACER");
}

bool parsePort(const String& text, uint16_t& port) {
  if (text.isEmpty()) return false;
  unsigned long value = 0;
  for (size_t i = 0; i < text.length(); ++i) {
    if (!isDigit(text[i])) return false;
    value = value * 10 + static_cast<unsigned long>(text[i] - '0');
    if (value > 65535) return false;
  }
  if (value == 0) return false;
  port = static_cast<uint16_t>(value);
  return true;
}

String inputField(const char* label, const char* name, const String& value,
                  const char* type = "text", const char* autocomplete = "off") {
  String html;
  html.reserve(value.length() + 180);
  html += F("<label>");
  html += label;
  html += F("<input name=\"");
  html += name;
  html += F("\" type=\"");
  html += type;
  html += F("\" value=\"");
  html += htmlEscape(value);
  html += F("\" autocomplete=\"");
  html += autocomplete;
  html += F("\"></label>");
  return html;
}

}  // namespace

bool ProvisioningPortal::start(const char* deviceName, const char* setupPassword,
                               ConfigStore& store, const DeviceConfig* existingConfig) {
  if (active_ || setupPassword == nullptr || !isConfiguredSetupPassword(setupPassword)) {
    Serial.println(F("Portail désactivé : définir un mot de passe de configuration propre à l'appareil dans .env."));
    return false;
  }

  store_ = &store;
  hasExistingConfig_ = existingConfig != nullptr && existingConfig->isValid();
  if (hasExistingConfig_) existingConfig_ = *existingConfig;

  WiFi.mode(WIFI_OFF);
  WiFi.mode(WIFI_AP);
  WiFi.softAPConfig(kPortalIp, kPortalIp, kPortalMask);

  const String ssid = makeSetupSsid(deviceName);
  if (!WiFi.softAP(ssid.c_str(), setupPassword)) {
    Serial.println(F("Impossible de démarrer le point d'accès de configuration."));
    WiFi.mode(WIFI_OFF);
    return false;
  }

  dnsServer_.start(kDnsPort, "*", kPortalIp);
  server_.on("/", HTTP_GET, [this]() { handleRoot(); });
  server_.on("/save", HTTP_POST, [this]() { handleSave(); });
  server_.on("/generate_204", HTTP_GET, [this]() { handleCaptiveRedirect(); });
  server_.on("/hotspot-detect.html", HTTP_GET, [this]() { handleCaptiveRedirect(); });
  server_.on("/connecttest.txt", HTTP_GET, [this]() { handleCaptiveRedirect(); });
  server_.on("/fwlink", HTTP_GET, [this]() { handleCaptiveRedirect(); });
  server_.onNotFound([this]() { handleCaptiveRedirect(); });
  server_.begin();

  active_ = true;
  Serial.printf("Portail de configuration actif : SSID %s, adresse http://%s/\n",
                ssid.c_str(), kPortalIp.toString().c_str());
  return true;
}

void ProvisioningPortal::loop() {
  if (!active_) return;
  dnsServer_.processNextRequest();
  server_.handleClient();
}

bool ProvisioningPortal::isActive() const {
  return active_;
}

bool ProvisioningPortal::restartRequested() const {
  return restartRequested_;
}

void ProvisioningPortal::handleRoot() {
  server_.send(200, "text/html; charset=utf-8", renderPage("", false));
}

void ProvisioningPortal::handleSave() {
  DeviceConfig config;
  config.wifiSsid = server_.arg("wifi_ssid");
  config.wifiSsid.trim();
  config.gatewayHost = server_.arg("gateway_host");
  config.gatewayHost.trim();
  config.deviceToken = server_.arg("device_token");
  config.deviceToken.trim();

  if (config.deviceToken.isEmpty() && hasExistingConfig_) {
    config.deviceToken = existingConfig_.deviceToken;
  }

  const bool useOpenWifi = server_.arg("wifi_open") == "1";
  const String submittedWifiPassword = server_.arg("wifi_password");
  if (useOpenWifi) {
    config.wifiPassword = "";
  } else if (submittedWifiPassword.isEmpty() && hasExistingConfig_) {
    config.wifiPassword = existingConfig_.wifiPassword;
  } else {
    config.wifiPassword = submittedWifiPassword;
  }

  const String portText = server_.arg("gateway_port");
  if (!parsePort(portText, config.gatewayPort)) {
    server_.send(400, "text/html; charset=utf-8",
                 renderPage("Le port doit être un nombre entre 1 et 65535.", true));
    return;
  }

  String reason;
  if (!config.isValid(&reason)) {
    server_.send(400, "text/html; charset=utf-8", renderPage(reason, true));
    return;
  }
  if (!store_->save(config)) {
    server_.send(500, "text/html; charset=utf-8",
                 renderPage("Impossible d'enregistrer la configuration.", true));
    return;
  }

  restartRequested_ = true;
  server_.send(200, "text/html; charset=utf-8",
               renderPage("Configuration enregistrée. L'appareil redémarre.", false));
}

void ProvisioningPortal::handleCaptiveRedirect() {
  server_.sendHeader("Location", "http://192.168.4.1/", true);
  server_.send(302, "text/plain; charset=utf-8", "Redirection vers le portail de configuration");
}

String ProvisioningPortal::renderPage(const String& message, bool isError) const {
  String html;
  html.reserve(1600);
  html += F("<!doctype html><html lang=\"fr\"><head><meta charset=\"utf-8\">");
  html += F("<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">");
  html += F("<title>Configuration de l'appareil</title><style>");
  html += F("body{font:16px sans-serif;max-width:34rem;margin:2rem auto;padding:0 1rem;color:#222} ");
  html += F("label{display:block;margin:1rem 0}input{box-sizing:border-box;width:100%;padding:.65rem;margin-top:.3rem} ");
  html += F("button{padding:.75rem 1rem;background:#1769aa;color:white;border:0;border-radius:.3rem} ");
  html += F(".error{color:#a00}.ok{color:#176b2c}.hint{color:#555;font-size:.9rem}</style></head><body>");
  html += F("<h1>Configurer l'appareil</h1>");
  if (!message.isEmpty()) {
    html += F("<p class=\"");
    html += isError ? F("error") : F("ok");
    html += F("\">");
    html += htmlEscape(message);
    html += F("</p>");
  }
  html += F("<form method=\"post\" action=\"/save\">");
  html += inputField("Réseau Wi-Fi (SSID)", "wifi_ssid",
                     hasExistingConfig_ ? existingConfig_.wifiSsid : String());
  html += inputField("Mot de passe Wi-Fi", "wifi_password", "", "password", "new-password");
  html += F("<label><input style=\"width:auto\" type=\"checkbox\" name=\"wifi_open\" value=\"1\">");
  html += F(" Réseau Wi-Fi ouvert (sans mot de passe)</label>");
  html += F("<p class=\"hint\">Laisser le mot de passe vide conserve le précédent, sauf si le réseau ouvert est coché.</p>");
  html += inputField("Adresse IP ou nom du gateway (sans http://)", "gateway_host",
                     hasExistingConfig_ ? existingConfig_.gatewayHost : String());
  html += inputField("Port HTTP du gateway", "gateway_port",
                     hasExistingConfig_ ? String(existingConfig_.gatewayPort) : String("8080"),
                     "number");
  html += inputField("Jeton du bus des appareils", "device_token", "", "password", "new-password");
  html += F("<p class=\"hint\">Laisser le jeton vide conserve le précédent.</p>");
  html += F("<button type=\"submit\">Enregistrer</button></form></body></html>");
  return html;
}

String ProvisioningPortal::makeSetupSsid(const char* deviceName) const {
  const uint64_t mac = ESP.getEfuseMac();
  char suffix[7];
  snprintf(suffix, sizeof(suffix), "%02X%02X%02X",
           static_cast<uint8_t>(mac >> 16), static_cast<uint8_t>(mac >> 8),
           static_cast<uint8_t>(mac));
  String ssid = "Escape-";
  ssid += deviceName == nullptr ? "device" : deviceName;
  ssid += '-';
  ssid += suffix;
  return ssid;
}
