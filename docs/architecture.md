# Architecture

> **Ce que le système est** : décisions, modules, formats de fichiers, protocole.
> Pour **le construire** : [plan-back.md](./plan-back.md). Pour **deux parcours de bout en bout** : [exemples-user-stories.md](./exemples-user-stories.md). Pour **écrire les pages** : [format_pages.md](./format_pages.md).

---

## Les décisions de base

1. **Le moteur prend en entrée un dossier de scénario** :
   - le **scénario** (*ce qui se passe*) : `scenario.yaml` (nœuds + liens), `pages/`, `indices/`, `search.yaml` ;
   - la **config du scénario** (*comment on le joue*) : `config.yaml` (rôles, mots de passe, nombre de joueurs).

   La **config technique** de l'installation (port, dossier des scénarios, mot de passe du MJ, jeton IoT) est dans `.env`.
2. **Les rôles, leurs mots de passe et le nombre de joueurs sont définis dans `config.yaml`.** Le code n'en connaît aucun.
3. **Le MJ n'est pas un rôle** : c'est un acteur privilégié (l'équivalent de `root`), géré nativement par le moteur dans le module `backoffice`. Il voit tout, peut tout déclencher, et n'apparaît dans aucun fichier du scénario.
4. **C'est le MJ qui ouvre une partie**, depuis son portail à part, le **back-office** (`/backoffice`) : il **charge un scénario**, ce qui crée la partie et lui donne un **code de 4 caractères** (ex. `K7QX`). Sans partie ouverte, aucune tablette ne peut se connecter.
5. **Une tablette rejoint la partie avec son code et le mot de passe d'un rôle** (`config.yaml` du scénario chargé), puis garde un jeton de reconnexion. Elle peut se connecter dès l'ouverture, mais n'agit qu'une fois la partie lancée par le MJ.
6. **La visibilité s'écrit avec une seule clé, `visible`** (`roles`, `after`, `before`), sur une page, une partie de page ou un nœud.
7. **Un journal unique**, natif du moteur : tout y est écrit, chacun n'en voit que ce qui lui est adressé.
8. **Le back est découpé en modules autour d'un point central, la session.** Aucun module ne parle directement à un autre. (Vérifié par `server/test/architecture.test.ts` : imports entre modules par `index.ts` seulement, timeline pure.)
9. **Le serveur fait autorité** : les tablettes envoient des commandes, le serveur vérifie tout et renvoie l'état. Aucune solution ni aucun contenu de jeu n'est dans le code du front.

---

## 1. Vocabulaire

**Le jeu**

| Terme | Définition |
|---|---|
| **Nœud** | Une brique du déroulé : champ de mot de passe, application, mail, cue IoT, porte logique… Il a des **entrées**, des **sorties** et un **état**. |
| **Type de nœud** | Le comportement d'une catégorie de nœuds (`PasswordLock`, `App`, `AllOf`…), écrit une fois en TypeScript. |
| **Lien** | Relie la sortie d'un nœud à l'entrée d'un autre : `alarmPanel.solved → maelSession.enable`. |
| **Sorties déclenchées** (`fired`) | La liste de tout ce qui s'est passé depuis le début : `['alarmPanel.solved', 'mailDavid.sent']`. |
| **Page** | Ce qu'on voit dans le navigateur du jeu : un **template** (`.vue`, la mise en page) + un **contenu** (YAML). |
| **Gabarit** | Un YAML vierge de `templates/`, à copier pour écrire une page (`templates/pages/`) ou un déroulé (`templates/scenario.yaml`). |
| **Vue** (`ViewState`) | Ce qu'une tablette voit de la partie : son écran, ses applications, ses champs de saisie. |
| **Journal** | La liste unique de tout ce qui se passe, filtrée pour chacun. |
| **Indice** | Une entrée de journal envoyée par le MJ, préparée (`indices/`) ou écrite à la main. |
| **Session** | Une partie, identifiée par la date et le nom d'équipe. |

**Le réseau**

| Terme | Définition |
|---|---|
| **Socket** | Une connexion **qui reste ouverte** entre une tablette et le serveur (Socket.IO). Les deux côtés peuvent s'envoyer des messages à tout moment. |
| **Message** | Ce qu'un côté envoie à l'autre : un nom (`cmd`) et un contenu (`{ node, input, payload }`). |
| **Réponse directe** (« ack ») | La réponse du serveur à **la seule tablette** qui a posé la question. |
| **Salle** (« room ») | Un groupe de sockets. Un rôle = une salle ; on peut écrire à toute une salle d'un coup. |
| **Jeton de reconnexion** | Donné par le serveur à une tablette acceptée. La tablette le renvoie après un redémarrage pour retrouver son rôle. |

---

## 2. Architecture physique

```
┌──────────────────── Boîtier (mini-PC / Raspberry Pi) ────────────────────┐
│  docker compose                                                          │
│  ┌──────────────────────────────────────────┐                            │
│  │ conteneur "game" (Node)                  │                            │
│  │  - moteur + modules                      │                            │
│  │  - sert le front compilé par Vite        │                            │
│  │  - Socket.IO : tablettes + namespace /iot│◄───────────────┐           │
│  │  - lit scenarios/<nom>/ (YAML)           │                │           │
│  │  - SQLite (data/)                        │                │           │
│  └───────────────▲──────────────────────────┘                │           │
└──────────────────┼───────────────────────────────────────────┼───────────┘
                   │ Wi-Fi local, sans accès Internet          │ Socket.IO /iot
     ┌─────────────┼───────────────┐                  ┌────────┴────────┐
  tablette fixe  tablettes      poste MJ              │   iot-gateway   │  même machine
                 joueurs                              │     (Node)      │  ou Raspberry Pi
  chacune se connecte avec un mot de passe            └────────┬────────┘
                                                WLED · audio (mpv) · clavier ESP32 · porte
```

- **Production** : le front est compilé par Vite dans l'image Docker, puis servi par Express.
- **Développement** : Vite tourne à côté (port 5173) et redirige `/socket.io` vers le serveur (port 3000).
- **Aucune dépendance à Internet** : toutes les pages « web » sont fictives.
- **Config technique** (`.env`) :

  ```bash
  PORT=3000
  SCENARIOS_DIR=scenarios      # dossier des scénarios proposés au MJ (défaut : scenarios)
  GM_PASSWORD=…                # mot de passe du MJ pour le back-office (obligatoire)
  IOT_GATEWAY_TOKEN=…
  ```

---

## 3. Organisation des sources

| Nature | Dossiers | Qui y touche |
|---|---|---|
| **Données** | `scenarios/`, `templates/pages/` | game designers (YAML uniquement) |
| **Contrats** | `shared/` | développeurs back et front, ensemble |
| **Code** | `server/`, `client/`, `iot-gateway/` | développeurs |

```
scenarios/<nom>/
  scenario.yaml             le déroulé : nœuds + liens
  pages/*.yml               une page par fichier (format_pages.md)
  indices/*.yml             les indices préparés pour le MJ
  search.yaml               les recherches du faux Google
  config.yaml               rôles, mots de passe, nombre de joueurs
  assets/                   images des pages, servies sous /medias/<nom>/… (format_pages.md, « Les images »)

templates/pages/*.yml       gabarits vierges, un par template
templates/scenario.yaml     gabarit commenté du déroulé (tous les types de nœuds)

shared/src/
  protocol.ts               messages Socket.IO, ViewState, PageView, sessions
  templates/*.ts            forme du `data` de chaque template de page
  journal/*.ts              forme du contenu de chaque type d'entrée de journal
  iot-protocol.ts           contrat serveur ↔ iot-gateway (@escape/shared/iot)

server/src/
  index.ts                  assemble les modules, aucune logique
  logger.ts
  modules/
    session/                le point central
    timeline/  (+ nodes/)   le moteur et les types de nœuds
    views/                  ce que voit chaque rôle (vues, pages, journal)
    scenario-loader/        lit et vérifie le dossier de scénario
    connections/            les tablettes
    backoffice/             le MJ : compte, portail /backoffice, commandes de partie
    persistence/            sauvegarde des sessions et du journal
    iot/                    adaptateur IoT (section 11)

iot-gateway/src/            processus qui pilote le matériel (section 11)

client/src/
  network/                  le SEUL module qui parle au serveur
  state/                    dernière vue reçue, pages ouvertes, journal
  shells/                   connexion, salle d'attente, bureau, back-office du MJ (/backoffice)
  os/                       bureau Windows, fenêtres, barre des tâches
  apps/                     navigateur, mail, cracker, shell, fenêtre Journal
  templates/                un .vue par template de page
  journal/                  un .vue par type d'entrée de journal
```

---

## 4. Le back : les modules

```
                          ┌───────────────────┐
                          │  scenario-loader  │ ◄── scenarios/<nom>/ (au démarrage)
                          └─────────┬─────────┘
                                    │ scénario + config vérifiés
                                    ▼
  ┌──────────────┐         ┌───────────────────┐         ┌──────────────┐
  │ connections  │◄───────►│      SESSION      │◄───────►│     iot      │
  │ (tablettes)  │         │   point central   │         │ (section 11) │
  └──────────────┘         └─┬──────┬──────┬─┬─┘         └──────────────┘
                             │      │      │ └──────────────────┐
                ┌────────────┘      │      └──────┐             │
                ▼                   ▼             ▼             ▼
        ┌──────────────┐    ┌──────────────┐ ┌─────────────┐ ┌──────────────┐
        │   timeline   │    │    views     │ │ persistence │ │  backoffice  │
        │ (nœuds +     │    │ (ce que voit │ │ (sauvegarde)│ │   (le MJ)    │
        │  liens)      │    │  chacun)     │ │             │ │              │
        └──────────────┘    └──────────────┘ └─────────────┘ └──────────────┘
```

| Module | Responsabilité | Ce qu'il expose | Ne sait rien de… |
|---|---|---|---|
| **index.ts** | Créer les modules et les brancher. | — | toute logique de jeu |
| **session** | Le point central : reçoit toutes les demandes, vérifie qu'elles sont permises (partie lancée ? en pause ?), appelle les modules dans l'ordre, écrit dans le journal (seule à le faire), vérifie et écrit les indices du MJ, prévient les sorties. | `create`, `start`, `pause`, `resume`, `end`, `dispatch`, `force`, `page`, `viewFor`, `journal`, `journalFor`, `sendHint` | Socket.IO, le protocole IoT, les fichiers |
| **timeline** | Faire avancer le déroulé : vérifier `allow`, faire tourner les nœuds, suivre les liens, mémoriser `fired`, produire des effets. **Pur**, sans I/O. | `createEngine(scénario)` → `init`, `run` | les pages, le réseau, le stockage |
| **views** | Construire ce que voit un rôle : sa vue, les pages, les résultats du faux Google et le journal, filtrés par `visible` et `pour`. Répondre aux **lectures** des applications (`apps.ts` : le navigateur lit des pages et cherche dans le faux Google). Expliquer la visibilité d'une page (utilisé pour le tableau de bord du MJ). | `view`, `page`, `search`, `appRead`, `journalFor`, `explain` | le réseau, la timeline, le MJ |
| **scenario-loader** | Lire un dossier de scénario et **tout vérifier** (section 5.7), quand le MJ le charge et au démarrage pour lister les scénarios. | `loadScenario(dossier)` | l'exécution de la partie |
| **connections** | Les tablettes : mot de passe → rôle, places par rôle, jetons, salles, pages regardées, aller-retour des messages. | les sorties de la session : `pushViews`, `pagesChanged`, `journal` ; `tablettes()` (identifiant stable de chaque tablette, « ops-2 ») | les règles du jeu |
| **backoffice** | **Le seul module qui connaît le MJ** : son compte, son portail (`/backoffice`, namespace Socket.IO à part), ses commandes (charger un scénario, lancer, pause, fin, forcer, envoyer un indice), son tableau de bord, le « voir comme… » et le journal complet (section 8). | `attachBackoffice`, `createGmAccount` ; la sortie `journal` | le réseau des joueurs, les fichiers du scénario |
| **persistence** | Sauvegarder les sessions, le journal et les jetons des tablettes (SQLite ; en mémoire pour les tests). | `SqliteSessionRepo`, `MemorySessionRepo` : `loadActive`, `exists`, `save`, `appendJournal`, `journal`, `addTablet`, `tablets` | les règles du jeu |
| **iot** | Dialoguer avec `iot-gateway` (section 11). | `IotPort` : `cue`, `onDoor`, `onCode`, `getSnapshot` | les règles du jeu |

**Règles**

1. **Chaque module expose un seul `index.ts`** ; on n'importe jamais un fichier interne d'un autre module.
2. **Tout passe par la session.** `connections` et `iot` l'appellent ; elle appelle `timeline`, `views`, `scenario-loader`, `persistence`. `backoffice` l'appelle aussi, pour les commandes du MJ. Pas de bus d'événements global.
3. **La session ne dépend que d'interfaces** (`modules/session/ports.ts`) : on la teste avec de faux objets, sans réseau.
4. **`timeline` ne connaît pas les pages ; `views` ne connaît pas la timeline** : la session donne `fired` à `views`.
5. **Seul `backoffice` connaît le MJ.** Le moteur sait seulement qu'un acteur privilégié (`Actor` de type `gm`) peut tout déclencher.

**Où placer une nouvelle chose ?**

| Si ça… | → |
|---|---|
| change le déroulé ou l'issue de la partie | un type de nœud (`timeline/nodes/`) + des liens dans `scenario.yaml` |
| est un texte, une image, une page à lire | un YAML dans `pages/` (+ un template s'il manque) |
| doit s'écrire dans le journal des joueurs quand le scénario avance | `journal:` sur le nœud |
| est un indice que le MJ pourra envoyer | un YAML dans `indices/` |
| concerne les joueurs, les rôles, leurs mots de passe | `config.yaml` |
| concerne ce que le MJ voit ou peut faire | le module `backoffice` |
| concerne *quand* on a le droit de jouer (pause…) | la session |
| est une question de transport | `connections` ou `iot` |
| ne concerne que l'affichage d'*une* tablette | le front, sans le serveur |

---

## 5. Le dossier de scénario

Le moteur ne contient aucune ligne propre à Carbona Racing Team : un autre scénario = un autre dossier.

### 5.1 Scénario et config

| | Le scénario : *ce qui se passe* | La config : *comment on le joue* |
|---|---|---|
| Fichiers | `scenario.yaml`, `pages/`, `indices/`, `search.yaml` | `config.yaml` |
| Contient | nœuds, liens, pages, indices, recherches, conditions `visible`, entrées `journal:` | rôles : mot de passe, écran, nombre de joueurs |
| Change quand… | on modifie l'histoire | on adapte la partie à un groupe |

Le scénario **utilise** les noms de rôles ; la config les **définit**. Le serveur vérifie au démarrage que les deux correspondent.

### 5.2 `scenario.yaml` : le déroulé

Le nom du dossier est l'identifiant du scénario ; `title` est le nom montré au MJ. Gabarit commenté avec tous les types de nœuds : `templates/scenario.yaml`. Exemple complet : `scenarios/demo/scenario.yaml`.

```yaml
title: Intrusion chez Carbona Racing Team

nodes:
  browser:
    type: App
    config: { title: Navigateur, app: Browser, emplacements: [bureau, barre] }
    visible: { roles: [master, ops] }

  alarmPanel:
    type: PasswordLock
    config: { label: "Boîtier d'alarme SuperSecure", answer: "…" }
    allow: [master]                 # qui peut agir
    visible: { roles: [master] }    # qui voit

  maelSession:
    type: PasswordLock
    enabled: false                  # inactif tant que l'alarme n'est pas coupée
    config: { label: Session Windows de Maël Morin, answer: "…" }
    allow: [master]
    visible: { roles: [master] }

  alarmOffCue:
    type: IotCue
    config: { cue: alarm-off }

links:                              # [nœud.sortie, nœud.entrée]
  - [alarmPanel.solved, alarmOffCue.play]
  - [alarmPanel.solved, maelSession.enable]
```

- Un nœud : `type`, `config` (vérifiée selon le type), `enabled`, `allow`, `visible`, `journal`. Toute autre clé est refusée.
- **Chaque icône d'une tablette vient d'un nœud** (CLAUDE.md §3.11) : une application = un nœud `App`, un champ de saisie = un nœud `PasswordLock`. Le front n'ajoute aucune application (seule exception : le Journal). `App` : `config: { title, app, emplacements? }` ; `app` : `Browser`, `Mail`, `Files` (ouverts par le front), `Shell`, `Cracker`, `Exfil` (icône grisée pour l'instant) ; `emplacements` : un ou plusieurs parmi `bureau`, `barre` (barre des tâches), `menu` (menu Démarrer), `bureau` si absent. Ce champ n'existe que pour `App`.
- `journal:` : pour chaque sortie, l'entrée écrite dans le journal (type `scenario`) quand elle est déclenchée, par un joueur comme par le MJ :
  `journal: { solved: { texte: "Alarme désactivée à {heure}.", pour: { roles: [master, ops] }, notifier: true } }`.
  `texte` est obligatoire ; `pour` vaut `{ tous: true }` ou `{ roles: [...] }`, absent = MJ seul ; `notifier` vaut `false` par défaut. Chaque clé doit être une sortie du nœud.

### 5.3 `pages/*.yml` et `search.yaml`

Le format complet, les templates disponibles et les blocs sont décrits dans [format_pages.md](./format_pages.md). Ce que le moteur en utilise :

```yaml
url: linkedin.com/in/david-ecnasiol        # identifiant unique (barre d'adresse)
template: Linkedin                         # mise en page côté front
visible: { roles: [master, ops] }          # qui peut ouvrir la page, et quand
onglet: { icone: "💼" }
data:                                      # contenu transmis au template
  activite:
    - id: p3
      visible: { after: mailDavid.sent }   # une partie de page qui apparaît en cours de partie
      texte: "Certaines entreprises ne respectent pas leurs anciens…"
```

Le serveur filtre la page pour chaque rôle, retire les clés `visible`, et envoie du JSON. Le navigateur ne voit jamais de YAML ni de partie non débloquée.

**Le faux Google est le seul moteur de recherche du jeu.** Les barres de recherche des autres sites (Facebook, articles…) sont décoratives. `search.yaml` associe des mots-clés à des résultats (`url`, titre, extrait), et le moteur côté serveur fonctionne ainsi :

1. **Il normalise la saisie** : minuscules, sans accents, sans apostrophes ni tirets (`Prud'hommes` → `prudhommes`), ponctuation remplacée par des espaces, espaces multiples réduits.
2. **Il compare la saisie à chaque mot-clé** : un mot-clé correspond si **tous ses mots** apparaissent dans la saisie (mots entiers ; un pluriel en -s ou -x est accepté), **dans n'importe quel ordre** et au milieu d'autres mots. « le procès de Carbona » correspond donc à `carbona proces`. Un mot-clé écrit entre `/…/` est une **expression régulière**, appliquée à la saisie normalisée, pour les variantes et fautes de frappe courantes (`/prud.?hom/`) ; elle compte pour un mot.
3. **Il garde la recherche la plus précise** : si plusieurs recherches correspondent, celle dont le mot-clé reconnu contient le plus de mots l'emporte ; en cas d'égalité, la première du fichier.
4. **Il filtre les résultats** : un résultat n'est montré que si sa page est visible pour la tablette. Si aucun résultat de la recherche retenue n'est visible, il passe à la suivante (comme un vrai moteur, qui montre autre chose plutôt que rien). Sans correspondance, « Aucun résultat ».
5. **Il note chaque recherche dans le journal du MJ** (type `recherche` : tablette, saisie, nombre de résultats) : le MJ voit où les joueurs cherchent et où ils bloquent.

Le fichier est facultatif (sans lui, le faux Google ne trouve rien). Il est vérifié au chargement : une `url` qui n'est pas celle d'une page, ou une expression régulière invalide, rend le scénario invalide.

Les mots-clés restent sur le serveur : la tablette envoie sa saisie (lecture `search` du navigateur, section 9) et reçoit seulement les résultats. La façon d'écrire les mots-clés est décrite dans [format_pages.md](./format_pages.md).

### 5.4 `indices/*.yml`

```yaml
- id: alarme-1
  type: indice                          # type d'entrée de journal → template côté front
  pour: { roles: [master, ops] }        # destinataires proposés (le MJ peut changer)
  notifier: true                        # affiché à l'écran en plus du journal
  utile: { before: alarmPanel.solved }  # mis en avant dans la console MJ tant que c'est vrai
  data:
    titre: "Une marque, un boîtier…"
    texte: "Les codes d'usine sont souvent publiés dans les guides de mise en service."
```

- Un fichier par sujet, chacun contient une **liste** ; le dossier est facultatif. Gabarit : `templates/indices.yml`.
- `id` unique dans tout le scénario ; `type` : `indice` (défaut, `data` : `titre?`, `texte`) ou `message` (`data` : `de?`, `texte`) ; `pour` : `{ tous: true }` (défaut) ou `{ roles }` ; `notifier` : `true` par défaut ; `utile` : `after` / `before`, comme `visible`.
- Tout est vérifié au chargement (forme de `data` selon le type, rôles, sorties citées par `utile`, id en double).

Le MJ peut envoyer un indice préparé (et le modifier : texte, destinataires, notification) ou en écrire un à la main (`bo:indice`, section 9). C'est la session qui vérifie et écrit l'entrée ; un indice ne touche jamais au déroulé.

### 5.5 `config.yaml`

```yaml
roles:
  master:
    mot_de_passe: "x"
    ecran: bureau
    joueurs: { min: 1, max: 1 }
  ops:
    mot_de_passe: "y"
    ecran: bureau
    joueurs: { min: 1, max: 6 }
```

- `ecran` : l'écran que le front affiche pour ce rôle (`bureau`, `bureau-lecture` : `client/src/ecrans.ts`). L'écran ne dit que la façon d'afficher ; les applications d'un rôle sont les nœuds `App` qu'il voit (`visible`).
- `joueurs.max` : au-delà, une nouvelle tablette de ce rôle est refusée.
- Ajouter un rôle = l'ajouter ici, puis l'utiliser dans `visible`, `allow`, `pour`. Aucun code à modifier.
- Le MJ n'est pas ici : son mot de passe est dans `.env`.

### 5.6 La visibilité : `visible`

| Mot | Sens | Vrai quand… |
|---|---|---|
| `roles` | **qui** voit | le rôle de la tablette est dans la liste |
| `after` | **apparaît** quand… | la ou les sorties indiquées ont été déclenchées |
| `before` | **disparaît** quand… | la ou les sorties indiquées ne l'ont **pas encore** été |

Toutes les conditions présentes doivent être vraies. Avec une **liste** de règles, une seule suffit.

| Besoin | Écriture |
|---|---|
| visible par master et ops | `visible: { roles: [master, ops] }` |
| apparaît en cours de partie | `visible: { roles: [master, ops], after: alarmPanel.solved }` |
| disparaît en cours de partie | `visible: { roles: [master, ops], before: carbona.nettoyage }` |
| plus tôt pour le master que pour les ops | `visible: [ { roles: [master] }, { roles: [ops], after: mailDavid.sent } ]` |
| une partie qui en remplace une autre | ancienne : `visible: { before: X }` ; nouvelle : `visible: { after: X }` |

- Une partie n'est visible que si ce qui la contient l'est ; sans `roles`, elle reprend ceux de la page.
- Sur une page ou un nœud, `roles` est **obligatoire** : sans `roles`, personne ne voit rien.
- Le MJ voit tout et n'est jamais cité.
- Limite : apparaître, disparaître puis réapparaître n'est pas possible (`fired` ne fait que s'accumuler). Si besoin, on ajoutera un nœud « interrupteur ».

