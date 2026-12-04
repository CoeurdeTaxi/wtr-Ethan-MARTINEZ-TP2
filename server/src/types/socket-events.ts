import type { Participant, Poll, Vote } from "./domain.js";

export type ErrorCode =
  | "INVALID_REQUEST"
  | "INVALID_PSEUDO"
  | "PSEUDO_TAKEN"
  | "UNAUTHORIZED"
  | "ROOM_NOT_FOUND"
  | "POLL_INVALID"
  | "POLL_ALREADY_OPEN"
  | "POLL_NOT_FOUND"
  | "POLL_CLOSED"
  | "UNKNOWN_CHOICE"
  | "NOT_IN_ROOM"
  | "ALREADY_VOTED";

export type RequestError = {
  code: ErrorCode;
  message: string;
};

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; error: RequestError };

// Reponse directe a l'emetteur d'une commande, via un ack socket.io.
export type Ack<T> = (result: Result<T>) => void;

export type RoomSummary = { id: string; name: string };
export type ChoiceResult = { choice: string; count: number };
export type PollResults = {
  pollId: Poll["id"];
  room: string;
  choices: ChoiceResult[];
  totalVotes: number;
};

export type PollSnapshot = { poll: Poll; results: PollResults };
export type RoomSnapshot = {
  room: RoomSummary;
  participants: Participant[];
  // Inclut le dernier sondage clos pour conserver ses resultats.
  poll: PollSnapshot | null;
};

// Donnees attendues au handshake ; les valeurs recues du reseau devront
// etre validees a l'execution, les types ne remplacent pas cette validation.
export type ConnectionAuth =
  | { role: "participant"; pseudo: string }
  | { role: "animator"; token: string };

// Salles implementees en T04 ; commandes de sondage/vote prevues en T06/T07.
export interface ClientToServerEvents {
  // Participant -> serveur : liste des salles, reponse a ce participant seul.
  "rooms:list": (ack: Ack<RoomSummary[]>) => void;
  // Participant -> serveur : changement de salle et etat initial en reponse.
  "room:join": (data: { room: string }, ack: Ack<RoomSnapshot>) => void;
  // Animateur -> serveur : ouverture ; confirmation privee par ack.
  "poll:open": (
    data: { room: string; question: string; choices: string[] },
    ack: Ack<PollSnapshot>,
  ) => void;
  // Animateur -> serveur : cloture du sondage ouvert de cette salle.
  "poll:close": (data: { room: string }, ack: Ack<PollSnapshot>) => void;
  // Participant -> serveur : le pseudo vient de la connexion authentifiee,
  // jamais d'une valeur libre envoyee dans la demande de vote.
  "vote:submit": (
    data: { pollId: Poll["id"]; choice: string },
    ack: Ack<Vote>,
  ) => void;
}

// Notifications serveur -> clients. Les destinataires sont contraints
// par les gestionnaires futurs ; les generiques seuls ne filtrent pas l'envoi.
export interface ServerToClientEvents {
  // Membres de la salle concernee uniquement.
  "room:presence": (data: { room: string; participants: Participant[] }) => void;
  // Membres de la salle concernee et animateurs authentifies uniquement.
  "poll:opened": (data: PollSnapshot) => void;
  "poll:closed": (data: PollSnapshot) => void;
  "poll:results": (data: PollResults) => void;
}

export type SocketIdentity =
  | { role: "participant"; pseudo: string }
  | { role: "animator" };

export interface SocketData {
  // Null tant que l'authentification n'a pas ete implementee/validee.
  identity: SocketIdentity | null;
}

// Aucun echange entre plusieurs serveurs n'est prevu pour ce TP.
export type InterServerEvents = Record<string, never>;
