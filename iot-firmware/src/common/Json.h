#pragma once

#include <Arduino.h>

// Encode une valeur String comme une chaîne JSON, sans connaître le schéma de l'événement.
String jsonString(const String& value);
