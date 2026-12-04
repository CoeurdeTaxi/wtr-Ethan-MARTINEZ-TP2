// Types fournis dans le cahier des charges.
export type Participant = {
  pseudo: string;
  room: string | null;
};

export type Poll = {
  id: number;
  room: string;
  question: string;
  choices: string[];
  open: boolean;
};

export type Vote = {
  pollId: Poll["id"];
  pseudo: Participant["pseudo"];
  choice: string;
};

// Convention : trim des pseudos, comparaison sensible a la casse.
// La validation d'une chaine vide sera effectuee a la connexion (T03).
export function normalizePseudo(pseudo: string): string {
  return pseudo.trim();
}
