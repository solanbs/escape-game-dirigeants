# Plan du back

> **Où on en est et ce qu'il reste à faire, étape par étape, jusqu'à la fin du back.**
> Les notions utilisées (modules, nœuds, `visible`, journal…) sont définies dans [architecture.md](./architecture.md).

---

## 1. Où on en est

| Partie | État |
|---|---|
| Modules `timeline` (+ types de nœuds), `session`, `persistence` (SQLite), `iot` | ✅ dans `server/src/modules/`, un `index.ts` chacun |
| Moteur : nœuds, liens, droits (`allow`), garde-fous | ✅ testé |
| Sessions : cycle de vie, id lisible, logs par session, reprise | ✅ testé |
| IoT : adaptateur serveur + `iot-gateway` (devices factices) | ✅ testé, pas encore relié à la session |
| `index.ts` : assemble les modules | ✅ |
| Connexion des tablettes par mot de passe de rôle, `config.yaml` (étape 1) | ✅ testé, essayé sur un vrai serveur |
| Pages servies selon le rôle, filtre `visible` complet (étape 2) | ✅ testé, essayé sur un vrai serveur |
| Actions des joueurs (`cmd`) et pages qui changent en direct (étape 3) | ✅ testé, essayé sur un vrai serveur |
| Back-office du MJ : compte, portail `/backoffice`, charger un scénario, code de partie, lancer / pause / fin (étape 4) | ✅ testé, essayé sur un vrai serveur |
| Déroulé en YAML (`scenario.yaml`), configs des nœuds vérifiées, `visible` sur les nœuds, rôles libres (étape 5) | ✅ testé, démo et red team chargés |
| Scénario Carbona (red team) : `config.yaml` (1 master, 4 ops), déroulé réduit au navigateur | ✅ ses 24 pages se lisent ; énigmes à écrire par l'équipe scénario |
| Vues poussées aux tablettes, tableau de bord du MJ, forcer une étape, voir comme un rôle (étape 6) | ✅ testé, essayé sur un vrai serveur ; bureau des tablettes à construire depuis la vue (front) |
| Journal unique, `journal:` sur les nœuds, indices préparés (`indices/`) et envoyés par le MJ, identifiant stable des tablettes (étape 7) | ✅ testé, essayé sur un vrai serveur ; fenêtre Journal et notifications à construire (front) |
| Le temps : heure de jeu (pauses exclues), `Timer` et `Delay`, réveils sauvegardés et réarmés (étape 8) | ✅ testé (horloge simulée), essayé dans Docker ; affichage du compte à rebours à construire (front) |
| Le faux Google côté serveur : `search.yaml` vérifié, saisie libre, résultats filtrés par rôle et par avancement (étape 9) | ✅ testé, essayé dans Docker ; le faux Google du front est branché (`network/recherche.ts`) |
| Images des pages : chemin dans `assets/` du scénario vérifié au chargement, remplacé par son adresse ; le serveur sert seulement `assets/` sous `/medias/<scénario>/…` | ✅ testé, essayé dans Docker ; une photo dans la démo (LinkedIn de David) |
| Protocole unique des applications : tout passe par `cmd` (actions et lectures), réponse `{ ok, message?, data? }`, `app:update` pour les lectures suivies ; le navigateur (pages, faux Google) n'a plus de messages à lui | ✅ testé, essayé dans Docker ; front branché (`network/pages.ts`, `network/recherche.ts`) |
| Raccordement IoT | ❌ étape 10 (responsable IoT) |
| Sauvegarde SQLite : un redémarrage en pleine partie reprend tout, jetons des tablettes compris (étape 11) | ✅ testé, essayé dans Docker (`docker compose restart game`) |

**Commandes utiles**

```bash
npm test                                   # tous les tests du serveur
npm run demo                               # une partie jouée dans le terminal
npm run dev:server                         # le serveur seul : le MJ ouvre une partie depuis /backoffice
npm run dev:demo                           # idem, avec une partie de démo déjà lancée (code DEMO)
npm run mj -w @escape/server -- etat                  # faux MJ : état du back-office
npm run mj -w @escape/server -- charger demo "Les Requins"   # ouvrir une partie (affiche le code)
npm run mj -w @escape/server -- lancer                # lancer (aussi : pause, reprendre, terminer)
npm run mj -w @escape/server -- forcer alarmPanel.solved   # forcer une étape (ou noeud.entree=valeur)
npm run mj -w @escape/server -- voir ops              # ce que voit une tablette ops ; « tableau » : nœuds, temps, indices, tablettes
npm run mj -w @escape/server -- indice alarme-1 role:ops   # envoyer un indice préparé (ou : tous, tablette:ops-2)
npm run mj -w @escape/server -- message "Plus que 10 minutes" tablette:ops-2   # un message écrit à la main
npm run mj -w @escape/server -- journal               # tout le journal de la partie
npm run tablette -w @escape/server -- ops123 --code K7QX   # une fausse tablette (code DEMO par défaut)
npm run tablette -w @escape/server -- --token <jeton>  # reconnexion avec un jeton
npm run tablette -w @escape/server -- ops123 --page linkedin.com/in/david-ecnasiol   # regarder une page (et ses mises à jour)
npm run tablette -w @escape/server -- master123 --cmd mailDavid.send                 # envoyer une action
npm run tablette -w @escape/server -- ops123 --search "le linkedin de david"         # chercher dans le faux Google
npm run check && npm run check:docker                  # avant chaque push (CLAUDE.md, section 7)
```

