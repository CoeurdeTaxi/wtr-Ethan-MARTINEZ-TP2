// Affichage commun aux participants et aux animateurs. Tout texte provenant
// du serveur est insere avec textContent pour rester du texte.
function renderPoll(container, snapshot) {
  container.replaceChildren();
  if (!snapshot) {
    const empty = document.createElement("p");
    empty.textContent = "Aucun sondage dans cette salle.";
    container.append(empty);
    return;
  }
  const question = document.createElement("h3");
  question.textContent = snapshot.poll.question;
  const status = document.createElement("p");
  status.textContent = snapshot.poll.open ? "Sondage ouvert" : "Sondage clos - Résultats finaux";
  const choices = document.createElement("ul");
  choices.className = "poll-results";
  for (const result of snapshot.results.choices) {
    const item = document.createElement("li");
    item.textContent = `${result.choice} : ${result.count}`;
    choices.append(item);
  }
  const total = document.createElement("p");
  total.textContent = `Total des votes : ${snapshot.results.totalVotes}`;
  container.append(question, status, choices, total);
}
