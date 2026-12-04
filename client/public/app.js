/* global io */
const statusElement = document.querySelector("#connection-status");
const loginForm = document.querySelector("#login-form");
const pseudoInput = document.querySelector("#pseudo");
const loginButton = document.querySelector("#login-button");
const disconnectButton = document.querySelector("#disconnect-button");

function showStatus(message, state) {
  statusElement.textContent = message;
  statusElement.dataset.state = state;
}

// La page animateur n'ouvre aucune connexion avant son authentification (T05).
if (loginForm && typeof io !== "function") {
  showStatus("Le serveur est indisponible. Rechargez la page pour réessayer.", "error");
  loginButton.disabled = true;
} else if (loginForm) {
  const socket = io({ transports: ["websocket"], autoConnect: false });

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
    setLoginPending(true);
    showStatus(`Connecté avec le pseudo ${socket.auth.pseudo}.`, "connected");
  });

  socket.on("disconnect", (reason) => {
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
    setLoginPending(false);
    showStatus("Vous êtes déconnecté.", "idle");
    pseudoInput.focus();
  });
}
