# Front : ce qu'il reste à faire

Liste de travail du front (`client/`), tirée de [architecture.md](./architecture.md)
(sections 3, 9 et 10), de [plan-back.md](./plan-back.md) et de
[scenario.md](./scenario.md). À tenir à jour à chaque push.

**Légende** : `[x]` fait · `[ ]` à faire · ⏳ = attend une étape du back
(voir [plan-back.md](./plan-back.md)).

**Où en est le back (9 décembre)** : étapes 1 à 9 et 11 faites, 12 en partie.
Côté front, sont branchés : pages, commandes, vue (champs de saisie, mail,
compte à rebours), journal et notifications, faux Google, et le bureau construit
depuis les nœuds (chaque icône vient d'un nœud `App` ou `PasswordLock`).

**Ordre conseillé pour la suite** :
1. Commiter le découpage de `BureauWindows.vue` (section 1).
2. Les applications du scénario dont l'icône est déjà là, grisée : Shell, Cracker, Exfiltration (section 8).
3. Le courrier et les fichiers de Maël (section 8) : décidés, attendent Lucas pour le moyen.
4. Ransomware et écran de fin (section 8).
5. Les finitions (section 11) : vrais essais sur les tablettes.

**Le modèle à suivre** pour tout ce qui parle au serveur (CLAUDE.md, front) :
`network/` (seul à toucher le socket) → `state/` (état réactif, lu par les
composants) → `shells/` ou composants (affichent l'état, appellent `network/`).
Exemple de référence : `network/connexion.ts`, `state/connexion.ts`,
`shells/Connexion.vue`.

---

## 0. Déjà fait

- [x] Connexion d'une tablette (code de partie + mot de passe de rôle), jeton gardé, reconnexion *(Lucas)*
- [x] Salle d'attente avec silhouettes, et back-office du MJ `/backoffice` *(Lucas, style brut)*
- [x] Les 7 templates de page : `Article`, `Site`, `Annonce`, `Forum`, `IndexFile`, `Facebook`, `Linkedin`, et les blocs (`Blocs.vue`)
- [x] Les types partagés des templates : `shared/src/templates/` (`Bloc.ts`, `Communs.ts`, un fichier par template)
- [x] Une enveloppe par template (`apps/navigateur/Page*.vue`) : barre du faux navigateur + template
- [x] Les 24 pages du scénario Carbona s'affichent (servies par le serveur, section 3)
- [x] Faux Google branché sur la recherche du serveur (`network/recherche.ts`) : résultats filtrés par rôle et par avancement
- [x] Tri du bureau : plus d'onglet « Page actuelle » ni de barre de navigation, arrivée sur le bureau, bouton « Quitter », menu Démarrer limité au scénario, icônes rangées automatiquement
- [x] Pages servies par le serveur, barre d'adresse, onglets du faux navigateur (section 3)
- [x] Champ de saisie `PasswordLock.vue` branché sur `cmd` (section 4)
- [x] Bureau construit depuis les nœuds de la vue : applications (nœuds `App`, champ `emplacements`) et verrous (section 5)
- [x] *(Lucas)* `network/journal.ts` + `state/journal.ts`, `network/recherche.ts` + `state/recherche.ts`, back-office complet (tableau de bord, indices, journal, forcer, voir comme un rôle)

## 1. À pousser maintenant

- [x] Commiter et pousser le bureau construit depuis les nœuds (commit `1e5a8c6`, « Update architecture »)
- [ ] Vérifier que la CI est verte sur ce push (onglet **Actions** du dépôt) : `check-docker.sh` avait changé (vue des ops : `browser, explorateur, cracker`) et `check:docker` n'avait pas été relancé en local
- [ ] Commiter le découpage de `BureauWindows.vue` (`Fenetre.vue`, `BarreDesTaches.vue`, `FenetreJournal.vue`, `style_windows.css`) : front seulement ; `npm run check` vert
- [ ] Envoyer à l'équipe scénario les messages préparés : chaque icône vient d'un nœud, raccourcis du bureau de Maël, Cracker, liens dans les pages, choix CVE ou GTFOBins (étape 5)
- [ ] Avant chaque push : `npm run check` puis `npm run check:docker` (« ✅ Docker OK ») (CLAUDE.md §7)

## 2. Une interface par rôle

Le front ne connaît aucun rôle (CLAUDE.md §3.4) : il connaît des **écrans**.
`config.yaml` donne un écran à chaque rôle (`ecran`, reçu dans `welcome`,
`connexion.ecran`) ; `client/src/ecrans.ts` ne dit que le composant de l'écran.
**Ce que voit un rôle**, ce sont les nœuds qui lui sont `visible` dans le scénario
(CLAUDE.md §3.11).

- [x] `client/src/ecrans.ts` : écrans `bureau` et `bureau-lecture` (le composant seulement ; les applications viennent des nœuds `App`)
- [x] Le bureau (icônes, barre des tâches, menu Démarrer) et le faux Google (lien Gmail) n'affichent que les nœuds `App` visibles par le rôle (vérifié : les ops de la démo n'ont pas de Courrier)
- [x] Carbona : master → `bureau`, ops → `bureau-lecture` ; aujourd'hui les deux écrans s'affichent pareil, la différence vient des nœuds
- [x] ~~Scénario `demo` : ops encore en `bureau`~~ : sans objet, l'écran ne décide plus des applications
- [x] Remplacer ce tri par le bureau construit à partir de la vue (section 5)

## 3. Les pages servies par le serveur *(la plus grosse tâche, faisable tout de suite)*

Le serveur sait déjà servir les pages selon le rôle et les mettre à jour en
direct (étapes 2 et 3 du back). Types prêts dans `shared/src/protocol.ts` :
`PageView`, `DemandePage`, `AppUpdate`. **Depuis le protocole unique** (architecture.md
§9), le navigateur parle comme toutes les applications : `cmd` sur ses lectures
`open` et `search`, puis `app:update` (fait par Lucas dans `network/pages.ts` et
`network/recherche.ts` ; les composants n'ont pas changé).

- [x] `state/pages.ts` : la page affichée (`PageView`), et son état (chargement, introuvable)
- [x] `network/pages.ts` :
  - [x] `ouvrirPage(url)` → `cmd { node: <navigateur>, input: 'open', payload: { url } }` ; `ok: true` → `data` (la page) va dans l'état, `ok: false` → introuvable
  - [x] `fermerPage()` → rien à envoyer (les mises à jour d'une page fermée sont ignorées)
  - [x] écouter `app:update` (`input: 'open'`, même `url`) : `ok: true` → la nouvelle page remplace l'ancienne ; `ok: false` → disparue
- [x] Les enveloppes `Page*.vue` reçoivent la `PageView` au lieu de `siteId` (`pageAvecTemplate` disparaît) ; les templates ne changent pas
- [x] `apps/navigateur/Navigateur.vue` choisit l'enveloppe d'après `page.template`, lu dans `state/pages`
- [x] Page introuvable : une 404 du faux navigateur (`Page404.vue`) ; template inconnu : `PageFictive.vue`
- [x] Faux Google : un clic sur un résultat appelle `ouvrirPage(r.url)` (`idParUrl` ne sert plus)
- [x] Barre d'adresse → `ouvrirPage(url)` (`BarreNavigateur.vue`, commune à toutes les pages ; dans Google, une adresse ouvre la page, un autre texte lance une recherche)
- [ ] Liens dans les pages → `ouvrirPage(url)` : le format des YAML n'a pas encore de lien (syntaxe à décider avec l'équipe scénario)
- [x] Une page qui change en direct ne clignote pas : `:key` sur les parties (`id`) ; vérifié (élément conservé, position de lecture gardée)
- [x] Les images des pages : le serveur sert `scenarios/…/assets/` sous `/medias/…` et remplace chaque chemin (`fichier`, `photo`, `couverture`, `banniere`, `image`) par cette adresse, à mettre telle quelle dans `src` (déjà le cas dans les templates). Exemple : la photo de David dans la démo
- [ ] `logo` : quand c'est une image, le serveur envoie une adresse `/medias/…` (sinon un emoji) → l'afficher en `<img>` dans ce cas (Article, Annonce, Forum, Site)
- [x] **Supprimer `client/src/data/pages.ts`** (et `registry.ts`) : les pages viennent du serveur

## 4. Les actions du joueur

- [x] `network/commandes.ts` : `envoyer(node, input, payload?)` → `emit('cmd', { node, input, payload }, ack)`, ack `{ ok, message? }`
- [x] Afficher le résultat d'une commande (« Accès accepté », « Accès refusé ») : `apps/verrou/PasswordLock.vue`, affiche le `message` du serveur
- [x] Tester avec la démo : le master envoie `mailDavid.send` → un post apparaît chez les ops (vérifié dans le navigateur)
- [x] Les actions possibles arrivent avec la vue (`connexion.vue.nodes`) : table `NOEUDS` (type → composant) dans `shells/Bureau.vue` : `PasswordLock.vue`, `MailThread.vue`, `Timer.vue`, provisoirement en liste à droite du bureau ; type inconnu → ignoré + avertissement
- [x] `Application.vue` (nœud `App`) : l'icône d'une application sur le bureau (section 5)

## 5. La vue par rôle *(back prêt : étape 6)*

- [x] *(Lucas)* écouter `view` : déjà fait dans `network/connexion.ts`, rangée dans `connexion.vue` (`state/connexion.ts`) ; pas besoin de `state/vue.ts`
- [x] Un nœud inactif n'est **pas** envoyé (il apparaît dans `nodes` quand il s'active) : vérifié avec la session de Maël
- [x] Le bureau construit à partir de `nodes` : **chaque icône vient d'un nœud** (CLAUDE.md §3.11, décidé avec Lucas). Nœuds `App` → icônes du bureau, de la barre des tâches et du menu Démarrer selon leur champ `emplacements` (`os/applications.ts`, `os/Application.vue`, `BureauWindows.vue`, prop `applications`) ; `Browser`, `Mail`, `Files` s'ouvrent, les autres (`Shell`, `Cracker`, `Exfil`) sont grisées. Nœuds `App` `Mail` (Courrier) et `Files` (Explorateur) ajoutés aux scénarios demo et Carbona ; `ecrans.ts` ne donne plus d'applications
- [ ] Les raccourcis « Ce PC », « Documents », « Corbeille », « Pense-bête » ont disparu du bureau (pas de nœud ; le Pense-bête reste dans l'Explorateur, dossier Bureau) : les remettre, si besoin, avec des nœuds (à voir avec le scénario, lié au Bureau de Maël, section 8)
- [x] Le Journal est la seule icône qui ne vient pas d'un nœud (natif du moteur, sur chaque tablette) : **exception confirmée par Lucas**
- [x] Les champs de saisie (`PasswordLock`) : une icône 🔒 par nœud sur le bureau (🔓 une fois résolu), qui ouvre une fenêtre avec `PasswordLock.vue` (`BureauWindows.vue`, prop `verrous`) ; un nœud qui apparaît (session de Maël) ajoute son icône
- [ ] Si un champ doit avoir un écran à lui (boîtier d'alarme, écran de connexion Windows…) : il faudra un indice d'emplacement dans la vue (question posée à Lucas)
- [x] Afficher l'écran indiqué par `ecran` (`config.yaml`) : `ecrans.ts` donne pour chaque écran son composant (`affichage`) ; `shells/Bureau.vue` affiche `ecranDe(connexion.ecran).affichage` (écran inconnu → `bureau` + avertissement)

## 6. Le journal et les indices *(back prêt : étape 7)*

- [x] *(Lucas)* `network/journal.ts` : écoute `journal` (tout, à la connexion) et `journal:add` (une entrée) ; `fermerNotification(id)`
- [x] *(Lucas)* `state/journal.ts` : `entrees` (tout le journal) et `notifications` (à afficher, pas encore fermées)
- [x] Application « Journal », **toujours présente** sur le bureau (`os/BureauWindows.vue` + `apps/journal/FenetreJournal.vue`), qui lit `journal.entrees` ; badge « non lus » sur l'icône et dans la barre des tâches
- [x] `client/src/journal/` : `EntreeJournal.vue` (table `TEMPLATES` type → composant, heure) + un `.vue` par type d'entrée (`JournalVue.type`) : `indice` (`data` : `titre?`, `texte`), `message` (`de?`, `texte`), `scenario` (`texte`)
- [x] Notifications à l'écran (`os/Notifications.vue`, dans `shells/Bureau.vue`, par-dessus tout) : `journal.notifications`, chacune fermée avec `fermerNotification(id)`
- [x] Texte du MJ ou du serveur : affiché avec `{{ }}`, jamais de `v-html` (vérifié : un message contenant du HTML s'affiche tel quel)
- [x] Testé : `npm run dev:demo`, couper l'alarme (annonce `notifier: true` chez master et ops), puis un indice du MJ (`npm run mj -w @escape/server -- indice …` ou le back-office)
- [x] Montrer l'identifiant de la tablette (`connexion.tablette`, « ops-2 ») : à gauche de la barre des tâches (`BureauWindows.vue`) ; vérifié avec un indice du MJ envoyé à `tablette:ops-2`

## 6 bis. Le temps *(back prêt : étape 8)*

- [x] Afficher un `Timer` de la vue (`Timer.vue`) (`connexion.vue.nodes`, `type: 'Timer'`) : `data` = `{ titre?, etat, finMs | restantMs }`
  - `en-cours` : décompte local, restant = `finMs − (Date.now() + connexion.decalageServeurMs)` (rafraîchi chaque seconde)
  - `en-pause` / `arrete` : `restantMs` figé ; `fini` : 0
- [x] Testé avec la démo : « Ronde de l'agent de sécurité » apparaît après l'alarme (master et ops), décompte, repart après une pause du MJ (en pause, les tablettes sont en salle d'attente : le ⏸ ne se voit donc pas)

## 7. Le faux Google côté serveur *(fait)*

Le front ne lit plus aucun fichier de `scenarios/` : l'exception de CLAUDE.md §3.2 est levée.

- [x] *(Lucas)* `network/recherche.ts` : `rechercher(saisie)`, `effacerRecherche()` → `state/recherche.ts` (`statut`, `saisie`, `resultats`)
- [x] `Google.vue` appelle `rechercher()` (`network/recherche.ts`) et affiche `recherche.resultats` (`url`, `title`, `snippet`) ; « Recherche… » pendant l'attente, « Aucun résultat » si vide ; testé sur `demo` (filtre par rôle et par avancement) et Carbona
- [x] « J'ai de la chance » : **décidé, le bouton reste mais ne fait rien** ; `expressionAuHasard` supprimé (les mots-clés ne quittent plus le serveur)
- [x] Supprimé : `client/src/data/recherches.ts`, l'alias `@scenarios` (`vite.config.ts` et `tsconfig.app.json`), la copie de `scenarios/` à l'étape de build du `Dockerfile` (celle de l'image finale reste : le serveur en a besoin) ; `npm run check` et `npm run check:docker` verts
- [x] Tester sur les deux scénarios : `demo` (« notice supersecure » n'apparaît qu'après l'alarme) et Carbona

## 8. Les applications du scénario

- [ ] **Courrier** — *décidé : les mails viennent du scénario et arrivent dans l'appli Courrier.* ⏳ Attend Lucas : comment le contenu des mails s'écrit dans le scénario et arrive à la tablette (`MailThread` ne donne aujourd'hui que `{ contact, envoyes }` et l'entrée `send`). Ensuite : `Mail.vue` affiche les mails reçus du serveur, envoie avec `cmd`, et on supprime ses textes et ceux de `data/scenario.ts`
- [ ] **Bureau de Maël** — *décidé : ses fichiers (identifiants, manuel du remote shell, pense-bête) viennent du serveur.* ⏳ Attend Lucas pour le moyen : pages (template `IndexFile`, lues comme les sites, par une lecture de l'application), nouveau type de nœud, ou autre. Ensuite : réécrire l'Explorateur de `BureauWindows.vue` dessus, puis supprimer `data/scenario.ts`
Toute application parle au serveur de la même façon (architecture.md §9) : `cmd { node, input, payload }` → `{ ok, message?, data? }`, et `app:update` pour ses lectures suivies ; aucun message propre à une application.

Pour brancher une nouvelle application : son `app` dans `OUVRABLES` (`os/applications.ts`, l'icône n'est plus grisée) et ce qu'elle ouvre dans `ouvrirApp` (`os/BureauWindows.vue`). Son icône apparaît dès que le scénario a le nœud `App`.

- [ ] **Shell simplifié** (`app: Shell`, nœud `shell` de la démo, icône déjà là, grisée) : élévation de privilèges (version d'un logiciel → CVE → shell root, ou GTFOBins), simulation guidée, sans action sur un vrai système
  - ⏳ attend l'équipe scénario (CVE ou GTFOBins ; commandes, réponses, commande gagnante) et Lucas (un nœud qui reçoit une ligne tapée et renvoie la réponse : c'est du contenu de jeu, donc côté serveur)
  - ensuite, côté front : une fenêtre terminal (`Fenetre.vue`) qui envoie chaque ligne avec `envoyer(...)` et affiche la réponse
- [ ] **Exfiltration** (`app: Exfil`, nœud `exfil` de la démo, icône déjà là, grisée) : vol des plans aéro, simulé
- [ ] **Ransomware simulé** : l'impact à l'écran, sans chiffrement réel
- [ ] **Écran de fin et débrief** : gestion de crise, réponse à incident
- [ ] **Cracker** (`app: Cracker`, nœud `cracker` de la démo, icône déjà là, grisée) : à confirmer avec le scénario (pas encore de nœud dans Carbona)

## 9. Ranger le front selon l'architecture (architecture.md §3)

- [x] `client/src/os/` : `BureauWindows.vue` (bureau, menu Démarrer), `Fenetre.vue`, `BarreDesTaches.vue`, `Notifications.vue`, `Timer.vue`, `Application.vue` + `applications.ts`
- [x] `client/src/apps/` : `navigateur/` (`Navigateur.vue` = Google + enveloppes + onglets, `Google.vue`, `BarreNavigateur.vue`, `Page*.vue`), `courrier/` (`Mail.vue`, `MailThread.vue`), `journal/` (`FenetreJournal.vue`), `verrou/` (`PasswordLock.vue`)
- [x] `shells/Bureau.vue` : la partie application d'`App.vue` (écran du rôle, applications ouvertes, nœuds de la vue, notifications, « Quitter ») ; `App.vue` ne fait plus que choisir le shell
- [x] Découper `os/BureauWindows.vue` : `os/Fenetre.vue` (cadre commun : titre, icône, × ; la place et la taille viennent du parent, par une classe) pour l'Explorateur, le Journal et les verrous ; `os/BarreDesTaches.vue` (identifiant de la tablette, Démarrer, applications épinglées, Journal, verrou ouvert, horloge) ; pastille « non lus » dans `style_windows.css`

## 10. Le back-office du MJ (côté front)

- [x] *(Lucas)* Tableau de bord (`TableauDeBord.vue`) : tout le scénario, forcer une sortie ou une entrée, voir comme un rôle, temps de jeu et comptes à rebours
- [x] *(Lucas)* Journal et indices (`JournalMJ.vue`) : indice préparé ou écrit à la main, à tous, un rôle ou une tablette ; journal complet
- [x] Refaire le style : `shells/BackOffice.vue`, `TableauDeBord.vue`, `JournalMJ.vue` : thème agence / mission (`styles/theme_agence.css`), bloc `<style>` seulement (fichiers de Lucas : template et script inchangés) ; la partie ouverte sur deux colonnes (code et infos | places)

## 11. Style et finitions

- [x] Refaire le style de `shells/Connexion.vue`, `shells/SalleAttente.vue` et `components/Silhouettes.vue` (décidé le 9 décembre) :
  - thème **agence / mission** : bleu nuit, accent **doré**, variables communes dans `styles/theme_agence.css` (importé dans `main.ts`)
  - salle d'attente : écran technique (équipe, en attente / en pause avec un point qui « respire », places, se déconnecter)
  - silhouettes : **agent à capuche**, éteinte si libre, **dorée avec une animation** quand une tablette arrive, nom du rôle dessous ; plus de couleur par rôle (tout en doré)
  - champs et boutons larges pour le doigt ; vérifié en paysage (1180×820) et en portrait (820×1180)
- [x] Indicateur « en ligne / reconnexion » : point vert / orange à côté de l'identifiant de la tablette, dans la barre des tâches (le rôle se lit dans l'identifiant)
- [ ] Vérifier l'affichage sur les vraies tablettes (taille, tactile)
- [ ] Ajouter les vérifications des nouvelles fonctionnalités dans `scripts/check-docker.sh` (CLAUDE.md §7), par exemple : une ops ne reçoit pas le nœud `App` `Mail`

## Points restant à définir (game design)

- [ ] Contenu exact et déclenchement de l'échange de mails avec David
- [ ] Document trouvé dans les poubelles qui aide David dans son procès
- [ ] Page d'archive des notices : peut-elle sortir sur « archive » / « notice » dans Google, ou seulement sur `V2_Master_Manual` ?
- [ ] Étape 5 : shell + CVE, ou GTFOBins ?
- [ ] Carbona : quelles applications pour chaque rôle, à quel moment (Explorateur dès le début, ou après la session de Maël ?), et à quels emplacements

## Règles à ne jamais oublier (CLAUDE.md)

- ✗ importer `socket.io-client` ou `network/socket.ts` dans un composant
- ✗ un texte de jeu, un code ou un mot de passe en dur dans le front
- ✗ `v-html` sur du texte venant du serveur ou du MJ (seul `enGras` est permis)
- ✗ étendre `data/scenario.ts` (provisoire, à supprimer)
- ✗ une icône d'application en dur : chaque icône vient d'un nœud (`App`, `PasswordLock`) de la vue (§3.11)
- ✓ après chaque `git pull` : `npm run build -w @escape/shared` (ou `npm run dev`)
- ✓ le serveur sauvegarde les parties (`data/sessions.sqlite`) : pour repartir de zéro, `npm run mj -w @escape/server -- terminer` avant de relancer `npm run dev:demo`
- ✓ avant chaque push : `git pull --no-rebase`, `npm run check`, `npm run check:docker`, doc à jour