### 5.7 Vérifications

Un scénario est vérifié **quand le MJ le charge** (et au démarrage, pour lister les scénarios disponibles). Un scénario invalide **ne peut pas être chargé** : ses erreurs, qui nomment le fichier à corriger, sont affichées dans le back-office et dans les logs. Les autres scénarios restent utilisables. Un scénario est invalide si :

- un nœud a un type inconnu ou une config qui ne correspond pas à son type ;
- un lien, un `after`, un `before`, un `utile` ou une entrée `journal:` cite un nœud ou une sortie qui n'existe pas ;
- un rôle cité (`visible`, `allow`, `pour`) n'est pas défini dans `config.yaml` ;
- une page a un template inconnu, un `data` qui ne respecte pas le schéma du template, ou pas de `roles` ;
- deux pages ont la même `url`, ou un résultat de `search.yaml` cite une `url` inconnue ;
- une expression régulière de `search.yaml` est invalide ;
- deux rôles ont le même mot de passe, ou un rôle n'en a pas.

---

## 6. La timeline

### Interface d'un type de nœud

```ts
interface NodeType<Config, State> {
  name: string
  outputs: string[]
  init(config: Config): State
  inputs: Handlers | ((config: Config) => Handlers)   // fonction si les noms dépendent de la config (AllOf)
  config: ZodType<Config>                             // forme de la config, vérifiée au chargement
  wakeups?: string[]                                  // entrées réservées aux réveils : jamais un joueur
  view?(state: State, config: Config, clock: ViewClock): unknown   // ce que voient les joueurs ; absent = invisible
}

// Dans une entrée :
// ctx.state / ctx.config         état (modifiable) et config du nœud
// ctx.now                        heure de jeu de l'action (ms de partie, pauses exclues)
// ctx.emit('solved')             déclenche les liens branchés sur cette sortie
// ctx.effect({ type: 'cue', … }) effet de bord, transmis par la session au bon module
// ctx.schedule('elapse', ms)     demande un réveil : cette entrée sera appelée dans ms de jeu
// ctx.cancel('elapse')           annule ce réveil
// return { ok, message }         réponse renvoyée à la tablette qui a envoyé la commande
```

