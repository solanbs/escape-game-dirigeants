#!/usr/bin/env bash
# Vérification Docker obligatoire avant chaque push (voir CLAUDE.md).
#
#   npm run check:docker
#
# Construit les images, démarre game + gateway dans un projet Compose isolé
# (escape-check, port 3999 par défaut), vérifie que tout démarre et répond,
# puis arrête tout. Code de sortie 0 = OK, 1 = échec (avec les logs utiles).
set -euo pipefail

cd "$(dirname "$0")/.."

PROJECT=escape-check
export GAME_PORT="${CHECK_PORT:-3999}"
export IOT_GATEWAY_TOKEN="${IOT_GATEWAY_TOKEN:-check-docker-token}"
export IOT_AUDIO_DRIVER=fake
# Clavier et porte : le vrai bus HTTP des ESP32, sur un port à part pour ne pas
# gêner un gateway de dev.
export IOT_DOOR_DRIVER=http
export IOT_KEYPAD_DRIVER=http
export IOT_DEVICE_TOKEN="${IOT_DEVICE_TOKEN:-check-device-token}"
export IOT_DEVICES_HTTP_PORT="${CHECK_DEVICES_PORT:-18080}"
DEVICES_URL="http://localhost:${IOT_DEVICES_HTTP_PORT}"
PASSWORD="${CHECK_PASSWORD:-ops123}"   # mot de passe ops de scenarios/demo/config.yaml
export GM_PASSWORD="${CHECK_GM_PASSWORD:-check-mj}"   # transmis au conteneur par docker-compose.yml
# Base SQLite jetable, DANS le conteneur (pas dans data/) : le contrôle ne reprend
# jamais une partie de dev, et n'en laisse aucune derrière lui.
export SESSIONS_DB=/tmp/escape-check.sqlite
URL="http://localhost:${GAME_PORT}"

compose() { docker compose -p "$PROJECT" "$@"; }
logs() { compose logs --no-color "$@" 2>/dev/null | sed 's/\x1b\[[0-9;]*m//g'; }
# Cherche un texte dans une sortie déjà capturée. Ne jamais écrire « commande | grep -q » :
# avec pipefail, grep coupe le tube dès qu'il trouve, et la commande est vue en échec.
contains() { grep -qE -- "$2" <<<"$1"; }

ok()   { echo "  ✅ $1"; }
fail() {
  echo "  ❌ $1"
  echo
  echo "----- logs game -----";    logs game    | tail -40
  echo "----- logs gateway -----"; logs gateway | tail -20
  exit 1
}

cleanup() { compose down --remove-orphans >/dev/null 2>&1 || true; }
trap cleanup EXIT

echo "▶ Construction et démarrage (projet $PROJECT, ports $GAME_PORT et $IOT_DEVICES_HTTP_PORT)…"
compose up -d --build >/dev/null 2>&1 || { compose up -d --build; fail "docker compose up --build a échoué"; }

echo "▶ Vérifications"

# 1. Le serveur répond
for _ in $(seq 1 60); do
  curl -sf --max-time 5 "$URL/api/ping" >/dev/null 2>&1 && break
  sleep 1
done
curl -sf --max-time 5 "$URL/api/ping" >/dev/null || fail "le serveur ne répond pas sur $URL/api/ping"
ok "le serveur répond (/api/ping)"

# 2. Les scénarios sont listés, et tous valides (config.yaml, scenario.yaml, pages/)
contains "$(logs game)" "scénarios disponibles" || fail "le serveur n'a pas listé les scénarios"
if contains "$(logs game)" "scénario invalide"; then
  logs game | grep -A8 "scénario invalide" >&2
  fail "un scénario du dépôt est invalide (détail ci-dessus)"
fi
ok "scénarios listés, tous valides"

# 3. Le front est servi
contains "$(curl -sf --max-time 5 "$URL/" || true)" '<div id="app">' || fail "le front n'est pas servi sur $URL/"
contains "$(curl -sf --max-time 5 "$URL/backoffice" || true)" '<div id="app">' || fail "le back-office n'est pas servi sur $URL/backoffice"
ok "front servi (/ et /backoffice)"

# 4. Les conteneurs tournent toujours (pas de redémarrage en boucle)
for service in game gateway; do
  state=$(compose ps --format '{{.Service}} {{.State}}' | awk -v s="$service" '$1 == s { print $2 }')
  [ "$state" = "running" ] || fail "le conteneur $service n'est pas en marche (état : ${state:-absent})"
done
ok "conteneurs game et gateway en marche"

