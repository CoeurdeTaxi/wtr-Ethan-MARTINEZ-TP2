/* global io, renderPoll */
const statusElement = document.querySelector("#connection-status");
const loginForm = document.querySelector("#login-form");
const pseudoInput = document.querySelector("#pseudo");
const loginButton = document.querySelector("#login-button");
const disconnectButton = document.querySelector("#disconnect-button");
const roomSection = document.querySelector("#room-section");
const roomForm = document.querySelector("#room-form");
const roomSelect = document.querySelector("#room-select");
const joinRoomButton = document.querySelector("#join-room-button");
const roomStatus = document.querySelector("#room-status");
const presenceSection = document.querySelector("#presence-section");
const participantsList = document.querySelector("#participants-list");
const pollSection = document.querySelector("#poll-section");
const participantPoll = document.querySelector("#participant-poll");

function showStatus(message, state) {
  statusElement.textContent = message;
  statusElement.dataset.state = state;
}

// Connexion reservee a la page participant ; l'animateur a son propre script.
if (loginForm && typeof io !== "function") {
  showStatus("Le serveur est indisponible. Rechargez la page pour réessayer.", "error");
  loginButton.disabled = true;
} else if (loginForm) {
  const socket = io({ transports: ["websocket"], autoConnect: false });
  let currentRoom = null;
  // Ignorer les reponses tardives d'une connexion precedente.
  let connectionVersion = 0;

  function resetRooms() {
    connectionVersion++;
    currentRoom = null;
    roomSection.hidden = true;
    presenceSection.hidden = true;
    roomSelect.replaceChildren();
    participantsList.replaceChildren();
    pollSection.hidden = true;
    participantPoll.replaceChildren();
    roomSelect.disabled = true;
    joinRoomButton.disabled = true;
    roomStatus.textContent = "Vous n'avez pas encore rejoint de salle.";
  }

  function renderParticipants(participants) {
    participantsList.replaceChildren(...participants.map(({ pseudo }) => {
      const item = document.createElement("li");
      item.textContent = pseudo;
      return item;
    }));
  }

  function loadRooms() {
    const version = connectionVersion;
    roomSection.hidden = false;
    socket.timeout(5000).emit("rooms:list", (error, result) => {
      if (version !== connectionVersion || !socket.connected) return;
      if (error || !result?.ok) {
        roomStatus.textContent = result?.error?.message ?? "Impossible de charger les salles. Reconnectez-vous pour réessayer.";
        return;
      }
      roomSelect.replaceChildren(...result.data.map(({ id, name }) => {
        const option = document.createElement("option");
        option.value = id;
        option.textContent = name;
        return option;
      }));
      roomSelect.disabled = false;
      joinRoomButton.disabled = false;
    });
  }

  roomForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!socket.connected || roomSelect.disabled) return;
    const version = connectionVersion;
    roomSelect.disabled = true;
    joinRoomButton.disabled = true;
    socket.timeout(5000).emit("room:join", { room: roomSelect.value }, (error, result) => {
      if (version !== connectionVersion || !socket.connected) return;
      if (error) {
        // Le serveur a pu changer la salle sans que l'ack soit arrive :
        // repartir d'une connexion neuve pour eviter une interface perimee.
        socket.disconnect();
        resetRooms();
        setLoginPending(false);
        showStatus("Le changement de salle n'a pas été confirmé. Reconnectez-vous.", "error");
        return;
      }
      roomSelect.disabled = false;
      joinRoomButton.disabled = false;
      if (!result?.ok) {
        roomStatus.textContent = result?.error?.message ?? "Impossible de rejoindre la salle.";
        return;
      }
      currentRoom = result.data.room.id;
      roomSelect.value = currentRoom;
      roomStatus.textContent = `Salle actuelle : ${result.data.room.name}.`;
      presenceSection.hidden = false;
      renderParticipants(result.data.participants);
      pollSection.hidden = false;
      renderPoll(participantPoll, result.data.poll);
    });
  });

  socket.on("room:presence", ({ room, participants }) => {
    if (room === currentRoom) renderParticipants(participants);
  });

  for (const event of ["poll:opened", "poll:closed"]) {
    socket.on(event, (snapshot) => {
      if (snapshot.poll.room === currentRoom) renderPoll(participantPoll, snapshot);
    });
  }

  function setLoginPending(pending) {
    pseudoInput.disabled = pending;
    loginButton.disabled = pending;
    disconnectButton.hidden = !pending;
  }

  loginForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const pseudo = pseudoInput.value.trim();
    if (!pseudo) {
      showStatus("Le pseudo ne peut pas être vide.", "error");
      pseudoInput.focus();
      return;
    }

    pseudoInput.value = pseudo;
    socket.auth = { role: "participant", pseudo };
    setLoginPending(true);
    showStatus("Connexion en cours…", "pending");
    socket.connect();
  });

  socket.on("connect", () => {
    resetRooms();
    setLoginPending(true);
    showStatus(`Connecté avec le pseudo ${socket.auth.pseudo}.`, "connected");
    loadRooms();
  });

  socket.on("disconnect", (reason) => {
    resetRooms();
    if (socket.active) {
      showStatus("Connexion interrompue. Reconnexion en cours…", "error");
    } else {
      setLoginPending(false);
      showStatus(reason === "io client disconnect" ? "Vous êtes déconnecté." : "La connexion a été fermée par le serveur.", "error");
    }
  });

  socket.on("connect_error", (error) => {
    if (socket.active) {
      showStatus("Serveur indisponible. Nouvelle tentative en cours…", "error");
    } else {
      // Un refus de middleware n'est pas retente automatiquement.
      setLoginPending(false);
      showStatus(error.message, "error");
      pseudoInput.focus();
    }
  });

  disconnectButton.addEventListener("click", () => {
    // Annule aussi une connexion ou reconnexion en cours.
    socket.disconnect();
    resetRooms();
    setLoginPending(false);
    showStatus("Vous êtes déconnecté.", "idle");
    pseudoInput.focus();
  });
}
