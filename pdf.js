// Draws the OPT in the layout of the Rockwell Nepo Excel templates, plus keyplan / unit plan pages.
window.OPTPDF = (() => {
  const { monthYear, longDate, pct } = window.OPT;
  const GREEN = [235, 241, 222], BLUE = [219, 238, 243], YELLOW = [255, 255, 0];
  const money = n => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  // nominal geometry (points, before scaling)
  const G = { W: 540, labelX: 0, numX: 175, phpX: 238, amtR: 352, dateR: 452, usdL: 458, usdR: 540, valX: 128, rh: 13.2 };

  // Build the OPT as a list of rows; each row knows its height and how to draw itself.
  function rows(r, logo) {
    const R = [], usd = r.showUSD;
    const row = (h, draw, opt = {}) => R.push({ h, draw, ...opt });
    const blank = (n = 1, green = false) => { for (let i = 0; i < n; i++) row(G.rh, () => {}, { green }); };
    const usdCell = (p, v, bold) => { if (usd && v !== "" && v !== null) { p.text("$", G.usdL + 3, { bold }); p.text(money(v / r.fx), G.usdR - 3, { align: "right", bold }); } };
    const greenLabel = (txt) => row(G.rh, p => usd && p.text(txt, G.usdR - 3, { align: "right", bold: true, size: 8 }), { green: true });

    // header: logo + exchange-rate box
    row(G.rh * 4.6, p => {
      const T0 = -G.rh * 4.6 + 3.6;                       // row top, relative to the baseline
      p.image(logo, usd ? 150 : (G.dateR - 210) / 2, T0 + 2, 210, 210 * logo.h / logo.w);
      if (usd) {
        p.fill(G.usdL, T0 + 6, G.usdR - G.usdL, G.rh * 3.3, GREEN);
        p.text(`1 USD = ${r.fx} PHP`, (G.usdL + G.usdR) / 2, { y: T0 + 6 + G.rh * 0.8, align: "center", bold: true, size: 8.5 });
        p.text("Estimated", (G.usdL + G.usdR) / 2, { y: T0 + 6 + G.rh * 1.8, align: "center", bold: true, size: 8.5 });
        p.text("Exchange Rate", (G.usdL + G.usdR) / 2, { y: T0 + 6 + G.rh * 2.8, align: "center", bold: true, size: 8.5 });
      }
    });
    blank(1);
    // price block: boxed like the templates; every amount right-aligned in the merged amount cell;
    // a short rule under the parking amount; Total Contract Price ruled top and bottom
    const BOXL = G.labelX - 2, BOXR = G.dateR + 2, SUBL = 272;
    const blk = [];
    const pr = (label, amt, { bold = false, php = false, under = false, tcp = false } = {}) => blk.push({ label, amt, bold, php, under, tcp });
    if (r.u.tower === "AUR") {
      pr("Unit price with VAT", r.price, { php: true });
      if (r.disc > 0) { r.discLines.forEach((l, i) => { pr(l.label, l.amt, { bold: true }); if (i < r.discLines.length - 1) pr("Unit price", l.after); }); pr("Unit price", r.netUnit); }
      pr(r.parkLabel, r.pPrice, { under: true });
      pr("Total price", r.netUnit + r.pPrice);
    } else {
      pr("Unit price with VAT", r.price, { php: true });
      pr(r.parkLabel, r.pPrice, { under: true });
      pr("Total price", r.price + r.pPrice);
      if (r.disc > 0) { r.discLines.forEach((l, i) => { pr(l.label, l.amt, { bold: true }); if (i < r.discLines.length - 1) pr("Total price", l.after); }); pr("Total price", r.tcp); }
    }
    pr("Total Contract Price", r.tcp, { bold: true, php: true, tcp: true });
    blk.forEach((b, i) => row(G.rh, p => {
      const top = -G.rh + 3, bot = 3;
      p.text(b.label, G.labelX, { bold: b.bold });
      if (b.php) p.text("PHP", G.phpX, { bold: b.bold });
      if (b.amt !== null) p.text(money(b.amt), G.dateR, { align: "right", bold: b.bold });
      p.line(BOXL, top, BOXL, bot); p.line(BOXR, top, BOXR, bot);            // box sides
      if (i === 0 || b.tcp) p.line(BOXL, top, BOXR, top);                     // box top / TCP top
      if (b.tcp) p.line(BOXL, bot, BOXR, bot);                                // TCP bottom
      if (b.under) p.line(SUBL, bot, BOXR, bot);                              // rule under parking amount
      usdCell(p, b.amt, b.bold);
    }, { green: true }));
    blank(2);
    // client & unit details
    const det = [["Purchaser/s:", r.purchaser], ["Reservation Date:", monthYear(r.res)], ["Project:", r.T.project],
      ["Tower:", r.T.name], ["Unit Number:", r.u.unit], ["Unit Type:", r.u.type],
      ["Area:", r.u.sqm ? `${r.u.sqm} sqm. / ${Math.round(r.u.sqm * 10.76 * 100) / 100} sq.ft` : ""],
      ["Orientation:", r.u.orient], ["Payment Term:", r.term]];
    det.forEach(([a, b]) => row(G.rh, p => { p.text(a, G.labelX); p.text(b, G.valX); }));
    if (!r.isCash) row(G.rh, p => {
      p.fill(G.labelX - 2, -G.rh + 3.2, 300, G.rh, r.ls ? [255, 242, 204] : BLUE);
      p.text("Payment Option:", G.labelX, { bold: true }); p.text(r.optionText, G.valX, { bold: true });
    });
    blank(1);
    let lineStart = -1, lineEnd = -1;
    if (r.isCash) {
      // cash: boxed schedule — Reservation Fee, 100% Cash Payment due 30 days after reservation, Total Contract Price
      const L0 = G.labelX - 2, R0 = G.dateR + 2;
      const crow = (draw, usdLabel, { bottom = false } = {}) => row(G.rh, p => {
        p.line(L0, -G.rh + 3, L0, 3); p.line(R0, -G.rh + 3, R0, 3);
        if (bottom) p.line(L0, 3, R0, 3);
        if (usdLabel && usd) p.text(usdLabel, G.usdR - 3, { align: "right", bold: true, size: 8 });
        draw && draw(p);
      }, { green: true });
      row(G.rh, p => {
        p.text("Amount", (G.phpX + G.amtR) / 2 + 12, { align: "center", bold: true });
        p.text("Due Date", G.dateR, { align: "right", bold: true });
        p.line(L0, 3, R0, 3);
        usd && p.text("Reservation", G.usdR - 3, { align: "right", bold: true, size: 8 });
      }, { green: true });
      crow(p => {
        p.text("Reservation Fee", G.labelX, { bold: true }); p.text("PHP", G.phpX, { bold: true });
        p.text(money(r.rf), G.amtR, { align: "right", bold: true });
        p.text(monthYear(r.res), G.dateR, { align: "right" }); usdCell(p, r.rf, true);
      });
      crow(null, "Cash Payment");
      crow(p => {
        p.text("100.00%", G.labelX, { bold: true }); p.text("PHP", G.phpX, { bold: true });
        p.text(money(r.cashAmt), G.amtR, { align: "right", bold: true });
        p.text("30 days after Reservation", G.dateR, { align: "right", size: 7.8 }); usdCell(p, r.cashAmt, true);
      });
      crow(p => p.text("Cash Payment", G.labelX, { bold: true }));
      crow(null);
      crow(null, "Total Contract Price");
      crow(p => {
        p.text("Total Contract Price", G.labelX, { bold: true }); p.text("PHP", G.phpX, { bold: true });
        p.text(money(r.total), G.amtR, { align: "right", bold: true }); usdCell(p, r.total, true);
      }, null, { bottom: true });
    } else {
      // schedule header
      row(G.rh, p => {
        p.text("Amount", (G.phpX + G.amtR) / 2 + 12, { align: "center", bold: true });
        p.text("Due Date", G.dateR, { align: "right", bold: true });
        p.line(G.labelX - 2, 3, G.dateR + 2, 3);
        usd && p.text("Reservation", G.usdR - 3, { align: "right", bold: true, size: 8 });
      }, { green: true });
      row(G.rh, p => {
        p.text("Reservation Fee", G.labelX, { bold: true }); p.text("PHP", G.phpX, { bold: true });
        p.text(money(r.rf), G.amtR, { align: "right", bold: true });
        p.text(monthYear(r.res), G.dateR, { align: "right", bold: true }); usdCell(p, r.rf, true);
      }, { green: true });
      if (r.dpP > 0) {
        greenLabel("Downpayment");
        row(G.rh, p => {
          p.text(pct(r.dpP), G.labelX, { bold: true }); p.text("PHP", G.phpX, { bold: true });
          p.text(money(r.dpTotal), G.amtR, { align: "right", bold: true });
          if (!r.dpLines.length) p.text(longDate(r.dpDate), G.dateR, { align: "right", bold: true });
          usdCell(p, r.dpTotal, true);
        }, { green: true });
        row(G.rh, p => p.text("Downpayment", G.labelX, { bold: true }), { green: true });
        r.dpLines.forEach(l => row(G.rh, p => {
          p.text(String(l.n), G.numX, { align: "center" }); p.text("PHP", G.phpX);
          p.text(money(l.amt), G.amtR, { align: "right" }); p.text(longDate(l.date), G.dateR, { align: "right" }); usdCell(p, l.amt);
        }, { green: true }));
        blank(1, true);
      }
      blank(1, true);
      row(G.rh, p => {
        p.text(pct(r.amShownPct), G.labelX, { bold: true }); p.text(`${r.M} months`, G.numX - 22, { bold: true });
        p.text("PHP", G.phpX, { bold: true }); p.text(money(r.monthlyPart), G.amtR, { align: "right", bold: true });
        usdCell(p, r.monthlyPart, true);
      }, { green: true });
      row(G.rh, p => {
        p.text("Amortization", G.labelX, { bold: true }); p.text("equal payment", G.numX - 22, { bold: true });
        usd && p.text("Monthly Amortization", G.usdR - 3, { align: "right", bold: true, size: 8 });
      }, { green: true });
      lineStart = R.length;
      r.lines.forEach((l, i) => row(G.rh, p => {
        const prevLS = i > 0 && r.lines[i - 1].isLS;
        if (l.isLS) p.text(pct(r.lsPct, 3), G.labelX, { bold: true });
        else if (prevLS) p.text("Lumpsum", G.labelX, { bold: true });
        if (!l.isLS) p.text(String(l.n), G.numX, { align: "center" });
        p.text("PHP", G.phpX, { bold: l.isLS });
        p.text(money(l.amt), G.amtR, { align: "right", bold: l.isLS });
        p.text(longDate(l.date), G.dateR, { align: "right", bold: l.isLS });
        usdCell(p, l.amt, l.isLS);
      }, { green: true, amLine: true }));
      lineEnd = R.length;
      blank(1, true);
      greenLabel("Upon Turnover Balance");
      row(G.rh, p => {
        p.text(pct(r.toP), G.labelX, { bold: true }); p.text("PHP", G.phpX, { bold: true });
        p.text(money(r.toAmt), G.amtR, { align: "right", bold: true });
        p.text(monthYear(r.TO), G.dateR, { align: "right" }); usdCell(p, r.toAmt, true);
      }, { green: true });
      row(G.rh, p => p.text("Upon Turnover", G.labelX, { bold: true }), { green: true });
      blank(1, true);
      greenLabel("Total Contract Price");
      row(G.rh, p => {
        p.text("Total Contract Price", G.labelX, { bold: true }); p.text("PHP", G.phpX, { bold: true });
        p.text(money(r.total), G.amtR, { align: "right", bold: true });
        p.line(G.labelX - 2, -G.rh + 3, G.dateR + 2, -G.rh + 3); p.line(G.labelX - 2, 3, G.dateR + 2, 3);
        usdCell(p, r.total, true);
      }, { green: true });
    }
    blank(1);
    // footnotes
    const notes = [[r.parkNote], [r.acNote ? "Kitchen rangehood and three (3) split-type air-conditioning units included" : "Kitchen rangehood included"],
      ["Documentary stamps tax, value added tax, transfer tax, registration fee, assurance fund and other fees, taxes and expenses for the transfer of the title",
       "to the unit in the name of the Purchaser shall be exclusively borne by the Purchaser"],
      ["The Purchaser expressly acknowledges that the fixtures, finishes, upgrades and furniture installed, or shown in the model units, product brochures,",
       "print advertisements and other marketing peripherals are purely for illustration purposes and are not included in the sale of the unit."],
      ["All checks payable to ROCKWELL NEPO DEVELOPMENT CORPORATION.", null, true],
      ["Extended payment term is not applicable if the upon turnover balance is bank financed", null, true]];
    notes.forEach(([a, b, hi]) => {
      row(10, p => { p.text("*", G.labelX - 6, { size: 7 }); if (hi) p.fill(G.labelX - 1, -7.5, p.width(a, 7, true) + 2, 9.5, YELLOW); p.text(a, G.labelX, { size: 7, bold: !!hi }); });
      if (b) row(10, p => p.text(b, G.labelX, { size: 7 }));
    });
    blank(1);
    // handover box (not on the cash sample)
    if (!r.isCash) row(G.rh * 3.4, p => {
      const T0 = -G.rh * 3.4 + 3.6 + 1, x0 = G.phpX - 6, x1 = G.dateR + 2, h = G.rh * 3;
      p.rect(x0, T0, x1 - x0, h);
      p.text(`Handover / Transfer Fees (estimated at ${Math.round(r.handoverPct * 1000) / 10}% of TCP)`, (x0 + x1) / 2, { y: T0 + G.rh * 0.85, align: "center", bold: true, size: 8 });
      p.line(x0, T0 + G.rh * 1.1, x1, T0 + G.rh * 1.1);
      p.text(`PHP ${money(r.handover)}`, (x0 + x1) / 2, { y: T0 + G.rh * 2.4, align: "center" });
      if (usd) { p.fill(G.usdL, T0 + G.rh * 1.6, G.usdR - G.usdL, G.rh, GREEN);
        p.text("$", G.usdL + 3, { y: T0 + G.rh * 2.4 }); p.text(money(r.handover / r.fx), G.usdR - 3, { y: T0 + G.rh * 2.4, align: "right" }); }
    });
    return { R, lineStart, lineEnd };
  }

  // painter: maps nominal coords through scale/offset onto the jsPDF page
  function painter(doc, s, ox, rowTop) {
    const X = x => ox + x * s;
    const p = {
      y0: rowTop,
      text(str, x, o = {}) {
        const size = (o.size || 8.6) * s;
        doc.setFont("helvetica", o.bold ? "bold" : "normal"); doc.setFontSize(size);
        const y = this.y0 + (o.y !== undefined ? o.y : 0) * s;
        doc.text(String(str ?? ""), X(x), y, { align: o.align || "left", baseline: "alphabetic" });
      },
      width(str, size, bold) { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size * s); return doc.getTextWidth(str) / s; },
      fill(x, y, w, h, c) { doc.setFillColor(...c); doc.rect(X(x), this.y0 + y * s, w * s, h * s, "F"); },
      rect(x, y, w, h) { doc.setDrawColor(0); doc.setLineWidth(1 * s); doc.rect(X(x), this.y0 + y * s, w * s, h * s, "S"); },
      line(x1, y1, x2, y2) { doc.setDrawColor(0); doc.setLineWidth(0.6 * s); doc.line(X(x1), this.y0 + y1 * s, X(x2), this.y0 + y2 * s); },
      image(img, x, y, w, h) { doc.addImage(img.data, img.fmt, X(x), this.y0 + y * s, w * s, h * s, img.key, "FAST"); },
    };
    return p;
  }

  function drawOPTPages(doc, r, logo, first) {
    const { R, lineStart, lineEnd } = rows(r, logo);
    const PW = 595.28, PH = 841.89, M = 28;
    let pages = [R];
    if (r.M > 20 && lineEnd > lineStart) {                       // >20 months: 2 pages, amortization lines split evenly
      const cut = lineStart + Math.ceil((lineEnd - lineStart) / 2);
      pages = [R.slice(0, cut), R.slice(cut)];
    }
    const hOf = rs => rs.reduce((a, x) => a + x.h, 0) + 8;
    const maxH = Math.max(...pages.map(hOf));
    const W = r.showUSD ? G.W : G.dateR + 4;                   // USD off: print area ends at the date column
    const s = Math.min(1.3, (PW - 2 * M) / W, (PH - 2 * M) / maxH);
    const ox = (PW - W * s) / 2 + (r.showUSD ? 0 : 2 * s);
    pages.forEach((rs, i) => {
      if (!(first && i === 0)) doc.addPage("a4", "portrait");
      const h = hOf(rs) * s;
      let y = pages.length > 1 ? (PH - h) / 2 : M;               // split pages are centered vertically
      y += 4 * s;
      // continuous green USD column behind flagged rows
      if (r.showUSD) {                                          // one unbroken green USD column, first to last flagged row
        let yy = y, top = null, bot = null;
        rs.forEach(row => { if (row.green) { if (top === null) top = yy; bot = yy + row.h * s; } yy += row.h * s; });
        if (top !== null) { doc.setFillColor(...GREEN); doc.rect(ox + G.usdL * s, top, (G.usdR - G.usdL) * s, bot - top, "F"); }
      }
      rs.forEach(row => { y += row.h * s; const p = painter(doc, s, ox, y - 3.6 * s); row.draw(p); });
    });
  }

  function drawImagePage(doc, img, first) {
    const land = img.w > img.h;
    const PW = land ? 841.89 : 595.28, PH = land ? 595.28 : 841.89, M = 20;
    if (!first) doc.addPage("a4", land ? "landscape" : "portrait");
    const s = Math.min((PW - 2 * M) / img.w, (PH - 2 * M) / img.h);
    const w = img.w * s, h = img.h * s;
    doc.addImage(img.data, img.fmt, (PW - w) / 2, (PH - h) / 2, w, h, img.key, "FAST");
  }

  // results: [straight] or [straight, lumpsum]; images: {logo, keyplan?, plan?}
  function build(results, images) {
    const { jsPDF } = window.jspdf;
    const firstLand = images.keyplan && images.keyplan.w > images.keyplan.h;
    const doc = new jsPDF({ unit: "pt", format: "a4", orientation: images.keyplan ? (firstLand ? "landscape" : "portrait") : "portrait", compress: true });
    let first = true;
    if (images.keyplan && images.plan) {
      drawImagePage(doc, images.keyplan, true); drawImagePage(doc, images.plan, false); first = false;
    }
    results.forEach(r => { drawOPTPages(doc, r, images.logo, first); first = false; });
    return doc;
  }
  return { build, money };
})();
