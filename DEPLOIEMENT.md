# F&A Design — déploiement sur Render

Le site est prêt. Il utilise un serveur Node.js **sans dépendance externe** (`server.js`) qui sert
le site, l’espace admin, les projets du portfolio et les statistiques de visite anonymes.

## 1. Tests avant déploiement

Depuis la racine du dépôt :

```bash
npm run fa:test
```

15 tests Playwright passent : site, portfolio, contact, connexion admin, navigation,
statistiques, ajout/publication/modification/suppression de projet, mot de passe,
menu mobile et absence d’erreurs JavaScript.

## 2. Stockage des données : deux options

Le site doit conserver les projets et les compteurs entre les redémarrages.

### Option A — Render gratuit + Upstash Redis gratuit (recommandée)

Le serveur détecte automatiquement les variables `UPSTASH_REDIS_REST_URL` et
`UPSTASH_REDIS_REST_TOKEN` et stocke les données dans Redis à la place du fichier local.

1. Créer un compte gratuit sur https://upstash.com
2. Créer une base **Redis** → ouvrir l’onglet **REST API**
3. Copier `UPSTASH_REDIS_REST_URL` et `UPSTASH_REDIS_REST_TOKEN`
4. Déployer sur Render avec le fichier `render.yaml` à la racine du dépôt (voir étape 3)
5. Dans Render → **Environment**, renseigner :
   - `FA_ADMIN_PASSWORD` : un mot de passe solide de votre choix
   - `UPSTASH_REDIS_REST_URL` : l’URL copiée
   - `UPSTASH_REDIS_REST_TOKEN` : le token copié

### Option B — Render avec disque persistant (payant)

Sans Redis, le serveur écrit dans `data.json`. Il faut alors ajouter un
**Persistent Disk** sur Render :

- Mount Path : `/data`
- Variable `FA_DATA_FILE` : `/data/fa-design.json`

## 3. Déployer avec le blueprint Render

Le fichier `render.yaml` est à la racine du dépôt `amycom14-lab/fa-design` :

- **Root Directory** : *(laissé vide — racine du dépôt)*
- **Build Command** : *(vide)*
- **Start Command** : `node server.js`
- **Health Check Path** : `/api/health`

Sur Render : **New → Blueprint** → sélectionner le dépôt → le service `fa-design` est créé
avec les variables à renseigner (elles sont marquées `sync: false`, donc Render les demande).

À défaut de blueprint, créer manuellement un **Web Service** avec les mêmes réglages.

## 4. Après le déploiement

1. Ouvrir `https://votre-url.onrender.com/`
2. Ouvrir `https://votre-url.onrender.com/admin.html`
3. Se connecter avec `FA_ADMIN_PASSWORD`
4. Remplacer les 6 projets d’exemple par vos vrais projets (titres, descriptions, images)
5. Onglet **Statistiques** : nombre de visiteurs uniques, vues totales, vues du jour,
   graphique sur 7 jours, pages vues, provenances et dernières visites
6. **Paramètres** : changer le mot de passe, exporter/importer les projets

Le suivi est anonyme : identifiant aléatoire local + date + page + provenance.
Aucune adresse IP, aucun nom ni email n’est conservé.

## 5. Lancer en local

```bash
npm run fa:start
```

- Site : http://localhost:4100
- Admin : http://localhost:4100/admin.html

Variables locales possibles : `PORT`, `HOST`, `FA_DATA_FILE`, `FA_ADMIN_PASSWORD`.
