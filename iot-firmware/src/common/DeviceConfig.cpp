#include "DeviceConfig.h"

namespace {

bool hasWhitespace(const String& value) {
  for (size_t i = 0; i < value.length(); ++i) {
    if (isspace(static_cast<unsigned char>(value[i]))) return true;
  }
  return false;
}

void setReason(String* reason, const char* message) {
  if (reason != nullptr) *reason = message;
}

}  // namespace

bool DeviceConfig::isValid(String* reason) const {
  if (wifiSsid.isEmpty() || wifiSsid.length() > 32) {
    setReason(reason, "Le nom du Wi-Fi doit contenir entre 1 et 32 caractères.");
    return false;
  }
  if (!wifiPassword.isEmpty() && (wifiPassword.length() < 8 || wifiPassword.length() > 63)) {
    setReason(reason, "Le mot de passe Wi-Fi doit contenir 8 à 63 caractères, ou rester vide pour un réseau ouvert.");
    return false;
  }
  if (gatewayHost.isEmpty() || gatewayHost.length() > 253 || hasWhitespace(gatewayHost) ||
      gatewayHost.indexOf('/') >= 0 || gatewayHost.indexOf("://") >= 0) {
    setReason(reason, "L'adresse du gateway doit être un nom d'hôte ou une adresse IP, sans http:// ni chemin.");
    return false;
  }
  if (gatewayPort == 0) {
    setReason(reason, "Le port du gateway doit être compris entre 1 et 65535.");
    return false;
  }
  if (deviceToken.isEmpty() || deviceToken.length() > 256) {
    setReason(reason, "Le jeton du bus doit contenir entre 1 et 256 caractères.");
    return false;
  }

  setReason(reason, "");
  return true;
}
