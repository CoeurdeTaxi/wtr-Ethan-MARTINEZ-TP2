import type { AppState, RoomState } from "./index.js";
import type { Poll } from "../types/domain.js";
import type { PollSnapshot, RoomPollSnapshot } from "../types/socket-events.js";

export function getPollSnapshot(state: AppState, poll: Poll): PollSnapshot {
  const counts = new Map(poll.choices.map((choice) => [choice, 0]));
  for (const vote of state.votes.get(poll.id)?.values() ?? []) {
    if (counts.has(vote.choice)) counts.set(vote.choice, counts.get(vote.choice)! + 1);
  }
  const choices = poll.choices.map((choice) => ({ choice, count: counts.get(choice) ?? 0 }));
  return {
    poll: { ...poll, choices: [...poll.choices] },
    results: {
      pollId: poll.id,
      room: poll.room,
      choices,
      totalVotes: choices.reduce((total, result) => total + result.count, 0),
    },
  };
}

export function getRoomPollSnapshot(state: AppState, room: RoomState): RoomPollSnapshot {
  const poll = room.pollId === null ? undefined : state.polls.get(room.pollId);
  return {
    room: { id: room.id, name: room.name },
    poll: poll ? getPollSnapshot(state, poll) : null,
  };
}
