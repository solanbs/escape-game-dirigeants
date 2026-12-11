# Firmwares ESP32 : clavier et capteur de porte

> Architecture cible et choix retenus pour les deux ESP32. Ce document décrit les contrats actuels avec `iot-gateway` et le travail à réaliser ; il ne signifie pas que les firmwares sont déjà implémentés.

## 1. Choix techniques

- **Langage et framework** : C++ avec le framework **Arduino**.
- **Environnement de développement et compilation** : **PlatformIO**. Arduino et PlatformIO ne sont pas des alternatives : Arduino fournit le framework, PlatformIO gère le projet, les dépendances et les environnements de compilation.
- **Transport des appareils** : HTTP sur le Wi-Fi local, vers le bus HTTP de `iot-gateway`.
- **Provisionnement** : portail de configuration local temporaire, inspiré de WLED, pour renseigner le Wi-Fi et l’adresse du gateway après installation du firmware.
- **Lumières** : WLED est un firmware séparé. Il n’est pas à intégrer aux firmwares du clavier ou de la porte.

Les ESP32 n’embarquent pas de logique de scénario et ne vérifient pas les solutions du jeu. Le serveur reste l’autorité ; le gateway relaie les événements des appareils vers le moteur.

## 2. Vue d’ensemble

```text
┌──────────────────── Wi-Fi local ────────────────────┐
│                                                     │
│  ESP32 clavier ── HTTP ──┐                          │
│                           ├── iot-gateway ── Socket.IO ── serveur du jeu
│  ESP32 porte   ── HTTP ──┘                          │
│                                                     │
│  Contrôleur WLED ── HTTP /json/state ── iot-gateway │
└─────────────────────────────────────────────────────┘
```

Les firmwares ne parlent directement ni au serveur du jeu, ni à Socket.IO. Ils n’utilisent pas MQTT dans cette architecture.

## 3. Projet de firmware

Emplacement : `iot-firmware/`, séparé du processus Node.js `iot-gateway/`.

Les cartes reçues sont des **ESP32-C3 Super Mini**, avec une puce ESP32-C3FN4. Le projet utilise le framework Arduino sous PlatformIO ; la cible `esp32-c3-devkitm-1` sert de profil de compilation provisoire pour cette famille. Le schéma de la carte indique que GPIO8 pilote la LED intégrée et GPIO9 est reliée au bouton BOOT. GPIO2, GPIO8 et GPIO9 sont à éviter pour des signaux externes critiques au démarrage.

Un projet PlatformIO contient deux environnements de compilation :

- `keypad` : firmware du clavier ;
- `door` : firmware du capteur de porte.

La couche `common/` gère la configuration, le portail, le Wi-Fi et le transport HTTP générique (`postEvent(deviceId, json)`) ; elle ne connaît pas les types d’événements des appareils. `keypad/` construit l’événement `{ type: "code", code }`, et `door/` construit `{ type: "door", state }`. Les entrées et comportements matériels restent séparés et seront ajoutés dans ces modules.

```text
iot-firmware/
  platformio.ini
  src/
    common/       configuration, provisionnement, Wi-Fi, transport HTTP générique
    keypad/       clavier et construction de l'événement `code`
    door/         capteur et construction de l'événement `door`
```

Les secrets propres à l’installation ne sont pas committés dans le dépôt. Les mots de passe WPA2 des portails initiaux sont définis séparément dans le `.env` local (`ESP32_KEYPAD_SETUP_PASSWORD` et `ESP32_DOOR_SETUP_PASSWORD`) et incorporés au binaire au build via un en-tête généré sous `.pio/`. Le script de build ne les affiche pas. Sans mot de passe configuré, le projet compile, mais le firmware n’ouvre pas de point d’accès non protégé. Les autres paramètres (Wi-Fi du jeu, adresse et port du gateway, jeton du bus) sont saisis dans le portail et conservés dans la mémoire non volatile de l’ESP32 (NVS/Preferences).

## 4. Configuration après installation

Les deux appareils suivent le même parcours de configuration :

1. Au premier démarrage sans configuration, l’ESP32 ouvre un point d’accès de configuration.
2. Un téléphone s’y connecte et accède à une petite page locale, de préférence via un portail captif ; l’adresse locale du portail reste accessible directement si la redirection automatique ne fonctionne pas.
3. La page permet de renseigner le SSID et le mot de passe Wi-Fi, l’adresse IP ou le nom du gateway, son port HTTP et le jeton du bus des appareils.
4. L’ESP32 vérifie les paramètres autant que possible, les enregistre en NVS et rejoint le Wi-Fi du jeu.
5. Pour changer les paramètres, maintenir le bouton BOOT de la C3 Super Mini (GPIO9) environ trois secondes pendant que le firmware tourne réactive le portail. Ne pas maintenir ce bouton lors d'une remise sous tension : GPIO9 participe au mode de démarrage de l'ESP32-C3.

Le mode de configuration est temporaire ; le serveur HTTP du portail n’est pas exposé en fonctionnement normal. Le point d’accès de configuration doit être protégé par un mot de passe propre à l’appareil, et ne pas utiliser de mot de passe par défaut commun. En cas d’échec de connexion au Wi-Fi, l’appareil signale l’erreur et continue ses tentatives ; il ne doit pas ouvrir silencieusement un point d’accès de configuration accessible à tous.

