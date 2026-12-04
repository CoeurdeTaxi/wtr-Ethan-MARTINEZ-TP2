import type { AppState } from "../state/index.js";
import { getPollSnapshot, getRoomPollSnapshot } from "../state/polls.js";
import type { Poll } from "../types/domain.js";
import type { Ack, PollSnapshot, RequestError } from "../types/socket-events.js";
import { ANIMATOR_CHANNEL } from "./authorization.js";
import { roomChannel } from "./rooms.js";
import type { AppServer, AppSocket } from "./types.js";

export function registerPollHandlers(io: AppServer, socket: AppSocket, state: AppState): void {
  if (socket.data.identity?.role !== "animator") return;

  const refuse = (ack: Ack<PollSnapshot>, code: RequestError["code"], message: string) => {
    ack({ ok: false, error: { code, message } });
  };

  socket.on("polls:list", (ack) => {
    if (typeof ack !== "function") return;
    ack({ ok: true, data: [...state.rooms.values()].map((room) => getRoomPollSnapshot(state, room)) });
  });

  socket.on("poll:open", (data: unknown, ack: Ack<PollSnapshot>) => {
    if (typeof ack !== "function") return;
    if (typeof data !== "object" || data === null || !("room" in data) || typeof data.room !== "string") {
      refuse(ack, "INVALID_REQUEST", "Veuillez fournir une salle valide.");
      return;
    }
    const room = state.rooms.get(data.room);
    if (!room) {
      refuse(ack, "ROOM_NOT_FOUND", "Cette salle n'existe pas.");
      return;
    }
    if (!("question" in data) || typeof data.question !== "string" || !data.question.trim()) {
      refuse(ack, "POLL_INVALID", "La question ne peut pas être vide.");
      return;
    }
    if (!("choices" in data) || !Array.isArray(data.choices) || data.choices.length < 2 || data.choices.length > 4) {
      refuse(ack, "POLL_INVALID", "Le sondage doit proposer entre 2 et 4 choix.");
      return;
    }
    const choices: string[] = [];
    for (const choice of data.choices as unknown[]) {
      if (typeof choice !== "string" || !choice.trim()) {
        refuse(ack, "POLL_INVALID", "Chaque choix doit contenir du texte.");
        return;
      }
      choices.push(choice.trim());
    }
    if (new Set(choices).size !== choices.length) {
      refuse(ack, "POLL_INVALID", "Les choix doivent être distincts.");
      return;
    }
    if (room.pollId !== null && state.polls.get(room.pollId)?.open) {
      refuse(ack, "POLL_ALREADY_OPEN", "Un sondage est déjà ouvert dans cette salle.");
      return;
    }

    // Validation et creation synchrones : deux commandes ne peuvent pas ouvrir
    // deux sondages dans la meme salle entre le controle et l'enregistrement.
    const poll: Poll = {
      id: state.allocatePollId(),
      room: room.id,
      question: data.question.trim(),
      choices,
      open: true,
    };
    state.polls.set(poll.id, poll);
    state.votes.set(poll.id, new Map());
    room.pollId = poll.id;
    const snapshot = getPollSnapshot(state, poll);
    ack({ ok: true, data: snapshot });
    io.to(roomChannel(room.id)).to(ANIMATOR_CHANNEL).emit("poll:opened", snapshot);
  });

  socket.on("poll:close", (data: unknown, ack: Ack<PollSnapshot>) => {
    if (typeof ack !== "function") return;
    if (typeof data !== "object" || data === null || !("room" in data) || typeof data.room !== "string") {
      refuse(ack, "INVALID_REQUEST", "Veuillez fournir une salle valide.");
      return;
    }
    const room = state.rooms.get(data.room);
    if (!room) {
      refuse(ack, "ROOM_NOT_FOUND", "Cette salle n'existe pas.");
      return;
    }
    const poll = room.pollId === null ? undefined : state.polls.get(room.pollId);
    if (!poll) {
      refuse(ack, "POLL_NOT_FOUND", "Cette salle ne contient aucun sondage.");
      return;
    }
    if (!poll.open) {
      refuse(ack, "POLL_CLOSED", "Ce sondage est déjà clos.");
      return;
    }
    poll.open = false;
    const snapshot = getPollSnapshot(state, poll);
    ack({ ok: true, data: snapshot });
    io.to(roomChannel(room.id)).to(ANIMATOR_CHANNEL).emit("poll:closed", snapshot);
  });
}
