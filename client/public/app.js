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
const voteForm = document.querySelector("#vote-form");
const voteFields = document.querySelector("#vote-fields");
const voteChoice = document.querySelector("#vote-choice");
const voteStatus = document.querySelector("#vote-status");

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
  let currentPoll = null;
  let roomChanging = false;
  let votePending = false;
  // Memoire de cette page uniquement ; la protection definitive est au serveur.
  // Une valeur null signifie qu'un vote precedent a ete signale par le serveur.
  const acceptedVotes = new Map();
  // Ignorer les reponses tardives d'une connexion precedente.
  let connectionVersion = 0;

  function resetRooms() {
    connectionVersion++;
    currentRoom = null;
    currentPoll = null;
    roomChanging = false;
    votePending = false;
    voteForm.hidden = true;
    voteFields.disabled = true;
    voteChoice.replaceChildren();
    voteStatus.textContent = "";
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

  function refreshVoteControls() {
    voteForm.hidden = !currentPoll?.poll.open;
    voteFields.disabled = !socket.connected || roomChanging || votePending
      || !currentPoll?.poll.open || acceptedVotes.has(currentPoll?.poll.id);
  }

  function displayPoll(snapshot) {
    if (snapshot?.poll.id !== currentPoll?.poll.id) {
      votePending = false;
      voteStatus.textContent = "";
      voteChoice.replaceChildren(...(snapshot?.poll.choices ?? []).map((choice) => {
        const option = document.createElement("option");
        option.value = choice;
        option.textContent = choice;
        return option;
      }));
      if (snapshot && acceptedVotes.has(snapshot.poll.id)) {
        const choice = acceptedVotes.get(snapshot.poll.id);
        if (choice !== null) voteChoice.value = choice;
        voteStatus.textContent = choice === null ? "Vous avez déjà voté à ce sondage." : `Vote accepté : ${choice}.`;
      }
    }
    currentPoll = snapshot;
    renderPoll(participantPoll, snapshot);
    refreshVoteControls();
  }

  voteForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!currentPoll || voteFields.disabled) return;
    const version = connectionVersion;
    const pollId = currentPoll.poll.id;
    votePending = true;
    voteStatus.textContent = "Envoi du vote…";
    refreshVoteControls();
    socket.timeout(5000).emit("vote:submit", { pollId, choice: voteChoice.value }, (error, result) => {
      if (version !== connectionVersion || currentPoll?.poll.id !== pollId || !socket.connected) return;
      votePending = false;
      if (error) {
        voteStatus.textContent = "Le vote n'a pas été confirmé. Vous pouvez réessayer ; le serveur empêche les doubles votes.";
      } else if (!result?.ok) {
        if (result?.error?.code === "ALREADY_VOTED") acceptedVotes.set(pollId, null);
        voteStatus.textContent = result?.error?.message ?? "Le vote a été refusé.";
      } else {
        acceptedVotes.set(pollId, result.data.choice);
        voteChoice.value = result.data.choice;
        voteStatus.textContent = `Vote accepté : ${result.data.choice}.`;
      }
      refreshVoteControls();
    });
  });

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
    roomChanging = true;
    refreshVoteControls();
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
      roomChanging = false;
      refreshVoteControls();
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
      displayPoll(result.data.poll);
    });
  });

  socket.on("room:presence", ({ room, participants }) => {
    if (room === currentRoom) renderParticipants(participants);
  });

  for (const event of ["poll:opened", "poll:closed"]) {
    socket.on(event, (snapshot) => {
      if (snapshot.poll.room === currentRoom) displayPoll(snapshot);
    });
  }

  socket.on("poll:results", (results) => {
    if (results.room === currentRoom && currentPoll?.poll.id === results.pollId) {
      currentPoll.results = results;
      renderPoll(participantPoll, currentPoll);
    }
  });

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
    if (socket.auth?.pseudo !== pseudo) acceptedVotes.clear();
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