# 5. Le gateway IoT est connecté au serveur
for _ in $(seq 1 20); do
  contains "$(logs game)" "Gateway connected" && break
  sleep 1
done
contains "$(logs game)" "Gateway connected" || fail "le gateway IoT ne s'est pas connecté"
ok "gateway IoT connecté"

# 6. Le bus HTTP des appareils (clavier, porte) répond et exige son jeton
code_sans=$(curl -s --max-time 5 -o /dev/null -w '%{http_code}' "$DEVICES_URL/devices/door-main/state" || true)
code_avec=$(curl -s --max-time 5 -o /dev/null -w '%{http_code}' -H "x-device-token: $IOT_DEVICE_TOKEN" "$DEVICES_URL/devices/inconnu/state" || true)
[ "$code_sans" = "401" ] || fail "le bus HTTP des appareils ne refuse pas une requête sans jeton (code $code_sans)"
[ "$code_avec" = "404" ] || fail "le bus HTTP des appareils ne répond pas avec le jeton (code $code_avec)"
ok "bus HTTP des appareils (clavier, porte) en marche et protégé par jeton"

# 7. Le MJ ouvre une partie depuis le back-office ; avant, aucune tablette ne peut entrer
tablet() { SERVER_URL="$URL" timeout 8 npx tsx server/scripts/tablette.ts "$1" --code "${CODE:-AUCUN}" 2>&1 || true; }
mj() { SERVER_URL="$URL" timeout 15 npx tsx server/scripts/mj.ts "$@" 2>&1 || true; }
contains "$(tablet "$PASSWORD")" "aucune partie ouverte" || fail "une tablette entre alors qu'aucune partie n'est ouverte"
mj_out=$(mj charger demo "Équipe de contrôle")
contains "$mj_out" "partie ouverte, code" || fail "le MJ n'arrive pas à charger le scénario demo depuis le back-office"
CODE=$(grep -oE "code [A-Z0-9]{4}" <<<"$mj_out" | head -1 | cut -d' ' -f2)
contains "$(mj lancer)" "partie lancée" || fail "le MJ n'arrive pas à lancer la partie"
ok "back-office : le MJ charge le scénario demo (code $CODE) et lance la partie"

# 8. Une tablette se connecte avec le code et un mot de passe de rôle, une autre est refusée
contains "$(tablet "$PASSWORD")" "connectée" || fail "une tablette n'arrive pas à se connecter avec « $PASSWORD »"
ok "tablette connectée avec un mot de passe de rôle"
contains "$(tablet "mauvais-mot-de-passe-check")" "refusée" || fail "un mauvais mot de passe n'est pas refusé"
ok "mauvais mot de passe refusé"

# 9. Une tablette ops reçoit une page publique ; la page réservée au master lui est « introuvable ».
#    Le navigateur est une application comme les autres : cmd browser.open (pages de scenarios/demo/pages/)
tablet_page() { SERVER_URL="$URL" timeout 8 npx tsx server/scripts/tablette.ts "$1" --code "$CODE" --page "$2" 2>&1 || true; }
contains "$(tablet_page "$PASSWORD" "linkedin.com/in/david-ecnasiol")" "page reçue" || fail "une tablette ops ne reçoit pas la page publique"
contains "$(tablet_page "$PASSWORD" "intranet.carbona-racing.fr/notes/acces-bureaux")" "introuvable" || fail "une tablette ops reçoit une page réservée au master"
ok "pages servies selon le rôle (cmd browser.open, comme toute application)"

# 9 bis. Les images des pages : la page donne l'adresse de la photo (assets/ du scénario),
#        le serveur la sert ; un chemin qui sort de assets/ (vers les YAML) ne sert rien.
photo=$(tablet_page "$PASSWORD" "linkedin.com/in/david-ecnasiol" | grep -o '/medias/demo/[^"]*' | head -1)
[ -n "$photo" ] || fail "la page ne donne pas l'adresse de la photo (/medias/demo/…)"
type=$(curl -s -o /dev/null -w '%{http_code} %{content_type}' --max-time 5 "$URL$photo")
[ "$type" = "200 image/png" ] || fail "l'image $photo n'est pas servie (réponse : $type)"
for chemin in "..%2Fconfig.yaml" "%2E%2E/config.yaml" "../config.yaml" "../../demo/config.yaml"; do
  # --path-as-is : curl envoie le chemin tel quel, sans résoudre « .. » lui-même.
  reponse=$(curl -s --path-as-is --max-time 5 -w ' HTTP%{http_code}' "$URL/medias/demo/$chemin" || true)
  contains "$reponse" "HTTP404" || fail "/medias/demo/$chemin ne répond pas 404 ($reponse)"
  ! contains "$reponse" "mot_de_passe" || fail "/medias/demo/$chemin sert config.yaml"
