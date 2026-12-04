// Le client reutilise le contrat serveur : aucune copie divergente des types.
// Fichier pour l'outillage TypeScript, pas un script execute par le navigateur.
export type {
  Ack,
  ClientToServerEvents,
  ConnectionAuth,
  ErrorCode,
  PollResults,
  PollSnapshot,
  RequestError,
  Result,
  RoomSnapshot,
  RoomPollSnapshot,
  RoomSummary,
  ServerToClientEvents,
} from "../../server/src/types/socket-events.js";

export type { Participant, Poll, Vote } from "../../server/src/types/domain.js";
