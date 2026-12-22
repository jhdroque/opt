// Payment-term engine — same rules as the Excel generator (CALC sheet).
window.OPT = (() => {
  const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  const d28 = (y, m, day) => new Date(y, m, day);              // month overflow handled by Date
  const ym = d => d.getFullYear() * 12 + d.getMonth();
  const parseYM = s => { const [y, m] = s.split("-").map(Number); return new Date(y, m - 1, 1); };
  const monthYear = d => `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  const longDate = d => `${MONTHS[d.getMonth()]} ${String(d.getDate()).padStart(2, "0")}, ${String(d.getFullYear()).slice(2)}`;
  const fullDate = d => `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}, ${d.getFullYear()}`;
  const pct = (x, dp = 2) => (Math.round(x * 100 * 10 ** dp) / 10 ** dp).toString().replace(/\.0+$/, "") + "%";
  const floorNum = f => f === "G" ? 0 : f === "PH" ? 99 : Number(f);

  function compute(DATA, prices, inp, view) {
    const S = DATA.settings, warn = [];
    const u = DATA.units.find(x => x.unit === inp.unit);
    if (!u) return { ok: false, warn: ["Pick a unit."] };
    const T = S.towers[u.tower];
    const price = prices[u.unit] || 0;
    if (!price) warn.push("This unit has no price on the availability sheet (sold / on hold?).");

    // parking
    let pType = inp.parking === "Default" ? u.parking : inp.parking, pPrice, pSlots;
    if (pType === "Custom") { pPrice = +inp.customParkPrice || 0; pSlots = +inp.customParkSlots || 0; }
    else { [pPrice, pSlots] = S.parking[u.tower][pType] || [0, 0]; }
    const parkLabel = pType === "Tandem" ? "Parking slot (Tandem)" : `Parking slot (${pSlots})`;
    const parkNote = pSlots === 0 ? "No parking slot included" : pType === "Tandem" ? "Tandem parking included"
      : pType === "Side-by-Side" ? "Two (2) side-by-side parking slots included"
      : `${pSlots} parking slot${pSlots > 1 ? "s" : ""} included`;

    // discount (Aurelio: off unit price · BenCab: off total incl. parking — as in the templates)
    // stacked discounts: promo first, then UO / broker on the balance (never added together)
    const promoDisc = +inp.discPct / 100 || 0, rebate = +inp.rebatePct / 100 || 0;
    const base = u.tower === "CAB" ? price + pPrice : price;            // Aurelio discounts the unit price only
    const promoAmt = base * promoDisc, rebateAmt = (base - promoAmt) * rebate;
    const discAmt = promoAmt + rebateAmt, disc = base ? discAmt / base : 0;
    const tcp = price + pPrice - discAmt;
    const discLines = [];
    if (promoAmt > 0) discLines.push({ label: `Less: (${inp.discName ? inp.discName : pct(promoDisc) + " Promo Discount"})`, amt: promoAmt, after: base - promoAmt });
    if (rebateAmt > 0) discLines.push({ label: `Less: (${inp.rebateName ? inp.rebateName : pct(rebate) + " Rockwell Discount"})`, amt: rebateAmt, after: base - discAmt });
    const discLabel = discLines.length ? discLines[0].label : "";

    // term
    const term = S.terms.find(t => t[0] === inp.term) || S.terms[1];
    const [, dpP, amP, toP, fixedSplit] = term;
    const ls = inp.option === "L" || (inp.option === "B" && view === "L");
    const rf = +inp.rf || 0, day = S.dueDay;

    // reservation date & split
    const res = inp.resDate ? new Date(inp.resDate + "T00:00:00") : new Date();
    const N = fixedSplit > 0 ? fixedSplit : Math.max(1, Math.min(12, Math.round(+inp.split || 1)));

    const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
    const isCash = term[0] === "Cash";
    // promo (memo 98775)
    const P = S.promo, fn = floorNum(u.floor);
    let promoCode = 0, allowed = 0, promoTO = null, earlierPct = null, outright = 0;
    if (u.tower === "AUR") { allowed = P.aurMaxDisc; }
    else {
      // memo 98775: Standard promo with an explicit turnover date (Mar/Jun/Sep/Dec 2027), Cash, EMT, None.
      // In the memo table N/A (null) = turnover not offered for that floor; "-" (0) = allowed, outright discount only.
      const pc = isCash && inp.promo !== "none" ? "cash" : inp.promo === "ext" || inp.promo === "earlier" ? "std" : inp.promo;
      promoCode = { std: 2, cash: 3, emt: 4, none: 5 }[pc] || 5;
      const sp = P.special[u.unit];
      const band = P.bands.find(b => fn >= b[0] && fn <= b[1]);
      outright = sp ? sp.outright : band ? band[3] : 0;
      const ext = sp ? parseYM(sp.turnover) : band ? parseYM(band[2]) : null;
      const ei = P.earlierDates.findIndex(e => e[0] === inp.earlierDate);
      const cellv = band && ei >= 0 ? band[4][ei] : null;
      const maxEarlier = band ? Math.max(0, ...band[4].filter(x => x !== null)) : 0;
      const bandName = band ? (band[0] === 0 ? `Ground–${ord(band[1])} floor` : `${ord(band[0])}–${ord(band[1])} floor`) : "";
      var toStatus = null, promoNote = "";
      if (promoCode === 2) {
        if (sp) {
          allowed = sp.outright; promoTO = parseYM(sp.turnover); toStatus = "ok";
          promoNote = `${u.unit} is a show unit: turnover stays Dec 2027 and the discount is ${pct(sp.outright)} outright.`;
          if (inp.earlierDate !== "Dec 2027") warn.push(`${u.unit} turnover stays Dec 2027 (show unit), not ${inp.earlierDate}.`);
        } else if (ei < 0 || cellv === null) {
          toStatus = "na"; allowed = outright; promoTO = ei >= 0 ? parseYM(P.earlierDates[ei][1]) : ext;
          warn.push(`Not eligible: ${u.unit} (${bandName}) can't be turned over in ${inp.earlierDate}. Memo 98775 marks it N/A. Pick another turnover date.`);
        } else {
          allowed = outright + cellv; promoTO = parseYM(P.earlierDates[ei][1]);
          toStatus = cellv > 0 ? "disc" : "dash";
          promoNote = cellv > 0
            ? `Turnover ${inp.earlierDate}: ${pct(cellv)} earlier-turnover discount${outright ? ` + ${pct(outright)} outright` : ""} = ${pct(allowed)} max.`
            : `Turnover ${inp.earlierDate}: no earlier-turnover discount for this floor (memo shows "–"). ${outright ? `Outright ${pct(outright)} only.` : "No promo discount."}`;
        }
      } else if (promoCode === 3) {
        allowed = sp ? sp.cash : outright + maxEarlier; promoTO = ext;
        promoNote = `Cash: up to ${pct(allowed)} (${pct(outright)} outright + ${pct(sp ? sp.cash - sp.outright : maxEarlier)} max earlier-turnover).`;
      } else if (promoCode === 4) { allowed = 0; promoTO = parseYM(P.emtTurnover); promoNote = "EMT: no promo discount (UO / broker rebates only)."; }
      else { allowed = 0; promoTO = null; }
      earlierPct = cellv;
    }
    const discOver = promoDisc > allowed + 1e-6;
    if (discOver) warn.push(u.tower === "AUR"
      ? "Aurelio is sell-all until Jan 31, 2027: no promo discounts (put UO / broker rebates in the rebate box)."
      : `Discount ${pct(promoDisc)} is above the ${pct(allowed)} allowed for this promo.`);
    if (u.tower === "AUR" && N > P.aurMaxSplit) warn.push(`Aurelio split DP is max ${P.aurMaxSplit} months (memo 98775).`);
    if (res > new Date(P.validUntil + "T23:59:59")) warn.push("Promo memo 98775 has ended — check for a new memo.");

    const TO = inp.toOverride ? parseYM(inp.toOverride) : promoTO || parseYM(T.turnover);

    // schedule
    const dpTotal = dpP > 0 ? tcp * dpP - rf : 0;
    const dpLines = N > 1 && dpP > 0 ? Array.from({ length: N }, (_, i) => ({ n: i + 1, date: d28(res.getFullYear(), res.getMonth() + i + 1, day), amt: dpTotal / N })) : [];
    const dpDate = d28(res.getFullYear(), res.getMonth() + 1, day);
    const firstMA = d28(res.getFullYear(), res.getMonth() + 1 + (dpP > 0 ? 1 : 0), day);
    const lastMA = d28(TO.getFullYear(), TO.getMonth() - 1, day);
    const M = Math.max(0, ym(lastMA) - ym(firstMA) + 1);
    if (M <= 0 && !isCash) warn.push("Turnover is too soon for amortization — check the turnover date.");
    const amTotal = isCash ? 0 : tcp * amP - (dpP > 0 ? 0 : rf);
    const share = +inp.lsShare / 100;
    const monthlyPart = ls ? amTotal * (1 - share) : amTotal, lsPart = amTotal - monthlyPart;
    const wantLS = Math.max(1, Math.min(4, Math.round(+inp.nLS || 4)));
    const nLS = ls && !isCash && M > 1 ? Math.min(wantLS, M - 1) : 0;
    if (ls && nLS && nLS < wantLS) warn.push(`Lumpsums reduced to ${nLS} (only ${M} months).`);
    const step = nLS ? Math.floor((M - 1) / nLS) : 0;
    const pos = Array.from({ length: nLS }, (_, k) => (k + 1) * step);          // lumpsum after monthly #pos
    const lines = [];
    for (let uIdx = 1; !isCash && uIdx <= M + nLS; uIdx++) {
      let k = 0, isLS = false;
      pos.forEach((p, j) => { if (p + j + 1 <= uIdx) k++; if (p + j + 1 === uIdx) isLS = true; });
      const j = uIdx - k;
      lines.push({ isLS, n: j, k, date: d28(firstMA.getFullYear(), firstMA.getMonth() + j - 1, day),
        amt: isLS ? lsPart / nLS : monthlyPart / M });
    }
    const toAmt = tcp * toP, cashAmt = isCash ? tcp - rf : 0;
    const total = rf + cashAmt + dpTotal + lines.reduce((a, l) => a + l.amt, 0) + toAmt;
    return {
      ok: true, u, T, price, pType, pPrice, pSlots, parkLabel, parkNote, disc, discAmt, discLabel, discLines, promoAmt, rebateAmt, tcp,
      netUnit: price - (u.tower === "AUR" ? discAmt : 0),
      term: term[0], dpP, amP, toP, ls, rf, res, N, dpTotal, dpLines, dpDate, firstMA, lastMA, M, amTotal,
      amShownPct: ls ? amP * (1 - share) : amP, monthlyPart, lsPart, nLS, lsPct: nLS ? amP * share / nLS : 0,
      isCash, cashAmt, lines: isCash ? [] : lines, M: isCash ? 0 : M, TO, toAmt, total, handoverPct: T.handover, handover: tcp * T.handover,
      toStatus: typeof toStatus === "undefined" ? null : toStatus, promoNote: typeof promoNote === "undefined" ? "" : promoNote,
      fx: +inp.fx || 0, showUSD: inp.showUSD && +inp.fx > 0, warn, allowed, discOver, promoCode, promoTO,
      acNote: DATA.settings.promo.acUnits[u.unit] === true,
      optionText: isCash ? "Cash" : ls ? "Lumpsum Term at Zero Interest" : "Straight Term at Zero Interest",
    };
  }
  return { compute, MONTHS, monthYear, longDate, fullDate, pct, floorNum, parseYM };
})();
