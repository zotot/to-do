# Voyages

Application web à héberger chez soi. Vous entrez un trajet et vos dates ; elle relève le prix chaque jour et dit s'il faut **acheter maintenant ou attendre**.

- Écart avec le prix normal du trajet, courbe d'évolution (environ 60 jours d'historique dès le premier relevé), période d'achat souvent la plus favorable.
- Notification par Home Assistant : bon moment pour acheter, bonne affaire (30 % sous le prix normal), hausse ou baisse d'au moins 5 %, budget atteint.
- Vols les moins chers et lien vers Google Flights. L'achat se fait sur le site de la compagnie.

## Installer sur Proxmox

Dans l'interface Proxmox, cliquer sur le serveur, puis **Shell**, et coller :

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/zotot/to-do/claude/focused-brown-otv8gs/voyages/install-proxmox.sh)"
```

Le script demande confirmation, crée un conteneur Debian « voyages » (1 cœur, 1 Go de mémoire, 8 Go de disque), installe Docker et l'application, puis ouvre le fichier `.env`. Il reste à coller la clé SerpApi, enregistrer, et lancer :

```bash
docker compose up -d
```

Pour une adresse IP fixe ou un autre stockage, placer les réglages devant la commande, par exemple `IP=192.168.1.50/24 GATEWAY=192.168.1.1 STORAGE=local-zfs bash -c ...`.

Sur un serveur qui a déjà Docker : copier le dossier `voyages`, puis `cp .env.example .env`, remplir `.env` et lancer `docker compose up -d --build`.

Sur le téléphone, « Ajouter à l'écran d'accueil » l'installe comme une application.

L'application n'a pas de mot de passe : ne pas l'ouvrir sur Internet, y accéder par le réseau local ou un VPN.

### Configuration (`.env`)

| Variable | Rôle |
|---|---|
| `SERPAPI_KEY` | Clé gratuite créée sur serpapi.com (250 recherches par mois) |
| `HA_URL`, `HA_TOKEN`, `HA_SERVICE` | Notifications Home Assistant, facultatives |
| `ALERT_PERCENT` | Seuil de hausse ou de baisse, 5 par défaut |

Pour modifier la configuration plus tard, dans le shell Proxmox : `pct enter NUMÉRO`, `cd /opt/voyages`, `nano .env`, puis `docker compose up -d`.

## Comment le conseil est calculé

Les règles sont dans `src/advice.js`, appliquées dans cet ordre :

1. Prix sous votre budget, ou sous la fourchette habituelle donnée par Google : **acheter**.
2. Départ trop proche (26 jours, ou 49 pour un vol de plus de 6 h) : **acheter**, attendre devient risqué.
3. Prix au-dessus de la fourchette : **attendre**.
4. Période favorable, et prix qui monte vite ou dans le bas de la fourchette : **acheter**.
5. Sinon : **attendre**, avec une date limite de décision.

C'est une estimation, pas une garantie. Les périodes viennent de moyennes : 26 à 79 jours avant le départ pour l'Europe selon Google ; pour le long-courrier les sources divergent, et 49 à 120 jours est un choix prudent.

## Limites

- Un relevé par jour et par voyage. Au-delà d'environ 7 voyages, les relevés s'espacent pour rester dans le quota gratuit.
- Les bagages ne sont pas comptés dans le prix.
- Pour un aller-retour, le prix est celui du voyage complet, mais seul le vol aller est détaillé.
- SerpApi reçoit vos trajets et vos dates, sans votre nom.

## Tests

```bash
npm test
```

```bash
npm run e2e
```

Aéroports : [OurAirports](https://ourairports.com/data/), domaine public.