Le jeton et le mot de passe Wi-Fi ne sont jamais affichés dans les logs ni enregistrés dans le code versionné. L’accès physique au portail reste nécessaire pour modifier la configuration.

## 5. Contrat HTTP avec le gateway

Le bus HTTP du gateway est configuré avec une adresse, un port et un jeton. Chaque requête d’événement comporte :

```http
X-Device-Token: <jeton configuré>
Content-Type: application/json
```

Le chemin est `POST /devices/<deviceId>/events`. Le gateway renvoie `202` quand l’événement a été accepté par son bus HTTP. Cela confirme l’acceptation locale par le gateway, pas une validation métier par le serveur.

### Clavier

- Identifiant fixe : `keypad-main`.
- Type d’événement : `code`.
- Corps :

```json
{"type":"code","code":"..."}
```

Le firmware lit la saisie et l’envoie au gateway. Il ne valide pas le code et n’embarque pas les solutions du jeu. Les règles et la réponse correcte sont traitées par le serveur.

Le gateway actuel ne renvoie pas au clavier le résultat métier (`accepté` ou `refusé`) : son `display()` ne fait que journaliser le texte localement. Le firmware peut signaler une erreur de saisie ou l’échec/l’acceptation locale de la requête HTTP, mais pas annoncer la réussite d’un code sans faire évoluer le protocole et le retour gateway → appareil.

Le bus ne fournit pas actuellement de clé d’idempotence. Après un délai d’attente ambigu, le firmware ne doit donc pas réémettre automatiquement un code : le gateway pourrait avoir reçu le premier envoi. Il signale l’échec à l’utilisateur et permet une nouvelle soumission explicite.

### Capteur de porte

- Identifiant fixe : `door-main`.
- Type d’événement : `door`.
- État : `open` ou `closed`.
- Corps :

```json
{"type":"door","state":"open"}
```

Le firmware lit le contact magnétique, filtre les rebonds électriques et envoie un événement quand l’état stable change. Il publie également l’état mesuré après le démarrage et après le rétablissement du Wi-Fi, afin que le gateway puisse retrouver l’état physique réel. La polarité du contact (normalement ouvert/fermé) et les broches utilisées seront déterminées avec le matériel.

## 6. Reconnexion et état local

- Le Wi-Fi est rejoint à partir des paramètres enregistrés en NVS.
- Les événements de porte ne sont envoyés qu’après stabilisation de l’entrée ; après une coupure réseau, l’état courant est renvoyé à la reconnexion.
- Pour le clavier, un code est envoyé à la validation explicite de la saisie. En cas de perte réseau, le firmware affiche/signale l’échec et ne rejoue pas le code automatiquement.
- Les retards de reconnexion doivent être bornés et progressifs pour éviter de bloquer la lecture des entrées.
- Les secrets ne sont pas logués. Les états de connexion et erreurs techniques peuvent être signalés par les moyens disponibles sur le matériel (LED, écran ou buzzer), à confirmer selon les composants.

## 7. Lumières : WLED séparé

Le contrôleur des lumières garde WLED ; il n’est pas compilé dans `iot-firmware/` et ne nécessite pas de firmware métier personnalisé. Il faut installer WLED une fois et le configurer pour le matériel choisi.

Pour le bandeau 12 V RGB non adressable prévu, la configuration visée est une sortie PWM par canal, avec un MOSFET adapté pour chaque canal R/G/B. L’ESP32 ne fournit pas directement la puissance au bandeau : celui-ci utilise son alimentation 12 V, avec une masse commune au circuit de commande. Un bandeau adressable demanderait une configuration et un câblage différents.

Le gateway pilote WLED par son API HTTP locale (`POST /json/state`) et associe les scènes du moteur à des presets WLED. L’adresse IP du contrôleur et les numéros de presets sont configurés côté gateway. WLED reste séparé des deux firmwares décrits ici.

## 8. État et prochaines étapes

- **Carte** : le schéma identifie une ESP32-C3 Super Mini. GPIO8 pilote la LED bleue intégrée ; GPIO9 est reliée au bouton BOOT.
- **Socle commun** : créé dans `iot-firmware/` avec deux environnements PlatformIO, portail de configuration, stockage NVS, reconnexion Wi-Fi et client HTTP pour les deux types d’événements. Les deux environnements compilent.
- **Secrets du portail** : renseigner deux mots de passe distincts dans le `.env` local (`ESP32_KEYPAD_SETUP_PASSWORD`, `ESP32_DOOR_SETUP_PASSWORD`) avant tout provisionnement. Ils sont chargés au build et ne sont pas inclus dans le dépôt. Le portail reste désactivé si le mot de passe de l’environnement compilé manque.
- **Pas encore testé sur carte** : le portail, le Wi-Fi et les requêtes HTTP doivent encore être vérifiés physiquement avec le gateway.

Prochaines étapes :

1. Identifier le modèle et le brochage du clavier, puis implémenter sa lecture et l’envoi conforme au contrat `keypad-main`.
2. Tester le clavier de bout en bout : provisionnement, gateway, serveur, puis coupures et reconnexions réseau.
3. Identifier le contact de porte et son câblage, puis ajouter sa lecture, l’antirebond et l’envoi de l’état stable dans l’environnement `door`.
4. Tester la porte après démarrage, changement d’état et coupure/rétablissement réseau.

Le modèle du clavier, le type de contact et les éventuels afficheur/LED/buzzer restent à confirmer avant l’implémentation des entrées matérielles.
