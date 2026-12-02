// =====================================================================
//  TỐI ƯU CÔNG THỨC
//  Ràng buộc: min/max từng NL · chỉ thay NL cùng nhóm thay thế · giữ độ ngọt tương đương
//  Trả về 3 phương án: Thận trọng · Tối ưu trong giới hạn · Thay thế NL + tối ưu
// =====================================================================
import { calcRecipe, uid } from "./calc.js";

const clone = (o) => JSON.parse(JSON.stringify(o));
const num = (v, d = 0) => (v === null || v === undefined || v === "" || isNaN(+v) ? d : +v);

/** Giới hạn mặc định cho từng dòng có thể thay đổi */
export function defaultBounds(recipe, ingMap, settings) {
  const range = num(settings.default_range, 0.2);
  const pctMode = recipe.mode !== "gram";
  return (recipe.lines || []).map((l) => {
    const ing = ingMap.get(l.ingredient_id);
    const v = num(l.value);
    const fixedPart = l.part === "absorb" || l.balance;
    let lo = v * (1 - range), hi = v * (1 + range);
    if (pctMode && ing && ing.min_pct !== null && ing.min_pct !== undefined && ing.min_pct !== "") lo = num(ing.min_pct);
    if (pctMode && ing && ing.max_pct !== null && ing.max_pct !== undefined && ing.max_pct !== "") hi = num(ing.max_pct);
    if (l.min !== undefined && l.min !== null && l.min !== "") lo = num(l.min);
    if (l.max !== undefined && l.max !== null && l.max !== "") hi = num(l.max);
    return {
      uid: l.uid,
      variable: !fixedPart && v > 0 && !l.locked,
      lo: Math.max(0, Math.min(lo, v)),
      hi: Math.max(hi, v),
      allowSub: !fixedPart && !!ing?.sub_group && ing.sub_group !== "Nước" && ing.sub_group !== "Yến",
    };
  });
}

function evalRecipe(r, ingMap, st) {
  const res = calcRecipe(r, ingMap, st);
  return { cost: res.materialCost, sweet: res.sweetness, res };
}

/** Giải bài toán tuyến tính 1 ràng buộc (độ ngọt) + giới hạn hộp — tham lam theo chi phí/đơn vị ngọt */
function solveLinear(recipe, bounds, ingMap, st) {
  const base = evalRecipe(recipe, ingMap, st);
  const vars = [];
  recipe.lines.forEach((l, i) => {
    const b = bounds.find((x) => x.uid === l.uid);
    if (!b || !b.variable) return;
    const x0 = num(l.value);
    const h = Math.max(Math.abs(x0) * 1e-3, 1e-9);
    const r2 = clone(recipe);
    r2.lines[i].value = x0 + h;
    const e = evalRecipe(r2, ingMap, st);
    const sweetIng = num(ingMap.get(l.ingredient_id)?.sweetness) > 0;
    vars.push({ i, x0, lo: b.lo, hi: b.hi, c: (e.cost - base.cost) / h, s: (e.sweet - base.sweet) / h, sweetIng });
  });
  const x = new Map();
  const S0 = base.sweet;
  // chỉ NL có hệ số ngọt > 0 dùng để bù độ ngọt; NL khác ảnh hưởng gián tiếp được tính vào dS
  const sweetVars = vars.filter((v) => v.sweetIng && v.s > 1e-12 && S0 > 0);
  const plain = vars.filter((v) => !sweetVars.includes(v));
  for (const v of plain) x.set(v.i, v.c > 0 ? v.lo : v.c < 0 ? v.hi : v.x0);
  // Độ ngọt thay đổi do các biến không ngọt (thường = 0)
  let dS = 0;
  for (const v of plain) dS += v.s * (x.get(v.i) - v.x0);
  for (const v of sweetVars) { x.set(v.i, v.lo); dS += v.s * (v.lo - v.x0); }
  let need = -dS; // phần ngọt còn thiếu (âm = dư ngọt vì các chất tạo ngọt đã ở mức tối thiểu)
  const order = [...sweetVars].sort((a, b) => a.c / a.s - b.c / b.s);
  for (const v of order) {
    if (need <= 1e-15) break;
    const room = (v.hi - v.lo) * v.s;
    const take = Math.min(room, need);
    x.set(v.i, v.lo + take / v.s);
    need -= take;
  }
  const out = clone(recipe);
  for (const [i, val] of x) out.lines[i].value = val;
  return { recipe: out, shortfall: need > 1e-12 ? need / (S0 || 1) : 0 };
}

