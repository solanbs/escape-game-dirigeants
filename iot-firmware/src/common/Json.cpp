#include "Json.h"

String jsonString(const String& input) {
  String output;
  output.reserve(input.length() + 2);
  output += '"';
  for (size_t i = 0; i < input.length(); ++i) {
    const unsigned char value = static_cast<unsigned char>(input[i]);
    switch (value) {
      case '"': output += F("\\\""); break;
      case '\\': output += F("\\\\"); break;
      case '\b': output += F("\\b"); break;
      case '\f': output += F("\\f"); break;
      case '\n': output += F("\\n"); break;
      case '\r': output += F("\\r"); break;
      case '\t': output += F("\\t"); break;
      default:
        if (value < 0x20) {
          char escaped[7];
          snprintf(escaped, sizeof(escaped), "\\u%04x", value);
          output += escaped;
        } else {
          output += static_cast<char>(value);
        }
        break;
    }
  }
  output += '"';
  return output;
}