done
ok "images des pages servies depuis assets/ (/medias), YAML inaccessibles"

# 10. Une page change en direct : l'ops regarde le LinkedIn de David, le master
#    envoie le mail, et l'ops reçoit app:update avec le nouveau post.
ops_log=$(mktemp)
SERVER_URL="$URL" timeout 25 npx tsx server/scripts/tablette.ts "$PASSWORD" --code "$CODE" --page "linkedin.com/in/david-ecnasiol" >"$ops_log" 2>&1 &
ops_pid=$!
for _ in $(seq 1 15); do grep -q "page reçue" "$ops_log" && break; sleep 1; done
grep -q "anciens-salaries" "$ops_log" && fail "le post caché est visible avant le mail"
master_out=$(SERVER_URL="$URL" timeout 10 npx tsx server/scripts/tablette.ts "${CHECK_MASTER_PASSWORD:-master123}" --code "$CODE" --cmd mailDavid.send 2>&1 || true)
contains "$master_out" "Mail envoyé" || fail "le master n'arrive pas à envoyer le mail (cmd)"
for _ in $(seq 1 10); do grep -q "anciens-salaries" "$ops_log" && break; sleep 1; done
kill "$ops_pid" 2>/dev/null || true
{ grep -q "mise à jour de la page" "$ops_log" && grep -q "anciens-salaries" "$ops_log"; } \
  || fail "la page de l'ops ne s'est pas mise à jour après le mail du master"
rm -f "$ops_log"
ok "page mise à jour en direct (cmd du master → app:update chez l'ops)"

# 11. Les vues poussées par le serveur : le master reçoit sa vue à la connexion,
#     puis, quand le MJ force une étape (aucune action du joueur), sa nouvelle vue.
master_log=$(mktemp)
SERVER_URL="$URL" timeout 25 npx tsx server/scripts/tablette.ts "${CHECK_MASTER_PASSWORD:-master123}" --code "$CODE" >"$master_log" 2>&1 &
master_pid=$!
for _ in $(seq 1 15); do grep -q "vue (écran" "$master_log" && break; sleep 1; done
grep -q "alarmPanel" "$master_log" || fail "le master n'a pas reçu sa vue à la connexion"
grep -q "maelSession" "$master_log" && fail "la session de Maël est visible avant l'alarme"
contains "$(mj forcer alarmPanel.solved)" "déclenchée" || fail "le MJ n'arrive pas à forcer alarmPanel.solved (bo:force)"
for _ in $(seq 1 10); do grep -q "maelSession" "$master_log" && break; sleep 1; done
kill "$master_pid" 2>/dev/null || true
grep -q "maelSession" "$master_log" || fail "la vue du master n'a pas été mise à jour après bo:force"
rm -f "$master_log"
contains "$(mj voir ops)" "voit : browser, explorateur, cracker" || fail "bo:seeAs ne renvoie pas la vue des ops"
ok "vues poussées (bo:force du MJ → view chez le master) et « voir comme » (bo:seeAs)"

# 12. Le journal : l'ops qui se connecte retrouve l'annonce « Alarme désactivée » (écrite
#     quand le MJ a forcé l'alarme, au point 11), sans la mécanique du jeu ; puis le
#     MJ envoie un indice aux ops, et l'ops le reçoit en direct (journal:add).
ops_log=$(mktemp)
SERVER_URL="$URL" timeout 25 npx tsx server/scripts/tablette.ts "$PASSWORD" --code "$CODE" >"$ops_log" 2>&1 &
ops_pid=$!
for _ in $(seq 1 15); do grep -q "📜 journal :" "$ops_log" && break; sleep 1; done
grep -q "Alarme désactivée" "$ops_log" || fail "l'ops n'a pas retrouvé l'annonce de l'alarme dans son journal"
grep -qE "signal|alarmPanel" "$ops_log" && fail "la mécanique du jeu (signaux) est arrivée chez un joueur"
indice_out=$(mj indice alarme-1 role:ops)
contains "$indice_out" "envoyé à [1-9]" || { kill "$ops_pid" 2>/dev/null; fail "le MJ n'arrive pas à envoyer un indice (bo:indice) : $indice_out"; }
for _ in $(seq 1 10); do grep -q "journal:add indice" "$ops_log" && break; sleep 1; done
kill "$ops_pid" 2>/dev/null || true
grep -q "journal:add indice" "$ops_log" || fail "l'ops n'a pas reçu l'indice envoyé par le MJ"
rm -f "$ops_log"
contains "$(mj journal)" "mj \[MJ seul\].*indice alarme-1 → ops" || fail "l'envoi de l'indice n'est pas tracé dans le journal du MJ"
ok "journal : annonce du scénario chez l'ops, indice du MJ reçu en direct (bo:indice → journal:add), tracé côté MJ"

