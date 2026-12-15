// One-off: clears the Team Bread schedule and limits "Bread" access to the named people.
import admin from "firebase-admin";
admin.initializeApp();
const db = admin.firestore();
const TEAM = ["Cynthia", "Darynn", "Wei Han", "Samson", "Reuel"];
const nm = x => String(x || "").toLowerCase().replace(/\s+/g, " ").trim();
const members = (await db.collection("members").get()).docs.map(d => ({ id: d.id, name: d.data().name || "" }));
const allowed = (await db.collection("allowed").get()).docs.map(d => ({ email: d.id, ...d.data() }));
const byMember = {}; allowed.forEach(a => { if (a.memberId) byMember[a.memberId] = a.email; });
const pick = [], bad = [];
for (const t of TEAM) {
  const k = nm(t), hit = members.filter(m => nm(m.name) === k || nm(m.name).startsWith(k + " "));
  if (hit.length !== 1) bad.push(`${t}: ${hit.length ? "matches " + hit.map(m => m.name).join(", ") : "not found"}`);
  else if (!byMember[hit[0].id]) bad.push(`${hit[0].name}: no email in Setup`);
  else pick.push({ ...hit[0], email: byMember[hit[0].id] });
}
if (bad.length) { console.error("STOPPED, nothing changed:\n" + bad.join("\n")); process.exit(1); }
const ids = new Set(pick.map(p => p.id));
const drop = allowed.filter(a => a.bread === true && !ids.has(a.memberId));
const old = await db.doc("bread/main").get();
console.log(`Clearing ${((old.exists && old.data().rows) || []).length} Team Bread dates.`);
await db.doc("bread/main").set({ rows: [] });
for (const p of pick) { await db.doc("allowed/" + p.email).set({ bread: true }, { merge: true }); console.log("Bread ON:  " + p.name); }
for (const a of drop) { await db.doc("allowed/" + a.email).update({ bread: admin.firestore.FieldValue.delete() }); console.log("Bread OFF: " + (a.name || a.email)); }
console.log("Done.");
