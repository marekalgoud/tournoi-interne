# Tournoi interne — Bad’ A Chaz’

Application Angular mobile-first pour organiser les tournois du club. Elle fonctionne sans compte ni serveur de données : les tournois sont sauvegardés dans le `localStorage` du navigateur.

## Démarrer en local

```powershell
npm install
npm start
```

Ouvrir `http://localhost:4200/`. Pour générer la version de production et son service worker :

```powershell
npm run build
```

Le résultat est généré dans `dist/tournoi-badminton/browser`. La PWA et le mode hors ligne nécessitent un hébergement HTTPS (ou `localhost`) ; le premier chargement doit être fait en ligne.

## Fonctionnalités

- Création en trois étapes : nom, formule et discipline ; inscription des participants et constitution éventuelle des paires ou équipes ; puis configuration des terrains et des rencontres. Un niveau facultatif peut être choisi lors de chaque ajout. Les joueurs inscrits peuvent être supprimés individuellement ou par sélection, et la liste est sauvegardée localement dès sa modification. Les groupes constitués sont enregistrés à la préparation du tournoi.
- Niveaux facultatifs de 1 (débutant) à 5 (expérimenté) : sélectionnez plusieurs joueurs pour leur attribuer ou retirer un niveau en une fois, avant le lancement. Le tirage des doubles et équipes cherche à équilibrer le total des niveaux ; un joueur sans niveau compte provisoirement comme niveau 3 pour le calcul, sans recevoir de niveau enregistré.
- Tournois en simple, double ou par équipes, en ronde suisse ou en poules. La formule salade se joue obligatoirement en double au temps, avec des paires tirées au sort à chaque ronde.
- Les formats poules avec tableau final et élimination directe sont indiqués comme à venir et ne peuvent pas encore être créés.
- Paires tirées au sort ou créées manuellement à partir des joueurs disponibles ; équipes automatiques ou manuelles avec noms modifiables jusqu’à la fin du tournoi et types de rencontres configurables.
- Les joueurs en surnombre restent tirés au sort comme réservistes ; relancer le tirage des doubles conserve les réservistes et utilise les niveaux actualisés.
- Avant le lancement, ajout et suppression de joueurs, retrait d’un joueur d’une paire ou équipe et affectation aux groupes existants ou nouveaux. Les groupes devenus vides restent visibles et peuvent être supprimés. Une paire doit compter exactement deux joueurs et une équipe au moins un joueur pour démarrer.
- Les joueurs sans paire ou équipe restent disponibles, y compris si un tirage laisse des joueurs de côté. Le tournoi peut démarrer sans eux : ils restent visibles comme réservistes, sans participer aux rencontres.
- Nombre de poules calculé automatiquement ; avant le lancement, la liste des participants et la répartition des poules sont accessibles dans deux onglets. La répartition initiale équilibrée est ajustable par glisser-déposer ou avec les boutons de déplacement. Chaque poule doit compter de 4 à 6 participants.
- Attribution automatique du prochain match à un terrain libre, sans rejouer un participant déjà sur le terrain. Les matchs en cours apparaissent en premier, suivis d’un ordre prévisionnel recalculé selon les terrains disponibles et la fin des rencontres.
- Scores en un set, en deux sets gagnants, ou au temps avec point décisif en cas d’égalité, sauf en salade où les matchs nuls sont possibles.
- Estimation de la durée totale selon le nombre de rencontres, les terrains et le format : 8 min par match en un set, 20 min en deux sets gagnants, ou une durée personnalisée au temps. En ronde suisse, l’organisateur indique le nombre de rondes prévu pour l’estimation ; cela ne limite pas le tournoi.
- Classement recalculé immédiatement : victoires, puis différence de sets et de points. En ronde suisse, un exempt compte comme une victoire.
- En salade, le classement est individuel : victoire 3 points, nul 1 point, défaite 0 point. Les joueurs à égalité restent ex æquo ; s'ils ne peuvent pas tous jouer, les repos sont répartis équitablement et ne rapportent aucun point. Il faut au moins quatre joueurs.
- Plusieurs tournois conservés sur le même appareil, accessibles individuellement depuis l’accueil avec leur état et une suppression après confirmation.
- Sauvegarde locale automatique et import/export d’un tournoi au format JSON. Chaque tournoi peut être exporté depuis sa carte sur l’accueil. L’import ajoute le tournoi ou propose de remplacer sa version existante.
- Retour à l’accueil par le logo sans perte de données ; les tournois sauvegardés y restent accessibles et un nouveau tournoi peut y être créé.
- Cache de l’application via le service worker Angular pour une utilisation hors ligne après le premier chargement.

