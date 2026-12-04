/* global io */
const statusElement = document.querySelector("#connection-status");

function showStatus(message, state) {
  statusElement.textContent = message;
  statusElement.dataset.state = state;
}

if (typeof io !== "function") {
  showStatus("Le serveur est indisponible. Rechargez la page pour réessayer.", "error");
} else {
  const socket = io({ transports: ["websocket"] });

  socket.on("connect", () => {
    showStatus("Connexion au serveur établie.", "connected");
  });

  socket.on("disconnect", () => {
    showStatus("Connexion interrompue. Reconnexion en cours…", "error");
  });

  socket.on("connect_error", () => {
    showStatus("Connexion impossible. Nouvelle tentative en cours…", "error");
  });
}