**Encore provisoire dans le code** : les valeurs IoT temporaires de `index.ts` (étape 10). Les comptes du MJ (jetons du back-office) restent en mémoire : après un redémarrage, le MJ se reconnecte avec son mot de passe.

---

## 2. Comment on avance

Par **tranches** : chaque étape ajoute un peu dans plusieurs modules pour qu'**une fonctionnalité de plus marche de bout en bout**, plutôt que de finir un module avant de passer au suivant.

C'est comme ouvrir un restaurant : on sert d'abord un plat à une table (un peu de cuisine, un peu de salle, un peu de caisse), puis on élargit. À chaque étape, tout fonctionne et les problèmes de raccord apparaissent tout de suite.

Pour chaque étape : **le but**, **ce qu'on ajoute** (module par module), et **terminé quand** (ce qu'on doit constater). Pas besoin du front pour vérifier : une fausse tablette en ligne de commande suffit.

---

## 3. Les étapes

| # | Étape | Résultat visible |
|---|---|---|
| 1 | Connexion par mot de passe de rôle | une tablette reçoit son rôle |
| 2 | Une page servie | une tablette ouvre une page selon son rôle |
| 3 | Une page qui change | un post apparaît chez les ops quand le master agit |
| 4 | Le back-office : le MJ ouvre les parties | le MJ charge un scénario, les joueurs rejoignent avec un code |
| 5 | Le déroulé en YAML | le scénario de démo n'est plus du code |
| 6 | Les vues par rôle et le tableau de bord du MJ | chaque tablette reçoit son bureau ; le MJ voit tout |
| 7 | Le journal et les indices | journal joueur, indices du MJ |
| 8 | Le temps | un compte à rebours déclenche une suite |
| 9 | La recherche | le faux Google répond, sans exiger le mot-clé exact |
| 10 | Le raccordement IoT | le matériel suit la partie (responsable IoT) |
| 11 | La sauvegarde SQLite | un redémarrage ne perd rien |
| 12 | Finitions | plus rien de provisoire |

Le **front** peut se brancher dès la fin de l'étape 3.
Le **raccordement IoT** (étape 10) peut avancer en parallèle dès maintenant.

---

### Étape 1 : connexion par mot de passe de rôle ✅ faite

**But** : une tablette se connecte avec le mot de passe d'un rôle ; le serveur lui attribue ce rôle, vérifie qu'il reste de la place, la range dans la salle du rôle et lui donne un jeton de reconnexion.

```
 Tablette                                         connections
 { password: 'ops123' }   ─────────────────────►  rôle ops ; 2 sur 6 → OK ; crée un jeton
                          ◄──── 'welcome' ──────  { role: 'ops', ecran: 'bureau', token }
 { token }                ─────────────────────►  reconnue, sans compter une place de plus
 { password: 'azerty' }   ─────────────────────►  refus : mot de passe inconnu
```

| Où | Ce qu'on ajoute |
|---|---|
| `scenarios/demo/config.yaml` | Les rôles `master` (max 1) et `ops` (max 6) : `mot_de_passe`, `ecran`, `joueurs`. Dans `.env` et `.env.example` : `SCENARIO_DIR=scenarios/demo`. |
| `scenario-loader` (nouveau) | `loadConfig(dossier)` : lit `config.yaml` (`js-yaml`), vérifie la forme (`zod`) et l'unicité des mots de passe ; sinon, erreur qui nomme le fichier. |
| `connections` (nouveau) | `seats.ts`, sans réseau : `login(motDePasse)`, `resume(jeton)`, `leave(jeton)`. Une place = une tablette connectée ; `resume` ne vérifie pas la limite. `connections.ts` : branche ces règles sur Socket.IO (`io.use` à la connexion, `join` de la salle, `welcome`, `leave` à la déconnexion). |
| `shared/src/protocol.ts` | Le type `Welcome`. |
| `index.ts` | Crée le serveur Socket.IO, charge la config, branche `connections` et donne le même `io` au module IoT. Supprimer `realtime.ts`. |
| `server/scripts/tablette.ts` | Une fausse tablette : `tablette.ts <mot de passe>` ou `tablette.ts --token <jeton>`. |

**Terminé quand**
- `tablette.ts ops123` reçoit `{ role: 'ops', ecran: 'bureau', token }` ; `tablette.ts azerty` est refusée ;
- une 2e tablette master est refusée, puis acceptée quand la 1re se déconnecte ;
- une reconnexion avec jeton retrouve son rôle ;
- deux rôles au même mot de passe empêchent le démarrage ;
- le gateway IoT (`npm run dev:gateway`) se connecte toujours ;
- tests : `loadConfig`, `seats`.

