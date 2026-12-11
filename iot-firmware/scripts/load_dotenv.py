Import("env")

import json
import re
from pathlib import Path


def read_dotenv(path):
    values = {}
    if not path.is_file():
        return values

    for line_number, raw_line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].lstrip()
        if "=" not in line:
            continue

        key, raw_value = line.split("=", 1)
        key = key.strip()
        value = raw_value.strip()
        if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", key):
            continue

        if value.startswith(("'", '"')):
            quote = value[0]
            closing = value.find(quote, 1)
            if closing < 0:
                raise RuntimeError(f"Guillemet non fermé dans .env à la ligne {line_number}.")
            trailing = value[closing + 1 :].strip()
            if trailing and not trailing.startswith("#"):
                raise RuntimeError(f"Valeur .env invalide à la ligne {line_number}.")
            value = value[1:closing]
            if quote == '"':
                value = value.replace(r"\n", "\n").replace(r"\r", "\r").replace(r'\"', '"').replace(r"\\", "\\")
        else:
            comment = re.search(r"\s+#", value)
            if comment:
                value = value[: comment.start()]
            value = value.strip()
        values[key] = value

    return values


project_dir = Path(env.subst("$PROJECT_DIR"))
root_env = project_dir.parent / ".env"
settings = read_dotenv(root_env)
keypad_password = settings.get("ESP32_KEYPAD_SETUP_PASSWORD", "")
door_password = settings.get("ESP32_DOOR_SETUP_PASSWORD", "")

for name, password in (
    ("ESP32_KEYPAD_SETUP_PASSWORD", keypad_password),
    ("ESP32_DOOR_SETUP_PASSWORD", door_password),
):
    if password and not 8 <= len(password) <= 63:
        raise RuntimeError(f"{name} doit contenir entre 8 et 63 caractères.")

if keypad_password and door_password and keypad_password == door_password:
    raise RuntimeError("Les mots de passe de portail du clavier et de la porte doivent être distincts.")

build_dir = Path(env.subst("$BUILD_DIR"))
build_dir.mkdir(parents=True, exist_ok=True)
header = build_dir / "GeneratedSettings.h"
header.write_text(
    "#pragma once\n"
    f"#define ESCAPE_KEYPAD_SETUP_PASSWORD {json.dumps(keypad_password)}\n"
    f"#define ESCAPE_DOOR_SETUP_PASSWORD {json.dumps(door_password)}\n",
    encoding="utf-8",
)
env.Append(CPPPATH=[str(build_dir)])

current_environment = env.subst("$PIOENV")
current_password = keypad_password if current_environment == "keypad" else door_password
if not current_password:
    print(f"{current_environment} : son mot de passe de portail manque dans .env ; le portail restera désactivé.")
