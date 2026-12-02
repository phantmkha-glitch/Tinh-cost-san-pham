// =====================================================================
//  ĐỌC FILE EXCEL CÔNG THỨC MẪU (đọc thông minh nhiều cấu trúc)
//  - Mẫu chuẩn của app (có ô "MAU_CHUAN_RD")
//  - Mẫu lab test (1 cột "Tỷ lệ (%)", phần ngâm yến bên dưới)
//  - Mẫu nhiều cột thử nghiệm (BASE, DT8, DT9…), mỗi cột "TỶ LỆ" = 1 công thức
// =====================================================================
import { uid } from "./calc.js";

export const norm = (s) =>
  String(s ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "d")
    .replace(/[​]/g, "").toLowerCase().replace(/\(.*?\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

/** Ghép tên NL trong file với danh mục */
export function matchIngredient(name, ingredients) {
  const n = norm(name);
  if (!n) return null;
  if (/^nuoc( [a-z])?\b/.test(n)) return ingredients.find((i) => i.sub_group === "Nước") || null;
  const keys = (i) => [i.name, ...(i.aliases || [])].map(norm).filter(Boolean);
  for (const i of ingredients) if (keys(i).includes(n)) return i;
  for (const i of ingredients) if (keys(i).some((k) => k.length > 2 && (n.startsWith(k) || k.startsWith(n)))) return i;
  const tok = new Set(n.split(" ").filter((t) => t.length > 1));
  let best = null, bestScore = 0;
  for (const i of ingredients) {
    for (const k of keys(i)) {
      const kt = new Set(k.split(" ").filter((t) => t.length > 1));
      const inter = [...tok].filter((t) => kt.has(t)).length;
      const score = inter / Math.max(1, Math.min(tok.size, kt.size));
      if (score > bestScore) { bestScore = score; best = i; }
    }
  }
  return bestScore >= 0.6 ? best : null;
}

const cellText = (c) => {
  const v = c?.master ? c.master.value : c?.value;
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return "";
  if (typeof v === "object") {
    if (v.richText) return v.richText.map((t) => t.text).join("");
    if ("result" in v) return typeof v.result === "string" ? v.result : "";
    if (v.text) return v.text;
    return "";
  }
  return typeof v === "string" ? v : "";
};
const cellNum = (c) => {
  const v = c?.value;
  if (typeof v === "number") return { n: v };
  if (v && typeof v === "object") {
    if (typeof v.result === "number") return { n: v.result, f: v.formula || v.sharedFormula };
    if (v.result && v.result.error) return { err: v.result.error, f: v.formula || v.sharedFormula };
    if (v.error) return { err: v.error };
    if (v.formula || v.sharedFormula) return { err: "Chưa tính", f: v.formula || v.sharedFormula };
  }
  if (typeof v === "string") {
    const t = v.trim().replace(",", ".");
    if (t && !isNaN(+t)) return { n: +t };
  }
  return null;
};
const cellDate = (c) => (c?.value instanceof Date ? c.value : c?.value?.result instanceof Date ? c.value.result : null);
const formulaOf = (c) => {
  const v = c?.value;
  return v && typeof v === "object" ? v.formula || v.sharedFormula || "" : "";
};

const SKIP_RE = /^(tong|dinh muc|dung dich syrup|qui doi|quy doi|khoi luong|a b c?$|thanh phan$|i thanh phan)/;
const FIBER_RE = /(yen vun|yen tho|yen soi|soi trung|trung thao|soi yen)/;
const ABSORB_RE = /ngam tham/;

function parseStandard(ws, file) {
  // Mẫu chuẩn: hàng thông tin B3..B12, bảng từ hàng 15
  const info = {};
  ws.eachRow((row) => {
    const k = norm(cellText(row.getCell(1)));
    if (k) info[k] = row.getCell(2);
  });
  const hdrRow = (() => { let h = 0; ws.eachRow((row, i) => { if (norm(cellText(row.getCell(1))) === "nhom" && !h) h = i; }); return h; })();
  if (!hdrRow) return [];
  const hdr = ws.getRow(hdrRow);
  const variants = [];
  for (let c = 6; c <= ws.columnCount; c++) { const t = cellText(hdr.getCell(c)).trim(); if (t) variants.push({ c, name: t }); }
  const g = (k) => info[k];
  const modeTxt = norm(cellText(g("che do tinh")));
  const mode = modeTxt.includes("gram") ? "gram" : modeTxt.includes("tong") ? "pct_total" : "pct_syrup";
  const out = [];
  for (const v of variants) {
    const lines = [];
    for (let r = hdrRow + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const name = cellText(row.getCell(3)).trim();
      if (!name) continue;
      const partTxt = norm(cellText(row.getCell(2)));
      const part = partTxt.includes("ngam") ? "absorb" : partTxt.includes("soi") ? "fiber" : "syrup";
      const cn = cellNum(row.getCell(v.c));
      const bal = norm(cellText(row.getCell(5))) === "x";
      if (!cn && !bal && part !== "absorb") continue;
      lines.push({ uid: uid(), group: cellText(row.getCell(1)).trim(), part, raw_name: name, raw_wms: cellText(row.getCell(4)).trim() || String(cellNum(row.getCell(4))?.n ?? ""), value: cn?.n ?? null, balance: bal, err: cn?.err });
    }
    out.push({
      product: cellText(g("san pham")), name: v.name, code: cellText(g("ma cong thuc")), version: cellText(g("phien ban")),
      date: cellDate(g("ngay")) || null, weight: cellNum(g("trong luong"))?.n ?? null, mode,
      absorb: { total: cellNum(g("he so ngam tham tong"))?.n ?? 117, base: cellNum(g("he so ngam tham goc"))?.n ?? 20 },
      soak: { factor: cellNum(g("he so nuoc ngam yen"))?.n ?? 20, calcium_pct: cellNum(g("ty le canxi ngam"))?.n ?? 0.01, calcium_name: cellText(g("canxi ngam yen")), enabled: true },
      lines, source_file: file, source_sheet: ws.name,
    });
  }
  return out;
}

function parseSmart(ws, file) {
  // 1) tìm các cột "Tỷ lệ"
  let hr = 0; const ratioCols = [];
  ws.eachRow((row, r) => {
    if (hr) return;
    row.eachCell({ includeEmpty: false }, (c, col) => {
      if (/^ty le\b/.test(norm(cellText(c)))) ratioCols.push(col);
    });
    if (ratioCols.length) hr = r;
  });
  if (!hr) return [];
  const firstRatio = Math.min(...ratioCols);
  // 2) cột tên NL = cột bên trái có nhiều chữ nhất
  let nameCol = 0, best = -1;
  for (let c = 1; c < firstRatio; c++) {
    let n = 0;
    for (let r = hr + 1; r <= Math.min(ws.rowCount, hr + 40); r++) { const t = cellText(ws.getRow(r).getCell(c)); if (t && t.length > 2) n++; }
    if (n > best) { best = n; nameCol = c; }
  }
  // dòng ngay dưới tiêu đề hàng (vd: hàng 4 'I. THÀNH PHẦN' trong mẫu 1) có thể nằm cùng hàng tiêu đề
  const groupCol = nameCol > 1 ? nameCol - 1 : 0;
  // 3) thông tin chung
  let product = "", date = null, weight = null;
  for (let r = 1; r < hr; r++) {
    const row = ws.getRow(r);
    row.eachCell({ includeEmpty: false }, (c, col) => {
      const t = cellText(c).trim();
      const d = cellDate(c);
      if (d && !date) date = d;
      const tn = norm(t);
      if (/^san pham/.test(tn)) { const nx = cellText(row.getCell(col + 1)).trim(); if (nx) product = product || nx; }
      else if (t && !product && r === 1 && t.length > 6) product = t;
      if (/trong luong/.test(tn)) { const nn = cellNum(row.getCell(col + 1)); if (nn?.n) weight = nn.n; }
      const nn = cellNum(c);
      if (!weight && nn?.n && nn.n > 5 && nn.n < 5000 && !d && r > 1) weight = nn.n;
    });
  }
  // 4) mỗi cột tỷ lệ = 1 công thức
  const variants = ratioCols.map((col) => {
    let name = "";
    for (let r = hr - 1; r >= 1 && !name; r--) {
      const c = ws.getRow(r).getCell(col);
      const t = cellText(c).trim();
      if (t && !cellDate(c)) name = t;
    }
    if (!name) { const t = cellText(ws.getRow(hr - 1 || 1).getCell(col - 1)).trim(); name = t; }
    return { col, name: name || `Cột ${col}` };
  });
  if (variants.length === 1 && product && variants[0].name === product) variants[0].name = cellText(ws.getRow(2).getCell(nameCol)).trim() || variants[0].name;

  const out = [];
  for (const v of variants) {
    const lines = [];
    let inSoak = false, group = "", soakFactor = 20, calciumPct = null, calciumName = "", absorb = { total: 117, base: 20 };
    for (let r = hr + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const gtxt = groupCol ? cellText(row.getCell(groupCol)).trim() : "";
      const ntxt = cellText(row.getCell(nameCol)).trim();
      const rowTxt = norm(gtxt + " " + ntxt + " " + cellText(row.getCell(1)) + " " + cellText(row.getCell(2)));
      if (/ngam yen/.test(rowTxt) && !ABSORB_RE.test(rowTxt)) inSoak = true;
      if (gtxt && gtxt.length <= 2) group = gtxt;
      const n = norm(ntxt);
      if (!ntxt || SKIP_RE.test(n)) {
        // hệ số nước ngâm: "Tổng dung dịch cần" = sợi * 20
        if (inSoak) {
          row.eachCell((c) => { const f = formulaOf(c); const m = f.match(/\*\s*(\d+(?:\.\d+)?)\s*$/); if (m) soakFactor = +m[1]; });
        }
        continue;
      }
      const cn = cellNum(row.getCell(v.col));
      const f = formulaOf(row.getCell(v.col));
      if (inSoak) {
        if (!/^nuoc/.test(n) && cn?.n) { calciumPct = cn.n; calciumName = ntxt; }
        continue;
      }
      const part = ABSORB_RE.test(n) ? "absorb" : FIBER_RE.test(n) && !/chat tao soi/.test(n) ? "fiber" : "syrup";
      if (part === "absorb") {
        const m = f.match(/\(\s*(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*\)\s*\/\s*(\d+(?:\.\d+)?)/);
        if (m) absorb = { total: +m[1], base: +m[3] };
      }
      const balance = part === "syrup" && /^=?\s*1\s*-/.test(f.replace(/^=/, ""));
      if (!cn && part !== "absorb" && !balance) continue; // dòng trống / tiêu đề nhóm (vd Isomalt không dùng, "YẾN THÔ")
      lines.push({ uid: uid(), group, part, raw_name: ntxt.replace(/\s+/g, " "), value: cn?.n ?? null, balance, err: cn?.err && !balance ? cn.err : undefined });
    }
    // chế độ: tổng mọi thành phần ≈ 100% → % trên tổng chai
    const total = lines.reduce((s, l) => s + (l.value || 0), 0);
    const mode = Math.abs(total - 1) < 0.003 ? "pct_total" : "pct_syrup";
    out.push({
      product, name: v.name, code: "", version: "", date, weight, mode, absorb,
      soak: { factor: soakFactor, calcium_pct: calciumPct ?? 0.01, calcium_name: calciumName, enabled: true },
      lines, source_file: file, source_sheet: ws.name,
    });
  }
  return out;
}

/** Đọc 1 file → danh sách công thức nháp */
export async function parseWorkbook(file) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const out = [];
  wb.eachSheet((ws) => {
    if (!ws.rowCount) return;
    let std = false;
    ws.eachRow((row) => row.eachCell((c) => { if (cellText(c) === "MAU_CHUAN_RD") std = true; }));
    const recs = std ? parseStandard(ws, file.name) : parseSmart(ws, file.name);
    out.push(...recs.filter((r) => r.lines.length));
  });
  return out;
}

/** Gắn NL danh mục cho từng dòng, điền giá trị mặc định */
export function resolveDraft(d, ingredients, settings) {
  const byWms = new Map(ingredients.filter((i) => i.wms).map((i) => [String(i.wms), i]));
  const r = {
    id: "ct_" + uid(),
    product: d.product || "",
    name: d.name || "",
    code: d.code || "",
    version: d.version || "v01",
    date: d.date ? new Date(d.date).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
    weight: d.weight || settings.default_weight || 72,
    mode: d.mode || "pct_syrup",
    absorb: d.absorb || { total: settings.absorb_total, base: settings.absorb_base },
    soak: { factor: d.soak?.factor ?? settings.soak_factor, calcium_pct: d.soak?.calcium_pct ?? settings.soak_calcium_pct, calcium_id: null, enabled: d.soak?.enabled !== false },
    lines: d.lines.map((l) => {
      const ing = (l.raw_wms && byWms.get(String(l.raw_wms))) || (l.part === "absorb" ? null : matchIngredient(l.raw_name, ingredients));
      return { ...l, ingredient_id: ing?.id || null, matched: !!ing };
    }),
    source: "import", source_file: d.source_file, source_sheet: d.source_sheet,
    status: "draft", is_current: false, note: "",
  };
  const ca = d.soak?.calcium_name ? matchIngredient(d.soak.calcium_name, ingredients) : null;
  const caLine = r.lines.find((l) => ingredients.find((i) => i.id === l.ingredient_id)?.sub_group === "Canxi");
  r.soak.calcium_id = ca?.id || caLine?.ingredient_id || ingredients.find((i) => /galaxium/i.test(i.name))?.id || null;
  return r;
}