/** Điều chỉnh nhỏ để bù sai số phi tuyến của độ ngọt */
function fixSweetness(recipe, target, bounds, ingMap, st) {
  for (let k = 0; k < 4; k++) {
    const e = evalRecipe(recipe, ingMap, st);
    if (!target || Math.abs(e.sweet - target) / target < 0.002) break;
    const f = target / e.sweet;
    recipe.lines.forEach((l) => {
      const ing = ingMap.get(l.ingredient_id);
      const b = bounds.find((x) => x.uid === l.uid);
      if (num(ing?.sweetness) > 0 && b?.variable) l.value = Math.min(b.hi, Math.max(b.lo, num(l.value) * f));
    });
  }
  return recipe;
}

/** Tìm NL thay thế rẻ hơn trong cùng nhóm */
export function substitutionCandidates(recipe, ingMap, allowedIds) {
  const all = [...ingMap.values()];
  const out = [];
  for (const l of recipe.lines) {
    const ing = ingMap.get(l.ingredient_id);
    if (!ing || !ing.sub_group || l.part === "absorb" || l.balance || l.locked || !num(l.value)) continue;
    if (["Nước", "Yến"].includes(ing.sub_group)) continue;
    const sweet = num(ing.sweetness) > 0;
    const unit = (i) => (num(i.price) * num(i.yield_factor, 1.03)) / (sweet ? num(i.sweetness) || Infinity : 1);
    const cur = unit(ing);
    for (const alt of all) {
      if (alt.id === ing.id || alt.sub_group !== ing.sub_group) continue;
      if (alt.price === null || alt.price === undefined || alt.price === "" || !num(alt.price)) continue;
      if (sweet && !num(alt.sweetness)) continue;
      if (allowedIds && !allowedIds.has(alt.id)) continue;
      const u = unit(alt);
      if (u < cur * 0.99) out.push({ lineUid: l.uid, from: ing, to: alt, saving: 1 - u / cur, sweet });
    }
  }
  return out.sort((a, b) => b.saving - a.saving);
}

function applySubstitution(recipe, cand, ingMap) {
  const r = clone(recipe);
  const i = r.lines.findIndex((l) => l.uid === cand.lineUid);
  const l = r.lines[i];
  const factor = cand.sweet ? num(cand.from.sweetness) / num(cand.to.sweetness) : 1;
  const newVal = num(l.value) * factor;
  const exist = r.lines.find((x) => x.ingredient_id === cand.to.id && x.part === l.part && x.uid !== l.uid);
  if (exist) {
    exist.value = num(exist.value) + newVal;
    exist.min = null; exist.max = null;
    r.lines.splice(i, 1);
  } else {
    r.lines[i] = { ...l, uid: uid(), ingredient_id: cand.to.id, raw_name: cand.to.name, value: newVal, min: null, max: null };
  }
  return r;
}

const describeChanges = (base, prop, ingMap) => {
  const ch = [];
  const keyed = (lines) => { const c = new Map(); return new Map(lines.map((l) => { const b = l.ingredient_id + "|" + l.part; const n = c.get(b) || 0; c.set(b, n + 1); return [b + "|" + n, l]; })); };
  const bm = keyed(base.lines);
  const pm = keyed(prop.lines);
  for (const [k, l] of pm) {
    const b = bm.get(k);
    const name = ingMap.get(l.ingredient_id)?.name || l.raw_name;
    if (l.balance || l.part === "absorb") continue;
    if (!b) ch.push({ name, type: "add", from: 0, to: num(l.value) });
    else if (Math.abs(num(b.value) - num(l.value)) > Math.abs(num(b.value)) * 1e-4) ch.push({ name, type: "change", from: num(b.value), to: num(l.value) });
  }
  for (const [k, b] of bm) if (!pm.has(k) && !b.balance) ch.push({ name: ingMap.get(b.ingredient_id)?.name || b.raw_name, type: "remove", from: num(b.value), to: 0 });
  return ch;
};

/**
 * Tạo 3 phương án tối ưu.
 * opts: { bounds, allowedSubs:Set<id>, tolerance, targetCost }
 */
