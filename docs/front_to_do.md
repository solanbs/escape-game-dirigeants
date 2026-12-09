# Front : ce qu'il reste à faire

Liste de travail du front (`client/`), tirée de [architecture.md](./architecture.md)
(sections 3, 9 et 10), de [plan-back.md](./plan-back.md) et de
[scenario.md](./scenario.md). À tenir à jour à chaque push.

**Légende** : `[x]` fait · `[ ]` à faire · ⏳ = attend une étape du back
(voir [plan-back.md](./plan-back.md)).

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
- [x] Une enveloppe par template (`components/Page*.vue`) : barre du faux navigateur + template
- [x] Les 24 pages du scénario Carbona s'affichent (lues au build, provisoire)
- [x] Faux Google sur `search.yaml` (lu au build, provisoire), recherche tolérante en 3 niveaux
- [x] Tri du bureau : plus d'onglet « Page actuelle » ni de barre de navigation, arrivée sur le bureau, bouton « Quitter », menu Démarrer limité au scénario, icônes rangées automatiquement

## 1. À pousser maintenant

- [x] Commiter le tri du bureau : `App.vue`, `BureauWindows.vue`, `style.css`, `style_windows.css`, et les suppressions déjà prêtes (`Fenetre.vue`, `stores/game.ts`, `services/api.ts`)
- [x] `npm run check` puis `npm run check:docker` (« ✅ Docker OK »), puis `git push` (CLAUDE.md §7)

## 2. Une interface par rôle

Le front ne connaît aucun rôle (CLAUDE.md §3.4) : il connaît des **écrans**.
`config.yaml` donne un écran à chaque rôle (`ecran`, reçu dans `welcome`,
`connexion.ecran`) ; `client/src/ecrans.ts` dit quelles applications a chaque écran.

- [x] `client/src/ecrans.ts` : écran `bureau` (navigateur, courrier, fichiers) et `bureau-lecture` (navigateur, fichiers)
- [x] Le bureau (icônes, barre des tâches, menu Démarrer) et le faux Google (lien Gmail) n'affichent que les applications de l'écran
- [x] Carbona : master → `bureau` (actif), ops → `bureau-lecture` (lecture) ; documenté dans architecture.md §5.5
- [ ] Scénario `demo` : ops est encore en `bureau` (un test du serveur attend cette valeur, à voir avec Lucas)
- [ ] ⏳ *Étape 6 du back* : remplacer ce tri par le bureau construit à partir de la vue (`view`, voir section 5)

## 3. Les pages servies par le serveur *(la plus grosse tâche, faisable tout de suite)*

Le serveur sait déjà servir les pages selon le rôle et les mettre à jour en
direct (étapes 2 et 3 du back). Types prêts dans `shared/src/protocol.ts` :
`PageView`, `PageWatchResult`, `PageUpdate`.

- [x] `state/pages.ts` : la page affichée (`PageView`), et son état (chargement, introuvable)
- [x] `network/pages.ts` :
  - [x] `ouvrirPage(url)` → `emit('page:watch', { url }, ack)` ; `ok: true` → la page va dans l'état, `ok: false` → introuvable
  - [x] `fermerPage(url)` → `emit('page:unwatch', { url })`
  - [x] écouter `page:update` : nouvelle `page` → remplace l'ancienne ; `page: null` → fermer la page
- [x] Les enveloppes `Page*.vue` reçoivent la `PageView` au lieu de `siteId` (`pageAvecTemplate` disparaît) ; les templates ne changent pas
- [x] `App.vue` choisit l'enveloppe d'après `page.template`, lu dans `state/pages`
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
- [x] Afficher le résultat d'une commande (« Accès accepté », « Accès refusé ») : `components/PasswordLock.vue`, affiche le `message` du serveur
- [ ] Tester avec la démo : le master envoie `mailDavid.send` → un post apparaît chez les ops (vérifie aussi la section 3)
- [ ] ⏳ *Étape 6 du back* : la liste des actions possibles par rôle arrive avec la vue

## 5. La vue par rôle ⏳ *étape 6 du back*

- [ ] `network/` : écouter `view` (`ViewState` : `role`, `ecran`, `session`, `nodes`)
- [ ] `state/vue.ts` : la dernière vue reçue (toujours complète, jamais des différences)
- [ ] Le bureau construit à partir de `nodes` : une icône ou une application par nœud visible (`NodeView` : `id`, `type`, `enabled`, `data`)
- [ ] Les champs de saisie (`PasswordLock`) : code de l'alarme, session Windows de Maël…, branchés sur `cmd` — composant fait (`PasswordLock.vue`), provisoirement en liste sur le bureau (`App.vue`) ; reste à le mettre à sa place
- [ ] Afficher l'écran indiqué par `ecran` (`config.yaml`)

