// Copies each person's last sign-in time from Firebase Authentication into Firestore (seen/{email}),
// so the admin can see who has signed in. Runs on GitHub Actions.
import admin from "firebase-admin";
admin.initializeApp();
const db = admin.firestore();
let token, n = 0, signed = 0;
do {
  const page = await admin.auth().listUsers(1000, token);
  for (const u of page.users) {
    const email = (u.email || "").toLowerCase(); if (!email) continue;
    const t = u.metadata.lastSignInTime ? new Date(u.metadata.lastSignInTime).toISOString() : "";
    await db.doc("seen/" + email).set({ at: t, created: u.metadata.creationTime ? new Date(u.metadata.creationTime).toISOString() : "" }, { merge: true });
    n++; if (t) signed++;
  }
  token = page.pageToken;
} while (token);
console.log(`Sign-ins: ${signed} of ${n} accounts have signed in.`);