Les données ne sont pas synchronisées entre appareils et peuvent être effacées par le navigateur. Exportez régulièrement une sauvegarde JSON.
Les anciennes sauvegardes locales à tournoi unique sont automatiquement migrées vers la liste des tournois. Une sauvegarde JSON contient un seul tournoi ; exportez chaque tournoi que vous souhaitez conserver.
Pour éviter les conflits de sauvegarde, utilisez un seul onglet à la fois. Si un autre onglet modifie les données, l’application avertit avant de les écraser : revenez à l’accueil pour exporter les modifications non sauvegardées, puis rechargez la page.
Quand l’ajout ou la suppression de participants change le nombre de poules, la répartition des poules est recalculée automatiquement.
L’estimation suppose que les terrains peuvent être utilisés en parallèle et reste indicative, notamment lorsque les rencontres d’une même équipe ne peuvent pas se jouer simultanément.

### Importer des joueurs

Le fichier CSV UTF-8 contient exactement deux colonnes : nom et niveau (vide ou entier de 1 à 5), séparées par une virgule ou un point-virgule. Un en-tête `nom,niveau` est facultatif. Les noms contenant le séparateur doivent être entre guillemets ; un guillemet dans un nom doit être doublé. Par exemple :

```csv
nom;niveau
Alice;4
"Camille, L.";
```

Les noms déjà inscrits ou répétés sont ignorés sans modifier leur niveau existant. Si une ligne est invalide, aucun joueur du fichier n'est ajouté et les lignes concernées sont indiquées.

### Importer des paires existantes

Pour un tournoi en double avec paires existantes, un fichier CSV UTF-8 peut contenir les colonnes `équipe`, `joueur` et `niveau`, séparées par une virgule ou un point-virgule. L'en-tête est facultatif ; indiquez deux lignes par paire et un niveau vide ou compris entre 1 et 5 :

```csv
équipe;joueur;niveau
Les Volants;Alice;4
Les Volants;Camille;
Les Plumes;Morgan;2
Les Plumes;Sacha;3
```

Les joueurs déjà inscrits conservent leur niveau. Chaque joueur ne peut appartenir qu'à une paire et les noms de paires doivent être distincts. En cas d'erreur ou de conflit, aucune paire du fichier n'est ajoutée. Les équipes de plus de deux joueurs sont constituées manuellement.

## Vérification

```powershell
npm run build
npm run test:theme
npm test -- --watch=false
```

## Architecture

- `src/app/pages` contient les pages routées : accueil, rencontres, participants et classement, ainsi que la présentation commune du tournoi.
- `src/app/components` regroupe les composants réutilisables de création, de rencontre, de participants et de répartition des poules.
- `tournament.store.ts` gère l'état et les commandes du tournoi ; `tournament-creation.service.ts` gère le formulaire de création.
- `tournament.rules.ts` contient les calculs métier, `tournament.repository.ts` la validation et la persistance locale, et `tournament.model.ts` les modèles partagés.
- Les styles des pages et composants utilisent les classes utilitaires UnoCSS avec le preset Wind4, configuré dans `uno.config.ts`. `src/styles.css` conserve uniquement les styles globaux et d'accessibilité.
- Les couleurs du thème UnoCSS sont définies dans `theme.colors.json` et `theme.colors.dark.json`, par familles (textes, bordures, marque et états). Le thème sombre suit automatiquement la préférence du système, y compris si elle change pendant l'utilisation. Les champs utilisent `input-border`, distinct des bordures décoratives ; les ombres de marque sont dérivées de `brand`. La barre du navigateur s'adapte au thème ; le manifeste PWA conserve les couleurs claires pour le lancement. `npm run test:theme` vérifie la cohérence des palettes.
- Les espacements des templates utilisent l'échelle UnoCSS définie dans `uno.config.ts` : une unité vaut `0.25rem` et les demi-unités sont possibles (par exemple `p-4`, `gap-2.5`). Les écarts proportionnels de la page d'accueil sont nommés `layout-wide` et `layout-compact`.

Les routes `/tournoi/rencontres`, `/tournoi/participants` et `/tournoi/classement` sont chargées à la demande. Sans tournoi sauvegardé, elles redirigent vers l'accueil. L'hébergement doit servir `index.html` pour ces URL afin de permettre leur rechargement direct.

## Livrer une version

Commitez les modifications avec des messages [Conventional Commits](https://www.conventionalcommits.org/fr/v1.0.0/) : `fix:` pour une correction, `feat:` pour une fonctionnalité et `!` après le type ou `BREAKING CHANGE:` dans le corps pour une modification incompatible. La version sémantique est calculée depuis le dernier tag de livraison accessible : majeure pour une incompatibilité, mineure pour une fonctionnalité, et corrective pour les autres changements.

Avec un répertoire Git propre et une identité Git configurée, lancez :

```powershell
npm run release
```

La commande incrémente la version de `package.json` et du verrou de dépendances, construit l'application avec cette version, puis crée un commit et un tag Git locaux `vX.Y.Z`. Sans tag précédent, elle analyse tout l'historique à partir de la version actuelle. Elle refuse une livraison sans nouveau commit. Un build de vérification ordinaire (`npm run build`) ne change pas la version. La publication du commit et du tag ainsi que le déploiement restent manuels.

Pour vérifier le mécanisme de livraison :

```powershell
npm run test:release
```
