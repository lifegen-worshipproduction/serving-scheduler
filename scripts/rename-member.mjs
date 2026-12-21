// One-off: renames a team member (members/{id}.name) without touching their id, email, roster or unavailable dates.
import admin from "firebase-admin";
admin.initializeApp();
const db = admin.firestore();
const OLD = process.env.OLD_NAME || "", NEW = (process.env.NEW_NAME || "").trim();
const nm = x => String(x || "").toLowerCase().replace(/\s+/g, " ").trim();
if (!OLD || !NEW) { console.error("Need OLD_NAME and NEW_NAME"); process.exit(1); }
const hit = (await db.collection("members").get()).docs.filter(d => nm(d.data().name) === nm(OLD));
if (hit.length !== 1) { console.error(`STOPPED, nothing changed: "${OLD}" matches ${hit.length} members` + (hit.length ? ": " + hit.map(d => d.data().name).join(", ") : "")); process.exit(1); }
const id = hit[0].id;
await db.doc("members/" + id).update({ name: NEW });
const al = (await db.collection("allowed").where("memberId", "==", id).get()).docs;
for (const a of al) if (a.data().name !== undefined) await a.ref.update({ name: NEW });
console.log(`Renamed "${hit[0].data().name}" to "${NEW}" (id kept).`);
