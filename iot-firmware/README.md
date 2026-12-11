# Firmwares ESP32

Socle commun Arduino/PlatformIO pour les cartes ESP32-C3 Super Mini du clavier (`keypad`) et du capteur de porte (`door`). `common/` gère la configuration, le Wi-Fi et le transport HTTP générique ; `keypad/` et `door/` construisent chacun leur propre événement. La lecture matérielle sera ajoutée ensuite.

## Préparer les secrets du portail

Le portail de premier démarrage est protégé par un secret différent pour chaque carte. Depuis la racine du dépôt, ajouter dans `.env` :

```dotenv
ESP32_KEYPAD_SETUP_PASSWORD=un-secret-aleatoire-propre-au-clavier
ESP32_DOOR_SETUP_PASSWORD=un-autre-secret-aleatoire-propre-a-la-porte
```

Choisir deux valeurs aléatoires distinctes de 8 à 63 caractères. Le script PlatformIO lit ces valeurs depuis le `.env` racine, sans les afficher, et génère un en-tête ignoré dans `.pio/`. Les mots de passe ne sont pas inclus dans le dépôt. Sans valeur, le projet compile, mais le firmware refuse d'ouvrir un point d'accès de configuration non protégé.

Le secret est incorporé au binaire : après un changement, il faut recompiler et reflasher la carte concernée. Le mot de passe Wi-Fi du jeu, le jeton HTTP et l'adresse du gateway sont saisis dans le portail puis conservés en NVS sur l'appareil.

## Compiler

Installer PlatformIO Core, puis depuis `iot-firmware/` :

```bash
pio run -e keypad
pio run -e door
```

Pour flasher une carte connectée en USB :

```bash
pio run -e keypad -t upload
pio run -e door -t upload
```

Les deux environnements ciblent provisoirement le profil PlatformIO `esp32-c3-devkitm-1`, compatible avec la famille ESP32-C3 utilisée par les cartes C3 Super Mini. Ils compilent séparément le même code de `src/common/` et leur point d'entrée respectif.

## Configuration sur la carte

Au premier démarrage, la carte crée un point d'accès WPA2 nommé `Escape-<rôle>-<suffixe MAC>`. Son mot de passe est celui du rôle indiqué dans `.env`. Le portail est disponible à `http://192.168.4.1/` ; il permet de saisir le Wi-Fi, l'adresse/port HTTP du gateway et `IOT_DEVICE_TOKEN`.

Après configuration, l'appareil rejoint le Wi-Fi et conserve les paramètres en NVS. Pour réouvrir le portail pendant que le firmware tourne, maintenir le bouton BOOT (GPIO9) pendant environ trois secondes. Ne pas maintenir ce bouton pendant une remise sous tension : GPIO9 participe au mode de démarrage de l'ESP32-C3.
