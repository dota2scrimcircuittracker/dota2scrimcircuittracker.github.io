// Tools (#/<league>/tools): the Drafter, Upload, the scrim and player schedules, the Stream kit, the table builder and Feedback, the things you
// use rather than read. The nav's Tools dropdown lists the same entries (app.js NAV_MENUS.tools).
import { app, pageHead, esc, ALL_DIVS, DIVISIONS, SOURCES } from "../core.js";
import { SEASON } from "../lib/divisions.js";

// Each: { id, name, sub, href }, or { action: "feedback" } instead of a page, or { picks: [[label, href]] }
// when the tool works on one division and this is All: its card has a link per division, and the nav's
// dropdown (its href) opens this page to choose. Every league lists every tool, minis and past seasons too.
export function toolList(src) {
  return [
    // The Drafter works on a past league (its own teams); All has too many teams for one draft.
    { id: "drafter", name: "Drafter", sub: "Draft against a team with the draft model's picks and bans.", ...(src.all ? { href: `${src.root}/tools`, picks: ALL_DIVS.map((k) => [DIVISIONS[k].short, `${SOURCES[k].root}/drafter`]) } : { href: `${src.root}/drafter` }) },
    // Every league takes uploads; All's page asks which one (pages/upload.js).
    { id: "upload", name: "Upload", sub: "Add an unticketed game from its screenshots.", href: `${src.root}/upload` },
    // One page, two tabs (pages/schedule.js); it acts for your S48 or private team whatever league you're in.
    { id: "scrims", name: "Scrim scheduler", sub: "Ask other teams for a scrim, or answer one. Works for new teams too.", href: `${src.root}/schedule?tab=scrims` },
    { id: "players", name: "Player schedule", sub: "Set when you can play, and see when your team is free. Pick the players yourself if you're not on a roster yet.", href: `${src.root}/schedule?tab=players` },
    { id: "teambuilder", name: "Team builder", sub: "Put players together, see the lowest league they qualify for, and save them as a team for scrims.", href: `${src.root}/team-builder` },
    { id: "freeagents", name: "Free agents", sub: "Players looking for a team and stacks looking for players, with last season's numbers.", href: `${src.root}/free-agents` },
    // A past league also has its own review (pages/wrapped.js).
    src.past && { id: "wrapped", name: `${src.division} Wrapped`, sub: `${src.mini ? "The mini" : "The division"} in review: its awards, drafts and season averages.`, href: `${src.root}/wrapped/review` },
    { id: "wrapped", name: `${SEASON.name} Wrapped`, sub: `The season in review: every division's awards and any player's own Wrapped.${SEASON.finished ? "" : " Opens when the season ends."}`, href: "#/wrapped" },
    { id: "stream", name: "Stream kit", sub: "Any teams' or players' cards for OBS: animated, transparent, ready to import.", href: `${src.root}/stream-kit` },
    { id: "table", name: "Table builder", sub: "Any stat, any filter, as one sortable table, or as a Wrapped card.", href: `${src.root}/search?table=team` },
    { id: "feedback", name: "Feedback", sub: "Mark up any page and say what you'd change.", action: "feedback" },
  ].filter(Boolean);
}

// Feedback is a mode, not a page: the footer's Feedback button (lib/feedback.js) turns it on.
export const startFeedbackMode = () => document.getElementById("fb-open")?.click();

const ICONS = {
  drafter: '<path d="M5 4h6v7H5zM13 4h6v7h-6zM5 13h6v7H5zM13 13h6v7h-6z"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4"/>',
  scrims: '<rect x="3.5" y="5" width="17" height="15" rx="1"/><path d="M3.5 10h17M8 3v4M16 3v4M9 13l6 4M15 13l-6 4"/>',
  players: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  freeagents: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.3 2.8-5 5.5-5s4.9 1.7 5.5 5"/><path d="M17 8v6M14 11h6"/>',
  teambuilder: '<path d="M12 3l7.5 3v5.5c0 4.5-3 7.8-7.5 9.5-4.5-1.7-7.5-5-7.5-9.5V6z"/><path d="M12 8.5v6M9 11.5h6"/>',
  table: '<rect x="3.5" y="4.5" width="17" height="15" rx="1"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10"/>',
  stream: '<rect x="3.5" y="5" width="17" height="11" rx="1.5"/><path d="M8 20h8M12 16v4M10 8.5l4 2.5-4 2.5z"/>',
  feedback: '<path d="M4 5h16v11H9l-5 4z"/><path d="M9 10.5h6M12 7.5v6"/>',
  wrapped: '<path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z"/>',
};
const icon = (id) => `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[id]}</svg>`;

export function renderTools(src) {
  const card = (t) => {
    const body = `<span class="tool-icon">${icon(t.id)}</span><span class="tool-name">${esc(t.name)}</span><span class="tool-sub">${esc(t.sub)}</span>`;
    if (t.picks) return `<div class="tool-card tool-pick">${body}<span class="tool-divs" role="group" aria-label="${esc(t.name)}: pick a division">${t.picks.map(([label, href]) => `<a href="${href}">${esc(label)}</a>`).join("")}</span></div>`;
    return t.action ? `<button type="button" class="tool-card" data-action="${t.action}">${body}</button>` : `<a class="tool-card" href="${t.href}">${body}</a>`;
  };
  const tools = toolList(src);
  const groups = [
    ["Your team", ["players", "scrims", "teambuilder", "freeagents"]],
    ["Match day", ["drafter", "upload"]],
    ["Stats and sharing", ["table", "stream", "wrapped"]],
    ["Help improve AD2L", ["feedback"]],
  ];
  app.innerHTML = pageHead(src.kicker, "Tools") + groups.map(([label, ids]) =>
    `<section><h2>${label}</h2><div class="tool-grid reveal" style="--i:2">${ids.flatMap(id => tools.filter(t => t.id === id)).map(card).join("")}</div></section>`
  ).join("");
  app.querySelector('[data-action="feedback"]')?.addEventListener("click", startFeedbackMode);
}