Un type de nœud ne connaît que lui-même : ni les autres nœuds, ni les liens, ni les rôles, ni le réseau.

### Propriétés communes à tous les nœuds

Gérées par le moteur :

| Propriété | Rôle | Défaut |
|---|---|---|
| `enabled` | Actif ? Un nœud inactif est invisible et ignore ses entrées. Les entrées intégrées `enable` / `disable` le changent (jamais appelables par un joueur). | `true` |
| `allow` | Rôles autorisés à **agir** (sécurité : une commande forgée est refusée). | aucun |
| `visible` | Qui **voit** le nœud, et quand (ergonomie). | personne |
| `journal` | Pour chaque sortie, l'entrée à écrire dans le journal : texte, `pour`, `notifier`. | rien (la sortie est quand même journalisée pour le MJ) |

### État et exécution

```ts
type EngineState = {
  nodes: Record<string, { enabled: boolean; data: unknown }>
  fired: string[]
  wakeups: { node: string; input: string; at: number }[]   // réveils en attente, en heure de jeu
}
```

```
action (tablette, MJ, IoT, timer)
        ↓
 file d'attente (FIFO) ──► nœud.inputs[x](ctx) ──► ctx.emit('sortie') ──► ajoutée à fired
        ↑                                                   │
        └────────────── liens branchés sur cette sortie ◄───┘
        ↓ (file vide)
 { nouvel état, effets, signaux, réponse }
```

