// Pure message-building logic for the Telegram reminders (no network, easy to test).
export const ROLES = ["Worship Leader","Co-Worship Leader","Singer","Music Director","MD Trainee","Electric Guitar","Acoustic Guitar","Piano","Keys","Violin","Bass","Drums","Drum Tech","FOH Sound","IEM Sound","Broadcast Sound","Lights PIC","Lights Trainer","Projection Service","Projection Sermon","Show D","FOH Trainee","IEM Trainee","Broadcast Trainee"];
export const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const pad = n => String(n).padStart(2, "0");
export const iso = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export const dobj = s => new Date(s + "T00:00:00Z");
export const addDays = (s, n) => iso(new Date(dobj(s).getTime() + n * 864e5));
export const diffDays = (a, b) => Math.round((dobj(a) - dobj(b)) / 864e5);
export const lab = s => dobj(s).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const noRos = e => /CNY ONLINE/i.test(e.n || "");
export const isSub = b => !!(b && ((b.periods || []).length || b.free));
const rehDate = e => { const m = String(e.rdate || "").match(/^(\d+)\/(\d+)\/(\d+)$/); return m ? `20${m[3]}-${pad(m[2])}-${pad(m[1])}` : null; };

export const namesOf = (roster, d, r, byId) => ((roster[d] || {})[r] || []).map(id => byId[id]).filter(Boolean);

export function teamLines(roster, d, byId) {
  return ROLES.map(r => { const n = namesOf(roster, d, r, byId); return n.length ? `${esc(r)}: ${n.map(esc).join(", ")}` : ""; }).filter(Boolean);
}

export function datesReminder({ cfg, members, blocks, today, siteUrl }) {
  if (!cfg.closeD) return null;
  if (cfg.openD && today < cfg.openD) return null;
  const left = diffDays(cfg.closeD, today);
  if (left < 0) return null;
  const opening = cfg.openD && today === cfg.openD;
  if (!opening && ![7, 3, 1, 0].includes(left)) return null;
  const missing = members.filter(m => !isSub(blocks[m.id])).map(m => m.name).sort();
  if (!missing.length && !opening) return null;
  const when = left === 0 ? "today" : left === 1 ? "tomorrow" : `in ${left} days`;
  let t = opening
    ? `📅 <b>Unavailable dates are now open!</b>\nPlease submit yours by <b>${esc(lab(cfg.closeD))}</b>.`
    : `⏰ <b>Unavailable dates close ${when}</b> (${esc(lab(cfg.closeD))}).`;
  if (missing.length && !opening) t += `\n\nStill to submit (${missing.length}):\n${missing.map(esc).join(", ")}`;
  t += `\n\n${esc(siteUrl)}`;
  return { key: `dates:${cfg.closeD}:${opening ? "open" : left}`, text: t };
}

export function rosterPublished({ published, state, siteUrl }) {
  const has = published && published.assign && Object.keys(published.assign).length;
  if (!has || !published.at || published.at === (state.lastPublishedAt || 0)) return null;
  return { key: `published:${published.at}`, text: `✅ <b>The new roster is out!</b>\nOpen the app to see your dates and add them to your calendar.\n\n${esc(siteUrl)}`, lastPublishedAt: published.at };
}

export function weekly({ cfg, members, roster, today, dow, siteUrl }) {
  if (dow !== 3) return null; // Wednesday
  const byId = Object.fromEntries(members.map(m => [m.id, m.name]));
  const evs = (cfg.events || []).filter(e => !noRos(e) && e.d >= today && e.d <= addDays(today, 6)).sort((a, b) => a.d < b.d ? -1 : 1);
  if (!evs.length) return null;
  const blocksOut = evs.map(e => `<b>${esc(lab(e.d))} — ${esc(e.n)}</b>\n${teamLines(roster, e.d, byId).join("\n") || "(not rostered)"}`);
  return { key: `weekly:${today}`, text: `🎶 <b>This week's serving team</b>\n\n${blocksOut.join("\n\n")}\n\n${esc(siteUrl)}` };
}

export function rehearsalTomorrow({ cfg, members, roster, today }) {
  const byId = Object.fromEntries(members.map(m => [m.id, m.name]));
  const tomorrow = addDays(today, 1), out = [];
  for (const e of (cfg.events || []).filter(e => !noRos(e))) {
    if (rehDate(e) !== tomorrow) continue;
    const all = [...new Set(ROLES.flatMap(r => namesOf(roster, e.d, r, byId)))];
    if (!all.length) continue;
    out.push({ key: `reh:${e.d}`, text: `🎤 <b>Rehearsal tomorrow</b> — ${esc(e.n)} (${esc(lab(e.d))})\n${esc(lab(tomorrow))}${e.rt ? " · " + esc(e.rt) : ""}${e.v ? " · " + esc(e.v) : ""}${e.r2 ? `\nViolin / Drums: ${esc(e.r2)}` : ""}\n\n${all.map(esc).join(", ")}` });
  }
  return out;
}
