// =====================================================================
//  BỘ MÁY TÍNH GIÁ THÀNH
//  3 chế độ tính cho mỗi công thức:
//   - pct_syrup : % syrup × trọng lượng × (100% − %sợi − %dung dịch ngâm thấm)  (như file báo cáo)
//   - pct_total : % × trọng lượng chai (tổng mọi thành phần = 100%)            (như file mẫu nhập)
//   - gram      : nhập thẳng số gram / chai
//  Phần (part) của mỗi dòng: syrup | fiber (sợi yến, trùng thảo…) | absorb (dung dịch ngâm thấm)
// =====================================================================

export const MODES = {
  pct_syrup: "% syrup (trừ phần sợi yến)",
  pct_total: "% trên tổng chai",
  gram: "Gram / chai (tự nhập)",
};
export const PARTS = { syrup: "Syrup", fiber: "Sợi (yến…)", absorb: "Dung dịch ngâm thấm" };

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const num = (v, d = 0) => (v === null || v === undefined || v === "" || isNaN(+v) ? d : +v);

// ---------------------------------------------------------------- định mức
//  Y1 = định mức bán thành phẩm (yield_factor), Y2 = định mức sản xuất (y2)
//  Y tổng = Y1 × Y2 ; lượng nguyên liệu cần = gram trong chai × Y tổng
//  Dữ liệu cũ chỉ có "hao hụt" (loss_pct) → Y2 = 1 / (1 − hao hụt), làm tròn 4 số lẻ
const r4 = (x) => Math.round(x * 1e4) / 1e4;
export const lossToY2 = (loss) => (num(loss) >= 1 ? 1 : r4(1 / (1 - num(loss))));
export const defaultY1 = (st = {}) => num(st.default_yield, 1.03);
export const defaultY2 = (st = {}) =>
  st.default_y2 !== null && st.default_y2 !== undefined && st.default_y2 !== "" ? num(st.default_y2, 1.0101) : lossToY2(num(st.default_loss, 0.01));
export const ingY1 = (ing, st = {}) => num(ing?.yield_factor, defaultY1(st));
export function ingY2(ing, st = {}) {
  if (ing && ing.y2 !== null && ing.y2 !== undefined && ing.y2 !== "") return num(ing.y2, defaultY2(st));
  if (ing && ing.loss_pct !== null && ing.loss_pct !== undefined && ing.loss_pct !== "") return lossToY2(ing.loss_pct);
  return defaultY2(st);
}
export const ingYTotal = (ing, st = {}) => ingY1(ing, st) * ingY2(ing, st);

export function absorbRatio(r) {
  const a = r.absorb || {};
  const base = num(a.base, 20) || 20;
  return (num(a.total, 117) - base) / base;
}

export function soakPrice(r, ingMap, water) {
  const s = r.soak || {};
  const c = num(s.calcium_pct, 0);
  const ca = ingMap.get(s.calcium_id);
  return c * num(ca?.price) + (1 - c) * num(water?.price);
}

export function findWater(ingredients) {
  return ingredients.find((i) => i.sub_group === "Nước" || /^nước$/i.test(i.name)) || { price: 0.0225, yield_factor: 1.03, name: "Nước" };
}

