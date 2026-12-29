// One-off: adds a plain test member (no roles, no special access) and links an email to it,
// so the owner can sign in as an ordinary team member and see exactly what members see.
import admin from "firebase-admin";
admin.initializeApp();
const db = admin.firestore();
const NAME = (process.env.NAME || "").trim(), EMAIL = (process.env.EMAIL || "").trim().toLowerCase();
if (!NAME || !/^\S+@\S+\.\S+$/.test(EMAIL)) { console.error("Need NAME and a valid EMAIL"); process.exit(1); }
const ex = await db.doc("allowed/" + EMAIL).get();
if (ex.exists) { console.error(`STOPPED, nothing changed: ${EMAIL} is already in the allowed list (${JSON.stringify(ex.data())})`); process.exit(1); }
const id = "m" + Date.now().toString(36);
await db.doc("members/" + id).set({ name: NAME });
await db.doc("people/" + id).set({ level: 2, roles: [], weak: [], core: false });
await db.doc("allowed/" + EMAIL).set({ memberId: id, name: NAME });   // no role / songs / bread / mgr: ordinary member
console.log(`Added "${NAME}" (${id}) and linked ${EMAIL} as an ordinary member with no roles.`);