> ⚠️ À prévenir côté front : sans mot de passe, la fenêtre de test actuelle ne se connecte plus. Le front doit ajouter un écran de connexion, et **revenir à cet écran si le serveur refuse le jeton** (« jeton inconnu », par exemple après un redémarrage du serveur). La fausse tablette fait de même : elle repasse par son mot de passe.

**Réalisé** : `scenarios/demo/config.yaml` ; module `scenario-loader` (`loadConfig`) ; module `connections` (`seats.ts`, `connections.ts`) ; type `Welcome` ; `realtime.ts` supprimé ; `scripts/tablette.ts` ; le Dockerfile copie `scenarios/`. Tests : `scenario-loader`, `seats`, `connections` (avec de vrais sockets).

---

### Étape 2 : une page servie ✅ faite

**But** : le serveur lit les pages au démarrage ; une tablette demande une page par son `url` et la reçoit si son rôle est dans `visible.roles`, sinon « introuvable ».

```
 Tablette ops        connections          session              views
 page:watch(url) ──► rôle = ops ────────► page('ops', url) ──► existe ? ops dans visible.roles ?
                 ◄── réponse directe ◄──────────────────────── { url, template, onglet, data } ou rien
```

| Où | Ce qu'on ajoute |
|---|---|
| `scenarios/demo/pages/` | Une page publique (copiée d'un gabarit, par exemple `linkedin.yml`) et une page réservée au master. |
| `scenario-loader` | `loadPages(dossier)` : lit tous les `.yml` ; refuse une `url` en double, un template inconnu, un `visible.roles` absent ou un rôle inconnu. |
| `views` (nouveau) | `page(pages, rôle, url)` : la page sans la clé `visible`, ou rien. |
| `session` | `page(rôle, url)` : appelle `views` avec les pages du scénario. |
| `connections` | Écoute `page:watch` et répond directement à la tablette. |

**Terminé quand**
- la fausse tablette ops reçoit la page publique, et « introuvable » pour la page du master ;
- la tablette master reçoit les deux ;
- une `url` en double ou un rôle inconnu empêche le démarrage ;
- tests : `loadPages`, `views.page`.

**Réalisé** : `scenarios/demo/pages/` (le LinkedIn de David, avec un post `visible: { after: mailDavid.sent }`, et une note réservée au master) ; `scenario-loader` lit et vérifie les pages (enveloppe stricte, template connu, `roles` obligatoire, rôles existants, `url` unique, `visible` des parties) et normalise les conditions ; module `views` (`page`, `isVisible`) avec **le filtre `visible` complet, en avance sur l'étape 3** (parties de page, `after`, `before`, règles par rôle), évalué pour l'instant avec une liste `fired` vide ; `session.page` ; `page:watch` dans `connections` ; types partagés `PageView`, `PageWatchResult`, `TEMPLATE_NAMES`, et `Conditionnel` aligné sur `visible` ; option `--page` de la fausse tablette ; une vérification de plus dans `check-docker.sh`. Le constructeur de `SessionManager` prend désormais un objet de dépendances. Les 24 pages de l'équipe passent la vérification.

---

### Étape 3 : une page qui change ✅ faite

**But** : une ops regarde le LinkedIn de David ; le master envoie le mail à David ; sans rien faire, l'ops voit apparaître un nouveau post. Si cette étape marche, toute la chaîne est validée.

```
 Ops                  Master             connections                 session              timeline / views
 page:watch(david) ────────────────────► retient « ops regarde david »
 ◄── page (1 post) ─────────────────────
                      cmd(mailDavid,  ─► ─────────────────────────► dispatch ───────────► mailDavid → « sent »
                          send)                                                           fired += mailDavid.sent
                      ◄── « envoyé » ───
                                         « les pages ont changé » ◄─
                                         redemande la page ────────► page(...) ─────────► views : post visible
 ◄── page:update (2 posts) ───────────── a changé → envoi
```

```yaml
# la même page, avant et après le mail
activite:
  - id: p1
    texte: "Fier de lancer Aérofourneau Consulting !"
  - id: p3
    visible: { after: mailDavid.sent }     # retiré avant le mail, gardé après (sans la clé visible)
    texte: "Certaines entreprises ne respectent pas leurs anciens…"
```

| Où | Ce qu'on ajoute |
|---|---|
| `timeline` | `fired` dans l'état : chaque sortie déclenchée y est ajoutée (une fois). |
| `timeline/nodes` | `MailThread` : entrée `send`, sortie `sent`. Un nœud `mailDavid` (`allow: [master]`) dans `demo.ts`. |
| `views` | ✅ déjà fait à l'étape 2 : le filtre `visible` complet. Il n'y a plus qu'à lui passer le vrai `fired`. |
| `scenario-loader` | Vérifier que chaque `after` / `before` cite un nœud et une sortie qui existent. |
| `session` | Remplacer la liste `fired` vide (`SessionManager.fired()`) par celle de la timeline. Après chaque action, prévenir les sorties : `pagesChanged()` (dans `ports.ts`). |
| `connections` | Écouter `cmd` → `session.dispatch` → réponse directe. Retenir les pages regardées par chaque tablette (`page:watch` / `page:unwatch`). Sur `pagesChanged` : redemander chaque page regardée et envoyer `page:update` si elle a changé. |

**Terminé quand**
- deux fausses tablettes : l'ops regarde la page (1 post) ; le master envoie `cmd { node: 'mailDavid', input: 'send' }` ; l'ops reçoit `page:update` (2 posts) ;
- la même commande envoyée par une ops est refusée ;
- `mailDavid.snet` (faute de frappe) dans une page empêche le démarrage ;
- tests : `fired` dans la timeline, et une page qui change quand `fired` change (le filtre lui-même est déjà testé).

**Réalisé** : `fired` dans l'état de la timeline (l'état devient `{ nodes, fired }`) et `Engine.outputs()` ; type de nœud `MailThread` et nœud `mailDavid` dans `demo.ts` ; la session utilise le vrai `fired` et appelle `pagesChanged()` après chaque changement ; `checkPageReferences` vérifie au démarrage chaque `after` / `before` des pages ; `connections` : `cmd`, `page:unwatch`, suivi des pages regardées, `page:update` (`{ url, page }`, `page: null` si elle n'est plus visible) seulement si la page a changé ; type partagé `PageUpdate` ; options `--cmd` et affichage des mises à jour dans la fausse tablette ; une scène de plus dans `check-docker.sh`. Pendant cette étape, l'option `--demo` lançait une partie sans MJ ; depuis l'étape 4, c'est le MJ qui ouvre les parties depuis le back-office, et `--demo` ne sert plus qu'aux essais rapides (code `DEMO`).

---

### Étape 4 : le back-office, le MJ ouvre les parties ✅ faite

**But** : sans partie, personne ne joue. Le MJ se connecte à **son propre portail** (`/backoffice`), **charge un scénario**, ce qui ouvre une partie avec un **code de 4 caractères** ; les joueurs la rejoignent avec ce code et le mot de passe de leur rôle (`config.yaml` du scénario) ; le MJ lance, met en pause, termine.

```
 MJ (/backoffice)                    Serveur                                   Tablettes
 identifiant mj + mot de passe ────► backoffice : compte vérifié
 « charger demo, Les Requins » ────► session.create → games.load('demo')
                                     (config, pages, déroulé vérifiés)
                ◄── « partie ouverte, code K7QX »
                                                                    ◄──── K7QX + mot de passe ops
                                     connections : places du scénario ────► welcome (salle d'attente)
 « lancer » ───────────────────────► session.start                          les actions sont acceptées
 « terminer » ─────────────────────► session.end ──── partie:terminee ────► retour à la connexion
```

| Où | Ce qui a été fait |
|---|---|
| `backoffice` (nouveau module) | Compte du MJ : identifiant `mj`, mot de passe `GM_PASSWORD` du `.env`, obligatoire (jamais dans les logs). Namespace `/backoffice` à part : connexion (mot de passe ou jeton), `bo:charger`, `bo:lancer`, `bo:pause`, `bo:reprendre`, `bo:terminer`, état `bo:etat` (scénarios, partie, tablettes connectées). |
| `session` | Une partie naît du chargement d'un scénario (`createGameLoader` : liste des dossiers de `SCENARIOS_DIR`, vérification au chargement) ; code de partie sans caractères ambigus ; nouvelle sortie `sessionChanged()`. Un scénario invalide est signalé (logs, back-office) et ne peut pas être chargé, sans empêcher le serveur de démarrer. |
| `connections` | Connexion par **code + mot de passe** ; `partie:etat` (statut, places par rôle) envoyé à toutes les tablettes à chaque changement ; places recréées à chaque partie à partir de sa `config.yaml` ; à la fin de la partie, `partie:terminee` puis déconnexion, et les jetons ne valent plus. |
| `shared` | `SessionInfo` (`code`, `scenarioId`, `scenarioTitle`), `AuthPayload` avec `code`, `PartieTerminee`, types du back-office. |
| front | Écran de connexion avec le code ; **salle d'attente** (une silhouette par place, grise puis bleue pour un master, verte pour une ops) ; back-office minimal sur `/backoffice` (connexion du MJ, choix du scénario, invalides grisés avec leurs erreurs, code affiché en grand, lancer / pause / reprendre / terminer, mêmes silhouettes). |
| outils | Faux MJ (`npm run mj`), fausse tablette avec `--code` ; le contrôle Docker joue le vrai parcours (le MJ charge `demo`, lance, puis les tablettes rejoignent avec le code). L'option `--demo` ne sert plus qu'aux essais rapides (code `DEMO`). |

---

### Étape 5 : le déroulé en YAML ✅ faite

**But** : le moteur prend tout son scénario dans le dossier : le déroulé (nœuds + liens) est dans `scenario.yaml`, et le code ne contient plus aucun nom de rôle.

```
 scenarios/<nom>/            scenario-loader                       timeline                    session (games.ts)
 config.yaml   ───────────►  rôles                          
 scenario.yaml ───────────►  forme, rôles cités (allow,  ───►  types de nœuds, config   ───►  partie prête,
                             visible), visible normalisé       de chaque nœud (zod),          ou scénario invalide
 pages/*.yml   ───────────►  pages                             liens                          avec la raison
                             ◄─── after / before des nœuds et des pages, rôles des configs ───┘
```

| Où | Ce qui a été fait |
|---|---|
| `scenarios/*/scenario.yaml` | Le déroulé de la démo (traduction de l'ancien `demo.ts`) et celui du red team (le navigateur seul, énigmes à écrire). Gabarit commenté : `templates/scenario.yaml` (tous les types de nœuds). |
| `scenario-loader` | `loadDeroule` : forme de `scenario.yaml`, noms de nœuds, liens `noeud.port`, rôles de `allow` et `visible` (définis dans `config.yaml`), `visible` normalisé et `roles` obligatoire. `checkDerouleReferences` : `after` / `before` des nœuds et rôles cités dans les configs. Messages de zod en français. |
| `timeline` | Chaque type de nœud déclare le schéma `zod` de sa config, vérifié par `createEngine` (erreur `EngineError` qui nomme le champ). `visible` remplace `visibleTo` ; le moteur ne l'évalue pas : `view(state, canSee)` reçoit le filtre de la session. Vue du MJ à part : `gmView`. |
| `session` | `createGameLoader(dossier)` lit tout dans le dossier ; `viewFor(role)` évalue `visible` avec le module `views` (même règle que les pages). |
| `shared` | `Role` devient `string` ; `PlayerRole` disparaît ; le MJ n'est plus un rôle. |
| supprimé | `server/src/scenarios/` (les déroulés en TypeScript). |

Tests : `deroule.test.ts` (chaque faute de `scenario.yaml` rend le scénario invalide avec sa raison ; un nœud qui apparaît en cours de partie ; un rôle `hacker` ajouté sans toucher au code).

---

### Étape 6 : les vues par rôle et le tableau de bord du MJ ✅ faite (serveur et back-office)

**But** : chaque tablette reçoit sa vue (son écran, les nœuds qu'elle a le droit de voir), à la connexion puis dès qu'elle change, quelle qu'en soit la cause. Le MJ, dans le back-office, voit tout le scénario et peut se mettre à la place d'un rôle.

```
 un changement d'état (joueur, MJ, IoT, temps) ──► session.dispatch / force ──► pushViews()
                                                                                     │
       connections : pour chaque tablette connectée, viewFor(son rôle) ◄─────────────┤
                     différente de la dernière envoyée ? ──► view                    │
       backoffice  : bo:etat avec le tableau de bord  ◄──────────────────────────────┘
```

| Où | Ce qui a été fait |
|---|---|
| `shared` | `ViewState.ecran` ; types du tableau de bord (`TableauDeBord`, `NoeudMJ`, `PageExpliquee`, `RegleExpliquee`), `Forcer`, `VoirComme`. |
| `timeline` | `fire(state, node, output)` : forcer une sortie (pur, suit les liens, trace `forced`) ; `ports()` : entrées et sorties de chaque nœud. |
| `views` | `explainCondition` et `explainPages` : chaque règle `visible` avec son état (visible, à venir, disparue) ; `visiblePages(role)`. |
| `session` | `viewFor` avec l'écran du rôle ; `dashboard()` ; `seeAs(role)` ; `force(cible)`, tracé comme venant du MJ. |
| `connections` | `view` envoyée à la connexion puis, sur `pushViews()`, à chaque tablette dont la vue a changé (comparée à la dernière envoyée). |
| `backoffice` | `tableau` dans `bo:etat` (rafraîchi après chaque changement d'état) ; `bo:force` ; `bo:seeAs`. |
| front | Back-office : tableau de bord (`components/TableauDeBord.vue`). Tablettes : la vue reçue est rangée dans `connexion.vue` (`state/connexion.ts`). |
| outils | Fausse tablette : affiche chaque vue reçue. Faux MJ : `forcer noeud.sortie`, `forcer noeud.entree=valeur`, `voir <rôle>`, `tableau`. Contrôle Docker : le MJ force l'alarme, la vue du master change sans action du joueur. |

**Reste côté front (Joao)** : construire le bureau à partir de `connexion.vue` (applications et champs de saisie des `nodes`, avec leur `id` pour envoyer `cmd`), à la place de `ecrans.ts`.

---

### Étape 7 : le journal et les indices ✅ faite (serveur et back-office)

**But** : un journal unique (architecture.md, section 7). Le moteur y écrit tout (MJ seul), le scénario y écrit via `journal:`, le MJ y envoie des indices ; chaque joueur voit sa partie dans sa fenêtre Journal.

```
 joueur / MJ / IoT ──► session ──► writeJournal(entrée) ──► persistence (appendJournal)
                                         │
                                         ├──► connections : journal:add, seulement aux tablettes visées par `pour`
                                         └──► backoffice  : bo:journal:add (le MJ voit tout)
 MJ ── bo:indice ──► backoffice (forme) ──► session.sendHint (indice, contenu, rôles, tablette) ──► writeJournal
```

| Où | Ce qui a été fait |
|---|---|
| `shared` | `shared/src/journal/` : `JournalEntry`, `JournalVue`, `PourJournal`, la forme de chaque type (`IndiceData`, `MessageData`, `ScenarioData`, `JournalMJData`). `Welcome.tablette`, `BackofficeState.tablettes`, `TableauDeBord.indices`, `EnvoyerIndice`. |
| `timeline` | La propriété commune `journal:` : quand une sortie listée est déclenchée (même forcée), effet `journal`. Le nœud `Notify` et l'effet `notify` ont disparu. |
| `scenario-loader` | `journal:` vérifié (texte, rôles de `pour`, clés = sorties du nœud) ; `indices/*.yml` lus et vérifiés (forme de `data` selon le type, rôles, `utile`, id en double). |
| `session` | `writeJournal`, seule façon d'écrire (ids `j-1`, `j-2`…, `{heure}` remplacé) : une entrée `signal` par action (avec sa trace), `refus`, `session` (statut), `scenario` ; `sendHint` (indice préparé modifiable, ou écrit à la main ; tout est vérifié) + une entrée `mj` qui trace l'envoi ; `journal()`, `journalFor(rôle, tablette)` ; indices et `utile` dans le tableau de bord. |
| `persistence` | `appendJournal`, `journal(sessionId)`. |
| `views` | `journalFor` et `journalEntryFor` : filtre par `pour`, retire `pour`. |
| `connections` | Un identifiant stable par tablette (« ops-2 »), gardé avec son jeton ; `journal` à chaque connexion ; `journal:add` aux seules tablettes concernées ; `tablettes()`. |
| `backoffice` | `bo:indice` (namespace du MJ : une tablette joueur ne peut pas l'envoyer) ; `bo:journal`, `bo:journal:add` ; `tablettes` dans `bo:etat`. |
| scénarios | Démo : l'alarme écrit « Alarme désactivée à {heure}… » via `journal:` ; `indices/alarme.yml`, `indices/fin.yml`. Gabarits : `journal:` dans `templates/scenario.yaml`, `templates/indices.yml`. |
| front | Back-office : `components/JournalMJ.vue` (indices préparés, message libre, journal complet). Tablettes : `network/journal.ts` → `state/journal.ts` (`entrees`, `notifications`), `connexion.tablette`. |
| outils | Fausse tablette : affiche `journal` et `journal:add`. Faux MJ : `indice`, `message`, `journal`. Contrôle Docker : l'ops retrouve l'annonce de l'alarme, reçoit l'indice du MJ en direct, et ne voit jamais les signaux. |

**Constaté** : le bon code d'alarme (ou le MJ qui la force) écrit « Alarme désactivée à … » chez le master et les ops ; un indice envoyé à une tablette n'arrive qu'à elle ; une tablette qui revient avec son jeton retrouve son journal ; signaux, refus et statut restent chez le MJ.

**Reste côté front (Joao)** : la fenêtre Journal des tablettes (un template par type : `indice`, `message`, `scenario`), lue dans `state/journal.ts`, et l'affichage à l'écran des `notifications` (fermées avec `fermerNotification(id)`).

---

### Étape 8 : le temps ✅ faite (serveur et back-office)

**But** : le scénario peut attendre ou compter à rebours (par exemple, « l'agent de sécurité arrive 15 minutes après le déclenchement de l'alarme »).

```
 Timer.start ──► ctx.schedule('elapse', 15 min) ──► état : wakeups [{ rondeAgent.elapse à 15:00 de jeu }]
                                                          │  (sauvegardé avec la partie)
 session : après chaque changement, un setTimeout par réveil, seulement pendant `running`
                                                          │
 15:00 de jeu ──► dispatch({ rondeAgent.elapse, from: timer }) ──► elapsed ──► liens, journal, vues…
```

| Où | Ce qui a été fait |
|---|---|
| `timeline` | Pas d'effet `schedule` finalement : les réveils sont **dans l'état** (`wakeups`), ce qui les sauvegarde avec la partie. `ctx.now`, `ctx.schedule`, `ctx.cancel` ; `wakeups` d'un type (entrées interdites aux joueurs) ; `at` d'une action ; vue calculée avec une `ViewClock`. |
| `timeline/nodes` | `Timer` (`start`, `stop` ; `elapsed` ; vue `{ titre, etat, finMs \| restantMs }`) et `Delay` (`in`, `cancel` ; `out`, avec la valeur reçue). Durées : `90`, `90s`, `15min`, `1h30`… |
| `session` | L'horloge de jeu (`clock`, pauses exclues, sauvegardée) ; un vrai minuteur par réveil pendant `running`, désarmé en pause, réarmé à la reprise et au redémarrage ; le réveil entre par `dispatch` (acteur `timer`, tracé dans le journal du MJ). |
| `backoffice` | `tempsDeJeuMs` et `minuteurs` dans le tableau de bord ; « ⚡ maintenant » pour faire sonner un compte à rebours. |
| `shared` | `Welcome.heureServeur`, `TableauDeBord.tempsDeJeuMs`, `MinuteurMJ`. |
| scénarios | Démo : `rondeAgent`, 15 min après l'alarme, visible du master et des ops, annonce dans le journal à la fin. Gabarit : `Timer` et `Delay` dans `templates/scenario.yaml`. |
| front | Back-office : bloc « Temps de jeu » du tableau de bord. Tablettes : `connexion.decalageServeurMs` pour décompter un `Timer`. |
| outils | Faux MJ : `tableau` affiche le temps de jeu et les minuteurs. Contrôle Docker : la ronde démarre avec l'alarme et reste figée pendant la pause. |

**Constaté** (tests avec horloge simulée) : le `Timer` sonne à la milliseconde près, sans action de personne ; une pause de 60 min ne le fait pas avancer ; il reprend là où il en était ; il est réarmé après un redémarrage ; un joueur ne peut pas le faire sonner ; le MJ peut.

**Reste côté front (Joao)** : afficher un `Timer` de la vue (`finMs` → décompte local avec `connexion.decalageServeurMs` ; `restantMs` figé en pause).

---

### Étape 9 : la recherche (le faux Google) ✅ faite (serveur)

**But** : le faux Google, **seul moteur de recherche du jeu**, répond à partir de `search.yaml`, sans que le joueur ait à taper exactement un mot-clé. Les règles du moteur sont dans architecture.md (section 5.3) ; la façon d'écrire les mots-clés dans [format_pages.md](./format_pages.md).

| Où | Ce qu'on ajoute |
|---|---|
| `scenario-loader` | Lire `search.yaml` ; transformer chaque mot-clé en règle de correspondance (mots dans n'importe quel ordre, ou expression régulière entre `/…/`) une fois pour toutes au démarrage. Refuser une expression régulière invalide ou un résultat dont l'`url` ne correspond à aucune page. |
| `views` | `search(recherches, pages, saisie, rôle, fired)` : normaliser la saisie (minuscules, sans accents, sans apostrophes ni tirets, ponctuation → espaces) ; trouver les recherches qui correspondent ; garder la plus précise (le plus de mots reconnus, puis l'ordre du fichier) ; ne renvoyer que les résultats dont la page est visible pour le rôle. |
| `connections` | Écouter `search` et répondre directement. Les mots-clés ne sont jamais envoyés à la tablette. |

**Terminé quand**
- tests sur la normalisation et la correspondance, avec un tableau de cas : « Procès Carbona », « le procès de carbona racing », « CARBONA PROCES » → la recherche `carbona proces` ; « prud'hommes carbona » et « prudhomes » → la recherche avec `/prud.?hom/` ; « carbona » seul → la recherche générale ; « xyz » → aucun résultat ;
- « carbona proces » l'emporte sur « carbona » quand les deux correspondent ;
- un résultat dont la page n'est pas encore visible n'apparaît pas, puis apparaît après la sortie qui la débloque ;
- une expression régulière invalide ou une `url` inconnue empêche le démarrage.

**Fait**

| Où | Ce qui a été fait |
|---|---|
| `scenario-loader` | `search.ts` : `search.yaml` (facultatif) lu et vérifié (forme, expressions régulières, `url` des pages) ; mots-clés normalisés ou compilés une fois ; `normalizeSearch`. |
| `views` | `search(recherches, pages, saisie, rôle, fired)` : les règles ci-dessus, plus le pluriel en -s / -x et le repli sur la recherche suivante si aucun résultat n'est visible. |
| `session` | `search(rôle, tablette, saisie)` ; chaque recherche notée dans le journal du MJ (type `recherche`). |
| `connections` | `search` → `{ results }`, réponse directe. |
| `shared` | `Recherche`, `ResultatRecherche`, `RechercheResult` ; type de journal `recherche`. |
| scénarios | Démo : `search.yaml` et une page débloquée par l'alarme (`notice-supersecure.yml`). Le `search.yaml` de la red team est valide tel quel. |
| front | `network/recherche.ts` → `state/recherche.ts` (`rechercher(saisie)`) ; les recherches dans le journal du MJ. |
| outils | Fausse tablette : `--search "…"`. Contrôle Docker : saisie libre, page du master absente, page débloquée présente. |

**Côté front (Joao), fait** : `Google.vue` utilise `rechercher()` / `state/recherche.ts` ; `client/src/data/recherches.ts` (qui lisait `search.yaml` au build), l'alias `@scenarios` et la copie de `scenarios/` à l'étape de build du `Dockerfile` sont supprimés.

---

### Étape 10 : le raccordement IoT *(responsable IoT)*

**But** : le matériel suit la partie (architecture.md, section 11.4).

| Où | Ce qu'on ajoute |
|---|---|
| `index.ts` / `session` | Brancher `cue()` sur `IotPort.cue` ; donner au gateway le vrai id de session et l'état désiré (à la place des valeurs temporaires). |
| `timeline/nodes` | Les nœuds alimentés par le clavier (`onCode` → `PasswordLock`, acteur `iot`) et par la porte (`onDoor`). |
| `backoffice` | L'état du gateway (`getSnapshot`) dans le tableau de bord. |

**Terminé quand** : avec `iot-gateway` et ses devices factices, le bon code au clavier fait avancer la timeline et l'alarme coupée joue le cue `alarm-off`.

---

### Étape 11 : la sauvegarde SQLite ✅ faite

**But** : un redémarrage du serveur en pleine partie ne perd rien.

| Où | Ce qui a été fait |
|---|---|
| `persistence` | `SqliteSessionRepo` avec `node:sqlite` (intégré à Node 22, aucune dépendance native à compiler dans l'image) : tables `sessions` (la session en JSON, horloge et réveils compris), `journal`, `tablets` (jetons) ; WAL. Le dépôt en mémoire garde la même interface, pour les tests. |
| `session` | `tablets()` / `recordTablet()` : les jetons passent par la session, jamais par `SessionInfo` (qui part vers les tablettes). Id de session unique (`-2`, `-3`… si la même équipe rejoue dans la minute). |
| `connections` | Les places partent des tablettes sauvegardées (`createSeats(config, { known, onNew })`) : même jeton, même rôle, même identifiant après un redémarrage. |
| `index.ts` | SQLite dans `data/sessions.sqlite` (`SESSIONS_DB` pour un autre fichier, `:memory:` pour ne rien garder) ; fermé proprement à l'arrêt. |
| Docker | `SESSIONS_DB` transmis par `docker-compose.yml` ; le contrôle utilise une base jetable dans le conteneur et vérifie un `docker compose restart game` en pleine partie. |

**Constaté** : même contrat testé sur les deux dépôts ; un « serveur » arrêté puis relancé sur le même fichier reprend la partie, l'avancement, le journal de chaque tablette, le compte à rebours (avec le temps qui restait), et les tablettes reviennent avec leur jeton (une nouvelle ops reçoit le numéro suivant).

À savoir : Node affiche un avertissement « SQLite is an experimental feature » au démarrage. Il est sans conséquence.

**Terminé quand** : on redémarre le serveur en pleine partie ; la session, l'état, le journal et les comptes à rebours reprennent ; les tablettes se reconnectent avec leur jeton (les jetons sont donc sauvegardés eux aussi).

---

### Étape 12 : finitions *(en partie faite ; la fin attend les étapes 10 et le vrai scénario)*

**But** : plus rien de provisoire dans le back.

- ✅ Anciens types retirés de `shared/src/index.ts` (`Team`, `AnswerRequest`, `SOCKET_EVENTS`, `PUZZLE_SOLVED`…) : plus personne ne les utilisait.
- ✅ Règles vérifiées automatiquement, sans dépendance de plus (`server/test/architecture.test.ts`, lancé par `npm test`) : un module n'en importe un autre que par son `index.ts` ; la timeline est pure (ni entrée/sortie, ni minuteur, ni `Date`, ni autre module) ; pas de `console.log` dans `server/src` ; le serveur n'importe rien du front ni du gateway.
- ✅ Images des pages (demandé par le front) : `fichier`, `photo`, `couverture`, `banniere`, `image` (et `logo` s'il finit par une extension d'image) donnent un chemin dans `assets/` ; `scenario-loader/medias.ts` vérifie le fichier (existe, est une image, ne sort pas du dossier) et le remplace par `/medias/<scénario>/<chemin>` ; `server/src/medias.ts` sert ce dossier, et lui seul (`server/test/medias.test.ts`).
- ✅ Protocole unique des applications (décidé avec Lucas) : chaque application parle au serveur avec le même message, `cmd { node, input, payload }` → `{ ok, message?, data? }`. Une **action** passe par le moteur ; une **lecture** (ce qu'une app demande sans rien changer) est répondue par `views/apps.ts`, table des lectures par valeur de `app` (le navigateur : `open` une page, `search` dans le faux Google). La tablette suit sa dernière lecture de chaque entrée : `app:update` quand la réponse change (remplace `page:update`). `page:watch`, `page:unwatch`, `page:update` et `search` disparaissent ; les nœuds ne changent pas. Les étapes 2, 3 et 9 ci-dessus décrivent les anciens messages, tels qu'ils étaient à l'époque.
- Relire [architecture.md](./architecture.md) et ce plan pour qu'ils décrivent exactement le code : fait au fil des étapes 7 à 11, à refaire après l'étape 10.

**Terminé quand** : le back fait tourner le vrai scénario Carbona Racing Team de bout en bout, avec les tablettes, le MJ et le matériel.
