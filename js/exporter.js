// =====================================================================
//  XUẤT EXCEL
//  - Báo cáo phân tích chi phí sản phẩm (bố cục theo file mẫu, công thức Excel sống, nhiều cột)
//  - Sheet BOM theo mẻ sản xuất
//  - File mẫu chuẩn để nhập công thức
// =====================================================================
import { calcRecipe, pricing, batchBom, MODES, absorbRatio, ingY1, ingY2, defaultY1, defaultY2 } from "./calc.js";

const L = (n) => { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const thin = { style: "thin", color: { argb: "FFB8B2A6" } };
const BORDER = { top: thin, left: thin, bottom: thin, right: thin };
const FILL = (argb) => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const F_HEAD = FILL("FFF2EFE7"), F_SEC = FILL("FFFFF6BF"), F_TOTAL = FILL("FFE3DED2"), F_KEY = FILL("FFFFDD00");
const NF_PCT = "0.0000%", NF_G = "#,##0.0000", NF_VND = "#,##0.00", NF_MONEY = "#,##0", NF_RATE = "0%";
const safeSheet = (s, used) => {
  let n = String(s || "Sheet").replace(/[\[\]:*?/\\]/g, "-").slice(0, 28) || "Sheet";
  let k = n, i = 2;
  while (used.has(k.toLowerCase())) k = n.slice(0, 25) + " " + i++;
  used.add(k.toLowerCase());
  return k;
};
const download = async (wb, name) => {
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
};
const fv = (formula, result) => ({ formula, result: Number.isFinite(result) ? result : undefined });

/**
 * opts: { recipes:[recipe], ingredients, settings, specs:[spec] (1–3), reporter, batchQty, title }
 */
export async function exportReport(opts) {
  const { recipes, ingredients, settings: st, reporter = "", batchQty = 0 } = opts;
  const specs = (opts.specs || []).slice(0, 3);
  const ingMap = new Map(ingredients.map((i) => [i.id, i]));
  const res = recipes.map((r) => calcRecipe(r, ingMap, st));
  const wb = new ExcelJS.Workbook();
  wb.creator = "R&D - Tính toán và Tối ưu Giá thành Sản phẩm";
  wb.calcProperties.fullCalcOnLoad = true;
  const used = new Set();
  const ws = wb.addWorksheet(safeSheet(opts.title || "Báo cáo chi phí", used), { views: [{ state: "frozen", xSplit: 7, ySplit: 6 }] });

  // Cột cố định: A TT · B Nguyên liệu · C Đơn vị · D Y1 · E Y2 · F Y tổng (= D × E) · G Đơn giá
  const B0 = 8; // cột H
  const bc = (b, k) => B0 + b * 3 + k; // k: 0=%,1=KL,2=giá
  const lastCol = bc(recipes.length - 1, 2);
  const srcCol = lastCol + 2;
  ws.getColumn(1).width = 7; ws.getColumn(2).width = 40; ws.getColumn(3).width = 8; ws.getColumn(4).width = 10; ws.getColumn(5).width = 10; ws.getColumn(6).width = 10; ws.getColumn(7).width = 12;
  for (let c = B0; c <= lastCol; c++) ws.getColumn(c).width = 14;
  ws.getColumn(srcCol).width = 14;

  const r0 = recipes[0];
  ws.getCell("C1").value = "BÁO CÁO PHÂN TÍCH CHI PHÍ SẢN PHẨM";
  ws.getCell("C1").font = { bold: true, size: 16 };
  ws.getCell("B2").value = "Sản phẩm"; ws.getCell("C2").value = r0.product || ""; ws.getCell("C2").font = { bold: true };
  ws.getCell("A3").value = "Ngày "; ws.getCell("B3").value = new Date(); ws.getCell("B3").numFmt = "dd/mm/yyyy";
  ws.getCell("E3").value = "Báo cáo bởi"; ws.getCell("I3").value = reporter;
  ws.getCell("B4").value = "Trọng lượng (g)"; ws.getCell("C4").value = +r0.weight || 0;
  ws.getCell("D4").value = r0.code || ""; ws.getCell("E4").value = r0.version || "";

  const Wc = (b) => `$${L(bc(b, 1))}$4`;
  recipes.forEach((r, b) => {
    ws.getCell(4, bc(b, 0)).value = "TL (g)";
    ws.getCell(4, bc(b, 1)).value = +r.weight || 0;
    ws.getCell(4, bc(b, 2)).value = [r.code, r.version].filter(Boolean).join(" ");
    ws.mergeCells(5, bc(b, 0), 5, bc(b, 2));
    const h = ws.getCell(5, bc(b, 0));
    h.value = r.name || `Công thức ${b + 1}`;
    h.font = { bold: true }; h.alignment = { horizontal: "center", wrapText: true }; h.fill = r.is_current ? F_KEY : F_SEC;
  });
  ws.getRow(5).height = 32;
  const head = ["TT", "Nguyên liệu", "Đơn vị", "Y1 — Định mức BTP", "Y2 — Định mức SX", "Y tổng (Y1 × Y2)", "Đơn giá VND/g"];
  head.forEach((t, i) => (ws.getCell(6, i + 1).value = t));
  recipes.forEach((r, b) => {
    ws.getCell(6, bc(b, 0)).value = r.mode === "gram" ? "% chai (tính)" : r.mode === "pct_total" ? "% chai" : "% syrup";
    ws.getCell(6, bc(b, 1)).value = "Khối lượng 1 chai";
    ws.getCell(6, bc(b, 2)).value = "Giá nguyên liệu vnd/g";
  });
  ws.getCell(6, srcCol).value = "Ghi chú";
  ws.getRow(6).eachCell((c) => { c.font = { bold: true }; c.fill = F_HEAD; c.alignment = { wrapText: true, vertical: "middle", horizontal: "center" }; c.border = BORDER; });
  ws.getRow(6).height = 34;

  // ---- hợp nhất các dòng nguyên liệu
  const keyOf = (l) => l.key;
  const rowsSyrup = [], rowsFiber = [], seen = new Set();
  res.forEach((rr) => rr.lines.forEach((l) => {
    if (l.part === "absorb") return;
    const k = keyOf(l);
    if (seen.has(k)) return;
    seen.add(k);
    (l.part === "fiber" ? rowsFiber : rowsSyrup).push({ key: k, name: l.label || l.name, ing: l.ing, Y1: l.Y1, Y2: l.Y2, price: l.price });
  }));
  const hasAbsorb = res.some((rr) => rr.absorb.length);
  const soakCa = [];
  res.forEach((rr) => rr.soak.lines.forEach((x) => { if (x.ing?.sub_group !== "Nước" && !soakCa.find((s) => s.ing?.id === x.ing?.id)) soakCa.push(x); }));
  const water = ingredients.find((i) => i.sub_group === "Nước") || { name: "Nước", price: 0.0225, yield_factor: 1.03 };
  const NF_Y = "0.0000";
  const yCells = (r, Y1, Y2) => {
    ws.getCell(r, 4).value = +(+Y1).toFixed(4); ws.getCell(r, 4).numFmt = NF_Y;
    ws.getCell(r, 5).value = +(+Y2).toFixed(4); ws.getCell(r, 5).numFmt = NF_Y;
    ws.getCell(r, 6).value = fv(`D${r}*E${r}`, Y1 * Y2); ws.getCell(r, 6).numFmt = NF_Y;
  };

  let row = 7;
  const secRow = (t) => { const c = ws.getCell(row, 1); c.value = t; c.font = { bold: true }; ws.getRow(row).eachCell({ includeEmpty: true }, (x, ci) => { if (ci <= lastCol) x.fill = F_SEC; }); for (let ci = 1; ci <= lastCol; ci++) ws.getCell(row, ci).fill = F_SEC; row++; };
  let tt = 1;
  const baseCells = (r, it) => {
    ws.getCell(r, 1).value = tt++;
    ws.getCell(r, 2).value = it.name;
    ws.getCell(r, 3).value = "g";
    yCells(r, it.Y1, it.Y2);
    ws.getCell(r, 7).value = it.price;
    ws.getCell(r, 7).numFmt = it.price < 1 ? "0.0000" : "#,##0.##";
  };

  secRow("Phần Syrup");
  const syrupStart = row;
  rowsSyrup.forEach((it) => { it.row = row; baseCells(row, it); row++; });
  const syrupEnd = row - 1;
  const totalSyrupRow = row++;
  ws.getCell(totalSyrupRow, 2).value = "Tổng A + B + C";
  secRow("Phần sợi yến");
  const fiberStart = row;
  rowsFiber.forEach((it) => { it.row = row; baseCells(row, it); row++; });
  const fiberEnd = row - 1;
  let absorbRow = null;
  if (hasAbsorb) {
    absorbRow = row++;
    ws.getCell(absorbRow, 1).value = tt++;
    ws.getCell(absorbRow, 2).value = "Dung dịch ngâm thấm vào (theo tỷ lệ pha nước ngâm)";
    ws.getCell(absorbRow, 3).value = "g";
    const ab0 = res.find((x) => x.absorb.length)?.absorb[0];
    yCells(absorbRow, ab0?.Y1 ?? defaultY1(st), ab0?.Y2 ?? defaultY2(st));
  }
  secRow("Nước ngâm yến");
  const soakTotalRow = row++;
  ws.getCell(soakTotalRow, 2).value = "Tổng dung dịch ngâm (= sợi × hệ số)";
  const soakStart = row;
  soakCa.forEach((x) => { x.row = row; baseCells(row, { name: x.name, Y1: x.Y1, Y2: x.Y2, price: x.price }); row++; });
  const waterRow = row++;
  baseCells(waterRow, { name: water.name + " D", Y1: ingY1(water, st), Y2: ingY2(water, st), price: +water.price || 0 });
  const soakEnd = waterRow;
  const sumCostRow = row++, soakCostRow = row++, bottleRow = row++;
  ws.getCell(sumCostRow, 1).value = "Cost";
  ws.getCell(sumCostRow, 2).value = "Tổng Syrup + sợi"; ws.getCell(soakCostRow, 2).value = "Nước ngâm yến"; ws.getCell(bottleRow, 2).value = "Tổng 1 chai";
  [sumCostRow, soakCostRow, bottleRow].forEach((r) => (ws.getCell(r, 3).value = "đ"));
  ws.getCell(row, 2).value = "Với: Y1 = định mức bán thành phẩm; Y2 = định mức sản xuất; Y tổng = Y1 × Y2; Thành tiền = Khối lượng × Y tổng × Đơn giá"; ws.getCell(row, 2).font = { italic: true, color: { argb: "FF5F5A50" } }; row++;
  const unitCostRow = row++;
  ws.getCell(unitCostRow, 2).value = "Giá thành nguyên liệu VND/ chai";
  ws.getCell(unitCostRow, 2).font = { bold: true };

  // ---- ghi từng khối công thức
  recipes.forEach((r, b) => {
    const rr = res[b];
    const P = L(bc(b, 0)), K = L(bc(b, 1)), C = L(bc(b, 2));
    const W = Wc(b);
    const lmap = new Map(rr.lines.filter((l) => l.part !== "absorb").map((l) => [keyOf(l), l]));
    const fiberP = rowsFiber.length ? `SUM(${P}${fiberStart}:${P}${fiberEnd})` : "0";
    const fiberK = rowsFiber.length ? `SUM(${K}${fiberStart}:${K}${fiberEnd})` : "0";
    const absP = absorbRow ? `${P}${absorbRow}` : "0";
    const allPct = (except) => {
      const parts = [];
      const rng = (a, z) => { if (a <= z) parts.push(`SUM(${P}${a}:${P}${z})`); };
      if (r.mode === "pct_total") {
        rng(syrupStart, except - 1); rng(except + 1, syrupEnd);
        if (rowsFiber.length) rng(fiberStart, fiberEnd);
        if (absorbRow) parts.push(`${P}${absorbRow}`);
      } else { rng(syrupStart, except - 1); rng(except + 1, syrupEnd); }
      return parts.join("-") || "0";
    };
    const allK = (except) => {
      const parts = [];
      const rng = (a, z) => { if (a <= z) parts.push(`SUM(${K}${a}:${K}${z})`); };
      rng(syrupStart, except - 1); rng(except + 1, syrupEnd);
      if (rowsFiber.length) rng(fiberStart, fiberEnd);
      if (absorbRow) parts.push(`${K}${absorbRow}`);
      return parts.join("-") || "0";
    };
    const setCost = (rw, l) => { const c = ws.getCell(`${C}${rw}`); c.value = fv(`$F${rw}*${K}${rw}*$G${rw}`, l?.cost); c.numFmt = NF_VND; };
    for (const it of rowsSyrup) {
      const l = lmap.get(it.key); const rw = it.row;
      if (!l) continue;
      const cp = ws.getCell(`${P}${rw}`), ck = ws.getCell(`${K}${rw}`);
      if (r.mode === "gram") {
        ck.value = l.balance ? fv(`${W}-${allK(rw)}`, l.grams) : l.grams;
        cp.value = fv(`${K}${rw}/${W}`, l.pct);
      } else {
        cp.value = l.balance ? fv(`1-${allPct(rw)}`, l.pct) : l.pct;
        ck.value = r.mode === "pct_total" ? fv(`${P}${rw}*${W}`, l.grams) : fv(`${P}${rw}*${W}*(1-${fiberP}-${absP})`, l.grams);
      }
      cp.numFmt = NF_PCT; ck.numFmt = NF_G;
      if (l.balance) cp.font = { italic: true };
      setCost(rw, l);
    }
    ws.getCell(`${P}${totalSyrupRow}`).value = fv(`SUM(${P}${syrupStart}:${P}${syrupEnd})`, rr.syrupPctSum);
    ws.getCell(`${K}${totalSyrupRow}`).value = fv(`SUM(${K}${syrupStart}:${K}${syrupEnd})`, rr.syrup.reduce((a, l) => a + l.grams, 0));
    ws.getCell(`${C}${totalSyrupRow}`).value = fv(`SUM(${C}${syrupStart}:${C}${syrupEnd})`, rr.syrupCost);
    ws.getCell(`${P}${totalSyrupRow}`).numFmt = NF_PCT; ws.getCell(`${K}${totalSyrupRow}`).numFmt = NF_G; ws.getCell(`${C}${totalSyrupRow}`).numFmt = NF_VND;
    for (const it of rowsFiber) {
      const l = lmap.get(it.key); const rw = it.row;
      if (!l) continue;
      const cp = ws.getCell(`${P}${rw}`), ck = ws.getCell(`${K}${rw}`);
      if (r.mode === "gram") { ck.value = l.grams; cp.value = fv(`${K}${rw}/${W}`, l.pct); }
      else { cp.value = l.pct; ck.value = fv(`${P}${rw}*${W}`, l.grams); }
      cp.numFmt = NF_PCT; ck.numFmt = NF_G;
      setCost(rw, l);
    }
    // phạm vi tỷ lệ pha nước ngâm (dùng cho giá dung dịch ngâm thấm)
    const sc = r.soak || {};
    for (const x of soakCa) {
      const mine = rr.soak.lines.find((y) => y.ing?.id === x.ing?.id);
      const isCa = (sc.calcium_id && sc.calcium_id === x.ing?.id);
      const pct = mine ? mine.pct : isCa ? +sc.calcium_pct || 0 : 0;
      const cp = ws.getCell(`${P}${x.row}`); cp.value = pct; cp.numFmt = NF_PCT;
      const ck = ws.getCell(`${K}${x.row}`); ck.value = fv(`${P}${x.row}*${K}${soakTotalRow}`, mine?.grams ?? 0); ck.numFmt = NF_G;
      setCost(x.row, mine || { cost: 0 });
    }
    const wl = rr.soak.lines.find((y) => y.ing?.sub_group === "Nước" || !soakCa.find((s) => s.ing?.id === y.ing?.id));
    const caRange = soakCa.length ? `SUM(${P}${soakStart}:${P}${waterRow - 1})` : "0";
    ws.getCell(`${P}${waterRow}`).value = fv(`1-${caRange}`, wl?.pct ?? 1); ws.getCell(`${P}${waterRow}`).numFmt = NF_PCT;
    ws.getCell(`${K}${waterRow}`).value = fv(`${P}${waterRow}*${K}${soakTotalRow}`, wl?.grams ?? 0); ws.getCell(`${K}${waterRow}`).numFmt = NF_G;
    setCost(waterRow, wl || { cost: 0 });
    const factor = rr.soak.enabled ? rr.soak.factor : 0;
    ws.getCell(`${P}${soakTotalRow}`).value = factor; ws.getCell(`${P}${soakTotalRow}`).numFmt = "0.##";
    ws.getCell(`${K}${soakTotalRow}`).value = fv(`${fiberK}*${P}${soakTotalRow}`, rr.soak.total); ws.getCell(`${K}${soakTotalRow}`).numFmt = NF_G;
    if (absorbRow) {
      const ab = rr.absorb[0];
      const ratioTxt = `((${+r.absorb?.total || 117}-${+r.absorb?.base || 20})/${+r.absorb?.base || 20})`;
      const cp = ws.getCell(`${P}${absorbRow}`), ck = ws.getCell(`${K}${absorbRow}`);
      if (ab) {
        if (r.mode === "gram") { ck.value = fv(`${fiberK}*${ratioTxt}`, ab.grams); cp.value = fv(`${K}${absorbRow}/${W}`, ab.pct); }
        else { cp.value = fv(`${fiberP}*${ratioTxt}`, ab.pct); ck.value = fv(`${P}${absorbRow}*${W}`, ab.grams); }
        const cc = ws.getCell(`${C}${absorbRow}`);
        cc.value = fv(`$F${absorbRow}*${K}${absorbRow}*SUMPRODUCT(${P}${soakStart}:${P}${soakEnd},$G${soakStart}:$G${soakEnd})`, ab.cost);
        cc.numFmt = NF_VND; cp.numFmt = NF_PCT; ck.numFmt = NF_G;
      }
    }
    const cRange = (a, z) => (a <= z ? `SUM(${C}${a}:${C}${z})` : "0");
    ws.getCell(`${C}${sumCostRow}`).value = fv(`${C}${totalSyrupRow}+${cRange(fiberStart, fiberEnd)}${absorbRow ? `+${C}${absorbRow}` : ""}`, rr.bottleCost);
    ws.getCell(`${K}${sumCostRow}`).value = fv(`${K}${totalSyrupRow}+${fiberK}${absorbRow ? `+${K}${absorbRow}` : ""}`, rr.totalGrams);
    ws.getCell(`${C}${soakCostRow}`).value = fv(`${cRange(soakStart, soakEnd)}`, rr.soak.cost);
    ws.getCell(`${C}${bottleRow}`).value = fv(`${C}${sumCostRow}+${C}${soakCostRow}`, rr.materialCost);
    ws.getCell(`${C}${unitCostRow}`).value = fv(`${C}${bottleRow}`, rr.materialCost);
    [sumCostRow, soakCostRow, bottleRow, unitCostRow].forEach((x) => (ws.getCell(`${C}${x}`).numFmt = NF_VND));
    ws.getCell(`${K}${sumCostRow}`).numFmt = NF_G;
    ws.getCell(`${C}${unitCostRow}`).font = { bold: true };
    ws.getCell(`${C}${unitCostRow}`).fill = F_KEY;
  });

  // ---- định dạng bảng nguyên liệu
  for (let r = 6; r <= unitCostRow; r++) for (let c = 1; c <= lastCol; c++) ws.getCell(r, c).border = BORDER;
  [totalSyrupRow, bottleRow].forEach((r) => { for (let c = 1; c <= lastCol; c++) { ws.getCell(r, c).fill = F_TOTAL; ws.getCell(r, c).font = { bold: true }; } });

  // ---- bao bì & giá bán
  row = unitCostRow + 2;
  const packHead = row++;
  ws.getCell(packHead, 2).value = "QUY CÁCH ĐÓNG GÓI";
  ws.getCell(packHead, 2).font = { bold: true };
  ws.getCell(packHead, srcCol).value = "Nguồn";
  recipes.forEach((_, b) => specs.forEach((s, j) => { const c = ws.getCell(packHead, bc(b, j)); c.value = s.name; c.font = { bold: true }; c.fill = F_HEAD; c.alignment = { wrapText: true, horizontal: "center" }; }));
  const matRow = row++;
  ws.getCell(matRow, 2).value = "CHI PHÍ NGUYÊN VẬT LIỆU"; ws.getCell(matRow, 2).font = { bold: true };
  const itemNames = [];
  specs.forEach((s) => (s.items || []).forEach((it) => { if (!itemNames.includes(it.name)) itemNames.push(it.name); }));
  const itemStart = row;
  itemNames.forEach((n) => {
    ws.getCell(row, 2).value = n;
    const src = specs.map((s) => s.items.find((i) => i.name === n)).find((i) => i);
    ws.getCell(row, srcCol).value = src?.source || "";
    if (src?.note) ws.getCell(row, srcCol + 1).value = src.note;
    row++;
  });
  const itemEnd = row - 1;
  const packRow = row++; ws.getCell(packRow, 2).value = "CHI PHÍ BAO BÌ"; ws.getCell(packRow, 2).font = { bold: true };
  row++;
  const ohRow = row++; ws.getCell(ohRow, 2).value = "Chi phí khấu hao & sản xuất chung";
  row++;
  const cogsRow = row++; ws.getCell(cogsRow, 2).value = "GIÁ VỐN HÀNG BÁN"; ws.getCell(cogsRow, 2).font = { bold: true };
  const mRow = row++, nppRow = row++, dlRow = row++, vatRow = row++;
  ws.getCell(mRow, 2).value = "Biên lợi nhuận kỳ vọng"; ws.getCell(nppRow, 2).value = "Chiết khấu NPP"; ws.getCell(dlRow, 2).value = "Chiết khấu đại lý"; ws.getCell(vatRow, 2).value = "Thuế suất VAT";
  row++;
  const siRow = row++, agRow = row++, csRow = row++;
  ws.getCell(siRow, 2).value = "GIÁ SALES IN NPP"; ws.getCell(agRow, 2).value = "GIÁ ĐẠI LÝ (gồm VAT)"; ws.getCell(csRow, 2).value = "GIÁ NGƯỜI TIÊU DÙNG (Gồm VAT)";
  [siRow, agRow, csRow].forEach((r) => (ws.getCell(r, 2).font = { bold: true }));
  recipes.forEach((r, b) => {
    const C = L(bc(b, 2));
    specs.forEach((s, j) => {
      const X = L(bc(b, j));
      const p = pricing(res[b].materialCost, s, st);
      ws.getCell(`${X}${matRow}`).value = fv(`$${C}$${bottleRow}`, p.material);
      itemNames.forEach((n, k) => {
        const it = s.items.find((i) => i.name === n);
        const c = ws.getCell(`${X}${itemStart + k}`);
        const per = +it?.per || 1;
        c.value = !it ? 0 : per !== 1 ? fv(`${+it.price || 0}/${per}`, (+it.price || 0) / per) : +it.price || 0;
      });
      ws.getCell(`${X}${packRow}`).value = itemNames.length ? fv(`SUM(${X}${itemStart}:${X}${itemEnd})`, p.pack) : 0;
      ws.getCell(`${X}${ohRow}`).value = +st.overhead || 0;
      ws.getCell(`${X}${cogsRow}`).value = fv(`SUM(${X}${matRow},${X}${packRow},${X}${ohRow})`, p.cogs);
      ws.getCell(`${X}${mRow}`).value = +st.margin; ws.getCell(`${X}${nppRow}`).value = +st.ck_npp; ws.getCell(`${X}${dlRow}`).value = +st.ck_dl; ws.getCell(`${X}${vatRow}`).value = +st.vat;
      [mRow, nppRow, dlRow, vatRow].forEach((x) => (ws.getCell(`${X}${x}`).numFmt = NF_RATE));
      ws.getCell(`${X}${siRow}`).value = fv(`${X}${cogsRow}/(100%-${X}${mRow})*(100%+${X}${vatRow})`, p.salesInNpp);
      ws.getCell(`${X}${agRow}`).value = fv(`${X}${csRow}*(100%-${X}${dlRow})`, p.agent);
      ws.getCell(`${X}${csRow}`).value = fv(`((${X}${cogsRow}/(100%-${X}${mRow}))/(100%-${X}${nppRow}))*(100%+${X}${vatRow})`, p.consumer);
      [matRow, ...itemNames.map((_, k) => itemStart + k), packRow, ohRow, cogsRow].forEach((x) => (ws.getCell(`${X}${x}`).numFmt = NF_VND));
      [siRow, agRow, csRow].forEach((x) => (ws.getCell(`${X}${x}`).numFmt = NF_MONEY));
    });
  });
  for (let r = packHead; r <= csRow; r++) for (let c = 2; c <= lastCol; c++) ws.getCell(r, c).border = BORDER;
  [matRow, packRow, cogsRow, csRow].forEach((r) => { for (let c = 2; c <= lastCol; c++) ws.getCell(r, c).fill = F_TOTAL; });
  const foot = csRow + 1;
  recipes.forEach((r, b) => { ws.mergeCells(foot, bc(b, 0), foot, bc(b, 2)); const c = ws.getCell(foot, bc(b, 0)); c.value = r.name; c.alignment = { horizontal: "center", wrapText: true }; c.font = { bold: true }; });
  const nb = foot + 2;
  ws.getCell(nb, 2).value = "Ghi chú chế độ tính:";
  recipes.forEach((r, b) => (ws.getCell(nb + 1 + b, 2).value = `${r.name}: ${MODES[r.mode] || r.mode}; dung dịch ngâm thấm = sợi × (${r.absorb?.total ?? 117} − ${r.absorb?.base ?? 20}) / ${r.absorb?.base ?? 20}; nước ngâm = sợi × ${r.soak?.factor ?? 20}`));

  // ---- sheet BOM cho từng công thức
  const qty = +batchQty || 0;
  if (qty > 0) recipes.forEach((r, b) => addBomSheet(wb, safeSheet("BOM " + (r.code || r.name || b + 1), used), r, res[b], qty, specs[0], st));

  const fname = `BAO CAO PHAN TICH CHI PHI - ${(r0.product || "san pham").replace(/[\\/:*?"<>|]/g, "-").slice(0, 60)}.xlsx`;
  await download(wb, fname);
}

function addBomSheet(wb, name, r, rr, qty, spec, st) {
  const ws = wb.addWorksheet(name);
  const heads = ["", "Mã BTP", "Tên BTP", "Số lượng", "Đơn vị tính BTP", "Mã Nguyên liệu", "Tên Nguyên liệu", "Đơn vị tính", "Số lượng BTP (× Y1)", "Y2 — Định mức SX", "Số lượng cần (× Y2)", "Đơn giá", "Thành tiền"];
  heads.forEach((h, i) => { if (!h) return; const c = ws.getCell(2, i + 1); c.value = h; c.font = { bold: true }; c.fill = F_HEAD; c.border = BORDER; c.alignment = { wrapText: true, horizontal: "center", vertical: "middle" }; });
  [3, 12, 30, 10, 10, 13, 45, 11, 13, 10, 15, 11, 15].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  const rows = batchBom(rr, qty, spec, st);
  const start = 3;
  rows.forEach((x, k) => {
    const rw = start + k;
    ws.getCell(rw, 6).value = x.code;
    ws.getCell(rw, 7).value = x.name;
    ws.getCell(rw, 8).value = x.unit;
    ws.getCell(rw, 9).value = +x.qty.toFixed(4); ws.getCell(rw, 9).numFmt = "#,##0.####";
    ws.getCell(rw, 10).value = +(+x.y2).toFixed(4); ws.getCell(rw, 10).numFmt = "0.0000";
    ws.getCell(rw, 11).value = fv(`I${rw}*J${rw}`, x.qtyLoss); ws.getCell(rw, 11).numFmt = "#,##0.####";
    ws.getCell(rw, 12).value = x.qty ? x.cost / x.qtyLoss : 0; ws.getCell(rw, 12).numFmt = "#,##0.####";
    ws.getCell(rw, 13).value = fv(`K${rw}*L${rw}`, x.cost); ws.getCell(rw, 13).numFmt = NF_VND;
    for (let c = 2; c <= 13; c++) ws.getCell(rw, c).border = BORDER;
  });
  const end = start + rows.length - 1;
  if (rows.length > 1) ["B", "C", "D", "E"].forEach((col) => ws.mergeCells(`${col}${start}:${col}${end}`));
  ws.getCell(`B${start}`).value = r.code || "";
  ws.getCell(`C${start}`).value = `${r.product || ""} — ${r.name || ""}`;
  ws.getCell(`D${start}`).value = qty;
  ws.getCell(`E${start}`).value = "chai";
  ["B", "C", "D", "E"].forEach((col) => (ws.getCell(`${col}${start}`).alignment = { vertical: "middle", horizontal: "center", wrapText: true }));
  const tr = end + 1;
  ws.getCell(tr, 7).value = qty === 1 ? "TỔNG CHI PHÍ 1 CHAI" : "TỔNG CHI PHÍ MẺ"; ws.getCell(tr, 7).font = { bold: true };
  ws.getCell(tr, 13).value = fv(`SUM(M${start}:M${end})`, rows.reduce((a, x) => a + x.cost, 0)); ws.getCell(tr, 13).numFmt = NF_VND; ws.getCell(tr, 13).font = { bold: true };
  ws.getCell(tr + 1, 7).value = "Chi phí / chai"; ws.getCell(tr + 1, 13).value = fv(`M${tr}/D${start}`, rows.reduce((a, x) => a + x.cost, 0) / qty); ws.getCell(tr + 1, 13).numFmt = NF_VND;
  ws.getCell(1, 2).value = `BOM — quy cách: ${spec?.name || "không bao bì"}`; ws.getCell(1, 2).font = { bold: true, size: 13 };
}

/** File mẫu chuẩn để nhập công thức */
export async function exportTemplate(ingredients, settings) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Công thức");
  const dm = wb.addWorksheet("DanhMuc");
  dm.getCell("A1").value = "Nguyên liệu"; dm.getCell("B1").value = "Mã WMS";
  ingredients.forEach((i, k) => { dm.getCell(k + 2, 1).value = i.name; dm.getCell(k + 2, 2).value = i.wms || ""; });
  ["Syrup", "Sợi", "Ngâm thấm"].forEach((t, k) => (dm.getCell(k + 2, 4).value = t));
  ["% syrup (trừ phần sợi yến)", "% trên tổng chai", "Gram / chai"].forEach((t, k) => (dm.getCell(k + 2, 5).value = t));
  dm.state = "hidden";
  ws.getCell("A1").value = "MAU_CHUAN_RD"; ws.getCell("A1").font = { color: { argb: "FFB8B2A6" }, size: 8 };
  ws.getCell("C1").value = "MẪU NHẬP CÔNG THỨC — R&D"; ws.getCell("C1").font = { bold: true, size: 14 };
  const info = [
    ["Sản phẩm", "NƯỚC YẾN THẬT NUTRINEST KHÔNG ĐƯỜNG"], ["Mã công thức", "R&D-CT-"], ["Phiên bản", "v01"], ["Ngày", new Date()],
    ["Trọng lượng (g)", settings.default_weight || 72], ["Chế độ tính", "% syrup (trừ phần sợi yến)"],
    ["Hệ số ngâm thấm - tổng", settings.absorb_total ?? 117], ["Hệ số ngâm thấm - gốc", settings.absorb_base ?? 20],
    ["Hệ số nước ngâm yến", settings.soak_factor ?? 20], ["Canxi ngâm yến", ingredients.find((i) => /galaxium/i.test(i.name))?.name || ""],
    ["Tỷ lệ canxi ngâm", settings.soak_calcium_pct ?? 0.01],
  ];
  info.forEach(([k, v], i) => {
    const r = 3 + i;
    ws.getCell(r, 1).value = k; ws.getCell(r, 1).font = { bold: true };
    ws.mergeCells(r, 2, r, 3);
    ws.getCell(r, 2).value = v; ws.getCell(r, 2).border = BORDER;
  });
  ws.getCell("B6").numFmt = "dd/mm/yyyy";
  ws.getCell("B13").numFmt = "0.00%";
  ws.getCell("B8").dataValidation = { type: "list", allowBlank: false, formulae: ["DanhMuc!$E$2:$E$4"] };
  ws.getCell("B12").dataValidation = { type: "list", allowBlank: true, formulae: [`DanhMuc!$A$2:$A$${ingredients.length + 1}`] };
  const H = 15;
  ["Nhóm", "Phần", "Nguyên liệu", "Mã WMS", "Cân bằng (x)", "CT1 - tên công thức", "CT2 - tên công thức", "CT3 - tên công thức"].forEach((t, i) => {
    const c = ws.getCell(H, i + 1); c.value = t; c.font = { bold: true }; c.fill = F_HEAD; c.border = BORDER; c.alignment = { wrapText: true, horizontal: "center" };
  });
  ws.getCell(H - 1, 6).value = "Nhập tỷ lệ dạng % (vd 0,35%) hoặc số gram nếu chọn chế độ Gram / chai. Thêm cột CT4, CT5… nếu cần.";
  ws.getCell(H - 1, 6).font = { italic: true, color: { argb: "FF5F5A50" } };
  const sample = [
    ["A", "Syrup", "Thành phần tạo sánh", "", "", 0.0035], ["A", "Syrup", "Thành phần tạo mạng", "", "", 0.0004], ["A", "Syrup", "Trisodium citrate", "", "", 0.0006],
    ["A", "Syrup", "Nước A", "", "x", null], ["B", "Syrup", "Steviarome 5000", "", "", 0.00005], ["B", "Syrup", "Sucralose", "", "", 0.00016],
    ["B", "Syrup", "DL-Alanine", "", "", 0.0003], ["B", "Syrup", "ACK", "", "", 0.000001], ["B", "Syrup", "Erythritol", "", "", 0.0005],
    ["B", "Syrup", "Nước B", "", "", 0.03], ["C", "Syrup", "Canxi - Galaxium pearls", "", "", 0.001], ["C", "Syrup", "Hương yến", "", "", 0.0006],
    ["C", "Syrup", "Nước C", "", "", 0.03], ["D", "Sợi", "Yến vụn", "", "", 0.01], ["D", "Ngâm thấm", "Dung dịch ngâm thấm vào", "", "", null],
  ];
  for (let k = 0; k < 40; k++) {
    const r = H + 1 + k;
    const s = sample[k];
    if (s) s.forEach((v, i) => { if (v !== null && v !== "") ws.getCell(r, i + 1).value = v; });
    ws.getCell(r, 1).dataValidation = { type: "list", allowBlank: true, formulae: ['"A,B,C,D,E"'] };
    ws.getCell(r, 2).dataValidation = { type: "list", allowBlank: true, formulae: ["DanhMuc!$D$2:$D$4"] };
    ws.getCell(r, 3).dataValidation = { type: "list", allowBlank: true, showErrorMessage: false, formulae: [`DanhMuc!$A$2:$A$${ingredients.length + 1}`] };
    ws.getCell(r, 5).dataValidation = { type: "list", allowBlank: true, formulae: ['"x"'] };
    for (let c = 1; c <= 8; c++) { ws.getCell(r, c).border = BORDER; if (c >= 6) ws.getCell(r, c).numFmt = "0.0000%"; }
  }
  [7, 12, 34, 12, 11, 18, 18, 18].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  ws.getColumn(1).width = 24;
  await download(wb, "MAU NHAP CONG THUC - R&D.xlsx");
}
