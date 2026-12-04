import type { Participant, Poll, Vote } from "../types/domain.js";
import type { RoomSummary } from "../types/socket-events.js";

export type ConnectedParticipant = {
  socketId: string;
  participant: Participant;
};

export type RoomState = RoomSummary & {
  // Reference le dernier sondage, ouvert ou clos ; null avant le premier.
  pollId: Poll["id"] | null;
};

export function createState() {
  let nextPollId = 1;

  const rooms = new Map<string, RoomState>([
    ["salle-1", { id: "salle-1", name: "Salle 1", pollId: null }],
    ["salle-2", { id: "salle-2", name: "Salle 2", pollId: null }],
    ["salle-3", { id: "salle-3", name: "Salle 3", pollId: null }],
  ]);

  return {
    rooms,
    // Cle = pseudo normalise. Ne contient que les participants connectes.
    participants: new Map<Participant["pseudo"], ConnectedParticipant>(),
    // Historique des sondages conserve pendant la vie du serveur.
    polls: new Map<Poll["id"], Poll>(),
    // Cle externe = sondage ; cle interne = pseudo normalise.
    // Une deconnexion supprimera seulement le participant actif, pas ses votes.
    votes: new Map<Poll["id"], Map<Participant["pseudo"], Vote>>(),
    allocatePollId(): Poll["id"] {
      if (!Number.isSafeInteger(nextPollId)) {
        throw new Error("Plus aucun identifiant de sondage disponible.");
      }
      return nextPollId++;
    },
  };
}

export type AppState = ReturnType<typeof createState>;

// Instance unique pour la vie de ce processus. Rien n'est persiste sur disque.
export const state = createState();
