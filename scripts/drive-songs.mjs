// Adds new chord sheets from the Google Drive song folder to the Songs tab. Runs on GitHub Actions.
// Needs DRIVE_API_KEY (Google Cloud API key with the Drive API on) and Firebase credentials.
// The folder must be shared as "Anyone with the link can view". Existing songs only get a link if they have none.
import admin from "firebase-admin";

const KEY = process.env.DRIVE_API_KEY, FOLDERS = (process.env.DRIVE_FOLDER_ID || "1X0A5C5L_xbIPYsbNwRK3GGl_O3uezhTM,1zknGLG30iSQIqNo5SWvcAcaYxrXmSCHF").split(/[\s,]+/).filter(Boolean); // 2nd = shared copies of sheets owned by a private work account
if (!KEY) { console.log("Drive song sync is not set up yet (missing DRIVE_API_KEY). Nothing to do."); process.exit(0); }

const sKey = t => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const sKey2 = t => sKey(String(t || "").replace(/\(.*?\)/g, ""));
const sId = t => sKey(t).replace(/ /g, "-") || "song";
const SKIP = /NIGHT 1|SIBKL 30th|Extra Songs|WorshipSheet/i;
const XMAS = /Feliz Navidad|Hark the Herald|O Holy Night|Joy To The World/i;   // filed under the Christmas category

const files = [];
for (const FOLDER of FOLDERS) {
  let tok = "";
  do {
    const u = new URL("https://www.googleapis.com/drive/v3/files");
    u.search = new URLSearchParams({ q: `'${FOLDER}' in parents and trashed=false and mimeType!='application/vnd.google-apps.folder'`, fields: "nextPageToken,files(id,name,mimeType,webViewLink,modifiedTime)", pageSize: "1000", key: KEY, ...(tok ? { pageToken: tok } : {}) });
    const r = await fetch(u), j = await r.json();
    if (!r.ok) { console.log("Couldn't read the Drive folder " + FOLDER + ": " + (j.error?.message || r.status) + ". Check the API key and that the folder is shared as 'Anyone with the link'."); process.exit(1); }
    files.push(...(j.files || [])); tok = j.nextPageToken || "";
  } while (tok);
}
// Chord sheets that sit in the folder but that Google doesn't list to the key. Add a file id here to include one.
const EXTRA_IDS = (process.env.DRIVE_EXTRA_IDS || "").split(/[\s,]+/).filter(Boolean);
for (const id of EXTRA_IDS) {
  if (files.some(f => f.id === id)) continue;
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?fields=id,name,mimeType,webViewLink,modifiedTime&key=${KEY}`), j = await r.json();
  if (r.ok) { files.push(j); console.log("Extra file added: " + j.name); } else console.log("Couldn't read extra file " + id + ": " + (j.error?.message || r.status));
}
const best = new Map(), skipped = [];
for (const f of files) {
  const t = f.name.replace(/\.(docx|pdf)$/i, "").replace(/^Copy of\s+/i, "").trim();
  if (SKIP.test(t)) { skipped.push(f.name); continue; }
  const m = t.match(/^(.*?)\s+[-–]\s+(.*)$/);
  let title = (m ? m[1] : t).trim(); const art = (m ? m[2] : "").replace(/\.$/, "").trim();
  if (title === title.toUpperCase()) title = title.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  const k = sKey2(title); if (!k) continue;
  const score = (f.mimeType === "application/vnd.google-apps.document" ? "1" : "0") + (f.modifiedTime || "");
  const cur = best.get(k); if (!cur || score > cur.score) best.set(k, { title, art, url: f.webViewLink, score });
}

admin.initializeApp(); const db = admin.firestore();
const songs = (await db.collection("songs").get()).docs.map(d => ({ id: d.id, ...d.data() }));
const byK = new Map(), byK2 = new Map();
for (const s of songs) { byK.set(sKey(s.t), s); if (!byK2.has(sKey2(s.t))) byK2.set(sKey2(s.t), s); }
let added = 0, linked = 0, had = 0, xm = 0;
console.log(`Songs already on the website: ${songs.length}. Different songs found in Drive: ${best.size}.`);
if (skipped.length) console.log("Skipped (not single songs): " + skipped.join(" | "));
for (const [k, x] of best) {
  const ex = byK.get(sKey(x.title)) || byK2.get(k) || songs.find(z => z.id === sId(x.title)); // a renamed song keeps its original id, so it still matches
  if (ex) { had++; if (XMAS.test(x.title) && !(ex.cat || []).includes("Christmas")) { await db.doc("songs/" + ex.id).set({ cat: admin.firestore.FieldValue.arrayUnion("Christmas") }, { merge: true }); xm++; } if (!ex.link) { await db.doc("songs/" + ex.id).set({ link: x.url, cs: true }, { merge: true }); linked++; } }
  else { console.log("Adding: " + x.title); await db.doc("songs/" + sId(x.title)).set({ t: x.title, a: /bethel/i.test(x.art) ? "Bethel Music" : x.art, sp: "fast", fav: false, cs: true, link: x.url, added: Date.now(), ...(XMAS.test(x.title) ? { cat: ["Christmas"] } : {}) }, { merge: true }); added++; }
}
const move = files.filter(f => /move/i.test(f.name)).map(f => f.name);
console.log("Files with 'move' in the name: " + (move.join(" | ") || "none"));
console.log(`${had} already on the website. ${xm} existing Christmas songs filed under Christmas.`);
// House rule: every Bethel song is labelled "Bethel Music".
let relabelled = 0;
for (const s of (await db.collection("songs").get()).docs) {
  const a = s.data().a || "";
  if (/bethel/i.test(a) && a !== "Bethel Music") { await s.ref.set({ a: "Bethel Music" }, { merge: true }); relabelled++; }
}
console.log(`${relabelled} songs relabelled as Bethel Music.`);
console.log(`Drive folder: ${files.length} files. ${added} new songs added, ${linked} existing songs given a chord-sheet link.`);
