// Runs on GitHub Actions: lets members connect Telegram and swaps the team groups. See groups-core.mjs.
import admin from "firebase-admin";
import { runGroups } from "./groups-core.mjs";
const E = process.env;
if (!E.TELEGRAM_BOT_TOKEN) { console.log("Telegram groups are not set up yet (no TELEGRAM_BOT_TOKEN). Nothing to do."); process.exit(0); }
const api = async (method, body) => { const r = await fetch(`https://api.telegram.org/bot${E.TELEGRAM_BOT_TOKEN}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); const j = await r.json(); if (!j.ok) console.warn(method, j.description); return j; };
admin.initializeApp(); const db = admin.firestore();
const store = {
  get: async p => { const s = await db.doc(p).get(); return s.exists ? s.data() : {}; },
  set: (p, d) => db.doc(p).set(d, { merge: true }),
  members: async () => (await db.collection("members").get()).docs.map(d => ({ id: d.id, ...d.data() })),
  findLink: async t => { const s = await db.collection("links").where("token", "==", t).limit(1).get(); return s.empty ? null : s.docs[0].id; },
  markLinked: id => db.doc("links/" + id).set({ tg: true, at: Date.now() }, { merge: true }),
};
const out = await runGroups({
  store, api, nowKL: new Date(Date.now() + 8 * 3600e3),
  env: { ADMIN_CHAT: E.TELEGRAM_CHAT_ID, LIVE: E.GROUPS_LIVE, MODE: E.MODE, GROUPS: { sunday: E.TELEGRAM_GROUP_SUNDAY, prayer: E.TELEGRAM_GROUP_PRAYER, ctm: E.TELEGRAM_GROUP_CTM, big: E.TELEGRAM_GROUP_BIG } },
});
console.log(out.live ? "LIVE" : "preview only", out.report.length, "report(s)");