Garde-fous : une limite de signaux par action (contre les boucles), une file FIFO (ordre déterministe), une fonction pure (une erreur annule toute l'action).

### Types de nœuds

Existants (config et entrées / sorties de chacun : `templates/scenario.yaml`) : `PasswordLock`, `App`, `MailThread`, `AllOf`, `IotCue`, `Timer`, `Delay`. (`Notify` a été retiré à l'étape 7 : un message aux joueurs s'écrit avec `journal:`.) Prévus, au fur et à mesure des besoins : `AnyOf`, `Counter`, et les nœuds alimentés par le clavier et la porte (section 11.4).

**Le temps** (étape 8) : le moteur n'appelle jamais `setTimeout` et ne lit jamais l'heure.
- **L'heure de jeu** : le temps de partie écoulé, qui ne compte que pendant `running` (ni la salle d'attente, ni les pauses). La session la tient (`clock` de la session : `ecouleMs` + depuis la dernière reprise) et la donne à chaque action (`at`), que les nœuds lisent dans `ctx.now`.
- **Les réveils** : un nœud demande `ctx.schedule(entrée, durée)` ; le réveil est rangé dans l'état (`wakeups`), donc sauvegardé avec la partie. Après chaque changement, la session arme un vrai minuteur par réveil (seulement pendant `running`) ; à l'échéance, elle envoie l'entrée par `dispatch`, avec l'acteur `timer`. Un réveil annulé entre-temps ne fait rien.
- **Les entrées de réveil** (`wakeups` du type, ex. `elapse`) ne sont jamais appelables par un joueur, même dans `allow`. Le MJ peut les forcer (« ⚡ maintenant » dans le tableau de bord).
- **Pause** : les minuteurs sont désarmés et l'heure de jeu s'arrête ; à la reprise, ils repartent pour le temps qui restait. **Redémarrage du serveur** : les réveils sont réarmés depuis l'état sauvegardé ; si la partie tournait, le temps où le serveur était arrêté compte (les joueurs, eux, ont continué).
- **Les vues ne bougent pas toutes seules** : un `Timer` qui tourne donne son heure de fin en heure du serveur (`finMs`), pas un temps restant qui changerait à chaque calcul ; la tablette décompte elle-même (corrigée avec `heureServeur` de `welcome`). En pause, il donne `restantMs`, figé.
- Durées dans `scenario.yaml` : `90` (secondes), `90s`, `15min`, `1h`, `1h30`, `2min30s`.

