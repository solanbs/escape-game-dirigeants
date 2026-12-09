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

Emplacement proposé : `iot-firmware/`, séparé du processus Node.js `iot-gateway/`.

Un projet PlatformIO contient deux environnements de compilation :

- `keypad` : firmware du clavier ;
- `door` : firmware du capteur de porte.

Une petite couche commune peut fournir la lecture de configuration, la connexion Wi-Fi, le provisionnement et l’envoi HTTP. Les entrées et comportements spécifiques restent séparés. Les broches et les dépendances matérielles ne seront fixées qu’après identification des cartes et composants exacts.

```text
iot-firmware/
  platformio.ini
  src/
    common/       configuration, provisionnement, Wi-Fi et HTTP
    keypad/       lecture et traitement local du clavier
    door/         lecture et filtrage du contact de porte
```

Les secrets et paramètres propres à l’installation ne sont pas committés dans le dépôt. La configuration enregistrée sur chaque appareil est conservée dans la mémoire non volatile de l’ESP32 (NVS/Preferences).

## 4. Configuration après installation

Les deux appareils suivent le même parcours de configuration :

1. Au premier démarrage sans configuration, l’ESP32 ouvre un point d’accès de configuration.
2. Un téléphone s’y connecte et accède à une petite page locale, de préférence via un portail captif ; l’adresse locale du portail reste accessible directement si la redirection automatique ne fonctionne pas.
3. La page permet de renseigner le SSID et le mot de passe Wi-Fi, l’adresse IP ou le nom du gateway, son port HTTP et le jeton du bus des appareils.
4. L’ESP32 vérifie les paramètres autant que possible, les enregistre en NVS et rejoint le Wi-Fi du jeu.
5. Pour changer les paramètres, une action physique réactive le mode configuration. La méthode exacte (bouton dédié, séquence au démarrage ou autre) dépendra de la carte et du câblage retenus.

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

## 8. Plan de réalisation

1. Identifier le modèle de carte ESP32 et le type exact de clavier ; confirmer le câblage et les broches.
2. Créer le projet PlatformIO et son environnement `keypad`, avec la couche commune minimale de configuration, portail, Wi-Fi et HTTP.
3. Implémenter la lecture du clavier et l’envoi conforme au contrat `keypad-main`.
4. Vérifier la compilation, le provisionnement, la réception par le gateway, les erreurs réseau et la reconnexion sur le matériel.
5. Ajouter l’environnement `door`, la lecture du contact, l’antirebond et l’envoi de l’état stable.
6. Tester la porte après redémarrage, changement d’état et coupure/rétablissement réseau.

Les détails de matériel (modèle de clavier, carte ESP32, type de contact, éventuels afficheur/LED/buzzer), le choix des broches et la méthode physique de retour au mode configuration restent à confirmer avant l’implémentation correspondante.
