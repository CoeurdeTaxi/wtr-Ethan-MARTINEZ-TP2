import type { AppState } from "../state/index.js";
import { getPollSnapshot } from "../state/polls.js";
import type { Vote } from "../types/domain.js";
import type { Ack, RequestError } from "../types/socket-events.js";
import { ANIMATOR_CHANNEL } from "./authorization.js";
import { roomChannel } from "./rooms.js";
import type { AppServer, AppSocket } from "./types.js";

export function registerVoteHandlers(io: AppServer, socket: AppSocket, state: AppState): void {
  socket.on("vote:submit", (data: unknown, ack: Ack<Vote>) => {
    if (typeof ack !== "function") return;
    const refuse = (code: RequestError["code"], message: string) => {
      ack({ ok: false, error: { code, message } });
    };

    const identity = socket.data.identity;
    if (identity?.role !== "participant") {
      refuse("UNAUTHORIZED", "Seuls les participants peuvent voter.");
      return;
    }
    const connected = state.participants.get(identity.pseudo);
    if (!connected || connected.socketId !== socket.id) {
      refuse("UNAUTHORIZED", "Votre connexion participant n'est plus valide.");
      return;
    }
    if (typeof data !== "object" || data === null || !("pollId" in data)
      || typeof data.pollId !== "number" || !Number.isSafeInteger(data.pollId) || data.pollId < 1
      || !("choice" in data) || typeof data.choice !== "string") {
      refuse("INVALID_REQUEST", "Veuillez fournir un sondage et un choix valides.");
      return;
    }
    const poll = state.polls.get(data.pollId);
    if (!poll) {
      refuse("POLL_NOT_FOUND", "Ce sondage n'existe pas.");
      return;
    }
    if (!poll.open) {
      refuse("POLL_CLOSED", "Ce sondage est clos. Aucun vote supplémentaire n'est accepté.");
      return;
    }
    if (connected.participant.room !== poll.room || !socket.rooms.has(roomChannel(poll.room))) {
      refuse("NOT_IN_ROOM", "Vous devez être présent dans la salle de ce sondage pour voter.");
      return;
    }
    if (!poll.choices.includes(data.choice)) {
      refuse("UNKNOWN_CHOICE", "Ce choix n'existe pas dans ce sondage.");
      return;
    }
    let votes = state.votes.get(poll.id);
    if (votes?.has(identity.pseudo)) {
      refuse("ALREADY_VOTED", "Vous avez déjà voté à ce sondage avec ce pseudo.");
      return;
    }
    if (!votes) {
      votes = new Map();
      state.votes.set(poll.id, votes);
    }

    // Aucun await entre le controle et l'ecriture : deux envois rapides
    // du meme pseudo ne peuvent pas enregistrer deux votes.
    // Le pseudo est issu de l'identite serveur, jamais de la demande client.
    const vote: Vote = { pollId: poll.id, pseudo: identity.pseudo, choice: data.choice };
    votes.set(identity.pseudo, vote);
    ack({ ok: true, data: { ...vote } });
    io.to(roomChannel(poll.room)).to(ANIMATOR_CHANNEL)
      .emit("poll:results", getPollSnapshot(state, poll).results);
  });
}