---

## 7. Sessions et journal

### La session

```ts
type Session = {
  id: string          // '2026-11-09_14h30_les-requins'
  teamName: string
  status: 'lobby' | 'running' | 'paused' | 'ended'
  createdAt: number
  startedAt: number | null
  endedAt: number | null
  state: TimelineState
}
```

```
lobby ──► running ◄──► paused
                │
                ▼
              ended ──► archivée
```

- Une seule partie à la fois. L'id combine date, heure et nom d'équipe (une équipe qui rejoue n'écrase pas son historique) ; il sert aux logs et au journal.
- **Le MJ l'ouvre en chargeant un scénario** depuis le back-office : la partie reçoit un **code de 4 caractères**, sans caractères ambigus (pas de 0/O, 1/I/L), que les joueurs saisissent pour la rejoindre. Puis il la lance, la met en pause, la termine. Pas de nouvelle partie tant que la précédente n'est pas terminée.
- Quand la partie se termine, les tablettes reçoivent `partie:terminee` et reviennent à l'écran de connexion ; leurs jetons ne valent plus rien.
- Hors `running`, seul le MJ peut agir.
- Chaque ligne de log porte la session (logger enfant pino).
- Au démarrage, le serveur reprend la session non terminée (sauvegardée dans SQLite, `data/sessions.sqlite` ; `SESSIONS_DB` pour un autre fichier, `:memory:` pour ne rien garder) : état du moteur, réveils et horloge de jeu, journal, tablettes et leurs jetons.
- L'id d'une session est unique : une équipe qui rejoue dans la même minute reçoit `-2`, `-3`… L'historique d'une partie n'est jamais écrasé.
- Sans partie ouverte, aucune tablette ne peut se connecter (« aucune partie ouverte »).

### Le journal

Un seul journal par session, natif du moteur, indépendant du scénario.

```ts
// shared/src/journal/index.ts
type JournalEntry = {
  id: string                       // 'j-1', 'j-2'… dans l'ordre de la partie
  at: number
  type: string                     // MJ seul : 'signal' | 'refus' | 'session' | 'mj' ; joueurs : 'scenario' | 'indice' | 'message'
  data: unknown                    // forme selon le type (IndiceData, MessageData, ScenarioData, JournalMJData)
  pour?: { tous: true } | { roles: string[] } | { tablette: string }   // absent = MJ seul
  notifier: boolean                // affichée aussi à l'écran des destinataires
}
// Ce que reçoit une tablette : la même entrée, sans `pour`.
type JournalVue = { id: string; at: number; type: 'indice' | 'message' | 'scenario'; data: unknown; notifier: boolean }
```

| Type | Écrit par | `data` |
|---|---|---|
| `signal` | une action qui a fait tourner le moteur (joueur, MJ, IoT) | `{ de, commande, ok, message?, trace }` : la trace liste chaque sortie déclenchée et chaque lien suivi |
| `refus` | une action refusée (droits, partie pas lancée…) | `{ de, commande, message }` |
| `session` | un changement de statut | `{ statut }` |
| `mj` | un envoi d'indice | `{ texte }` (« indice alarme-1 → tous ») |
| `recherche` | une recherche dans le faux Google | `{ de, saisie, resultats }` (`de` : la tablette, « ops-2 ») |
| `scenario` | `journal:` sur un nœud | `{ texte }` |
| `indice`, `message` | le MJ | `{ titre?, texte }`, `{ de?, texte }` |

| Source | Exemples | Destinataires |
|---|---|---|
| Le moteur | chaque signal, partie lancée / en pause / terminée, tentative refusée | **MJ seul** |
| Le scénario (`journal:` sur un nœud) | « Alarme désactivée à 14h32. » | `pour` |
| Le MJ | un indice préparé ou écrit à la main | ceux qu'il choisit : tous, un rôle, une tablette |

- **Par défaut, une entrée n'est vue que par le MJ** : la mécanique du jeu (signaux, pause, refus) ne sort jamais chez les joueurs.
- **Un joueur** voit, dans la fenêtre « Journal » toujours présente sur sa tablette, les entrées adressées à son rôle ou à sa tablette.
- **Le MJ** voit tout, avec des filtres par type. Il n'est jamais cité dans `pour`.
- `notifier: true` : l'entrée s'affiche aussi à l'écran à son arrivée. Sinon, elle est silencieuse.
- `{heure}` dans un texte est remplacé par l'heure de l'entrée.
- Chaque tablette a un **identifiant stable** (« ops-2 »), donné à sa première connexion et gardé avec son jeton ; il est dans son `welcome` et dans la liste `tablettes` du MJ. C'est ce qui permet `pour: { tablette }`.
- Le journal est sauvegardé avec la session et sert au débrief. Une tablette qui redémarre reçoit tout son journal.

---

## 8. Connexions, rôles, MJ et sécurité

### Connexion

```
MJ (back-office)      ── charge le scénario ──►  partie ouverte, code K7QX (config.yaml du scénario)

Tablette                                         Serveur (connections)
────────                                         ─────────────────────
K7QX + mot de passe ops ──── code + mdp ──────►  bon code ; rôle ops ; 2 ops connectées sur 6 → OK
                        ◄─── welcome ──────────  { role: ops, ecran: bureau, token }  → salle « ops »

(redémarrage)
renvoie son jeton       ──── jeton ───────────►  reconnue : ops, même place

sans partie ouverte     ──────────────────────►  refusé : aucune partie ouverte
mauvais code            ──────────────────────►  refusé : code de partie inconnu
mauvais mot de passe    ──────────────────────►  refusé : mot de passe inconnu
7e tablette ops         ──────────────────────►  refusé : nombre maximum de joueurs atteint
```

- Une place = une tablette connectée. Une reconnexion avec jeton n'est pas soumise à la limite.
- Les jetons sont sauvegardés avec la partie : après un redémarrage du serveur, une tablette revient avec son jeton, avec le même rôle et le même identifiant (« ops-2 »). Si le serveur refuse le jeton (« jeton inconnu » : partie terminée, ou jeton d'une autre partie), la tablette revient à l'écran de connexion.
- Le rôle vient toujours du serveur (mot de passe ou jeton), jamais d'un champ que la tablette annonce.
- Une tablette peut se connecter dès l'ouverture de la partie, mais ses actions sont refusées tant que le MJ ne l'a pas lancée. En attendant, elle affiche la **salle d'attente** : une silhouette par place prévue dans `config.yaml` (le `max` de chaque rôle), grise tant qu'elle est libre, bleue pour un master et verte pour une ops dès qu'une tablette s'y connecte. La même vue apparaît dans le back-office.

### Le back-office du MJ

Le MJ a **son propre portail** : la page `/backoffice` du front, reliée au namespace Socket.IO `/backoffice`, avec sa propre authentification. Les joueurs ne peuvent pas l'utiliser, et le MJ ne passe pas par l'écran des joueurs.

- **Compte** : identifiant `mj`, mot de passe `GM_PASSWORD` du fichier `.env`, **obligatoire** : sans lui, le serveur refuse de démarrer. Il n'est jamais écrit dans les logs.
- **Ce qu'il fait aujourd'hui** : voir les scénarios disponibles (les invalides sont listés, grisés, avec leurs erreurs, et ne peuvent pas être choisis), charger un scénario (ce qui ouvre la partie et donne le code), lancer (le scénario est revérifié à ce moment : s'il est devenu invalide, la partie n'est pas lancée), mettre en pause, reprendre, terminer, voir les places de chaque rôle se remplir (silhouettes).
- **Tableau de bord** (étape 6) : nœuds, sorties déclenchées, pages, « voir comme… », forcer une entrée ou une sortie.
- **Journal et indices** (étape 7) : tout le journal de la partie (filtrable : ce que voient les joueurs, ou aussi la mécanique) ; les indices préparés, mis en avant quand ils sont utiles, modifiables avant l'envoi ; un message écrit à la main ; destinataires : tous, un rôle ou une tablette.

### Rôles

Des **noms** définis dans `config.yaml`, que le moteur se contente de comparer (`visible`, `allow`, `pour`, salles). Pour cet escape game : un **master** (tablette fixe commune, tout ce qui est actif) et des **ops** (petites tablettes, tout ce qui est passif).

### Le MJ

| | |
|---|---|
| Il voit tout, tout le temps | jamais cité dans `visible` ni `pour` ; son tableau de bord est construit par `backoffice` |
| Il peut tout déclencher | pour le moteur, c'est un acteur privilégié : ni `allow` ni la pause ne s'appliquent |
| Il pilote la session | créer, lancer, mettre en pause, terminer, forcer une action |
| Il envoie des indices | préparés ou écrits à la main, à tous, à un rôle ou à une tablette, notifiés ou non |
| Ses actions sont tracées | dans le journal (MJ seul) : « le MJ a forcé `alarmPanel.solved` » |
| Il n'est dans aucun fichier du scénario | son mot de passe est dans `.env` |

**Son tableau de bord** : tous les documents avec un code couleur par partie (visible, à venir après X, disparu, réservé à d'autres rôles) ; « voir comme… » un rôle ; les indices préparés, mis en avant quand ils sont utiles ; l'état des nœuds, `fired`, le journal complet, les tablettes connectées, l'état du gateway IoT. Plus tard, un « et si… » : voir ce qu'un rôle verrait si telle sortie était déclenchée.

`views` fournit une fonction générique `explain(page, fired)` (qui voit chaque partie, sous quelle condition) ; la session la transmet à `backoffice`. `views` ne sait rien du MJ.

### Sécurité

- Toute commande est validée côté serveur (`allow`, statut de la session, et pour les commandes `bo:*`, la connexion du MJ au back-office). Cacher un bouton ne protège rien : des joueurs ouvriront les outils de développement.
- Aucun texte de jeu ni aucune solution dans le code du front.
- Une page indisponible renvoie « introuvable », jamais « interdit ».
- Les textes (y compris ceux du MJ) sont affichés comme du texte, jamais interprétés comme du HTML.
- Toute tentative refusée est journalisée (MJ seul).

---

## 9. Protocole Socket.IO

Types dans `shared/src/protocol.ts`.

**Tablettes** (namespace principal) : connexion `io({ auth: { code, password } })` ou `io({ auth: { token } })`.

**Un seul protocole pour toutes les applications.** Navigateur, champ de saisie, courrier, shell… : chaque application est un nœud de la vue, et elle parle au serveur avec le même message, `cmd`. Les pages ne sont pas à part : ce sont les données que lit le navigateur. Une application nouvelle n'ajoute aucun message.

| Client → serveur | Contenu | Réponse directe |
|---|---|---|
| `cmd` | `{ node, input, payload? }` : l'entrée `input` du nœud `node` (une application de sa vue) | `{ ok, message?, data? }` ; `data` : ce que la tablette a demandé (une page, des résultats…) |

Deux sortes d'entrées, mais un seul message :
- une **action** change la partie et peut la faire avancer (`PasswordLock.submit`, `MailThread.send`…) : elle passe par le moteur, qui vérifie `allow` et le statut de la partie ;
- une **lecture** demande quelque chose sans rien changer : elle est répondue par le module `views` (`apps.ts`), à partir du contenu du scénario et de l'avancement. Il faut que la tablette voie l'application (nœud visible pour son rôle et actif, partie lancée ou en pause) ; `allow` ne s'applique pas. Une lecture peut laisser une trace dans le journal du MJ (la recherche).

Les lectures du navigateur (nœud `App`, `app: Browser`) :

| Entrée | `payload` | `data` de la réponse |
|---|---|---|
| `open` | `{ url }` | la `PageView`, filtrée pour le rôle ; `{ ok: false, message: 'Page introuvable' }` si elle n'existe pas **ou** n'est pas visible (même réponse) |
| `search` | `{ query }` : la saisie telle quelle (200 caractères au plus) | `{ results }` : `{ url, title, snippet }[]`, seulement ceux que la tablette peut voir ; jamais les mots-clés |

**Lectures suivies** : le serveur retient la dernière lecture de chaque entrée de chaque application (la page ouverte, la dernière recherche) et, après chaque changement d'état, la recalcule ; si la réponse a changé, il envoie `app:update`. Ouvrir une autre page remplace la précédente ; une page fermée n'a pas à être signalée (ses mises à jour sont ignorées par le front).

| Serveur → client | Contenu | Quand |
|---|---|---|
| `welcome` | `{ role, ecran, token, tablette, heureServeur }` (`tablette` : identifiant stable, « ops-2 » ; `heureServeur` : pour décompter les `Timer`) | après une connexion acceptée |
| `partie:etat` | `{ equipe, statut, roles }` : statut de la partie et, par rôle, places (`max`) et tablettes connectées | à chaque connexion ou déconnexion d'une tablette, et à chaque changement de statut |
| `partie:terminee` | `{ message }` | quand le MJ termine la partie (la tablette est ensuite déconnectée) |
| `view` | `ViewState` du rôle | à la connexion, puis dès qu'elle change, **quelle qu'en soit la cause** (action d'un autre joueur, du MJ, de l'IoT, du temps) : la tablette n'a rien à demander |
| `app:update` | `{ node, input, payload, result }` : la nouvelle réponse (`{ ok, message?, data? }`) à une lecture suivie ; `payload` dit laquelle (ex. `{ url }`) | quand cette réponse a changé (une partie de page apparaît, une page devient visible ou disparaît, un résultat se débloque) |
| `journal` | `JournalVue[]` : toutes les entrées adressées à son rôle ou à elle (jamais les signaux, refus, statut) | à chaque connexion |
| `journal:add` | `JournalVue` : une nouvelle entrée qui la concerne | à chaque nouvelle entrée |


**Back-office du MJ** (namespace `/backoffice`) : connexion `io('/backoffice', { auth: { identifiant, motDePasse } })` ou `{ auth: { token } }`.

| MJ → serveur | Contenu | Réponse directe |
|---|---|---|
| `bo:charger` | `{ scenario, equipe }` | `{ ok, message }` (« partie ouverte, code K7QX ») |
| `bo:lancer`, `bo:pause`, `bo:reprendre`, `bo:terminer` | — | `{ ok, message }` |
| `bo:force` | `{ node, input, payload? }` (une entrée, sans contrôle de droits) ou `{ node, output }` (une sortie, ses liens sont suivis) | `{ ok, message }` ; tracé dans le journal comme venant du MJ |
| `bo:seeAs` | `{ role }` | `{ ok, vue, pages }` : exactement la vue d'une tablette de ce rôle, et les pages qu'elle peut ouvrir |
| `bo:indice` | `{ indice, data?, pour?, notifier? }` (un indice préparé, `data` remplace champ par champ) ou `{ type, data, pour?, notifier? }` (écrit à la main) | `{ ok, message }` (« indice alarme-1 envoyé à 2 tablette(s) connectée(s) ») ; tracé (MJ seul) |

| Serveur → MJ | Contenu | Quand |
|---|---|---|
| `bo:welcome` | `{ token }` | après une connexion acceptée |
| `bo:etat` | `{ scenarios, partie, roles, tableau, tablettes }` : `roles` = places et tablettes connectées par rôle ; `tableau` = le tableau de bord (chaque nœud avec son état, sa config, qui le voit, ses entrées et sorties ; les sorties déclenchées ; chaque page et chaque partie de page avec qui la voit : visible, à venir, disparue ; les indices préparés, avec `utile` ; le temps de jeu et les réveils en attente, `minuteurs`) ; `tablettes` = `{ id, role, connectee }` | à la connexion, puis après chaque changement (partie, tablettes, état du jeu) |
| `bo:journal` | `JournalEntry[]` : tout le journal de la partie | à la connexion, et quand le MJ ouvre une partie |
| `bo:journal:add` | `JournalEntry` | à chaque nouvelle entrée |

```ts
type ViewState = { role: string; ecran: string; session: SessionInfo | null; nodes: NodeView[] }
type NodeView  = { id: string; type: string; enabled: boolean; data: unknown }
type PageView  = { url: string; template: string; onglet?: { icone?: string }; data: unknown }
```

- **Toujours l'état complet** (vue, réponse d'une lecture), jamais des différences : une tablette qui redémarre retrouve tout. Le journal fait exception : on ne fait qu'y ajouter, donc il est envoyé en entier à la connexion puis entrée par entrée.
- **Une lecture renvoie la réponse actuelle et devient suivie dans le même temps** : pas de fenêtre de course entre « je lis » et « je m'abonne ».
- **Après chaque changement d'état**, quelle qu'en soit la cause, le serveur recalcule la vue de chaque tablette connectée et ses lectures suivies (il garde la dernière version envoyée de chacune), et n'envoie que ce qui a changé, à qui c'est arrivé.

---

## 10. Le front

Une application monopage : `GET /` renvoie un `index.html` quasi vide et `app.js` (compilé par Vite), qui affiche l'écran de connexion, ouvre le socket et construit le HTML à partir des données reçues.

| Couche | Connaît Socket.IO ? | Responsabilité |
|---|---|---|
| `network/` | **oui, seule** | connexion (mot de passe, jeton), commandes, réception des vues, pages et journal |
| `state/` | non | dernière vue, pages ouvertes, journal |
| `shells/` | non | l'écran : connexion (code + mot de passe), salle d'attente (partie pas lancée ou en pause), celui indiqué par `view.ecran`, ou le back-office du MJ si l'adresse est `/backoffice` |
| `os/` | non | bureau Windows, fenêtres, barre des tâches |
| `apps/` | non | navigateur, mail, cracker, shell, fenêtre Journal (toujours présente) |
| `templates/` | non | un `.vue` par template de page |
| `journal/` | non | un `.vue` par type d'entrée de journal (fenêtre Journal et affichage à l'écran) |

Un registre associe chaque nom de template à son composant :

```vue
<component v-if="page" :is="TEMPLATES[page.template]" :data="page.data" />
<Page404 v-else-if="introuvable" />
```

- **Le contrat YAML ↔ template** : la forme du `data` de chaque template est dans `shared/src/templates/`. Le serveur s'en sert pour vérifier les YAML, le `.vue` pour typer ses props.
- Quand une page est renvoyée avec une partie de plus, le `:key` (l'`id` de la partie) permet à Vue de n'ajouter que la nouvelle partie.
- Restent locales à la tablette : fenêtres ouvertes, page courante, historique de navigation, menu Démarrer, horloge.

---

## 11. IoT

> Partie conçue et implémentée par le responsable IoT de l'équipe.

### 11.1 Principe : Socket.IO + `iot-gateway`

Le serveur reste la **source de vérité**. Le `iot-gateway` est un exécuteur matériel : il ne décide rien du scénario.

- Le serveur expose un seul HTTP/Socket.IO, avec le namespace `/iot` pour le gateway.
- Le gateway s'authentifie avec `IOT_GATEWAY_TOKEN` (variable d'environnement, aussi passée dans `docker-compose.yml`).
- `shared/src/iot-protocol.ts` contient le contrat filaire (export `@escape/shared/iot`).
- `server/src/modules/iot/port.ts` contient l'interface serveur `IotPort`.
- `server/src/modules/iot/cues.ts` contient les cues du scénario, côté serveur uniquement.
- Le gateway n'importe que `@escape/shared/iot` : il ne connaît ni `CueName`, ni `CUES`, ni `IotPort`.

### 11.2 Protocole

| Événement | Sens | Rôle |
|---|---|---|
| `HELLO` | gateway → serveur | annonce `gatewayId`, version, devices, état réel |
| `WELCOME` | serveur → gateway | `sessionId` et `desiredState` |
| `COMMAND` | serveur → gateway | commande précise `light` ou `audio`, avec `commandId` |
| `COMMAND_ACK` | gateway → serveur | résultat de la commande et état réel des sorties |
| `EVENT` | gateway → serveur | événements `door` et `code` |
| `EVENT_ACK` | serveur → gateway | réponse uniquement au code |
| `STATE` | gateway → serveur | état réel complet |

Règles :

- une commande est une `Promise` côté serveur, corrélée par `commandId`, avec un timeout de 5 secondes par défaut (configurable à la création de l'adapter) ;
- les messages gateway → serveur (`HELLO`, `COMMAND_ACK`, `EVENT`, `STATE`) sont validés à l'exécution ; un payload invalide est ignoré et journalisé sans son contenu ;
- les commandes d'un cue partent en parallèle en best effort ; en cas d'échec partiel, le résultat liste les commandes échouées et le nombre appliqué, sans rollback matériel ;
- deux acks distincts : `COMMAND_ACK` pour les commandes, `EVENT_ACK` pour le code ; le traitement du code expire après 5 secondes par défaut ;
- la porte et le mouvement sont fire-and-forget, sans ack ;
- il n'y a pas d'événement audio gateway → serveur : l'audio est une commande, et son état réel remonte via `STATE` ;
- la porte est un capteur d'entrée, jamais dans `desiredState` ;
- `IotDesiredState` contient uniquement les sorties : `lights` et `audio` ;
- `IotDeviceState = IotOutputState & IotInputState`.

Les cues sont résolus côté serveur. Par exemple `alarm` devient :

```ts
[
  { type: 'light', action: 'scene', scene: 'alarm' },
  {
    type: 'audio',
    action: 'play',
    audio: { track: 'alarm.mp3', volume: 80, loop: true },
  },
]
```

Le gateway ne reçoit que ces commandes précises, jamais le nom du cue.

### 11.3 Le gateway et le matériel

Le gateway peut tourner sur le même serveur physique que le serveur principal ou sur un Raspberry Pi. Le protocole ne change pas : seule la couche devices change.

Le gateway est un seul processus Node. Il instancie ses devices via de la configuration :

```ts
type GatewayConfig = {
  gatewayId: string
  serverUrl: string
  token: string

  light: { driver: 'fake' | 'wled'; wled: { url: string; presets: Record<string, number> } }
  audio: { driver: 'fake' | 'mpv'; dir: string; device?: string; command: string }
  deviceHttp: { host: string; port: number; token?: string }
  door: { driver: 'fake' | 'http' }
  keypad: { driver: 'fake' | 'http' }
}
```

- **Lumières** : bandeau 12 V non adressable piloté par un ESP32/WLED en mode Analog/PWM (3 MOSFET R/G/B). Le driver `wled.ts` appelle `POST /json/state` du contrôleur : une scène du serveur (`alarm`, `ambiance`…) est associée à un preset WLED via `IOT_WLED_PRESETS`. `getState()` renvoie la dernière scène appliquée, pour `STATE`/`HELLO`. Le contrôleur WLED a une IP statique (`IOT_WLED_URL`) ; son API n'a pas d'authentification, donc elle reste sur le LAN isolé. WLED en adressable ou MQTT reste possible derrière la même interface `LightDevice`.
- **Audio** : driver `mpv` générique pour l'instant. L'enceinte filaire ou USB est recommandée : elle reste proche de l'hôte qui exécute `mpv`. La sortie est configurable (`device`), avec la sortie par défaut comme fallback. Un driver Bluetooth ou WiFi/Chromecast pourra être ajouté plus tard derrière la même interface `AudioDevice`.
- **Clavier ESP32** : envoie le code au gateway via `POST /devices/keypad-main/events` sur le bus HTTP local, avec l'en-tête `X-Device-Token`. Le gateway émet un `EVENT` de type `code` et attend l'`EVENT_ACK`. Le retour d'affichage n'est pas implémenté (`display()` ne fait que logger).
- **Porte** : capteur magnétique à contact reed switch, deux états (`open` / `closed`), envoyés sur `POST /devices/door-main/events`. Le gateway garde le dernier état pour `STATE`/`HELLO`. MQTT reste une perspective (§11.6).

Lancement en développement : `npm run dev:gateway` (devices factices par défaut ; `fake.ts`).

### 11.4 Raccordement avec le moteur

Le moteur ne voit que l'interface `IotPort`. Le raccordement se fait dans `app.ts` (aujourd'hui `server/src/index.ts`), comme pour les autres modules.

| Sens | Côté IoT | Côté moteur | État |
|---|---|---|---|
| moteur → objets | `IotPort.cue(name)` | un nœud `IotCue` produit l'effet `{ type: 'cue', name }` ; la session appelle `Outputs.cue(name)` | ✅ nœud, effet et sortie en place ; branchement sur `IotPort` à faire |
| clavier → moteur | `IotPort.onCode(handler)` | le handler appelle `session.dispatch` sur un nœud `PasswordLock` (acteur `iot`) ; `ok` → `accepted`, `message` → `display` | ⏳ |
| porte → moteur | `IotPort.onDoor(handler)` | le handler appelle `session.dispatch` sur un nœud capteur (à créer), qui émet `opened` / `closed` | ⏳ |
| session → gateway | `getSessionId()`, `getDesiredState()` | l'id vient de la session active ; l'état désiré découle des cues joués | ⏳ (valeurs temporaires dans `index.ts`) |
| supervision | `getSnapshot()`, `onGatewayStatus()` | affichés dans la console MJ | ⏳ |

Test manuel audio : `IOT_AUDIO_SMOKE_TEST=1` joue la piste configurée par `IOT_AUDIO_SMOKE_TRACK` (défaut `alarm.mp3`) quand la gateway est en ligne. Le code est isolé dans `server/src/dev/audio-smoke.ts` ; il peut être activé explicitement en développement comme en Docker, et ses timers sont nettoyés à l'arrêt du serveur.

### 11.5 Points encore ouverts

- Sémantique exacte de `null` dans `IotDesiredState` : « éteint/arrêté » ou « ne rien changer ».
- `IotStateReport` existe dans `shared`, mais l'adapter serveur attend actuellement `IotDeviceState` pour `STATE`.
- Un seul `gatewayId` est pris en charge : le serveur refuse une deuxième gateway avec un autre identifiant. Une reconnexion du même `gatewayId` remplace l'ancien socket.
- La reprise audio après reconnexion ne gère pas encore de position dans la piste.

### 11.6 Perspective MQTT (information)

Ce qui suit décrit une cible envisagée si les ESP32 doivent un jour parler directement au serveur. Ce n'est pas l'état actuel de l'implémentation.

Socket.IO sur ESP32 est fragile : les bibliothèques sont peu maintenues et suivent mal les versions du protocole Engine.IO. MQTT apporterait :

- des bibliothèques solides côté ESP32 (PubSubClient, ou `mqtt` en MicroPython) ;
- un **Last Will** : le broker annonce lui-même qu'un appareil s'est déconnecté ;
- un débogage simple avec MQTT Explorer ;
- un conteneur `eclipse-mosquitto` et le paquet npm `mqtt` côté serveur.

Topics envisagés :

```
escape/dev/<deviceId>/cmd      serveur → appareil   {"action":"unlock"}
escape/dev/<deviceId>/event    appareil → serveur   {"type":"opened"}
escape/dev/<deviceId>/status   online/offline (retained + Last Will)
```

Les appareils resteraient des capteurs et des actionneurs, sans logique de scénario : la passerelle traduit un `event` en commande pour le moteur, exactement comme le fait aujourd'hui l'adapter Socket.IO.

---

## 12. Stack

| Couche | Choix |
|---|---|
| Serveur | Node + TypeScript, Express (front compilé, images des pages sous `/medias`), Socket.IO |
| Front | Vue 3 + Vite, application monopage |
| Contrats | `shared/` |
| Format du scénario | YAML, lu **côté serveur uniquement** (`js-yaml`) |
| Vérification | `zod` (YAML au démarrage, messages entrants) |
| Logs | pino, logger enfant par session |
| IoT | `iot-gateway` (Node), Socket.IO `/iot` (section 11) |
| Persistance | SQLite intégré à Node (`node:sqlite`, aucune dépendance native) ; en mémoire pour les tests |
| Tests | vitest |
