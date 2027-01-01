# Voyages

Application web à héberger chez soi. Vous entrez un trajet et vos dates ; elle relève le prix chaque jour et dit s'il faut **acheter maintenant ou attendre**.

- Écart avec le prix normal du trajet, courbe d'évolution (environ 60 jours d'historique dès le premier relevé), période d'achat souvent la plus favorable.
- Notification par Home Assistant : bon moment pour acheter, bonne affaire (30 % sous le prix normal), hausse ou baisse d'au moins 5 %, budget atteint.
- Vols les moins chers et lien vers Google Flights. L'achat se fait sur le site de la compagnie.

## Installer sur Proxmox

1. Créer un conteneur LXC Debian 12 ou 13, non privilégié, avec les options **nesting** et **keyctl** : 1 cœur, 512 Mo de mémoire, 8 Go de disque. Si Docker tourne déjà dans une machine virtuelle, l'utiliser directement.
2. Dans ce conteneur, installer Docker :

   ```bash
   apt update && apt install -y curl && curl -fsSL https://get.docker.com | sh
   ```

3. Copier le dossier `voyages` dans `/opt/voyages`, puis créer la configuration :

   ```bash
   cd /opt/voyages && cp .env.example .env && chmod 600 .env && nano .env
   ```

4. Démarrer :

   ```bash
   docker compose up -d --build
   ```

5. Ouvrir `http://ADRESSE-DU-CONTENEUR:8095`. Sur le téléphone, « Ajouter à l'écran d'accueil » l'installe comme une application.

L'application n'a pas de mot de passe : ne pas l'ouvrir sur Internet, y accéder par le réseau local ou un VPN.

### Configuration (`.env`)

| Variable | Rôle |
|---|---|
| `SERPAPI_KEY` | Clé gratuite créée sur serpapi.com (250 recherches par mois) |
| `HA_URL`, `HA_TOKEN`, `HA_SERVICE` | Notifications Home Assistant, facultatives |
| `ALERT_PERCENT` | Seuil de hausse ou de baisse, 5 par défaut |

Après une modification, relancer `docker compose up -d`.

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