# 13. Le temps : l'alarme forcée au point 11 a lancé la ronde de l'agent (Timer de 15 min) ;
#     le MJ voit le compte à rebours, figé pendant la pause.
tableau_out=$(mj tableau)
contains "$tableau_out" "⏱  rondeAgent\.elapse dans 1[45]:" || fail "le compte à rebours de la ronde n'apparaît pas dans le tableau du MJ : $tableau_out"
contains "$(mj pause)" "partie en pause" || fail "le MJ n'arrive pas à mettre la partie en pause"
avant=$(grep -oE "rondeAgent\.elapse dans [0-9:]+" <<<"$(mj tableau)")
sleep 2
apres=$(grep -oE "rondeAgent\.elapse dans [0-9:]+" <<<"$(mj tableau)")
[ -n "$avant" ] && [ "$avant" = "$apres" ] || fail "le compte à rebours continue pendant la pause ($avant → $apres)"
contains "$(mj reprendre)" "partie reprise" || fail "le MJ n'arrive pas à reprendre la partie"
ok "temps : compte à rebours lancé par le scénario, visible du MJ, figé pendant la pause"

# 14. Le faux Google, côté serveur : une ops trouve le LinkedIn de David sans taper le
#     mot-clé exact, ne trouve pas la note réservée au master, et la page débloquée par
#     l'alarme (forcée au point 11) sort dans les résultats.
tablet_search() { SERVER_URL="$URL" timeout 8 npx tsx server/scripts/tablette.ts "$PASSWORD" --code "$CODE" --search "$1" 2>&1 || true; }
contains "$(tablet_search "le LinkedIn de David Ecnasiol")" "1 résultat\(s\)" || fail "le faux Google ne trouve pas le LinkedIn de David"
contains "$(tablet_search "carbona badge")" "0 résultat\(s\)" || fail "le faux Google montre à une ops une page réservée au master"
contains "$(tablet_search "Super Secure")" "supersecure-alarmes.fr/archives/notices" || fail "le faux Google ne montre pas la page débloquée par l'alarme"
ok "faux Google côté serveur (cmd browser.search) : saisie libre, résultats filtrés par rôle et par avancement"

# 15. Le serveur redémarre en pleine partie (SQLite) : la partie reprend avec son code et
#     son avancement, et une tablette revient avec son jeton, sans mot de passe.
jeton=$(grep -oE "jeton : [0-9a-f-]{36}" <<<"$(tablet "$PASSWORD")" | head -1 | cut -d' ' -f3)
[ -n "$jeton" ] || fail "impossible de récupérer le jeton d'une tablette"
compose restart game >/dev/null 2>&1 || fail "docker compose restart game a échoué"
for _ in $(seq 1 30); do
  curl -sf --max-time 5 "$URL/api/ping" >/dev/null 2>&1 && break
  sleep 1
done
etat_out=$(mj etat)
contains "$etat_out" "code $CODE — running" || fail "la partie n'a pas repris après le redémarrage : $etat_out"
contains "$(mj voir master)" "maelSession" || fail "l'avancement de la partie est perdu après le redémarrage"
retour=$(SERVER_URL="$URL" timeout 8 npx tsx server/scripts/tablette.ts --token "$jeton" 2>&1 || true)
contains "$retour" "connectée : tablette ops-[0-9]+, rôle « ops »" || fail "la tablette ne revient pas avec son jeton après le redémarrage : $retour"
contains "$(mj tableau)" "⏱  rondeAgent\\.elapse" || fail "le compte à rebours est perdu après le redémarrage"
ok "redémarrage en pleine partie : partie, avancement, compte à rebours et jeton de tablette repris (SQLite)"

# 16. Aucune erreur dans les logs du serveur
if contains "$(logs game)" "(ERROR|FATAL):"; then
  fail "des erreurs apparaissent dans les logs du serveur"
fi
ok "aucune erreur dans les logs du serveur"

echo
echo "✅ Docker OK : on peut pousser."
