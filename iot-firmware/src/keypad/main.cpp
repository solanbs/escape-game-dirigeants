#include "../common/FirmwareRuntime.h"
#include "GeneratedSettings.h"

FirmwareRuntime runtime;

void setup() {
  runtime.begin("keypad", ESCAPE_KEYPAD_SETUP_PASSWORD);
}

void loop() {
  runtime.loop();
}
