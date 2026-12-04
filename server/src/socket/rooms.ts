import type { AppState } from "../state/index.js";
import type { Participant } from "../types/domain.js";
import type { Ack, RoomSnapshot } from "../types/socket-events.js";
import type { AppServer, AppSocket } from "./types.js";

// Prefixe distinct des rooms privees creees automatiquement par socket.io.
export function roomChannel(room: string): string {
  return `conference:${room}`;
}

function participantsInRoom(state: AppState, room: string): Participant[] {
  return [...state.participants.values()]
    .map(({ participant }) => participant)
    .filter((participant) => participant.room === room)
    .map((participant) => ({ ...participant }));
}

export function registerRoomHandlers(io: AppServer, socket: AppSocket, state: AppState): void {
  const identity = socket.data.identity;
  if (identity?.role !== "participant") return;
  const connected = state.participants.get(identity.pseudo);
  if (!connected || connected.socketId !== socket.id) return;
  const participant = connected.participant;

  const publishPresence = (room: string) => {
    io.to(roomChannel(room)).except(socket.id).emit("room:presence", {
      room,
      participants: participantsInRoom(state, room),
    });
  };

  const snapshot = (room: string): RoomSnapshot => {
    const configuredRoom = state.rooms.get(room)!;
    return {
      room: { id: configuredRoom.id, name: configuredRoom.name },
      participants: participantsInRoom(state, room),
      // L'envoi du sondage a l'arrivee sera ajoute en T06.
      poll: null,
    };
  };

  socket.on("rooms:list", (ack) => {
    if (typeof ack !== "function") return;
    ack({
      ok: true,
      data: [...state.rooms.values()].map(({ id, name }) => ({ id, name })),
    });
  });

  // Serialiser les changements, meme si le client envoie plusieurs commandes
  // avant la fin d'un join/leave asynchrone de l'adaptateur socket.io.
  let pendingChange = Promise.resolve();
  socket.on("room:join", (data: unknown, ack: Ack<RoomSnapshot>) => {
    if (typeof ack !== "function") return;
    pendingChange = pendingChange.then(async () => {
      if (!socket.connected) return;
      if (typeof data !== "object" || data === null || !("room" in data) || typeof data.room !== "string") {
        ack({ ok: false, error: { code: "INVALID_REQUEST", message: "Veuillez fournir une salle valide." } });
        return;
      }

      const room = data.room;
      if (!state.rooms.has(room)) {
        ack({ ok: false, error: { code: "ROOM_NOT_FOUND", message: "Cette salle n'existe pas." } });
        return;
      }

      if (participant.room === room) {
        ack({ ok: true, data: snapshot(room) });
        return;
      }

      const previousRoom = participant.room;
      if (previousRoom !== null) {
        await socket.leave(roomChannel(previousRoom));
        participant.room = null;
        publishPresence(previousRoom);
      }

      if (!socket.connected) return;
      await socket.join(roomChannel(room));
      if (!socket.connected) {
        await socket.leave(roomChannel(room));
        return;
      }

      participant.room = room;
      // L'arrivant recoit l'etat par ack ; les autres membres par notification.
      ack({ ok: true, data: snapshot(room) });
      publishPresence(room);
    }).catch((error: unknown) => {
      console.error("Echec du changement de salle", error);
      if (socket.connected) {
        ack({ ok: false, error: { code: "INVALID_REQUEST", message: "Impossible de rejoindre la salle. Réessayez." } });
      }
    });
  });

  socket.on("disconnecting", () => {
    const room = participant.room;
    participant.room = null;
    if (room !== null) publishPresence(room);
  });
}
