import assert from "node:assert/strict";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { Server } from "socket.io";
import { registerParticipantAuth } from "../dist/socket/participant-auth.js";
import { createState } from "../dist/state/index.js";

test("authentification participant via de vrais handshakes WebSocket", async (t) => {
  const state = createState();
  const http = createServer();
  const io = new Server(http, { transports: ["websocket"] });
  registerParticipantAuth(io, state);
  await new Promise((resolve) => http.listen(0, "127.0.0.1", resolve));
  const address = http.address();
  assert.ok(address && typeof address !== "string");
  const url = `ws://127.0.0.1:${address.port}/socket.io/?EIO=4&transport=websocket`;
  const clients = new Set();

  t.after(async () => {
    for (const client of clients) client.close();
    await new Promise((resolve) => io.close(resolve));
  });

  // Trames Engine.IO / socket.io : 0 = ouverture, 40 = connexion,
  // 44 = refus de connexion. Aucun paquet supplementaire n'est installe.
  function connect(auth) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      clients.add(ws);
      const timeout = setTimeout(() => {
        ws.close();
        reject(new Error("Handshake expire"));
      }, 3000);
      ws.addEventListener("error", () => {
        clearTimeout(timeout);
        reject(new Error("Echec du transport WebSocket"));
      });
      ws.addEventListener("message", ({ data }) => {
        if (data.startsWith("0")) {
          ws.send(`40${auth === undefined ? "" : JSON.stringify(auth)}`);
        } else if (data.startsWith("40") || data.startsWith("44")) {
          clearTimeout(timeout);
          const accepted = data.startsWith("40");
          const payload = JSON.parse(data.slice(2));
          if (!accepted) ws.close();
          resolve({ accepted, payload, ws });
        }
      });
    });
  }

  async function waitForRelease(pseudo) {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (!state.participants.has(pseudo)) return;
      await delay(10);
    }
    assert.fail(`Pseudo non libere : ${pseudo}`);
  }

  await t.test("refuse les pseudos absents, vides ou de type incorrect avec une raison", async () => {
    for (const auth of [undefined, {}, { role: "participant" }, ...["", "   ", 42, null, {}].map((pseudo) => ({ role: "participant", pseudo }))]) {
      const result = await connect(auth);
      assert.equal(result.accepted, false);
      assert.equal(result.payload.data.code, "INVALID_PSEUDO");
      assert.ok(result.payload.message.length > 0);
    }
    assert.equal(state.participants.size, 0);
  });

  await t.test("normalise les espaces et refuse le pseudo deja connecte", async () => {
    const first = await connect({ role: "participant", pseudo: "  Alice  " });
    assert.equal(first.accepted, true);
    assert.equal(state.participants.get("Alice").socketId, first.payload.sid);
    assert.deepEqual(state.participants.get("Alice").participant, { pseudo: "Alice", room: null });
    const duplicate = await connect({ role: "participant", pseudo: "Alice" });
    assert.equal(duplicate.accepted, false);
    assert.equal(duplicate.payload.data.code, "PSEUDO_TAKEN");
    assert.equal(state.participants.get("Alice").socketId, first.payload.sid);
  });

  await t.test("conserve la comparaison sensible a la casse", async () => {
    const result = await connect({ role: "participant", pseudo: "alice" });
    assert.equal(result.accepted, true);
  });

  await t.test("une seule connexion gagne quand deux clients prennent le meme pseudo", async () => {
    const results = await Promise.all([
      connect({ role: "participant", pseudo: "Bob" }),
      connect({ role: "participant", pseudo: "Bob" }),
    ]);
    assert.equal(results.filter((result) => result.accepted).length, 1);
    assert.equal(results.find((result) => !result.accepted).payload.data.code, "PSEUDO_TAKEN");
  });

  await t.test("libere le pseudo apres deconnexion sans effacer les votes", async () => {
    const vote = { pollId: 7, pseudo: "Alice", choice: "Oui" };
    state.votes.set(7, new Map([["Alice", vote]]));
    io.sockets.sockets.get(state.participants.get("Alice").socketId).disconnect(true);
    await waitForRelease("Alice");
    const result = await connect({ role: "participant", pseudo: " Alice " });
    assert.equal(result.accepted, true);
    assert.deepEqual(state.votes.get(7).get("Alice"), vote);
    result.ws.close();
    await waitForRelease("Alice");
  });

  await t.test("refuse l'usurpation d'un role animateur non implemente", async () => {
    const result = await connect({ role: "animator", token: "animateur-test" });
    assert.equal(result.accepted, false);
    assert.equal(result.payload.data.code, "UNAUTHORIZED");
  });
});
