// Sends Telegram reminders. Runs on GitHub Actions. Needs TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID and Firebase credentials.
import admin from "firebase-admin";
import { datesReminder, rosterPublished, weekly, rehearsalTomorrow, iso } from "./compose.mjs";

const { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: CHAT, SITE_URL, MODE = "auto" } = process.env;
if (!TOKEN || !CHAT) { console.log("Telegram reminders are not set up yet (missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID). Nothing to do."); process.exit(0); }
const siteUrl = SITE_URL || `https://${(process.env.GITHUB_REPOSITORY || "/").split("/")[0].toLowerCase()}.github.io/${(process.env.GITHUB_REPOSITORY || "/").split("/")[1]}/`;

async function send(text) {
  const r = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: CHAT, text: text.slice(0, 4000), parse_mode: "HTML", disable_web_page_preview: true }) });
  const j = await r.json(); if (!j.ok) throw new Error("Telegram: " + JSON.stringify(j)); return j;
}

if (MODE === "test") { await send("✅ <b>Serving reminders are connected.</b>\nThis group will get date reminders, roster announcements and weekly teams."); console.log("test sent"); process.exit(0); }

admin.initializeApp();
const db = admin.firestore();
const now = new Date(Date.now() + 8 * 3600e3);           // Malaysia time (UTC+8)
const today = iso(now), dow = now.getUTCDay(), hour = now.getUTCHours();
const get = async p => { const s = await db.doc(p).get(); return s.exists ? s.data() : {}; };
const cfg = await get("config/main"), published = await get("published/roster"), state = await get("meta/telegram");
const members = (await db.collection("members").get()).docs.map(d => ({ id: d.id, ...d.data() }));
const blocks = Object.fromEntries((await db.collection("blocks").get()).docs.map(d => [d.id, d.data()]));
const roster = published.assign || {}, sent = state.sent || {};
const queue = [];
const pub = rosterPublished({ published, state, siteUrl }); if (pub) queue.push(pub);
if (hour >= 9 && hour <= 20) {                              // scheduled posts only in the daytime
  for (const m of [datesReminder({ cfg, members, blocks, today, siteUrl }), weekly({ cfg, members, roster, today, dow, siteUrl }), ...rehearsalTomorrow({ cfg, members, roster, today })]) if (m) queue.push(m);
}
let lastPublishedAt = state.lastPublishedAt || 0, n = 0;
for (const m of queue) {
  if (sent[m.key]) continue;
  await send(m.text); sent[m.key] = Date.now(); n++;
  if (m.lastPublishedAt) lastPublishedAt = m.lastPublishedAt;
}
if (n) await db.doc("meta/telegram").set({ sent, lastPublishedAt }, { merge: true });
console.log(`sent ${n} message(s)`);
