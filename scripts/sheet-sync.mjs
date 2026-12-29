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


// ---- Look of the tab: copied from the team's previous schedule tabs (NOV - DEC 26) ----
const FONT = "Century Gothic", GREEN = { red: 0.851, green: 0.918, blue: 0.827 }, PINK = { red: 0.957, green: 0.8, blue: 0.8 };
const YELLOW = { red: 1, green: 0.949, blue: 0.8 };   // prayer nights
const BLUE = { red: 0.812, green: 0.886, blue: 0.953 };   // Creative Team Meet (CTM)
const BLACK = { red: 0, green: 0, blue: 0 }, WHITE = { red: 1, green: 1, blue: 1 };
const BLACK_ROWS = /^(Worship Leader|Music Director|MD Trainee)/;
const blank = r => !r || r.every(c => c === "" || c == null);

// Same shape as the old tabs: title, two spacer rows, then the table (the app's own export has one spacer row).
export function layout(rows0) {
  const rows = [rows0[0], [], [], ...rows0.slice(2)];
  const W = Math.max(...rows.map(r => r.length), 2);
  const values = rows.map(r => r.concat(Array(W - r.length).fill("")));
  const sections = [];   // one per team: worship, production
  rows.forEach((r, i) => {
    if (r[0] !== "DATE") return;
    const day = rows[i + 2] || [];
    let roleStart = i + 4, rehearsal = false;
    if (/^REHEARSAL/.test(String((rows[i + 4] || [])[0] || ""))) { rehearsal = true; roleStart = i + 8; }
    let end = roleStart; while (end < rows.length && !blank(rows[end])) end++;
    sections.push({ date: i, day: i + 2, event: i + 3, rehearsal, roleStart, end, sun: Array.from({ length: W }, (_, c) => c > 0 && String(day[c] || "").toUpperCase() === "SUN"), dayRow: day });
  });
  return { rows, values, W, sections };
}

