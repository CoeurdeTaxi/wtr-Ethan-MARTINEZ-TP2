import { normalizePseudo } from "../types/domain.js";
import type { RequestError } from "../types/socket-events.js";
import type { AppState } from "../state/index.js";
import type { AppServer } from "./types.js";

function connectionError(code: RequestError["code"], message: string) {
  const data: RequestError = { code, message };
  return Object.assign(new Error(message), { data });
}

export function registerAuthentication(io: AppServer, state: AppState): void {
  const animatorToken = process.env.ANIMATOR_TOKEN;

  io.use((socket, next) => {
    // Le handshake est une entree reseau : ne pas faire confiance a son type.
    const auth: unknown = socket.handshake.auth;
    socket.data.identity = null;

    if (typeof auth !== "object" || auth === null || !("role" in auth)) {
      next(connectionError("INVALID_PSEUDO", "Veuillez fournir un pseudo."));
      return;
    }

    if (auth.role === "animator") {
      if (!animatorToken || animatorToken.trim().length === 0) {
        next(connectionError("UNAUTHORIZED", "L'accès animateur n'est pas configuré sur le serveur."));
        return;
      }

      if (!("token" in auth) || typeof auth.token !== "string" || auth.token !== animatorToken) {
        next(connectionError("UNAUTHORIZED", "Token animateur absent ou incorrect."));
        return;
      }

      socket.data.identity = { role: "animator" };
      next();
      return;
    }

    if (auth.role !== "participant") {
      next(connectionError("UNAUTHORIZED", "Ce rôle n'est pas autorisé."));
      return;
    }

    if (!("pseudo" in auth) || typeof auth.pseudo !== "string") {
      next(connectionError("INVALID_PSEUDO", "Veuillez fournir un pseudo valide."));
      return;
    }

    const pseudo = normalizePseudo(auth.pseudo);
    if (pseudo.length === 0) {
      next(connectionError("INVALID_PSEUDO", "Le pseudo ne peut pas être vide."));
      return;
    }

    if (state.participants.has(pseudo)) {
      next(connectionError("PSEUDO_TAKEN", "Ce pseudo est déjà utilisé par un participant connecté."));
      return;
    }

    socket.data.identity = { role: "participant", pseudo };
    // Reserver avant next() empeche deux handshakes simultanes de prendre
    // le meme pseudo, avant meme l'evenement connection.
    state.participants.set(pseudo, {
      socketId: socket.id,
      participant: { pseudo, room: null },
    });

    const releasePseudo = () => {
      if (state.participants.get(pseudo)?.socketId === socket.id) {
        state.participants.delete(pseudo);
      }
    };

    // Le transport peut fermer avant que le socket soit totalement connecte.
    socket.conn.once("close", releasePseudo);
    socket.once("disconnect", () => {
      socket.conn.off("close", releasePseudo);
      releasePseudo();
    });
    // L'historique state.votes est volontairement conserve.
    next();
  });
}
