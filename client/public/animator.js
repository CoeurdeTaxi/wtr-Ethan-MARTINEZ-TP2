/* global io, renderPoll */
const statusElement = document.querySelector("#connection-status");
const loginForm = document.querySelector("#animator-login-form");
const tokenInput = document.querySelector("#animator-token");
const loginButton = document.querySelector("#animator-login-button");
const disconnectButton = document.querySelector("#animator-disconnect-button");
const dashboard = document.querySelector("#animator-dashboard");
const pollForm = document.querySelector("#poll-form");
const roomSelect = document.querySelector("#poll-room");
const pollFields = document.querySelector("#poll-fields");
const questionInput = document.querySelector("#poll-question");
const choiceInputs = [1, 2, 3, 4].map((number) => document.querySelector(`#choice-${number}`));
const closePollButton = document.querySelector("#close-poll-button");
const commandStatus = document.querySelector("#poll-command-status");
const pollContainer = document.querySelector("#animator-poll");

function showStatus(message, state) {
  statusElement.textContent = message;
  statusElement.dataset.state = state;
}

function setLoginPending(pending) {
  tokenInput.disabled = pending;
  loginButton.disabled = pending;
  disconnectButton.hidden = !pending;
}

if (typeof io !== "function") {
  showStatus("Le serveur est indisponible. Rechargez la page pour réessayer.", "error");
  loginButton.disabled = true;
} else {
  const socket = io({ transports: ["websocket"], autoConnect: false });
  const rooms = new Map();
  let connectionVersion = 0;
  let busy = false;

  function refreshPoll() {
    const selected = rooms.get(roomSelect.value);
    const ready = socket.connected && Boolean(selected) && !busy;
    roomSelect.disabled = !socket.connected || rooms.size === 0 || busy;
    pollFields.disabled = !ready || Boolean(selected?.poll?.poll.open);
    closePollButton.disabled = !ready || !selected?.poll?.poll.open;
    renderPoll(pollContainer, selected?.poll ?? null);
  }

  function resetPolls() {
    connectionVersion++;
    busy = false;
    rooms.clear();
    roomSelect.replaceChildren();
    commandStatus.textContent = "";
    refreshPoll();
  }

  function updatePoll(snapshot) {
    const room = rooms.get(snapshot.poll.room);
    if (room) {
      room.poll = snapshot;
      refreshPoll();
    }
  }

  function loadPolls() {
    const version = connectionVersion;
    commandStatus.textContent = "Chargement des salles…";
    socket.timeout(5000).emit("polls:list", (error, result) => {
      if (version !== connectionVersion || !socket.connected) return;
      if (error || !result?.ok) {
        commandStatus.textContent = result?.error?.message ?? "Impossible de charger les sondages. Reconnectez-vous pour réessayer.";
        return;
      }
      for (const room of result.data) rooms.set(room.room.id, room);
      roomSelect.replaceChildren(...result.data.map(({ room }) => {
        const option = document.createElement("option");
        option.value = room.id;
        option.textContent = room.name;
        return option;
      }));
      commandStatus.textContent = "Choisissez une salle pour gérer ses sondages.";
      refreshPoll();
    });
  }

  function sendPollCommand(event, data) {
    if (!socket.connected || busy) return;
    const version = connectionVersion;
    busy = true;
    commandStatus.textContent = "Commande en cours…";
    refreshPoll();
    socket.timeout(5000).emit(event, data, (error, result) => {
      if (version !== connectionVersion || !socket.connected) return;
      busy = false;
      if (error) {
        // La commande peut avoir abouti : recharger l'etat plutot que la rejouer.
        resetPolls();
        loadPolls();
        showStatus("La commande n'a pas été confirmée. Actualisation des sondages…", "error");
        return;
      }
      if (!result?.ok) {
        commandStatus.textContent = result?.error?.message ?? "La commande a été refusée.";
        refreshPoll();
        return;
      }
      updatePoll(result.data);
      commandStatus.textContent = event === "poll:open" ? "Sondage ouvert." : "Sondage clos. Les résultats finaux restent affichés.";
      if (event === "poll:open") {
        questionInput.value = "";
        for (const input of choiceInputs) input.value = "";
      }
      refreshPoll();
    });
  }

  roomSelect.addEventListener("change", () => {
    commandStatus.textContent = "";
    refreshPoll();
  });

  pollForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (pollFields.disabled) return;
    sendPollCommand("poll:open", {
      room: roomSelect.value,
      question: questionInput.value.trim(),
      choices: choiceInputs.map((input) => input.value.trim()).filter(Boolean),
    });
  });

  closePollButton.addEventListener("click", () => {
    if (!closePollButton.disabled) sendPollCommand("poll:close", { room: roomSelect.value });
  });

  socket.on("poll:opened", updatePoll);
  socket.on("poll:closed", updatePoll);
  socket.on("poll:results", (results) => {
    const room = rooms.get(results.room);
    if (room?.poll?.poll.id === results.pollId) {
      room.poll.results = results;
      refreshPoll();
    }
  });

  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!tokenInput.value.trim()) {
      showStatus("Veuillez fournir un token animateur.", "error");
      tokenInput.focus();
      return;
    }
    // Pas de stockage persistant : le token reste en memoire pour la reconnexion.
    socket.auth = { role: "animator", token: tokenInput.value };
    setLoginPending(true);
    showStatus("Connexion en cours…", "pending");
    socket.connect();
  });

  socket.on("connect", () => {
    resetPolls();
    tokenInput.value = "";
    loginForm.hidden = true;
    setLoginPending(true);
    dashboard.hidden = false;
    showStatus("Accès animateur autorisé.", "connected");
    loadPolls();
  });

  socket.on("connect_error", (error) => {
    resetPolls();
    dashboard.hidden = true;
    if (socket.active) {
      showStatus("Serveur indisponible. Nouvelle tentative en cours…", "error");
    } else {
      socket.auth = {};
      loginForm.hidden = false;
      setLoginPending(false);
      showStatus(error.message, "error");
      tokenInput.focus();
    }
  });

  socket.on("disconnect", () => {
    resetPolls();
    dashboard.hidden = true;
    if (socket.active) {
      showStatus("Connexion interrompue. Reconnexion en cours…", "error");
    } else {
      socket.auth = {};
      loginForm.hidden = false;
      setLoginPending(false);
      showStatus("Vous êtes déconnecté.", "idle");
    }
  });

  disconnectButton.addEventListener("click", () => {
    socket.disconnect();
    resetPolls();
    socket.auth = {};
    tokenInput.value = "";
    loginForm.hidden = false;
    dashboard.hidden = true;
    setLoginPending(false);
    showStatus("Vous êtes déconnecté.", "idle");
    tokenInput.focus();
  });
}