export function styleRequests(sid, g) {
  const { rows, W, sections } = g, N = rows.length, R = [];
  const rg = (r0, r1, c0, c1) => ({ sheetId: sid, startRowIndex: r0, endRowIndex: r1, startColumnIndex: c0, endColumnIndex: c1 });
  const paint = (range, userEnteredFormat, fields) => R.push({ repeatCell: { range, cell: { userEnteredFormat }, fields } });
  const solid = { style: "SOLID", color: BLACK }, med = { style: "SOLID_MEDIUM", color: BLACK };
  // start clean (the tab is rewritten each time)
  R.push({ unmergeCells: { range: { sheetId: sid } } });
  paint({ sheetId: sid }, {}, "userEnteredFormat");
  R.push({ updateSheetProperties: { properties: { sheetId: sid, gridProperties: { frozenRowCount: 11, frozenColumnCount: 1, hideGridlines: true, columnCount: Math.max(W + 1, 19), rowCount: Math.max(N + 30, 100) } }, fields: "gridProperties.frozenRowCount,gridProperties.frozenColumnCount,gridProperties.hideGridlines,gridProperties.columnCount,gridProperties.rowCount" } });
  R.push({ updateDimensionProperties: { range: { sheetId: sid, dimension: "COLUMNS", startIndex: 0, endIndex: 1 }, properties: { pixelSize: 412 }, fields: "pixelSize" } });
  R.push({ updateDimensionProperties: { range: { sheetId: sid, dimension: "COLUMNS", startIndex: 1, endIndex: Math.max(W + 1, 19) }, properties: { pixelSize: 202 }, fields: "pixelSize" } });
  // base look: Century Gothic 18, centred, wrapped, white
  paint(rg(0, N, 0, W), { backgroundColor: WHITE, verticalAlignment: "MIDDLE", horizontalAlignment: "CENTER", wrapStrategy: "WRAP", textFormat: { fontFamily: FONT, fontSize: 18, bold: false, foregroundColor: BLACK } }, "userEnteredFormat(backgroundColor,verticalAlignment,horizontalAlignment,wrapStrategy,textFormat)");
  paint(rg(0, N, 0, 1), { horizontalAlignment: "LEFT", wrapStrategy: "OVERFLOW_CELL", textFormat: { fontFamily: FONT, fontSize: 18, bold: true, foregroundColor: BLACK } }, "userEnteredFormat(horizontalAlignment,wrapStrategy,textFormat)");
  paint(rg(0, 1, 0, W), { horizontalAlignment: "LEFT", wrapStrategy: "OVERFLOW_CELL", textFormat: { fontFamily: FONT, fontSize: 23, bold: true, underline: true, foregroundColor: BLACK } }, "userEnteredFormat(horizontalAlignment,wrapStrategy,textFormat)");
  paint(rg(2, 3, 0, W), { textFormat: { fontFamily: FONT, fontSize: 12 } }, "userEnteredFormat.textFormat");
  sections.forEach((s, si) => {
    const top = s.date, bottom = s.end, firstCol = s.sun;
    if (si > 0) {   // "PRODUCTION TEAM SCHEDULE ..." heading row sits just above the table
      const t = top - 1; if (t >= 0 && !blank(rows[t])) paint(rg(t, t + 1, 0, W), { horizontalAlignment: "LEFT", wrapStrategy: "OVERFLOW_CELL", textFormat: { fontFamily: FONT, fontSize: 18, bold: true } }, "userEnteredFormat(horizontalAlignment,wrapStrategy,textFormat)");
    }
    const hdrEnd = s.rehearsal ? s.roleStart : s.event + 1;
    paint(rg(top, hdrEnd, 0, W), { textFormat: { fontFamily: FONT, fontSize: 18, bold: true } }, "userEnteredFormat.textFormat");
    // columns that are not a Sunday (special events) are green all the way down; rehearsal rows are pink for Sundays
    for (let c = 1; c < W; c++) {
      if (!s.sun[c] && String(rows[s.day][c] || "") === "" && String(rows[s.event][c] || "") === "") continue;
      if (/CTM|CREATIVE TEAM/i.test(String(rows[s.event][c] || ""))) paint(rg(top + 1, bottom, c, c + 1), { backgroundColor: BLUE }, "userEnteredFormat.backgroundColor");
      else if (/PRAYER/i.test(String(rows[s.event][c] || ""))) paint(rg(top + 1, bottom, c, c + 1), { backgroundColor: YELLOW }, "userEnteredFormat.backgroundColor");
      else if (!s.sun[c] || /EASTER|ANOINT/i.test(String(rows[s.event][c] || ""))) paint(rg(top + 1, bottom, c, c + 1), { backgroundColor: GREEN }, "userEnteredFormat.backgroundColor");
      else if (s.rehearsal) paint(rg(s.event + 1, s.roleStart, c, c + 1), { backgroundColor: PINK }, "userEnteredFormat.backgroundColor");
    }
    if (s.rehearsal) paint(rg(s.event + 1, s.roleStart, 0, 1), { backgroundColor: PINK }, "userEnteredFormat.backgroundColor");
    // Worship Leader, Music Director and MD Trainee rows: white bold on black
    for (let r = s.roleStart; r < bottom; r++) {
      if (BLACK_ROWS.test(String(rows[r][0] || ""))) paint(rg(r, r + 1, 0, W), { backgroundColor: BLACK, textFormat: { fontFamily: FONT, fontSize: 18, bold: true, foregroundColor: WHITE } }, "userEnteredFormat(backgroundColor,textFormat)");
    }
    // borders: thin black grid, medium frame, medium lines around the month/date block
    R.push({ updateBorders: { range: rg(top, bottom, 0, W), top: med, bottom: med, left: med, right: med, innerHorizontal: solid, innerVertical: solid } });
    R.push({ updateBorders: { range: rg(top, bottom, 0, 1), right: med } });
    R.push({ updateBorders: { range: rg(top, top + 2, 1, W), top: med, bottom: med, innerVertical: med } });
    if (s.rehearsal) R.push({ updateBorders: { range: rg(s.event + 1, s.roleStart, 0, W), top: med, bottom: med } });
    // merges: DATE label, month names across their dates, rehearsal label
    R.push({ mergeCells: { range: rg(top, top + 2, 0, 1), mergeType: "MERGE_ALL" } });
    let c = 1;
    while (c < W) {
      if (String(rows[top][c] || "") === "") { c++; continue; }
      let e = c + 1; while (e < W && String(rows[top][e] || "") === "" && String(rows[s.day][e] || "") !== "") e++;
      if (e - c > 1) R.push({ mergeCells: { range: rg(top, top + 1, c, e), mergeType: "MERGE_ALL" } });
      c = e;
    }
    if (s.rehearsal) R.push({ mergeCells: { range: rg(s.event + 1, s.event + 4, 0, 1), mergeType: "MERGE_ALL" } });
  });
  R.push({ autoResizeDimensions: { dimensions: { sheetId: sid, dimension: "ROWS", startIndex: 0, endIndex: N } } });
  return R;
}

try {
  const meta = await api("GET", "?fields=sheets.properties");
  let sheet = meta.sheets.find(s => s.properties.title === tab);
  if (!sheet) {
    const r = await api("POST", ":batchUpdate", { requests: [{ addSheet: { properties: { title: tab } } }] });
    sheet = { properties: r.replies[0].addSheet.properties };
    console.log("Created tab:", tab);
  }
  const sid = sheet.properties.sheetId, q = "'" + tab.replace(/'/g, "''") + "'";
  const grid = layout(rows);
  await api("POST", "/values/" + encodeURIComponent(q) + ":clear", {});
  await api("PUT", "/values/" + encodeURIComponent(q + "!A1") + "?valueInputOption=RAW", { values: grid.values });
  await api("POST", ":batchUpdate", { requests: styleRequests(sid, grid) });
  await db.doc("config/sheetsync").set({ at, tab, syncedAt: Date.now() });
  console.log(`Wrote ${rows.length} rows to tab "${tab}".`);
} catch (e) {
  const d = e.response && e.response.data;
  console.error("FAILED:", (d && JSON.stringify(d)) || e.message);
  process.exit(1);
}
