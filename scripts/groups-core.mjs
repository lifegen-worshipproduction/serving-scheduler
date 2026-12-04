// Swaps the people in each Telegram group so it always holds the team for the next service of that type.
// Pure logic + an injectable store/api so it can be tested without Firebase or Telegram.
import { ROLES, noRos, addDays, lab, esc, iso, teamLines } from "./compose.mjs";

export const TYPES = ["sunday", "prayer", "ctm", "big"];
export const TYPE_LABEL = { sunday: "Sunday service", prayer: "Prayer", ctm: "CTM", big: "Big events" };
export const typeOf = e => e.big ? "big" : /prayer/i.test(e.n || "") ? "prayer" : /^\s*ctm\b/i.test(e.n || "") ? "ctm" : "sunday";
export const nextEvent = (cfg, type, today) => (cfg.events || []).filter(e => !noRos(e) && typeOf(e) === type && e.d >= today).sort((a, b) => a.d < b.d ? -1 : 1)[0] || null;
export const teamIds = (roster, d) => [...new Set(ROLES.flatMap(r => (roster[d] || {})[r] || []))].filter(Boolean);
const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));

// What should change in this group right now? null = nothing to do.
export function plan({ cfg, roster, today, group }) {
  const e = nextEvent(cfg, group.type, today); if (!e) return null;
  const team = teamIds(roster, e.d); if (!team.length) return null;
  const st = group.state || {}, prev = st.team || null;
  if (st.cycle === e.d && prev && same(prev, team)) return null;
  return { e, team, kick: prev ? prev.filter(id => !team.includes(id)) : [], invite: team.filter(id => !(prev || []).includes(id)), first: !prev };
}

export async function runGroups({ store, api, env, nowKL, siteUrl = "" }) {
  const admins = env.ADMIN_CHAT, live = env.LIVE === "yes" && env.MODE !== "dry";
  const state = await store.get("meta/telegramGroups");
  const users = state.users || {}, gstate = state.groups || {}, reported = state.reported || {};
  let offset = state.offset || 0;
  const say = (chat, text) => api("sendMessage", { chat_id: chat, text: text.slice(0, 4000), parse_mode: "HTML", disable_web_page_preview: true });

  // 1) people connecting themselves: they open t.me/<bot>?start=<token>
  const up = await api("getUpdates", { offset, timeout: 0, allowed_updates: ["message"] });
  const byId = Object.fromEntries((await store.members()).map(m => [m.id, m.name]));
  for (const u of (up.result || [])) {
    offset = u.update_id + 1;
    const m = u.message; if (!m || !m.chat || m.chat.type !== "private" || !m.from) continue;
    const arg = ((m.text || "").match(/^\/start(?:@\S+)?\s+(\S+)/) || [])[1];
    if (!arg) { await say(m.chat.id, "Hi! To get your serving team chat links here, open the serving app and tap <b>Connect Telegram</b>."); continue; }
    const id = await store.findLink(arg);
    if (!id) { await say(m.chat.id, "That link isn't valid any more. Open the serving app and tap <b>Connect Telegram</b> again."); continue; }
    users[id] = m.from.id; await store.markLinked(id);
    await say(m.chat.id, `✅ Connected${byId[id] ? ", " + esc(byId[id]) : ""}! When you're rostered, I'll send you the link to that service's team chat here.`);
  }

  // 2) swap the groups
  const cfg = await store.get("config/main"), roster = (await store.get("published/roster")).assign || {};
  const today = iso(nowKL), hour = nowKL.getUTCHours(), report = [];
  const groups = TYPES.map(t => ({ type: t, chat: env.GROUPS[t], state: gstate[t] })).filter(g => g.chat);
  if (hour >= 9 && hour <= 20) for (const g of groups) {
    const p = plan({ cfg, roster, today, group: g }); if (!p) continue;
    const name = id => byId[id] || id, label = `${TYPE_LABEL[g.type]} · ${lab(p.e.d)} (${p.e.n})`;
    const sig = p.e.d + ":" + [...p.team].sort().join(",");
    if (!live) {
      if (reported[g.type] === sig) continue;
      report.push(`🧪 <b>Preview — ${esc(label)}</b>\nWould remove: ${p.kick.map(name).map(esc).join(", ") || "nobody"}\nWould invite: ${p.invite.map(name).map(esc).join(", ") || "nobody"}\nNot connected to Telegram: ${p.team.filter(id => !users[id]).map(name).map(esc).join(", ") || "nobody"}`);
      reported[g.type] = sig; continue;
    }
    const adminIds = ((await api("getChatAdministrators", { chat_id: g.chat })).result || []).map(a => a.user.id);
    const removed = [], invited = [], failed = [];
    for (const id of p.kick) {
      const tg = users[id]; if (!tg) { failed.push(name(id) + " (not connected)"); continue; }
      if (adminIds.includes(tg)) continue;
      const r = await api("banChatMember", { chat_id: g.chat, user_id: tg });
      if (r.ok) { await api("unbanChatMember", { chat_id: g.chat, user_id: tg, only_if_banned: true }); removed.push(name(id)); } else failed.push(name(id) + " (could not remove)");
    }
    for (const id of p.invite) {
      const tg = users[id]; if (!tg) { failed.push(name(id) + " (not connected)"); continue; }
      const l = await api("createChatInviteLink", { chat_id: g.chat, member_limit: 1, expire_date: Math.floor(Date.parse(addDays(p.e.d, 2) + "T00:00:00Z") / 1000), name: `${g.type} ${p.e.d}`.slice(0, 32) });
      if (!l.ok) { failed.push(name(id) + " (no invite link — is the bot an admin?)"); continue; }
      const d = await say(tg, `Hi ${esc(name(id).split(" ")[0])}! You're serving on <b>${esc(lab(p.e.d))}</b> (${esc(p.e.n)}). Join the team chat: ${l.result.invite_link}`);
      (d.ok ? invited : failed).push(d.ok ? name(id) : name(id) + " (blocked the bot)");
    }
    const msg = await say(g.chat, `🎶 <b>${esc(p.e.n)} · ${esc(lab(p.e.d))}</b>\n${teamLines(roster, p.e.d, byId).join("\n")}`);
    if (msg.ok) await api("pinChatMessage", { chat_id: g.chat, message_id: msg.result.message_id, disable_notification: true });
    gstate[g.type] = { cycle: p.e.d, team: p.team, at: Date.now() };
    report.push(`🔄 <b>${esc(label)}</b>\nRemoved: ${removed.map(esc).join(", ") || "nobody"}\nInvited: ${invited.map(esc).join(", ") || "nobody"}${failed.length ? `\n⚠️ Please handle manually: ${failed.map(esc).join(", ")}` : ""}`);
  }
  if (report.length && admins) await say(admins, report.join("\n\n"));
  await store.set("meta/telegramGroups", { offset, users, groups: gstate, reported });
  return { report, live };
}
