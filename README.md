# PrixEurope

> Ce dépôt contient aussi [Voyages](voyages/README.md), le suivi du prix des billets d'avion.

Extension de navigateur à usage personnel. Elle compare le prix d'un produit entre les Amazon européens et suit son évolution, à la hausse comme à la baisse.

- **Sur une page produit Amazon** : un panneau classe les pays du moins cher au plus cher, livraison comprise quand Amazon l'affiche.
- **Historique** : courbe sur 30 jours, 90 jours, 1 an ou tout, plus bas, moyenne, plus haut, et journal de chaque changement.
- **Historique Keepa** : évolution d'avant l'installation, pour la France, l'Allemagne, l'Italie, l'Espagne, les Pays-Bas et le Royaume-Uni.
- **Suivi** (bouton « Suivre ce prix ») : relevé automatique toutes les 12 h (réglable) et notification en cas de baisse, de hausse ou de prix cible atteint.
- **Tableau de bord** : un clic sur l'icône de l'extension.

Pays : France, Allemagne, Italie, Espagne, Belgique et Pays-Bas par défaut. Irlande, Royaume-Uni, Pologne et Suède s'activent dans les réglages.

## Installer

**Chrome, Edge, Brave** (version 121 ou plus) : ouvrir `chrome://extensions`, activer le « Mode développeur », cliquer sur « Charger l'extension non empaquetée » et choisir le dossier `extension`. Ne pas déplacer ce dossier ensuite.

**Firefox** (version 128 ou plus) : `about:debugging` → « Ce Firefox » → « Charger un module temporaire » → `extension/manifest.json`. Firefox la retire à chaque fermeture, sauf si elle est signée sur addons.mozilla.org.

## À savoir

- La courbe de l'extension commence au premier relevé. Les prix plus anciens viennent de Keepa sous forme d'image : ils n'entrent ni dans le plus bas, ni dans la moyenne, ni dans les alertes.
- Pour afficher ce graphique, la référence du produit consulté est envoyée à Keepa. Cela se coupe dans les réglages.
- Les relevés se font seulement quand le navigateur est ouvert.
- Les frais de livraison dépendent de l'adresse enregistrée sur chaque site Amazon.
- Courbes et alertes portent sur le prix hors livraison. Les devises sont converties au taux du jour de la BCE.
- Les autres données restent dans le navigateur. Désinstaller l'extension les efface : utiliser « Exporter une sauvegarde » avant.
- Amazon n'autorise pas les relevés automatiques dans ses conditions. L'extension reste discrète (un produit à la fois, pause de 6 h si Amazon demande une vérification) et ne contourne aucune protection.
- Si Amazon change ses pages, c'est `extension/src/lib/parse.js` qu'il faut adapter.

## Tests

```bash
npm test
```

```bash
npm run e2e
```

Le second demande Playwright avec Chromium, et `openssl`.