export function optimize(recipe, ingredients, st, opts = {}) {
  const ingMap = ingredients instanceof Map ? ingredients : new Map(ingredients.map((i) => [i.id, i]));
  const base = evalRecipe(recipe, ingMap, st);
  const bounds = opts.bounds || defaultBounds(recipe, ingMap, st);
  const tol = num(opts.tolerance ?? st.sweet_tolerance, 0.05);
  const results = [];

  // P2: tối ưu trong giới hạn
  const lin = solveLinear(recipe, bounds, ingMap, st);
  const p2 = fixSweetness(lin.recipe, base.sweet, bounds, ingMap, st);

  // P1: thận trọng = đi nửa đường từ công thức gốc đến P2
  const p1 = clone(recipe);
  p1.lines.forEach((l, i) => { l.value = num(l.value) + 0.5 * (num(p2.lines[i].value) - num(l.value)); });
  fixSweetness(p1, base.sweet, bounds, ingMap, st);

  // P3: thay NL rẻ hơn cùng nhóm (mỗi dòng chọn NL rẻ nhất) rồi tối ưu tiếp
  const cands = substitutionCandidates(recipe, ingMap, opts.allowedSubs);
  let p3 = null;
  const subsDone = [];
  if (cands.length) {
    let r = clone(recipe);
    // mỗi nhóm thay thế chỉ đổi 1 NL — chọn dòng tiết kiệm nhiều tiền nhất
    const lineCost = new Map(base.res.lines.map((l) => [l.uid, l.cost]));
    const ranked = cands.map((c) => ({ ...c, abs: c.saving * (lineCost.get(c.lineUid) || 0) })).sort((a, b) => b.abs - a.abs);
    const usedGroups = new Set();
    for (const c of ranked) {
      if (usedGroups.has(c.from.sub_group)) continue;
      if (!r.lines.find((l) => l.uid === c.lineUid)) continue;
      usedGroups.add(c.from.sub_group);
      r = applySubstitution(r, c, ingMap);
      subsDone.push(c);
    }
    const b3 = defaultBounds(r, ingMap, st).map((b) => {
      const old = bounds.find((x) => x.uid === b.uid);
      return old ? { ...old } : b;
    });
    p3 = fixSweetness(solveLinear(r, b3, ingMap, st).recipe, base.sweet, b3, ingMap, st);
  }

  const pack = (name, desc, r) => {
    const e = evalRecipe(r, ingMap, st);
    const sweetDev = base.sweet ? e.sweet / base.sweet - 1 : 0;
    return {
      name, desc, recipe: r, res: e.res, cost: e.cost,
      saving: base.cost - e.cost, savingPct: base.cost ? 1 - e.cost / base.cost : 0,
      sweetDev, sweetOk: Math.abs(sweetDev) <= tol + 1e-9,
      changes: describeChanges(recipe, r, ingMap),
      meetsTarget: opts.targetCost ? e.cost <= opts.targetCost : null,
    };
  };
  results.push(pack("Phương án 1 — Thận trọng", "Điều chỉnh 50% mức tối ưu, giữ độ ngọt tương đương, ít thay đổi cảm quan.", p1));
  results.push(pack("Phương án 2 — Tối ưu trong giới hạn", "Giảm NL đắt tới giới hạn min, bù độ ngọt bằng chất tạo ngọt rẻ nhất trong khoảng cho phép.", p2));
  if (p3) {
    const subTxt = subsDone.map((c) => `${c.from.name} → ${c.to.name}`).join("; ");
    results.push(pack("Phương án 3 — Thay NL cùng nhóm", `Thay: ${subTxt}. Lượng thay quy đổi theo hệ số ngọt, sau đó tối ưu trong giới hạn.`, p3));
  } else {
    // không có NL thay thế rẻ hơn → mở rộng giới hạn 2 lần
    const wide = bounds.map((b) => {
      const l = recipe.lines.find((x) => x.uid === b.uid);
      const v = num(l?.value);
      return { ...b, lo: Math.max(0, v - 2 * (v - b.lo)), hi: v + 2 * (b.hi - v) };
    });
    const pw = fixSweetness(solveLinear(recipe, wide, ingMap, st).recipe, base.sweet, wide, ingMap, st);
    results.push(pack("Phương án 3 — Mở rộng giới hạn", "Không có NL cùng nhóm rẻ hơn; nới khoảng thay đổi gấp đôi để tham khảo (cần thử cảm quan).", pw));
  }
  return { base: { cost: base.cost, sweet: base.sweet, res: base.res }, proposals: results, candidates: cands, shortfall: lin.shortfall };
}
