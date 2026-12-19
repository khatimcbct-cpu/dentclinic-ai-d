# DZ Waste Manager — Démo commerciale interactive

> Plateforme SaaS de gestion des déchets pour les communes algériennes, les EPIC de propreté, les entreprises privées de collecte et les entreprises de recyclage.

**⚠️ Démo frontend uniquement.** Toutes les données (noms, véhicules, immatriculations, téléphones, montants, entreprises) sont **fictives** et stockées dans le **LocalStorage** du navigateur. Les communes et wilayas sont réelles ; les positions des véhicules sur la carte sont **simulées** (aucun GPS réel). Aucun serveur, aucune donnée transmise.

---

## Installation & exécution

Prérequis : **Node.js ≥ 20** (testé avec Node 22) et npm.

```bash
cd dz-waste-manager
npm install
npm run dev        # serveur de développement → http://localhost:5173
```

Autres commandes :

```bash
npm run typecheck  # vérification TypeScript
npm run build      # build de production dans dist/
npm run preview    # sert le build de production → http://localhost:4173
```

Le dossier `dist/` est un site statique : il peut être déployé tel quel (Netlify, Vercel, Nginx…). Pour un hébergement sous un sous-chemin, ajouter `base` dans `vite.config.ts` et configurer la réécriture des routes vers `index.html` (routage côté client).

### Version fichier unique (hors ligne)

```bash
npm run build:single   # → dist-single/index.html (un seul fichier, ~2,7 Mo)
```

Ce fichier s'ouvre par double-clic, sans serveur ni connexion internet.

### Carte hors ligne

La carte fonctionne **sans internet** : un fond de carte vectoriel est intégré à l'application (Natural Earth 1:10m, domaine public — trait de côte, wilayas, zones urbaines, routes principales, villes en FR/AR). Sélecteur sur chaque carte :

- **Auto** (par défaut) : plan détaillé OpenStreetMap si internet est disponible, sinon bascule automatiquement sur le fond hors ligne ;
- **En ligne** : force les tuiles OpenStreetMap ;
- **Hors ligne** : n'utilise que le fond intégré (aucune requête réseau).

Le fond hors ligne est moins détaillé à l'échelle de la rue (pas de noms de rues) ; les données sources sont dans `src/data/geo/`.

---

## Stack technique

| Domaine | Choix |
|---|---|
| Framework | React 19 + TypeScript (strict) |
| Build | Vite |
| Style | Tailwind CSS v4 (thème `@theme`, palettes `forest` / `leaf`) |
| Routage | React Router |
| Icônes | Lucide React |
| Graphiques | Recharts |
| Cartographie | Leaflet + React Leaflet + OpenStreetMap |
| QR codes | qrcode.react (export SVG / PNG / impression) |
| Persistance | LocalStorage (sauvegarde automatique, versionnée) |
| Polices | Inter (latin), Cairo (arabe) — auto-hébergées |

---

## Les 15 modules

| # | Module | Route | Fonctions principales |
|---|---|---|---|
| 01 | Tableau de bord | `/` | KPI, tendance 14 j, état de flotte, statistiques mensuelles, alertes, activité récente, mini-carte |
| 02 | Opérations | `/operations` | Liste + Kanban, création, assignation équipe/véhicule/chauffeur, démarrage, clôture avec pesée, échec/annulation, historique |
| 03 | Carte en direct | `/map` | Véhicules en mouvement **simulé**, zones, conteneurs, réclamations, installations, filtres par couche |
| 04 | Zones de collecte | `/zones` | CRUD, sélection du centre sur la carte, fréquence, équipes, conteneurs, statistiques |
| 05 | Flotte | `/fleet` | Véhicules (immatriculation algérienne), chauffeur, maintenance, carburant, alertes, disponibilité |
| 06 | Personnel | `/employees` | Fiches employés, postes, salaires, pointage de présence, affectations |
| 07 | Équipes | `/teams` | Composition (superviseur, membres, véhicules, zones), planning hebdomadaire, performance |
| 08 | Déchets | `/waste` | Pesées par catégorie, destination, envoi vers une installation de recyclage, statistiques |
| 09 | Recyclage | `/recycling` | Installations, réceptions & pesées, tri, inventaire, ventes, mouvements, performance |
| 10 | Conteneurs QR | `/containers` | CRUD, étiquettes QR (SVG/PNG/impression), **scanner simulé** (`/containers/scan`), historique de collecte |
| 11 | Réclamations | `/complaints` | Enregistrement (photo, position), assignation, suivi de statut, résolution, carte |
| 12 | Rapports | `/reports` | Filtres de période, analyses opérations / déchets / flotte / finances / réclamations, exports CSV, impression |
| 13 | Finances | `/finance` | Synthèse, dépenses, carburant, maintenance, masse salariale, factures (TVA 19 %), paiements — en **DZD** |
| 14 | Utilisateurs & droits | `/users` | Annuaire, CRUD, 9 rôles, matrice de permissions éditable, organisations clientes |
| 15 | Paramètres | `/settings` | Profil de l’organisation, logo, langue FR/AR, couleur, notifications, configuration générale, compte démo, réinitialisation |

