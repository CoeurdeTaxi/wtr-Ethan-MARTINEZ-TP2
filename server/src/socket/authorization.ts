import type { Result } from "../types/socket-events.js";
import type { AppSocket } from "./types.js";

export const ANIMATOR_CHANNEL = "role:animator";

export function registerAuthorization(socket: AppSocket): void {
  socket.use(([event, ...args], next) => {
    // Les gestionnaires seront ajoutes en T06. Le controle est deja applique
    // aux paquets entrants, meme s'ils sont fabriques hors de l'interface.
    const animatorCommand = event === "poll:open" || event === "poll:close";
    if (animatorCommand && socket.data.identity?.role !== "animator") {
      const ack: unknown = args.at(-1);
      if (typeof ack === "function") {
        const refusal: Result<never> = {
          ok: false,
          error: { code: "UNAUTHORIZED", message: "Cette commande est réservée à l'animateur." },
        };
        ack(refusal);
      }
      return;
    }
    next();
  });
}
