# Sondages en direct - TP Web Temps Réel

Application de sondages pour un salon de conférences : les participants rejoignent une salle et votent, l'animateur ouvre et clôt les sondages, et les résultats sont actualisés sans rechargement.

Dépôt Git : [CoeurdeTaxi/wtr-Ethan-MARTINEZ-TP2](https://github.com/CoeurdeTaxi/wtr-Ethan-MARTINEZ-TP2).

## Lancement

Prérequis : Docker Desktop avec le moteur Linux démarré, ou Docker Engine avec Docker Compose. Le port 3000 doit être libre. Le premier build nécessite un accès aux registres d'images et de paquets.

Depuis la racine du projet, qui contient `compose.yaml` :

```sh
docker compose up --build -d
```

Aucune installation locale de Node.js ni copie de fichier `.env` n'est nécessaire.

- Participants : [http://localhost:3000](http://localhost:3000).
- Animateur : [http://localhost:3000/animateur.html](http://localhost:3000/animateur.html).
- **Token de test de l'animateur : `animateur-test`.**

Le participant saisit un pseudo puis choisit une salle. L'animateur se connecte avec le token, sélectionne une salle et crée un sondage avec une question et 2 à 4 choix. Il peut ensuite le clôturer. Les résultats finaux restent visibles.

Commandes utiles :

```sh
docker compose ps
docker compose logs -f
docker compose down
```

Si Docker affiche une erreur sur `dockerDesktopLinuxEngine` ou `docker_engine`, son moteur n'est pas accessible : vérifier son démarrage avant de relancer Compose.

## Configuration et architecture

`ANIMATOR_TOKEN` est lu côté serveur. Compose utilise `animateur-test` par défaut. Pour changer cette valeur, définir la variable dans l'environnement ou créer un `.env` à partir de `.env.example`. Un token absent ou vide hors Compose désactive l'accès animateur. Le token n'est pas incorporé dans les fichiers du client.

- `server/` : Node.js 22, Express 5, TypeScript strict et socket.io ; port interne 3001.
- `client/` : HTML, CSS et JavaScript, servis par un serveur Nginx distinct ; port publié 3000.
- Nginx transmet `/socket.io/` au serveur Node.js, y compris les connexions WebSocket et le script client socket.io.
- Le transport est exclusivement `websocket`, sans SSE, polling ou long polling.
- `GET /health` sert uniquement à la vérification de disponibilité de Docker ; les échanges métier passent par socket.io.
- Le client attend que le serveur soit sain avant de démarrer.

Les types `Participant`, `Poll` et `Vote` du sujet sont utilisés côté serveur. Le contrat des échanges est dans `server/src/types/socket-events.ts` et réexporté pour l'outillage client dans `client/types/socket-events.d.ts`. Le code source ne contient aucun `any` explicite.

Les données restent en mémoire. Un redémarrage du serveur efface les participants, sondages et votes. Pendant la vie du serveur, les votes restent conservés après une déconnexion, même si un nouveau sondage est ouvert.

Les pseudos sont débarrassés des espaces aux extrémités et comparés en respectant la casse : `Alice` et `alice` sont distincts. Un pseudo est réservé dès son authentification et libéré à la déconnexion. Un participant ne peut appartenir qu'à une salle à la fois. Les choix d'un sondage doivent être non vides et distincts après suppression des espaces aux extrémités.

## Connexion socket.io

Les informations d'authentification sont transmises dans `auth` au handshake :

```js
// Participant
io({ transports: ["websocket"], auth: { role: "participant", pseudo: "Alice" } });

// Animateur
io({ transports: ["websocket"], auth: { role: "animator", token: "animateur-test" } });
```

Une connexion refusée déclenche `connect_error` dans le navigateur. Son `message` explique le refus ; `data` contient `{ code, message }`. Les identités et rôles sont fixés côté serveur. Un pseudo fourni librement dans une demande de vote ne remplace jamais celui de la connexion.

Les commandes ci-dessous attendent toutes un accusé de réception socket.io (`ack`) en dernier argument. Une commande sans fonction d'accusé de réception est ignorée. La réponse est envoyée uniquement à l'émetteur :

```ts
// Succès : T correspond à la donnée indiquée dans le tableau.
{ ok: true, data: T }

// Refus
{ ok: false, error: { code: string, message: string } }
```

Le client utilise un délai de réponse de 5 secondes. Un délai dépassé ne prouve pas l'échec d'une commande : les sondages sont rechargés ou le participant est invité à réessayer selon l'action. Le serveur protège toujours contre les doubles votes.

## Données échangées

| Type | Contenu |
| --- | --- |
| `Participant` | `{ pseudo: string, room: string \| null }` |
| `Poll` | `{ id: number, room: string, question: string, choices: string[], open: boolean }` |
| `Vote` | `{ pollId: number, pseudo: string, choice: string }` |
| `RoomSummary` | `{ id: string, name: string }` ; identifiants : `salle-1`, `salle-2`, `salle-3` |
| `PollResults` | `{ pollId: number, room: string, choices: { choice: string, count: number }[], totalVotes: number }` |
| `PollSnapshot` | `{ poll: Poll, results: PollResults }` |
| `RoomPollSnapshot` | `{ room: RoomSummary, poll: PollSnapshot \| null }` |
| `RoomSnapshot` | `{ room: RoomSummary, participants: Participant[], poll: PollSnapshot \| null }` |

La valeur `poll` est `null` avant le premier sondage de la salle ; ensuite elle contient le dernier sondage, ouvert ou clos, avec ses résultats actuels.

## Événements : commandes client vers serveur

| Nom | Émetteur autorisé | Données envoyées avant `ack` | Donnée du succès |
| --- | --- | --- | --- |
| `rooms:list` | Participant | Aucune | `RoomSummary[]` |
| `room:join` | Participant | `{ room: string }` | `RoomSnapshot` de la salle rejointe |
| `polls:list` | Animateur | Aucune | `RoomPollSnapshot[]` pour toutes les salles |
| `poll:open` | Animateur | `{ room: string, question: string, choices: string[] }` | `PollSnapshot` du nouveau sondage |
| `poll:close` | Animateur | `{ room: string }` | `PollSnapshot` du sondage clos |
| `vote:submit` | Participant | `{ pollId: number, choice: string }` | `Vote` enregistré |

`room:join` quitte l'ancienne salle avant de rejoindre la nouvelle. L'accusé de réception fournit les présents et le sondage courant, y compris pour un nouvel arrivant. Rejoindre à nouveau la même salle ne duplique pas la présence.

`poll:open` refuse un sondage invalide ou une salle possédant déjà un sondage ouvert. `poll:close` refuse une salle sans sondage ou un sondage déjà clos. Un nouveau sondage peut être ouvert après clôture, avec un nouvel identifiant.

`vote:submit` contrôle l'identité, le sondage, son état ouvert, la présence dans sa salle, la validité du choix et l'absence de vote précédent pour le couple `(pollId, pseudo)`. La vérification et l'écriture sont synchrones : deux envois rapides ne peuvent pas enregistrer deux votes. Les commandes animateur sont refusées aux participants avec `UNAUTHORIZED`.

## Événements : notifications serveur vers clients

| Nom | Destinataires | Données | Déclenchement |
| --- | --- | --- | --- |
| `room:presence` | Autres membres de la salle concernée | `{ room: string, participants: Participant[] }` | Arrivée, départ, changement de salle ou déconnexion ; l'arrivant reçoit sa propre liste par l'ack de `room:join` |
| `poll:opened` | Membres de la salle concernée et animateurs authentifiés | `PollSnapshot` | Ouverture d'un sondage |
| `poll:closed` | Membres de la salle concernée et animateurs authentifiés | `PollSnapshot` | Clôture, avec les résultats finaux |
| `poll:results` | Membres de la salle concernée et animateurs authentifiés | `PollResults` | Chaque vote accepté |

Les autres salles ne reçoivent pas les sondages ni leurs résultats. Les animateurs utilisent un canal dédié, distinct des salles de participants.

Événements intégrés de socket.io utilisés par l'application :

| Nom | Sens / déclenchement | Données utilisées |
| --- | --- | --- |
| `connection` | Notification locale au serveur après authentification | Socket et son identifiant |
| `connect` | Notification locale au navigateur après connexion | Aucune donnée nécessaire |
| `connect_error` | Notification locale au navigateur lors d'un échec | `message`, et `data: { code, message }` pour un refus d'authentification |
| `disconnecting` | Notification locale au serveur avant de quitter ses canaux | Identité et salle mémorisées côté serveur, pour actualiser les présences |
| `disconnect` | Notification locale au serveur et au navigateur lors du départ | Motif utilisé côté navigateur ; libération du pseudo côté serveur |

## Codes de refus

| Code | Signification |
| --- | --- |
| `INVALID_REQUEST` | Données manquantes ou de type incorrect, ou changement de salle impossible |
| `INVALID_PSEUDO` | Pseudo absent, vide ou de type incorrect |
| `PSEUDO_TAKEN` | Pseudo déjà utilisé par une connexion active |
| `UNAUTHORIZED` | Token absent/incorrect, rôle non autorisé ou accès animateur non configuré |
| `ROOM_NOT_FOUND` | Salle inconnue |
| `POLL_INVALID` | Question vide, nombre de choix hors de 2 à 4, choix vide ou choix identiques |
| `POLL_ALREADY_OPEN` | Un sondage est déjà ouvert dans cette salle |
| `POLL_NOT_FOUND` | Sondage inconnu ou salle sans sondage |
| `POLL_CLOSED` | Sondage déjà clos |
| `UNKNOWN_CHOICE` | Choix absent des options du sondage |
| `NOT_IN_ROOM` | Participant hors de la salle du sondage |
| `ALREADY_VOTED` | Vote déjà enregistré pour ce pseudo et ce sondage |

## Exigences réalisées et bonus

| Exigence | État |
| --- | --- |
| F1 : pseudo obligatoire, valide et unique parmi les connectés ; refus affiché | Réalisée |
| F2 : trois salles et une seule appartenance à la fois | Réalisée |
| F3 : liste des présents actualisée aux arrivées, départs et déconnexions | Réalisée |
| F4 : espace animateur distinct, protégé par token d'environnement | Réalisée |
| F5 : ouverture validée, 2 à 4 choix, confirmation ou refus motivé | Réalisée |
| F6 : clôture, refus des votes suivants et conservation des résultats finaux | Réalisée |
| F7 : diffusion à l'ouverture et réception du sondage/résultats à l'arrivée | Réalisée |
| F8 : vote validé côté serveur et réponse directe motivée | Réalisée |
| F9 : résultats en direct dans la seule salle concernée et chez l'animateur | Réalisée |
| F10 : un vote par pseudo et par sondage malgré une déconnexion | Réalisée |
| B1 : retour automatique dans la salle après coupure | Non réalisé |
| B2 : durée et clôture automatique | Non réalisé |
| B3 : compteurs de présents et de votants par salle chez l'animateur | Non réalisé |
| B4 : message privé animateur vers participant | Non réalisé |

Les bonus sont volontairement exclus du périmètre. Aucun fichier de tests automatisés n'est fourni.

## Vérification manuelle et rendu

La vérification TypeScript, la compilation et les parcours navigateur ont été effectués pendant le développement. L'archive a aussi été décompressée dans un dossier distinct : installation avec `npm ci`, vérification TypeScript, compilation et vérification de la syntaxe JavaScript réussies. **Le lancement Docker complet reste à vérifier : le moteur Docker Linux était inaccessible dans l'environnement de développement, y compris lors de la tentative depuis l'archive décompressée.** La validation du fichier Compose ne suffit pas à confirmer le build des images et le passage par Nginx.

Pour vérifier le rendu depuis une archive décompressée :

1. Se placer dans le dossier contenant `compose.yaml` et lancer `docker compose up --build -d`.
2. Vérifier les services avec `docker compose ps` et ouvrir les deux pages.
3. Connecter deux participants avec des pseudos distincts ; vérifier le refus d'un pseudo déjà connecté.
4. Les faire rejoindre une même salle, puis déplacer un participant ailleurs et vérifier les listes des présents.
5. Se connecter comme animateur avec `animateur-test` ; vérifier aussi le refus d'un mauvais token.
6. Ouvrir un sondage, voter et vérifier la mise à jour des résultats chez les membres et l'animateur. Faire rejoindre la salle à un nouvel arrivant pour vérifier l'état initial reçu.
7. Déconnecter/reconnecter un votant avec le même pseudo : un nouveau vote au même sondage doit être refusé.
8. Clôturer le sondage et vérifier les résultats finaux. Ouvrir un nouveau sondage pour vérifier que les participants peuvent voter à nouveau.

L'archive ZIP doit contenir les sources, les fichiers Docker, `.env.example`, le README et `server/package-lock.json`. Elle exclut `node_modules`, `dist`, les fichiers `.env` locaux, les métadonnées Git et les fichiers d'éditeur. Le dépôt Git lié plus haut conserve l'historique des commits.