Bonus : **Guide de la démo** (`/guide`) avec les 5 scénarios pas à pas, recherche globale, centre d’alertes, page 404.

### Rôles

Super Admin · Admin municipalité · Gérant d’entreprise · Responsable exploitation · Responsable parc · Superviseur · Chauffeur · Agent de collecte · Responsable recyclage.

---

## Scénarios métier (workflows)

Chaque action met à jour les données de **tous** les modules concernés.

- **A — Cycle d’une opération** : création → assignation (équipe, véhicule, chauffeur) → démarrage (véhicule « en opération ») → clôture avec poids → **pesée créée automatiquement** dans Déchets, conteneurs vidés, véhicule libéré.
- **B — Véhicule** : enregistrement → affectation chauffeur → maintenance (véhicule « en maintenance », **dépense créée en Finances**) → remise en disponibilité. Le carburant génère aussi une dépense.
- **C — Conteneur & QR** : création → génération/impression du QR (`DZWM:<code>`) → scan simulé → enregistrement de collecte (remplissage remis à zéro, historique).
- **D — Réclamation** : enregistrement → assignation à une équipe → en cours → résolution avec note (délai de traitement calculé).
- **E — Valorisation** : pesée → catégorie → envoi vers une installation → réception & pesée nette → tri → **entrée en inventaire** → vente.

---

## Données de démonstration

Générées de manière déterministe (`src/data/seed.ts`, relatives à la date du jour) :

- 30 zones réparties sur 6 wilayas (Alger, Oran, Constantine, Blida, Sétif, Annaba)
- 20 véhicules, avec historique de maintenance et de carburant
- 40 employés, 10 équipes
- 100 conteneurs avec QR code
- 50 opérations, ~570 pesées sur 6 mois
- 5 installations de recyclage, réceptions, inventaire et mouvements
- 20 réclamations citoyennes
- Dépenses cohérentes (maintenance, carburant, salaires + CNAS), 20 factures
- 4 organisations, 12 utilisateurs, matrice de permissions

**Réinitialisation** : menu utilisateur → « Réinitialiser la démo », ou Paramètres → Compte démo. Les données sont aussi exportables en JSON.

---

## Architecture

```
src/
├── App.tsx                  # Routes
├── main.tsx                 # Point d'entrée (polices, CSS)
├── index.css                # Tailwind, thème, composants CSS, RTL, impression
├── types/                   # Modèles de données TypeScript
├── data/
│   ├── constants.ts         # Wilayas, libellés FR/AR + tons des statuts/énumérations
│   └── seed.ts              # Générateur de données fictives (déterministe)
├── store/DataStore.tsx      # Store central (Context) : CRUD, mutate atomique, LocalStorage, lookups
├── i18n/I18nContext.tsx     # FR / AR (RTL), helpers L(fr, ar) et tl({fr, ar})
├── lib/
│   ├── workflows.ts         # Logique métier transverse (opérations, réclamations, recyclage)
│   ├── alerts.ts            # Alertes dérivées (maintenance, carburant, conteneurs pleins…)
│   ├── format.ts            # DZD, kg/t, dates (locale FR/AR, préférences)
│   ├── csv.ts               # Export CSV (UTF-8 BOM, « ; »), téléchargements, images
│   └── options.ts           # Options de listes déroulantes partagées
├── components/
│   ├── ui/                  # Button, Badge, Card, KpiCard, Modal, DataTable, Form (+ useForm),
│   │                        # Feedback (toasts + confirmations), Misc (PageHeader, Tabs, Timeline…)
│   ├── charts/Charts.tsx    # TrendArea, Bars, Lines, Donut (Recharts, compatibles RTL)
│   ├── map/MapView.tsx      # Carte Leaflet réutilisable (zones, conteneurs, véhicules…)
│   ├── map/Basemap.tsx      # Fond de carte hors ligne + sélecteur Auto / En ligne / Hors ligne
│   └── layout/              # Sidebar, Topbar, AppLayout, navigation, logo
└── pages/                   # Un dossier par module (liste, fiche détail, formulaires)
```

**Principes**

- **Données centralisées** : un seul état `DemoState` ; les pages lisent via `useData()` / `useLookups()` et écrivent via `create / update / remove / mutate`.
- **Cohérence inter-modules** : les workflows (`lib/workflows.ts`) modifient plusieurs collections en une seule mutation atomique.
- **Persistance** : sauvegarde différée (250 ms) dans `localStorage['dzwm-demo-data']`, avec numéro de version ; un changement de version régénère les données.
- **Prêt pour un backend** : remplacer l’implémentation de `DataStore` par des appels API (REST/GraphQL) sans toucher aux pages.
- **Bilingue** : `dir="rtl"` automatique en arabe, classes Tailwind logiques (`ms-`, `pe-`, `start-`…), police Cairo.

---

## Mentions

Démo commerciale — toutes les personnes, entreprises, immatriculations, numéros et montants sont fictifs. Fond de carte en ligne © contributeurs OpenStreetMap ; fond hors ligne : Natural Earth (domaine public).
