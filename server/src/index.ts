import express from "express";
import { createServer } from "node:http";
import { Server } from "socket.io";
import { state } from "./state/index.js";
import { registerAuthentication } from "./socket/authentication.js";
import { ANIMATOR_CHANNEL, registerAuthorization } from "./socket/authorization.js";
import { registerRoomHandlers } from "./socket/rooms.js";
import { registerPollHandlers } from "./socket/polls.js";
import { registerVoteHandlers } from "./socket/votes.js";
import type {
  ClientToServerEvents,
  InterServerEvents,
  ServerToClientEvents,
  SocketData,
} from "./types/socket-events.js";

const port = Number(process.env.PORT ?? 3001);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT doit etre un entier entre 1 et 65535.");
}

const app = express();
app.disable("x-powered-by");
app.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

const httpServer = createServer(app);
const io = new Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>(httpServer, {
  transports: ["websocket"],
});

registerAuthentication(io, state);

io.on("connection", (socket) => {
  registerAuthorization(socket);
  if (socket.data.identity?.role === "animator") {
    void socket.join(ANIMATOR_CHANNEL);
  }
  registerRoomHandlers(io, socket, state);
  registerPollHandlers(io, socket, state);
  registerVoteHandlers(io, socket, state);
  console.log(`Connexion WebSocket : ${socket.id}`);
  socket.on("disconnect", () => {
    console.log(`Deconnexion WebSocket : ${socket.id}`);
  });
});

httpServer.listen(port, "0.0.0.0", () => {
  console.log(`Serveur disponible sur le port ${port}`);
  console.log(`Salles configurees : ${[...state.rooms.keys()].join(", ")}`);
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    io.close(() => process.exit(0));
  });
}
