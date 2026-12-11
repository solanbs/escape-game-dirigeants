#include "../common/FirmwareRuntime.h"
#include "GeneratedSettings.h"

FirmwareRuntime runtime;

void setup() {
  runtime.begin("door", ESCAPE_DOOR_SETUP_PASSWORD);
}

void loop() {
  runtime.loop();
}