/** Tính toàn bộ chi phí nguyên liệu cho 1 chai */
export function calcRecipe(r, ingredients, settings = {}) {
  const ingMap = ingredients instanceof Map ? ingredients : new Map(ingredients.map((i) => [i.id, i]));
  const all = [...ingMap.values()];
  const water = findWater(all);
  const W = num(r.weight, 0);
  const mode = r.mode || "pct_syrup";
  const ratio = absorbRatio(r);
  const warnings = [];
  const lines = (r.lines || []).map((l) => ({ ...l }));
  const yOf = (ing) => { const Y1 = ingY1(ing, settings), Y2 = ingY2(ing, settings); return { Y1, Y2, Y: Y1 * Y2 }; };

  for (const l of lines) {
    l.ing = ingMap.get(l.ingredient_id) || null;
    l.name = l.part === "absorb" ? "Dung dịch ngâm thấm vào" : l.ing ? l.ing.name : l.raw_name || "(chưa chọn NL)";
    // l.yield / l.y2: ghi đè riêng cho dòng công thức (để trống = lấy theo nguyên liệu)
    l.Y1 = num(l.yield, ingY1(l.ing, settings));
    l.Y2 = num(l.y2, ingY2(l.ing, settings));
    l.Y = l.Y1 * l.Y2; // Y tổng
    if (l.part === "absorb") {
      l.price = soakPrice(r, ingMap, water);
    } else {
      l.price = l.ing ? num(l.ing.price, 0) : 0;
      if (!l.ing) warnings.push(`Dòng "${l.raw_name || "?"}" chưa ghép nguyên liệu`);
      else if (l.ing.price === null || l.ing.price === undefined || l.ing.price === "") warnings.push(`${l.ing.name} chưa có giá`);
    }
  }
  // khoá duy nhất cho mỗi dòng (cùng NL xuất hiện nhiều lần, vd Nước A/B/C) + nhãn hiển thị
  const seen = new Map();
  for (const l of lines) {
    const base = (l.ingredient_id || "raw:" + (l.raw_name || "")) + "|" + (l.part || "syrup");
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    l.key = base + "|" + n;
    const isWater = l.ing && l.ing.sub_group === "Nước";
    l.label = isWater && l.raw_name ? l.raw_name.replace(/\s*\(.*\)\s*$/, "") : l.name;
    if (isWater && !l.raw_name) l.label = l.name + (l.balance ? " (cân bằng)" : n ? ` ${n + 1}` : "");
  }
  const syrup = lines.filter((l) => l.part === "syrup" || !l.part);
  const fiber = lines.filter((l) => l.part === "fiber");
  const absorb = lines.filter((l) => l.part === "absorb");
  const bal = syrup.find((l) => l.balance);

  let fiberPct = 0, absorbPct = 0, syrupMass = W;
  if (mode === "gram") {
    const fiberG = fiber.reduce((s, l) => s + num(l.value), 0);
    fiber.forEach((l) => (l.grams = num(l.value)));
    absorb.forEach((l) => (l.grams = fiberG * ratio));
    const absorbG = fiberG * ratio * (absorb.length ? 1 : 0);
    syrup.forEach((l) => { if (!l.balance) l.grams = num(l.value); });
    if (bal) bal.grams = W - fiberG - absorbG - syrup.filter((l) => !l.balance).reduce((s, l) => s + l.grams, 0);
    lines.forEach((l) => (l.pct = W ? l.grams / W : 0));
    fiberPct = W ? fiberG / W : 0;
    absorbPct = W ? absorbG / W : 0;
    syrupMass = W - fiberG - absorbG;
  } else if (mode === "pct_total") {
    fiber.forEach((l) => (l.pct = num(l.value)));
    fiberPct = fiber.reduce((s, l) => s + l.pct, 0);
    absorb.forEach((l) => (l.pct = fiberPct * ratio));
    absorbPct = absorb.length ? fiberPct * ratio : 0;
    syrup.forEach((l) => { if (!l.balance) l.pct = num(l.value); });
    if (bal) bal.pct = 1 - lines.filter((l) => l !== bal).reduce((s, l) => s + num(l.pct), 0);
    lines.forEach((l) => (l.grams = l.pct * W));
    syrupMass = W * (1 - fiberPct - absorbPct);
  } else {
    fiber.forEach((l) => (l.pct = num(l.value)));
    fiberPct = fiber.reduce((s, l) => s + l.pct, 0);
    absorb.forEach((l) => (l.pct = fiberPct * ratio));
    absorbPct = absorb.length ? fiberPct * ratio : 0;
    syrupMass = W * (1 - fiberPct - absorbPct);
    syrup.forEach((l) => { if (!l.balance) l.pct = num(l.value); });
    if (bal) bal.pct = 1 - syrup.filter((l) => l !== bal).reduce((s, l) => s + l.pct, 0);
    syrup.forEach((l) => (l.grams = l.pct * syrupMass));
    fiber.forEach((l) => (l.grams = l.pct * W));
    absorb.forEach((l) => (l.grams = l.pct * W));
  }
  if (bal && (bal.pct < -1e-9 || bal.grams < -1e-9)) warnings.push(`${bal.name} (cân bằng) bị âm — tổng tỷ lệ vượt 100%`);

  for (const l of lines) l.cost = num(l.grams) * l.Y * l.price;

  // Phần nước ngâm yến (dung dịch ngâm sợi)
  const s = r.soak || {};
  const fiberGrams = fiber.reduce((a, l) => a + num(l.grams), 0);
  const soak = { enabled: s.enabled !== false && fiberGrams > 0, factor: num(s.factor, 20), lines: [], total: 0, cost: 0 };
  if (soak.enabled) {
    soak.total = fiberGrams * soak.factor;
    const c = num(s.calcium_pct, 0);
    const ca = ingMap.get(s.calcium_id);
    if (ca && c > 0) soak.lines.push({ name: ca.name, ing: ca, pct: c, grams: c * soak.total, ...yOf(ca), price: num(ca.price) });
    soak.lines.push({ name: water.name || "Nước", ing: water, pct: 1 - (ca ? c : 0), grams: (1 - (ca ? c : 0)) * soak.total, ...yOf(water), price: num(water.price) });
    soak.lines.forEach((x) => (x.cost = x.grams * x.Y * x.price));
    soak.cost = soak.lines.reduce((a, x) => a + x.cost, 0);
  }

  const sum = (arr, k) => arr.reduce((a, l) => a + num(l[k]), 0);
  const syrupCost = sum(syrup, "cost"), fiberCost = sum(fiber, "cost"), absorbCost = sum(absorb, "cost");
  const bottleCost = syrupCost + fiberCost + absorbCost;
  const sweetness = W ? lines.reduce((a, l) => a + num(l.grams) * num(l.ing?.sweetness), 0) / W : 0;

  return {
    W, mode, ratio, lines, syrup, fiber, absorb, soak, warnings,
    fiberPct, absorbPct, syrupMass,
    syrupPctSum: sum(syrup, "pct"), totalGrams: sum(lines, "grams"),
    syrupCost, fiberCost, absorbCost, bottleCost,
    materialCost: bottleCost + soak.cost,
    sweetness, // % tương đương đường kính trong thành phẩm
  };
}

