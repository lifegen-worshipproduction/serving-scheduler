// Keeps a tab in the team's Google Sheet in step with the PUBLISHED roster.
// The app writes the finished table to Firestore (published/sheet) every time the roster is published.
import admin from "firebase-admin";
import { GoogleAuth } from "google-auth-library";
import fs from "node:fs";

const SHEET_ID = process.env.SHEET_ID;
const sa = JSON.parse(fs.readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, "utf8"));
console.log("Service account:", sa.client_email);
admin.initializeApp();
const db = admin.firestore();

const snap = await db.doc("published/sheet").get();
if (!snap.exists || !snap.data().tab) { console.log("Nothing published yet."); process.exit(0); }
const { tab, json, at } = snap.data();
const st = await db.doc("config/sheetsync").get();
if (st.exists && st.data().at === at && st.data().tab === tab && !process.env.FORCE) { console.log("Sheet already up to date."); process.exit(0); }

const rows = JSON.parse(json);
const auth = new GoogleAuth({ credentials: sa, scopes: ["https://www.googleapis.com/auth/spreadsheets"] });
const client = await auth.getClient();
const api = async (method, path, body) => {
  const res = await client.request({ url: "https://sheets.googleapis.com/v4/spreadsheets/" + SHEET_ID + path, method, data: body });
  return res.data;
};

try {
  const meta = await api("GET", "?fields=sheets.properties");
  let sheet = meta.sheets.find(s => s.properties.title === tab);
  if (!sheet) {
    const r = await api("POST", ":batchUpdate", { requests: [{ addSheet: { properties: { title: tab } } }] });
    sheet = { properties: r.replies[0].addSheet.properties };
    console.log("Created tab:", tab);
  }
  const sid = sheet.properties.sheetId, q = "'" + tab.replace(/'/g, "''") + "'";
  const W = Math.max(...rows.map(r => r.length), 1);
  await api("POST", "/values/" + encodeURIComponent(q) + ":clear", {});
  await api("PUT", "/values/" + encodeURIComponent(q + "!A1") + "?valueInputOption=RAW", { values: rows.map(r => r.concat(Array(W - r.length).fill(""))) });
  // light formatting: bold titles and the label column, comfortable widths
  const reqs = [
    { updateDimensionProperties: { range: { sheetId: sid, dimension: "COLUMNS", startIndex: 0, endIndex: 1 }, properties: { pixelSize: 190 }, fields: "pixelSize" } },
    { updateDimensionProperties: { range: { sheetId: sid, dimension: "COLUMNS", startIndex: 1, endIndex: W }, properties: { pixelSize: 115 }, fields: "pixelSize" } },
    { repeatCell: { range: { sheetId: sid, startColumnIndex: 0, endColumnIndex: 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: "userEnteredFormat.textFormat.bold" } },
  ];
  rows.forEach((r, i) => {
    if (/^(LIFEGEN WORSHIP|PRODUCTION TEAM)/.test(String(r[0] || "")) || ["DATE", "Day", "Event"].includes(r[0]) || (r[0] === "" && i > 0 && ["DATE", "Day", "Event"].includes((rows[i - 1] || [])[0])))
      reqs.push({ repeatCell: { range: { sheetId: sid, startRowIndex: i, endRowIndex: i + 1 }, cell: { userEnteredFormat: { textFormat: { bold: true } } }, fields: "userEnteredFormat.textFormat.bold" } });
  });
  await api("POST", ":batchUpdate", { requests: reqs });
  await db.doc("config/sheetsync").set({ at, tab, syncedAt: Date.now() });
  console.log(`Wrote ${rows.length} rows to tab "${tab}".`);
} catch (e) {
  const d = e.response && e.response.data;
  console.error("FAILED:", (d && JSON.stringify(d)) || e.message);
  process.exit(1);
}
