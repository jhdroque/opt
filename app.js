{
const $ = id => document.getElementById(id);
const { compute, monthYear, longDate, fullDate, pct, floorNum } = window.OPT;
const money = n => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const COLS = "ABCDEFGHIJKLMNOP";
const KEY = "optgen.v1";
let DATA = null, PRICES = {}, LAYOUT_OK = true, view = "S";
const FIELDS = ["unit","salutation","client","term","split","parking","customParkSlots","customParkPrice","discName","discPct","rebateName","rebatePct",
  "promo","earlierDate","fx","rf","resDate","toOverride","nLS","lsShare"];
const CHECKS = ["plans", "showUSD"];
let state = { tower: "AUR", option: "S" };
try { Object.assign(state, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch (e) {}
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} };

// ---------- availability ----------
function pricesFromGrids(grids) {
  const p = {}; let bad = 0;
  const cell = (g, a) => { const c = COLS.indexOf(a[0]), r = +a.slice(1) - 1; return String(((g[r] || [])[c]) ?? "").trim(); };
  for (const u of DATA.units) {
    const g = grids[u.tower]; if (!g) continue;
    if (cell(g, u.label_cell) !== u.floor || cell(g, u.hdr_cell) !== u.letter) bad++;
    const n = parseFloat(cell(g, u.price_cell).replace(/,/g, ""));
    if (n > 100000) p[u.unit] = n;
  }
  return { p, bad };
}
function setAvail(cls, text) { $("avail").className = cls; $("availText").textContent = text; }
function useGrids(grids, label, cls) {
  const { p, bad } = pricesFromGrids(grids);
  PRICES = p; LAYOUT_OK = bad === 0; setAvail(cls, label); fillUnits(); render();
}
const SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
let token = null, tokenExp = 0, tokenClient = null;
function gisReady() {
  return new Promise((ok, bad) => {
    let n = 0; const t = setInterval(() => {
      if (window.google?.accounts?.oauth2) { clearInterval(t); ok(); }
      else if (++n > 100) { clearInterval(t); bad(new Error("Google sign-in didn't load")); }
    }, 100);
  });
}
function getToken() {
  return new Promise(async (ok, bad) => {
    if (token && Date.now() < tokenExp - 60000) return ok(token);
    try { await gisReady(); } catch (e) { return bad(e); }
    const cid = window.OPT_CONFIG?.clientId;
    if (!cid || cid.startsWith("PASTE")) return bad(new Error("Google sign-in isn't set up yet"));
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: cid, scope: SCOPE,
      callback: r => { if (r.error) return bad(new Error(r.error_description || r.error));
        token = r.access_token; tokenExp = Date.now() + (+r.expires_in || 3600) * 1000;
        try { localStorage.setItem(KEY + ".signed", "1"); } catch (e) {} ok(token); },
      error_callback: e => bad(new Error(e?.type === "popup_closed" ? "Sign-in window closed" : e?.type === "popup_failed_to_open" ? "Allow pop-ups for this site" : (e?.message || "Sign-in failed")))
    });
    let hint = ""; try { hint = localStorage.getItem(KEY + ".signed") ? "" : "consent"; } catch (e) {}
    tokenClient.requestAccessToken({ prompt: hint });
  });
}
async function loadLive() {
  setAvail("", "Signing in to Google…");
  try {
    const S = DATA.settings, t = await getToken();
    setAvail("", "Reading availability sheet…");
    const q = ["AUR", "CAB"].map(x => "ranges=" + encodeURIComponent(S.ranges[x])).join("&");
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${S.spreadsheetId}/values:batchGet?${q}`, { headers: { Authorization: "Bearer " + t } });
    if (res.status === 401) { token = null; throw new Error("sign-in expired, tap again"); }
    if (res.status === 403 || res.status === 404) throw new Error("this Google account can't open the availability sheet");
    if (!res.ok) throw new Error("Google Sheets error " + res.status);
    const body = await res.json(), grids = {};
    ["AUR", "CAB"].forEach((x, i) => { grids[x] = body.valueRanges?.[i]?.values || []; });
    if (!grids.AUR.length || !grids.CAB.length) throw new Error("sheet came back empty");
    const now = new Date();
    try { localStorage.setItem(KEY + ".grids", JSON.stringify({ at: now.toISOString(), grids })); } catch (e) {}
    useGrids(grids, `Live · ${now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`, "live");
    $("refresh").textContent = "Refresh";
  } catch (e) {
    fallback("Couldn't read the sheet: " + (e?.message || "error"));
  }
}
function fallback(why) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY + ".grids") || "null"); } catch (e) {}
  if (saved) useGrids(saved.grids, `${why} · using ${fullDate(new Date(saved.at))} copy`, "saved");
  else { PRICES = {}; setAvail("", why); fillUnits(); render(); }
}

// ---------- form ----------
function seg(id, key, onChange) {
  const el = $(id);
  const paint = () => el.querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === state[key])));
  el.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; state[key] = b.dataset.v; paint(); persist(); onChange && onChange(); render(); });
  paint();
}
function opt(sel, items) { sel.innerHTML = ""; items.forEach(([v, t]) => { const o = document.createElement("option"); o.value = v; o.textContent = t; sel.append(o); }); }

function fillUnits() {
  const list = DATA.units.filter(u => u.tower === state.tower && PRICES[u.unit])
    .sort((a, b) => floorNum(a.floor) - floorNum(b.floor) || a.letter.localeCompare(b.letter));
  opt($("unit"), list.map(u => [u.unit, `${u.unit} · ${u.type} · ${u.sqm} sqm · ₱${Math.round(PRICES[u.unit]).toLocaleString("en-US")}`]));
  if (!list.length) opt($("unit"), [["", Object.keys(PRICES).length ? "No available units found" : "Sign in to load units"]]);
  if (list.some(u => u.unit === state.unit)) $("unit").value = state.unit; else state.unit = list[0]?.unit || "";
  $("promoCard").classList.toggle("hide", state.tower !== "CAB");
}

// turnover dates offered by memo 98775 (Mar–Dec 2027), each labelled for the selected unit
const TO_DATES = () => DATA.settings.promo.earlierDates.filter(e => e[1] >= "2027-03-01");
function fillTO() {
  const P = DATA.settings.promo, u = DATA.units.find(x => x.unit === state.unit), fn = u ? floorNum(u.floor) : -1;
  const band = P.bands.find(b => fn >= b[0] && fn <= b[1]), sp = u && P.special[u.unit];
  const lab = e => {
    if (!u || u.tower !== "CAB") return e[0];
    if (sp) return e[0] === "Dec 2027" ? `${e[0]} — show unit, ${pct(sp.outright)} outright` : `${e[0]} — not offered (show unit stays Dec 2027)`;
    const v = band ? band[4][P.earlierDates.indexOf(e)] : null, o = band ? band[3] : 0;
    if (v === null) return `${e[0]} — N/A, not eligible`;
    if (v === 0) return `${e[0]} — no earlier discount${o ? ` (${pct(o)} outright)` : ""}`;
    return `${e[0]} — ${pct(v)} earlier${o ? ` + ${pct(o)} outright` : ""}`;
  };
  const sel = $("earlierDate"), keep = state.earlierDate;
  opt(sel, TO_DATES().map(e => [e[0], lab(e)]));
  sel.value = keep;
}

function readForm() {
  FIELDS.forEach(f => { if ($(f)) state[f] = $(f).value; });
  CHECKS.forEach(f => state[f] = $(f).checked);
  persist();
}
function writeForm() {
  FIELDS.forEach(f => { if ($(f) && state[f] !== undefined) $(f).value = state[f]; });
  CHECKS.forEach(f => { if (state[f] !== undefined) $(f).checked = state[f]; });
}

function inputs() {
  return { unit: state.unit, term: state.term, option: state.option, split: state.split, parking: state.parking,
    customParkSlots: state.customParkSlots, customParkPrice: state.customParkPrice, discName: (state.discName || "").trim(),
    discPct: state.discPct, rebatePct: state.rebatePct, rebateName: (state.rebateName || "").trim(), rf: state.rf, resDate: state.resDate, toOverride: state.toOverride,
    fx: state.fx, showUSD: state.showUSD, lsShare: state.lsShare, nLS: state.nLS,
    promo: state.tower === "CAB" ? state.promo : "none", earlierDate: state.earlierDate };
}

// ---------- render ----------
function render() {
  if (!DATA) return;
  $("customPark").classList.toggle("hide", state.parking !== "Custom");
  $("earlierWrap").classList.toggle("hide", state.promo !== "std");
  fillTO();
  const term = DATA.settings.terms.find(t => t[0] === state.term);
  $("split").disabled = !!(term && term[4]);
  if (term && term[4]) $("split").value = String(term[4]);
  const cash = state.term === "Cash";
  ["optionSeg", "optionLbl"].forEach(id => $(id) && $(id).classList.toggle("hide", cash));
  $("split").closest("label").classList.toggle("hide", cash);
  if (state.tower === "CAB") $("promo").closest("label").title = cash ? "Cash term uses the memo's cash discount ceiling" : "";
  const both = state.option === "B" && !cash;
  $("viewSeg").classList.toggle("hide", !both);
  const v = cash ? "S" : both ? view : state.option;
  const r = compute(DATA, PRICES, inputs(), v);
  const tb = $("rows"); tb.textContent = "";
  if (!r.ok) { $("tcp").textContent = "—"; $("facts").textContent = ""; $("warn").innerHTML = ""; return; }
  if (!LAYOUT_OK) r.warn.push("The availability sheet's layout changed — some unit prices may be read from the wrong cell. Tell Claude.");
  $("unitLine").textContent = `${r.u.unit} · ${r.T.name} · ${r.u.type}`;
  $("unitFacts").textContent = `Floor ${r.u.floor} · ${r.u.orient} · ${r.u.sqm} sqm · default parking: ${r.u.parking}`;
  $("tcp").textContent = "₱" + money(r.tcp);
  $("viewLabel").textContent = r.optionText;
  const f = r.isCash ? [
    ["₱" + money(r.cashAmt), "Cash payment · 30 days after reservation"],
    ["₱" + money(r.rf), `Reservation fee · ${monthYear(r.res)}`],
    ["₱" + money(r.handover), `Handover fees (est. ${Math.round(r.handoverPct * 1000) / 10}%)`],
  ] : [
    [r.dpP > 0 ? "₱" + money(r.dpTotal) : "—", r.dpP > 0 ? `Downpayment ${pct(r.dpP)} less RF · ${r.dpLines.length ? r.N + " payments" : longDate(r.dpDate)}` : "No downpayment (20-80)"],
    [`${r.M} months`, `${longDate(r.firstMA)} – ${longDate(r.lastMA)}`],
    ["₱" + money(r.M ? r.monthlyPart / r.M : 0), "Monthly amortization"],
    ...(r.nLS ? [["₱" + money(r.lsPart / r.nLS), `Lumpsum × ${r.nLS}`]] : []),
    ["₱" + money(r.toAmt), `Upon turnover · ${monthYear(r.TO)}`],
    ["₱" + money(r.handover), `Handover fees (est. ${Math.round(r.handoverPct * 1000) / 10}%)`],
  ];
  $("facts").innerHTML = "";
  f.forEach(([b, s]) => { const d = document.createElement("div"), B = document.createElement("b"), S = document.createElement("span"); B.textContent = b; S.textContent = s; d.append(B, S); $("facts").append(d); });
  const chk = $("check");
  const promoDisc = +state.discPct / 100 || 0;
  chk.className = r.discOver ? "bad" : "ok";
  chk.textContent = r.discOver ? `✖ ${pct(promoDisc)} discount is above the ${pct(r.allowed)} allowed` : `✔ Discount within limit (max ${pct(r.allowed)})`;
  const w = $("warn"); w.textContent = ""; r.warn.filter(x => !/above the|sell-all/.test(x)).forEach(t => { const li = document.createElement("li"); li.textContent = t; if (/^Not eligible/.test(t)) li.className = "na"; w.append(li); });
  if ($("promoNote")) $("promoNote").textContent = state.tower === "CAB" ? (r.promoNote || "") : "";
  // schedule table
  $("usdHead").classList.toggle("hide", !r.showUSD);
  const add = (a, b, amt, cls = "") => {
    const tr = document.createElement("tr"); if (cls) tr.className = cls;
    [a, b, money(amt), r.showUSD ? money(amt / r.fx) : null].forEach((t, i) => { if (t === null) return; const td = document.createElement("td"); td.textContent = t; if (i >= 2) td.className = "n"; tr.append(td); });
    tb.append(tr);
  };
  add("Reservation fee", monthYear(r.res), r.rf, "hl");
  if (r.isCash) {
    add("Cash payment (100%)", "30 days after reservation", r.cashAmt, "hl");
    add("Total contract price", "", r.total, "hl");
    $("msg").textContent = Math.abs(r.total - r.tcp) < 0.01 ? "" : "Schedule does not add up to the TCP — check inputs.";
    return;
  }
  if (r.dpP > 0) {
    if (r.dpLines.length) r.dpLines.forEach(l => add(`Downpayment ${l.n} of ${r.N}`, longDate(l.date), l.amt));
    else add("Downpayment", longDate(r.dpDate), r.dpTotal, "hl");
  }
  r.lines.forEach(l => add(l.isLS ? `Lumpsum ${l.k} of ${r.nLS}` : `Amortization ${l.n} of ${r.M}`, longDate(l.date), l.amt, l.isLS ? "ls" : ""));
  add("Upon turnover", monthYear(r.TO), r.toAmt, "hl");
  add("Total contract price", "", r.total, "hl");
  $("msg").textContent = Math.abs(r.total - r.tcp) < 0.01 ? "" : "Schedule does not add up to the TCP — check inputs.";
}

// ---------- PDF ----------
const imgCache = {};
async function loadImg(path, asJpeg) {
  if (imgCache[path]) return imgCache[path];
  const blob = await (await fetch(path)).blob();
  const bmp = await createImageBitmap(blob);
  const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0);
  const out = { data: c.toDataURL(asJpeg ? "image/jpeg" : "image/png", 0.9), fmt: asJpeg ? "JPEG" : "PNG", w: bmp.width, h: bmp.height, key: path };
  imgCache[path] = out; return out;
}
async function savePDF() {
  const btn = $("save"), msg = $("msg");
  btn.disabled = true; msg.textContent = "Building PDF…";
  try {
    const inp = inputs();
    const views = state.term === "Cash" ? ["S"] : state.option === "B" ? ["S", "L"] : [state.option];
    const rs = views.map(v => compute(DATA, PRICES, inp, v));
    if (!rs[0].ok) throw new Error("Pick a unit first.");
    const purchaser = `${state.salutation || ""} ${state.client || ""}`.trim();
    rs.forEach(r => r.purchaser = purchaser);
    if (rs[0].toStatus === "na" && !confirm(`${rs[0].u.unit} isn't eligible for ${state.earlierDate} turnover under memo 98775 (N/A).\n\nSave the PDF anyway?`)) { msg.textContent = "Save cancelled — pick an eligible turnover date."; return; }
    if (rs[0].discOver) msg.textContent = "Note: discount is above the memo limit. Building anyway…";
    const u = rs[0].u, fn = floorNum(u.floor);
    const images = { logo: await loadImg(`logo_${u.tower}.png`, false) };
    if (state.plans) {
      const lay = DATA.layouts.find(l => l.tower === u.tower && l.letter === u.letter && fn >= l.f0 && fn <= l.f1);
      if (lay) { images.keyplan = await loadImg("plans/" + lay.keyplan, true); images.plan = await loadImg("plans/" + lay.plan, true); }
    }
    const doc = window.OPTPDF.build(rs, images);
    const blob = doc.output("blob");
    const name = `${u.unit} - ${purchaser || "Sample computation"} - ${monthYear(rs[0].res)}.pdf`.replace(/[\\/:*?"<>|]/g, "");
    doc.save(name);
    msg.textContent = `Saved ${name}`;
  } catch (e) {
    const c = e && e.code;
    msg.textContent = "Couldn't build the PDF: " + (e?.message || c || e);
  } finally { btn.disabled = false; }
}

// ---------- boot ----------
async function boot() {
  DATA = await (await fetch("data.json?v=" + Date.now())).json();
  const S = DATA.settings;
  opt($("term"), S.terms.map(t => [t[0], t[0] === "Cash" ? "Cash (100%, 30 days after reservation)" : t[4] ? `${t[0]} (EMT)` : t[0]]));
  opt($("split"), Array.from({ length: 12 }, (_, i) => [String(i + 1), i ? `${i + 1} months` : "No split"]));
  opt($("parking"), ["Default", "None", "One Indoor", "Tandem", "Side-by-Side", "Custom"].map(x => [x, x]));
  const defaults = { term: "10-30-60", split: "1", parking: "Default", promo: "std", earlierDate: "Sep 2027", fx: String(S.fx), rf: String(S.rf),
    nLS: "4", lsShare: "50", discPct: "0", rebatePct: "0", plans: true, showUSD: false, customParkSlots: "1", customParkPrice: "1450000" };
  for (const k in defaults) if (state[k] === undefined || state[k] === "") state[k] = defaults[k];
  if (!state.fx62) { state.fx = "62"; state.fx62 = 1; persist(); }  // one-time: default rate now 62
  if (!state.usdDefaultOff) { state.showUSD = false; state.usdDefaultOff = 1; persist(); }  // one-time: USD now off by default
  if (state.promo === "ext" || state.promo === "earlier") state.promo = "std";   // older saved choices
  if (!TO_DATES().some(e => e[0] === state.earlierDate)) state.earlierDate = "Sep 2027";
  fillTO();
  writeForm();
  seg("towerSeg", "tower", () => { fillUnits(); readForm(); });
  seg("optionSeg", "option");
  $("viewSeg").addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; view = b.dataset.v;
    $("viewSeg").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.v === view))); render(); });
  $("viewSeg").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x.dataset.v === view)));
  $("form").addEventListener("input", () => { readForm(); render(); });
  $("form").addEventListener("change", () => { readForm(); render(); });
  $("refresh").addEventListener("click", loadLive);
  $("save").addEventListener("click", savePDF);
  // show the last copy on this device; live read needs a tap (Google sign-in opens a pop-up)
  let signed = false; try { signed = !!localStorage.getItem(KEY + ".signed"); } catch (e) {}
  fallback(signed ? "Tap Refresh for live prices" : "Sign in with Google to load prices");
  if (signed) $("refresh").textContent = "Refresh";
}
boot().catch(e => { $("availText").textContent = "Couldn't start: " + e.message; });
}
