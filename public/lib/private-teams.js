// Private teams (Tools → Schedule): a team that isn't on an AD2L roster yet, made by a signed-in
// player who picks who's on it. It asks for scrims and keeps a player schedule like a roster team.
// Only its players can read it (enforced by the rules); a scrim it asks for or answers shows its
// name and division to everyone.
//
// Saved as scrim_teams/<id>: { v, name, div, owner, members: [account], names: { account: name } }.
// The id is a number far above any PlayOn team id, so it goes wherever a team id does (requests,
// answers) and says which kind of team it is. `div` is fixed once made: answers are saved under it.
// On the page it's { div, id, name, private: true, owner, players: [{ account_id, name }] }.

const FIRST_ID = 1e12;
export const TEAM_NAME_MAX = 40; // a fixture's team name limit (rules)
export const MAX_PLAYERS = 10;
export const MAX_OWNED = 5;

export const isPrivateTeam = (id) => Number(id) >= FIRST_ID;
export const newTeamId = (rand = Math.random()) => FIRST_ID + Math.floor(rand * 8e15);

export function teamFromDoc(id, d) {
  return { div: d.div, id: Number(id), name: d.name, private: true, owner: d.owner,
    players: d.members.map((a) => ({ account_id: a, name: d.names?.[a] ?? String(a) })) };
}

// What's written for a team's name, division and players.
export const teamDoc = ({ name, div, owner, players }) => ({
  v: 1, name: name.trim(), div, owner,
  members: players.map((p) => Number(p.account_id)),
  names: Object.fromEntries(players.map((p) => [String(p.account_id), p.name.trim().slice(0, 40)])),
});

// Why a team can't be saved, or null.
export function teamProblem({ name, div, owner, players }, divs) {
  const n = String(name ?? "").trim();
  if (n.length < 2) return "Give the team a name.";
  if (n.length > TEAM_NAME_MAX) return `Keep the name under ${TEAM_NAME_MAX + 1} characters.`;
  if (!divs.includes(div)) return "Pick a division.";
  if (players.length > MAX_PLAYERS) return `A team can have ${MAX_PLAYERS} players.`;
  if (players.some((p) => !(Number(p.account_id) > 0) || !p.name?.trim())) return "Every player needs a name and a Steam account.";
  if (new Set(players.map((p) => Number(p.account_id))).size !== players.length) return "A player is on the team twice.";
  if (!players.some((p) => Number(p.account_id) === Number(owner))) return "You have to be on your own team.";
  return null;
}
