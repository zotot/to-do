#!/usr/bin/env bash
# À lancer dans le shell du serveur Proxmox (root). Crée un conteneur LXC Debian « voyages »,
# y installe Docker et l'application, puis ouvre le fichier .env. Ne modifie aucun conteneur existant.
# Réglages facultatifs : CTID, STORAGE, TEMPLATE_STORAGE, BRIDGE, IP (ex. 192.168.1.50/24), GATEWAY.
set -Eeuo pipefail

REPO="zotot/to-do"
REF="${REF:-claude/focused-brown-otv8gs}"
BRIDGE="${BRIDGE:-vmbr0}"
IP="${IP:-dhcp}"
CREATED=""

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
die() { printf '\nErreur : %s\n' "$*" >&2; exit 1; }
failed() {
  printf "\nL'installation s'est arrêtée à la ligne %s.\n" "$1" >&2
  [ -z "$CREATED" ] || printf 'Le conteneur %s a été créé. Pour recommencer de zéro : pct stop %s ; pct destroy %s\n' "$CREATED" "$CREATED" "$CREATED" >&2
}
trap 'failed $LINENO' ERR
inside() { pct exec "$CTID" -- env TERM="${TERM:-xterm}" LC_ALL=C.UTF-8 bash -c "$1"; }

[ "$(id -u)" = 0 ] || die "lancez ce script en root."
command -v pct >/dev/null || die "commande pct introuvable : lancez ce script sur le serveur Proxmox, pas dans un conteneur."
[ -t 0 ] || die "lancez-le avec : bash -c \"\$(curl -fsSL ADRESSE)\""
OLD="$(pct list | awk 'NR > 1 && $NF == "voyages" { print $1 }')"
[ -z "$OLD" ] || die "un conteneur « voyages » existe déjà (numéro $OLD). Pour l'ouvrir : pct enter $OLD"

first_storage() { pvesm status --content "$1" | awk 'NR > 1 && $3 == "active" { print $1; exit }'; }
CTID="${CTID:-$(pvesh get /cluster/nextid)}"
STORAGE="${STORAGE:-$(first_storage rootdir)}"
TEMPLATE_STORAGE="${TEMPLATE_STORAGE:-$(first_storage vztmpl)}"
[ -n "$STORAGE" ] || die "aucun stockage actif n'accepte les conteneurs."
[ -n "$TEMPLATE_STORAGE" ] || die "aucun stockage actif n'accepte les modèles de conteneurs."
[ -d "/sys/class/net/$BRIDGE" ] || die "le pont réseau $BRIDGE n'existe pas. Précisez-le avec BRIDGE=..."
NET="name=eth0,bridge=$BRIDGE,ip=$IP${GATEWAY:+,gw=$GATEWAY}"

say "Conteneur $CTID « voyages » : 1 cœur, 1 Go de mémoire, 8 Go sur $STORAGE, réseau $BRIDGE ($IP)"
read -r -p "Continuer ? [o/N] " answer
case "$answer" in o|O|oui|Oui) ;; *) echo "Annulé, rien n'a été modifié."; exit 0 ;; esac

say "1/4 Modèle Debian"
pveam update >/dev/null
TEMPLATE="$(pveam available --section system | awk '$2 ~ /^debian-12-standard.*amd64/ { t = $2 } END { print t }')"
[ -n "$TEMPLATE" ] || TEMPLATE="$(pveam available --section system | awk '$2 ~ /^debian-13-standard.*amd64/ { t = $2 } END { print t }')"
[ -n "$TEMPLATE" ] || die "aucun modèle Debian trouvé."
pveam list "$TEMPLATE_STORAGE" | grep -qF "$TEMPLATE" || pveam download "$TEMPLATE_STORAGE" "$TEMPLATE"

say "2/4 Création du conteneur"
pct create "$CTID" "$TEMPLATE_STORAGE:vztmpl/$TEMPLATE" --hostname voyages --cores 1 --memory 1024 --swap 512 \
  --rootfs "$STORAGE:8" --net0 "$NET" --unprivileged 1 --features nesting=1,keyctl=1 --onboot 1
CREATED="$CTID"
pct start "$CTID"
for i in $(seq 1 30); do
  inside 'getent hosts deb.debian.org >/dev/null' 2>/dev/null && break
  [ "$i" -lt 30 ] || die "le conteneur $CTID n'a pas accès à Internet. Vérifiez le réseau (DHCP, pont $BRIDGE)."
  sleep 2
done

say "3/4 Docker (une à trois minutes)"
inside 'export DEBIAN_FRONTEND=noninteractive; apt-get update -qq && apt-get install -y -qq curl ca-certificates nano >/dev/null'
inside 'curl -fsSL https://get.docker.com -o /tmp/docker.sh && sh /tmp/docker.sh >/tmp/docker.log 2>&1 || { tail -20 /tmp/docker.log; exit 1; }'

say "4/4 Application"
inside "set -o pipefail; mkdir -p /opt/voyages && curl -fsSL 'https://codeload.github.com/$REPO/tar.gz/refs/heads/$REF' | tar -xz -C /opt/voyages --strip-components=2 --wildcards '*/voyages/*'"
inside 'cd /opt/voyages && cp -n .env.example .env && chmod 600 .env && docker compose build --quiet'
inside 'docker run --rm voyages-voyages node --version >/dev/null' \
  || die "Docker ne peut pas démarrer de conteneur. Mettez Proxmox à jour (apt update && apt full-upgrade), redémarrez-le, puis recommencez."

say "Le fichier .env va s'ouvrir. Collez votre clé après SERPAPI_KEY="
echo "Pour enregistrer : Ctrl+O puis Entrée. Pour quitter : Ctrl+X."
read -r -p "Appuyez sur Entrée pour l'ouvrir. " _
inside 'nano /opt/voyages/.env'

ADDRESS="$(inside "hostname -I | cut -d' ' -f1")"
say "Tout est prêt. Vous êtes maintenant dans le conteneur : lancez cette commande"
echo "  docker compose up -d"
echo
echo "Puis ouvrez http://$ADDRESS:8095 (pour sortir du conteneur : exit)"
trap - ERR
inside 'cd /opt/voyages && exec bash' || true