## 6. Le journal et les indices ⏳ *étape 7 du back*

- [ ] `network/` : écouter `journal` (tout, à la connexion) et `journal:add` (une entrée)
- [ ] `state/journal.ts` : les entrées reçues
- [ ] Application « Journal », **toujours présente** sur le bureau
- [ ] `client/src/journal/` : un `.vue` par type d'entrée (`indice`, `message`, `scenario`…)
- [ ] Notification à l'écran quand une entrée a `notifier: true`
- [ ] Texte du MJ ou du serveur : jamais de `v-html` (seul `enGras` de `data/texte.ts`)

## 7. Le faux Google côté serveur ⏳ *étape 9 du back*

- [ ] `network/recherche.ts` : `emit('search', { query }, ack)` → `{ results }`
- [ ] `FakeGoogle.vue` affiche les résultats reçus
- [ ] Supprimer `client/src/data/recherches.ts` et la copie de `scenarios/` à l'étape de build du `Dockerfile`
- [ ] En attendant : garder la recherche provisoire telle quelle, sans l'étendre

## 8. Les applications du scénario

- [ ] **Courrier** : l'échange avec David passe par `cmd` (contenu et réponses côté serveur), puis supprimer la logique et les textes de `FakeMail.vue` et `data/scenario.ts`
- [ ] **Bureau de Maël** : ses fichiers (identifiants, manuel du remote shell) viennent du serveur, puis supprimer `data/scenario.ts`
- [ ] **Shell simplifié** : élévation de privilèges (version d'un logiciel → CVE → shell root, ou GTFOBins), simulation guidée, sans action sur un vrai système
- [ ] **Exfiltration** : vol des plans aéro, simulé
- [ ] **Ransomware simulé** : l'impact à l'écran, sans chiffrement réel
- [ ] **Écran de fin et débrief** : gestion de crise, réponse à incident
- [ ] **Cracker** (prévu dans architecture.md §3, `apps/`) : à confirmer avec le scénario

## 9. Ranger le front selon l'architecture (architecture.md §3)

- [ ] `client/src/os/` : bureau Windows, fenêtres, barre des tâches (`BureauWindows.vue`)
- [ ] `client/src/apps/` : navigateur (`FakeGoogle.vue` + enveloppes), courrier (`FakeMail.vue`), Journal, shell…
- [ ] `shells/` : un shell « Bureau » qui remplace la partie application d'`App.vue`
- [ ] `PageFictive.vue` → `Page404.vue` ; `registry.ts` utilisé par le navigateur

## 10. Le back-office du MJ (côté front)

- [ ] Refaire le style : `shells/BackOffice.vue`
- [ ] ⏳ *Étape 6* : tableau de bord (tout le scénario), se mettre à la place d'un rôle (`seeAs`)
- [ ] ⏳ *Étape 7* : envoyer un indice préparé ou écrit à la main, à tous, un rôle ou une tablette ; voir le journal complet avec des filtres
- [ ] ⏳ Forcer une étape (`force`)

## 11. Style et finitions

- [ ] Refaire le style de `shells/Connexion.vue`, `shells/SalleAttente.vue` et `components/Silhouettes.vue`
- [ ] Indicateur « en ligne / reconnexion » et rôle, disparus avec la barre du haut : les remettre quelque part (barre des tâches ?)
- [ ] Vérifier l'affichage sur les vraies tablettes (taille, tactile)
- [ ] Ajouter les vérifications des nouvelles fonctionnalités dans `scripts/check-docker.sh` (CLAUDE.md §7)

## Points restant à définir (game design)

- [ ] Contenu exact et déclenchement de l'échange de mails avec David
- [ ] Document trouvé dans les poubelles qui aide David dans son procès
- [ ] Page d'archive des notices : peut-elle sortir sur « archive » / « notice » dans Google, ou seulement sur `V2_Master_Manual` ?
- [ ] Étape 5 : shell + CVE, ou GTFOBins ?

## Règles à ne jamais oublier (CLAUDE.md)

- ✗ importer `socket.io-client` ou `network/socket.ts` dans un composant
- ✗ un texte de jeu, un code ou un mot de passe en dur dans le front
- ✗ `v-html` sur du texte venant du serveur ou du MJ (seul `enGras` est permis)
- ✗ étendre `data/recherches.ts` ou `data/scenario.ts` (provisoires)
- ✓ avant chaque push : `git pull --no-rebase`, `npm run check`, `npm run check:docker`, doc à jour