/** Chi phí bao bì của 1 quy cách (đ / chai) */
export function packCost(spec) {
  return (spec?.items || []).reduce((a, it) => a + num(it.price) / (num(it.per, 1) || 1), 0);
}

/** Giá vốn và giá bán theo công thức trong file báo cáo */
export function pricing(materialCost, spec, st = {}) {
  const pack = packCost(spec);
  const overhead = num(st.overhead, 500);
  const m = num(st.margin, 0.4), npp = num(st.ck_npp, 0.23), dl = num(st.ck_dl, 0.18), vat = num(st.vat, 0.1);
  const cogs = materialCost + pack + overhead;
  const salesInNpp = (cogs / (1 - m)) * (1 + vat);
  const consumer = (cogs / (1 - m) / (1 - npp)) * (1 + vat);
  const agent = consumer * (1 - dl);
  return { material: materialCost, pack, overhead, cogs, salesInNpp, consumer, agent };
}

/** BOM theo mẻ sản xuất (số chai) */
export function batchBom(res, qty, spec, settings = {}) {
  // qty = số lượng bán thành phẩm (đã × Y1); qtyLoss = số lượng cần cho sản xuất (× Y2)
  const rows = [];
  const add = (code, name, unit, perUnit, y2, price) => {
    const q = perUnit * qty;
    rows.push({ code, name, unit, perUnit, qty: q, y2, qtyLoss: q * y2, cost: q * y2 * price });
  };
  for (const l of res.lines) {
    if (l.part === "absorb") continue;
    add(l.ing?.wms || "", l.name, l.ing?.unit || "Gram", num(l.grams) * l.Y1, l.Y2, l.price);
  }
  // dung dịch ngâm thấm + nước ngâm: quy về canxi + nước
  const mix = new Map();
  const pushMix = (ing, g, Y) => { if (!ing) return; const k = ing.id || ing.name; const o = mix.get(k) || { ing, g: 0 }; o.g += g * Y; mix.set(k, o); };
  const ca = res.soak.lines.find((x) => x.ing && x.ing.sub_group !== "Nước");
  const w = res.soak.lines.find((x) => !ca || x !== ca);
  const absorbG = res.absorb.reduce((a, l) => a + num(l.grams), 0);
  const absorbY1 = res.absorb[0]?.Y1 || defaultY1(settings);
  if (absorbG > 0) {
    const c = ca ? ca.pct : 0;
    if (ca) pushMix(ca.ing, absorbG * c, absorbY1);
    if (w) pushMix(w.ing, absorbG * (1 - c), absorbY1);
  }
  for (const x of res.soak.lines) pushMix(x.ing, x.grams, x.Y1);
  for (const { ing, g } of mix.values()) add(ing.wms || "", `${ing.name} (ngâm yến)`, ing.unit || "Gram", g, ingY2(ing, settings), num(ing.price));
  for (const it of spec?.items || []) {
    if (!num(it.price)) continue;
    add(it.wms || "", it.name, it.unit || "Cái", 1 / (num(it.per, 1) || 1), ingY2(it, settings), num(it.price));
  }
  return rows;
}

// --------------------------------------------------- định dạng số kiểu VN
export const fmt = (v, d = 0) =>
  v === null || v === undefined || isNaN(v) ? "—" : Number(v).toLocaleString("vi-VN", { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtSmart = (v) => {
  if (v === null || v === undefined || isNaN(v)) return "—";
  const a = Math.abs(v);
  const d = a === 0 ? 0 : a >= 100 ? 0 : a >= 1 ? 2 : a >= 0.01 ? 4 : 6;
  return Number(v).toLocaleString("vi-VN", { maximumFractionDigits: d });
};
export const fmtPct = (v, d = 3) => (v === null || v === undefined || isNaN(v) ? "—" : (v * 100).toLocaleString("vi-VN", { maximumFractionDigits: d }) + "%");
export const parseNum = (s) => {
  if (typeof s === "number") return s;
  if (s === null || s === undefined) return NaN;
  let t = String(s).trim().replace(/\s/g, "");
  if (!t) return NaN;
  const pct = t.endsWith("%");
  t = t.replace(/%$/, "");
  // "1.234,5" -> 1234.5 ; "0,0035" -> 0.0035 ; "1.5" -> 1.5
  if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "").replace(",", ".");
  else if (t.includes(",")) t = t.replace(",", ".");
  const n = parseFloat(t);
  return pct ? n / 100 : n;
};
export const fmtDate = (d) => {
  if (!d) return "";
  const x = new Date(d);
  if (isNaN(x)) return String(d);
  return `${String(x.getDate()).padStart(2, "0")}/${String(x.getMonth() + 1).padStart(2, "0")}/${x.getFullYear()}`;
};
