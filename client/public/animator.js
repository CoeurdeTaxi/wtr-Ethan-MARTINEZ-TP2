/* global io */
const statusElement = document.querySelector("#connection-status");
const loginForm = document.querySelector("#animator-login-form");
const tokenInput = document.querySelector("#animator-token");
const loginButton = document.querySelector("#animator-login-button");
const disconnectButton = document.querySelector("#animator-disconnect-button");
const dashboard = document.querySelector("#animator-dashboard");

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
    tokenInput.value = "";
    loginForm.hidden = true;
    setLoginPending(true);
    dashboard.hidden = false;
    showStatus("Accès animateur autorisé.", "connected");
  });

  socket.on("connect_error", (error) => {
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
    socket.auth = {};
    tokenInput.value = "";
    loginForm.hidden = false;
    dashboard.hidden = true;
    setLoginPending(false);
    showStatus("Vous êtes déconnecté.", "idle");
    tokenInput.focus();
  });
}
