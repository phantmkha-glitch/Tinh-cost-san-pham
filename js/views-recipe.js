// =====================================================================
//  Màn hình công thức: nhập file · danh sách · chi tiết & tính chi phí · so sánh · tối ưu
// =====================================================================
import { db, auth } from "./db.js";
import { S, loadAll, icon, esc, status, alertBox, kpi, field, datalist, ingOptions, opts, toast, modal, confirmBox, debounce, qs, qsa, val } from "./ui.js";
import { calcRecipe, pricing, batchBom, packCost, MODES, PARTS, uid, fmt, fmtSmart, fmtPct, parseNum, fmtDate } from "./calc.js";
import { parseWorkbook, resolveDraft, norm } from "./importer.js";
import { exportReport, exportTemplate } from "./exporter.js";
import { optimize, defaultBounds, substitutionCandidates } from "./optimize.js";

const clone = (o) => JSON.parse(JSON.stringify(o));
const products = () => [...new Set([...(S.settings.products || []), ...S.recipes.map((r) => r.product)].filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));
const valTxt = (v, mode) => (v === null || v === undefined || v === "" || isNaN(v) ? "" : String(+(mode === "gram" ? +v : +v * 100).toFixed(8)).replace(".", ","));
const dispVal = (v, mode) => (v === null || v === undefined || isNaN(v) ? "0" : Number(mode === "gram" ? v : v * 100).toLocaleString("vi-VN", { maximumSignificantDigits: 4 }));
const sgnPct = (d) => (Math.abs(d) < 0.0005 ? "±0%" : (d > 0 ? "+" : "") + fmtPct(d, 1));
const yVal = (v) => (v === null || v === undefined || v === "" || isNaN(v) ? "" : esc(String(+(+v).toFixed(6)).replace(".", ",")));
const yPh = (v) => (v === null || v === undefined || isNaN(v) ? "" : String(+(+v).toFixed(4)).replace(".", ","));
const txtVal = (t, mode) => { const n = parseNum(t); return isNaN(n) ? null : mode === "gram" ? n : n / 100; };
const specById = (id) => S.packs.find((p) => p.id === id) || S.packs[0] || null;
let prefSpec = null;
try { prefSpec = localStorage.getItem("rd_spec"); } catch {}
const rememberSpec = (id) => { prefSpec = id; try { localStorage.setItem("rd_spec", id); } catch {} };
const isSugar = (i) => /đường|duong/i.test(i.name) && !/isomalt|ăn kiêng|ăn kiên/i.test(i.name);

export function newRecipe(extra = {}) {
  const st = S.settings;
  const ca = S.ings.find((i) => /galaxium/i.test(i.name));
  return {
    id: "ct_" + uid(), product: "", name: "", code: "", version: "v01", date: new Date().toISOString().slice(0, 10),
    weight: st.default_weight, mode: "pct_syrup", absorb: { total: st.absorb_total, base: st.absorb_base },
    soak: { factor: st.soak_factor, calcium_pct: st.soak_calcium_pct, calcium_id: ca?.id || null, enabled: true },
    lines: [], status: "draft", is_current: false, target_cost: null, note: "", source: "manual", ...extra,
  };
}

// ------------------------------------------------------------ khối dùng chung
function headerForm(r, p, { full = true } = {}) {
  const caOpts = S.ings.filter((i) => i.sub_group === "Canxi");
  return `<div class="grid-form">
    ${field({ id: p + "product", label: "Sản phẩm", value: r.product, list: "dl-products", attrs: 'data-k="product"' })}
    ${field({ id: p + "name", label: "Tên công thức", value: r.name, attrs: 'data-k="name" placeholder="VD: N67 - đường isomalt + sucralose"' })}
    ${field({ id: p + "code", label: "Mã công thức", value: r.code, attrs: 'data-k="code" placeholder="R&D-CT-32"' })}
    ${field({ id: p + "version", label: "Phiên bản", value: r.version, attrs: 'data-k="version"' })}
    ${field({ id: p + "date", label: "Ngày", type: "date", value: r.date || "", attrs: 'data-k="date"' })}
    ${field({ id: p + "weight", label: "Trọng lượng", unit: "g", value: String(r.weight ?? "").replace(".", ","), attrs: 'data-k="weight" data-num="1" inputmode="decimal"' })}
    ${field({ id: p + "mode", label: "Chế độ tính", type: "select", value: r.mode, options: Object.entries(MODES).map(([value, label]) => ({ value, label })), attrs: 'data-k="mode"' })}
    ${field({ id: p + "at", label: "Ngâm thấm — tổng", value: r.absorb?.total ?? 117, attrs: 'data-k="absorb.total" data-num="1" inputmode="decimal"', hint: `= sợi × (tổng − gốc) / gốc` })}
    ${field({ id: p + "ab", label: "Ngâm thấm — gốc", value: r.absorb?.base ?? 20, attrs: 'data-k="absorb.base" data-num="1" inputmode="decimal"' })}
    ${field({ id: p + "sf", label: "Nước ngâm yến", unit: "× sợi", value: r.soak?.factor ?? 20, attrs: 'data-k="soak.factor" data-num="1" inputmode="decimal"' })}
    <div class="nn-field"><label class="nn-label" for="${p}ca">Canxi trong nước ngâm</label><div class="nn-input-wrap nn-input-md"><select id="${p}ca" class="nn-input" data-k="soak.calcium_id"><option value="">(Không dùng canxi)</option>${opts(caOpts.map((i) => ({ value: i.id, label: i.name })), r.soak?.calcium_id)}</select></div></div>
    ${field({ id: p + "cp", label: "Tỷ lệ canxi pha", unit: "%", value: valTxt(r.soak?.calcium_pct ?? 0, "pct"), attrs: 'data-k="soak.calcium_pct" data-pct="1" inputmode="decimal"', hint: `<span id="${p}water">Nước = ${fmtPct(1 - (+r.soak?.calcium_pct || 0), 2)}</span>` })}
    ${field({ id: p + "se", label: "Tính nước ngâm yến", type: "select", value: r.soak?.enabled === false ? "0" : "1", options: [{ value: "1", label: "Có" }, { value: "0", label: "Không" }], attrs: 'data-k="soak.enabled"' })}
    ${full ? `
    ${field({ id: p + "target", label: "Chi phí NVL mục tiêu", unit: "đ/chai", value: r.target_cost ? String(r.target_cost).replace(".", ",") : "", attrs: 'data-k="target_cost" data-num="1" inputmode="decimal" placeholder="Không đặt"' })}
    ${field({ id: p + "cur", label: "Vai trò", type: "select", value: r.is_current ? "1" : "0", options: [{ value: "0", label: "Công thức thử nghiệm" }, { value: "1", label: "Công thức đang dùng (hiện tại)" }], attrs: 'data-k="is_current"' })}
    ${field({ id: p + "note", label: "Ghi chú", value: r.note || "", attrs: 'data-k="note"' })}` : ""}
  </div>`;
}

function bindHeader(container, r, onChange) {
  container.addEventListener("input", (e) => {
    const el = e.target.closest("[data-k]");
    if (!el || el.closest("[data-line]")) return;
    const k = el.dataset.k;
    let v = el.value;
    if (el.dataset.num) v = v.trim() === "" ? null : parseNum(v);
    if (el.dataset.pct) v = txtVal(v, "pct") ?? 0;
    if (k === "is_current") v = v === "1";
    if (k === "soak.enabled") v = v === "1";
    const [a, b] = k.split(".");
    if (b) { r[a] = r[a] || {}; r[a][b] = v; } else r[a] = v;
    if (k === "soak.calcium_pct") { const w = container.querySelector("[id$='water']"); if (w) w.textContent = `Nước = ${fmtPct(1 - (+v || 0), 2)}`; }
    onChange(k);
  });
}

function linesTable(r, { showRaw = false } = {}) {
  const res = calcRecipe(r, S.ingMap, S.settings);
  const unit = r.mode === "gram" ? "g/chai" : r.mode === "pct_total" ? "% chai" : "% syrup";
  const row = (l, i) => {
    const cl = res.lines[i];
    const computed = l.balance || l.part === "absorb";
    const ing = S.ingMap.get(l.ingredient_id);
    return `<tr data-line="${l.uid}">
      <td><select class="cell-input" data-f="group" style="min-width:56px">${opts(["", ...S.settings.groups], l.group || "")}</select></td>
      <td><select class="cell-input" data-f="part" style="min-width:110px">${opts(Object.entries(PARTS).map(([value, label]) => ({ value, label })), l.part || "syrup")}</select></td>
      <td style="min-width:220px">${l.part === "absorb" ? `<span class="small">Theo tỷ lệ pha nước ngâm</span>` : `<select class="cell-input ${ing ? "" : "warn"}" data-f="ingredient_id">${ingOptions(l.ingredient_id)}</select>`}
        ${showRaw && l.raw_name ? `<div class="small muted">Trong file: ${esc(l.raw_name)}${l.err ? ` · ${status("danger", "Ô lỗi " + l.err)}` : ""}</div>` : ""}</td>
      <td class="num"><input class="cell-input num ${l.err && !computed ? "warn" : ""}" data-f="value" inputmode="decimal" ${computed ? "disabled" : ""} value="${computed ? "" : esc(valTxt(l.value, r.mode))}" placeholder="${computed ? "tự tính" : ""}"></td>
      <td style="text-align:center"><input type="radio" class="chk" name="bal-${r.id}" data-f="balance" ${l.balance ? "checked" : ""} ${l.part === "syrup" || !l.part ? "" : "disabled"} title="Dòng cân bằng (nước) = phần còn lại"></td>
      <td class="num"><input class="cell-input num" data-f="yield" inputmode="decimal" style="min-width:64px" title="Y1 riêng cho dòng này (để trống = theo nguyên liệu)" value="${yVal(l.yield)}" placeholder="${yPh(cl?.Y1)}"></td>
      <td class="num"><input class="cell-input num" data-f="y2" inputmode="decimal" style="min-width:64px" title="Y2 riêng cho dòng này (để trống = theo nguyên liệu)" value="${yVal(l.y2)}" placeholder="${yPh(cl?.Y2)}"></td>
      <td class="num" data-c="y">${fmt(cl?.Y, 4)}</td>
      <td class="num" data-c="pct">${fmtPct(cl?.pct, 4)}</td>
      <td class="num" data-c="grams">${fmtSmart(cl?.grams)}</td>
      <td class="num" data-c="price">${fmtSmart(cl?.price)}</td>
      <td class="num" data-c="cost"><b>${fmt(cl?.cost, 2)}</b></td>
      <td><button class="icon-btn" data-f="rm" aria-label="Xoá dòng">${icon("trash")}</button></td>
    </tr>`;
  };
  return `<div class="nn-table-wrap"><table class="nn-table dense"><thead><tr>
    <th>Nhóm</th><th>Phần</th><th>Nguyên liệu</th><th class="num">Giá trị (${unit})</th><th>Cân bằng</th><th class="num" title="Định mức bán thành phẩm">Y1</th><th class="num" title="Định mức sản xuất">Y2</th><th class="num" title="Y1 × Y2">Y tổng</th><th class="num">% chai</th><th class="num">g / chai</th><th class="num">Đơn giá</th><th class="num">Thành tiền (đ)</th><th></th>
  </tr></thead><tbody>${r.lines.map(row).join("")}</tbody>
  <tfoot><tr class="tot"><td colspan="8">Tổng nguyên liệu trong chai</td><td class="num" data-t="pct">${fmtPct(res.lines.reduce((a, l) => a + (l.pct || 0), 0), 3)}</td><td class="num" data-t="grams">${fmtSmart(res.totalGrams)}</td><td></td><td class="num" data-t="cost">${fmt(res.bottleCost, 2)}</td><td></td></tr></tfoot>
  </table></div>
  <div class="toolbar" style="margin-top:8px"><button class="nn-btn nn-btn-ghost nn-btn-sm" data-add="syrup">${icon("plus", 16)}Thêm nguyên liệu syrup</button><button class="nn-btn nn-btn-ghost nn-btn-sm" data-add="fiber">${icon("plus", 16)}Thêm phần sợi</button><button class="nn-btn nn-btn-ghost nn-btn-sm" data-add="absorb">${icon("plus", 16)}Thêm dung dịch ngâm thấm</button></div>`;
}

function refreshComputed(container, r) {
  const res = calcRecipe(r, S.ingMap, S.settings);
  r.lines.forEach((l, i) => {
    const tr = container.querySelector(`tr[data-line="${l.uid}"]`);
    if (!tr) return;
    const cl = res.lines[i];
    tr.querySelector('[data-c="y"]').textContent = fmt(cl.Y, 4);
    tr.querySelector('[data-f="yield"]').placeholder = yPh(cl.Y1);
    tr.querySelector('[data-f="y2"]').placeholder = yPh(cl.Y2);
    tr.querySelector('[data-c="pct"]').textContent = fmtPct(cl.pct, 4);
    tr.querySelector('[data-c="grams"]').textContent = fmtSmart(cl.grams);
    tr.querySelector('[data-c="price"]').textContent = fmtSmart(cl.price);
    tr.querySelector('[data-c="cost"]').innerHTML = `<b>${fmt(cl.cost, 2)}</b>`;
  });
  const t = (k, v) => { const el = container.querySelector(`[data-t="${k}"]`); if (el) el.textContent = v; };
  t("pct", fmtPct(res.lines.reduce((a, l) => a + (l.pct || 0), 0), 3));
  t("grams", fmtSmart(res.totalGrams));
  t("cost", fmt(res.bottleCost, 2));
  return res;
}

/** Gắn sự kiện bảng dòng; rerender() khi cần vẽ lại toàn bảng */
function bindLines(container, r, onChange, rerender) {
  container.addEventListener("change", (e) => {
    const tr = e.target.closest("tr[data-line]");
    const f = e.target.dataset.f;
    if (!tr || !f) return;
    const l = r.lines.find((x) => x.uid === tr.dataset.line);
    if (f === "ingredient_id") { l.ingredient_id = e.target.value || null; l.err = undefined; e.target.classList.toggle("warn", !l.ingredient_id); }
    if (f === "part") { l.part = e.target.value; if (l.part !== "syrup") l.balance = false; onChange(); return rerender(); }
    if (f === "group") l.group = e.target.value;
    if (f === "balance") { r.lines.forEach((x) => (x.balance = x === l)); onChange(); return rerender(); }
    onChange();
  });
  container.addEventListener("input", (e) => {
    const tr = e.target.closest("tr[data-line]");
    const f = e.target.dataset.f;
    if (!tr || !f) return;
    const l = r.lines.find((x) => x.uid === tr.dataset.line);
    if (f === "value") { l.value = txtVal(e.target.value, r.mode); l.err = undefined; e.target.classList.remove("warn"); }
    if (f === "yield" || f === "y2") { const t = e.target.value.trim(); const v = parseNum(t); l[f] = t === "" || isNaN(v) ? null : v; }
    if (f === "value" || f === "yield" || f === "y2") onChange();
  });
  container.addEventListener("click", (e) => {
    const rm = e.target.closest('[data-f="rm"]');
    if (rm) { const id = rm.closest("tr").dataset.line; r.lines = r.lines.filter((x) => x.uid !== id); onChange(); return rerender(); }
    const add = e.target.closest("[data-add]");
    if (add) { r.lines.push({ uid: uid(), group: add.dataset.add === "syrup" ? "" : "D", part: add.dataset.add, ingredient_id: null, value: null, balance: false }); onChange(); rerender(); }
  });
}

function resultPanel(r, res, specId, qty) {
  const spec = specById(specId);
  const pr = pricing(res.materialCost, spec, S.settings);
  const tgt = +r.target_cost || 0;
  const badge = tgt ? (res.materialCost <= tgt ? status("success", "Đạt mục tiêu") : status("danger", "Chưa đạt")) : "";
  const warn = res.warnings.length ? alertBox("warning", "Cần kiểm tra", esc([...new Set(res.warnings)].join(" · "))) : "";
  let bom = "";
  if (qty > 0) {
    const rows = batchBom(res, qty, spec, S.settings);
    const tot = rows.reduce((a, x) => a + x.cost, 0);
    bom = `<div class="card"><div class="card-head"><h2>${qty === 1 ? "BOM cho 1 chai" : `BOM theo mẻ — ${fmt(qty)} chai`}</h2>${status("info", qty === 1 ? `${fmt(tot, 1)} đ/chai` : `${fmt(tot)} đ · ${fmt(tot / qty, 1)} đ/chai`)}</div>
    <div class="nn-table-wrap"><table class="nn-table dense"><thead><tr><th>Mã NL</th><th>Tên nguyên liệu</th><th>ĐVT</th><th class="num" title="Đã nhân Y1">Số lượng BTP (× Y1)</th><th class="num">Y2</th><th class="num">SL cần (× Y2)</th><th class="num">Thành tiền (đ)</th></tr></thead><tbody>
    ${rows.map((x) => `<tr><td class="nn-mono">${esc(x.code || "—")}</td><td>${esc(x.name)}</td><td>${esc(x.unit)}</td><td class="num">${fmtSmart(x.qty)}</td><td class="num">${fmt(x.y2, 4)}</td><td class="num">${fmtSmart(x.qtyLoss)}</td><td class="num">${fmt(x.cost, qty < 10 ? 2 : 0)}</td></tr>`).join("")}
    </tbody><tfoot><tr class="tot"><td colspan="6">Tổng chi phí ${qty === 1 ? "1 chai" : "mẻ"} (gồm bao bì ${esc(spec?.name || "")})</td><td class="num">${fmt(tot, qty < 10 ? 1 : 0)}</td></tr></tfoot></table></div></div>`;
  }
  return `
  <div class="grid-kpi">
    ${kpi("Chi phí NVL / chai", fmt(res.materialCost, 1), "đ", tgt ? `<span>Mục tiêu: <b>${fmt(tgt, 1)} đ</b></span>` : `<span>Syrup + sợi: <b>${fmt(res.bottleCost, 1)}</b></span><span>Nước ngâm: <b>${fmt(res.soak.cost, 1)}</b></span>`, badge)}
    ${kpi("Giá vốn hàng bán", fmt(pr.cogs, 0), "đ", `<span>Bao bì: <b>${fmt(pr.pack, 0)}</b></span><span>SX chung: <b>${fmt(pr.overhead, 0)}</b></span>`)}
    ${kpi("Giá người tiêu dùng", fmt(pr.consumer, 0), "đ", `<span>NPP: <b>${fmt(pr.salesInNpp, 0)}</b></span><span>Đại lý: <b>${fmt(pr.agent, 0)}</b></span>`)}
    ${kpi("Độ ngọt", fmtSmart(res.sweetness * 100), "% đường", `<span>Tương đương đường kính</span>`)}
  </div>
  ${warn}
  <div class="card"><div class="card-head"><h2>Cơ cấu chi phí 1 chai</h2></div>
    <dl class="kv">
      <dt>Phần syrup (${fmtSmart(res.syrup.reduce((a, l) => a + l.grams, 0))} g)</dt><dd>${fmt(res.syrupCost, 2)} đ</dd>
      <dt>Phần sợi (${fmtSmart(res.fiber.reduce((a, l) => a + l.grams, 0))} g)</dt><dd>${fmt(res.fiberCost, 2)} đ</dd>
      <dt>Dung dịch ngâm thấm (${fmtSmart(res.absorb.reduce((a, l) => a + l.grams, 0))} g)</dt><dd>${fmt(res.absorbCost, 2)} đ</dd>
      <dt>Nước ngâm yến (${fmtSmart(res.soak.total)} g)</dt><dd>${fmt(res.soak.cost, 2)} đ</dd>
      <dt><b>Chi phí nguyên liệu</b></dt><dd>${fmt(res.materialCost, 2)} đ</dd>
      <dt>Bao bì — ${esc(spec?.name || "chưa có quy cách")}</dt><dd>${fmt(pr.pack, 2)} đ</dd>
      <dt>Khấu hao & sản xuất chung</dt><dd>${fmt(pr.overhead, 2)} đ</dd>
      <dt><b>Giá vốn hàng bán</b></dt><dd>${fmt(pr.cogs, 2)} đ</dd>
    </dl>
  </div>
  ${bom}`;
}

function exportDialog(recipes, title = "") {
  const reps = S.settings.reporters || [];
  return modal({
    title: "Xuất báo cáo Excel",
    okText: "Xuất file Excel",
    body: `<p class="small muted">Báo cáo theo mẫu "Báo cáo phân tích chi phí sản phẩm", ô Excel giữ công thức. ${recipes.length} công thức, mỗi công thức 1 nhóm cột.</p>
      <div class="nn-label" style="margin:12px 0 6px">Quy cách đóng gói (tối đa 3)</div>
      <div class="chips">${S.packs.map((p, i) => `<label class="chip"><input type="checkbox" class="chk" name="ex-spec" value="${p.id}" ${i < 2 ? "checked" : ""}>${esc(p.name)}</label>`).join("")}</div>
      <div class="grid-form" style="margin-top:12px">
        ${field({ id: "ex-rep", label: "Báo cáo bởi", value: auth.profile?.full_name || reps[0] || "", list: "dl-rep" })}
        ${field({ id: "ex-qty", label: "Số chai cho sheet BOM", unit: "chai", value: "1", attrs: 'inputmode="numeric"', hint: "Mặc định 1 chai; nhập số lớn hơn để tính cả mẻ, để 0 nếu không cần sheet BOM" })}
      </div>${datalist("dl-rep", reps)}`,
    onOk: async () => {
      const ids = qsa('input[name="ex-spec"]:checked').map((x) => x.value);
      if (ids.length > 3) { toast("Chọn tối đa 3 quy cách", "warning"); return false; }
      await exportReport({ recipes, ingredients: S.ings, settings: S.settings, specs: ids.map(specById).filter(Boolean), reporter: val("ex-rep"), batchQty: parseNum(val("ex-qty")) || 0, title });
      toast("Đã xuất file Excel");
    },
  });
}

// ------------------------------------------------------------ BƯỚC 1: nhập file
let drafts = [];
export function viewImport(v) {
  v.innerHTML = `
  <div class="page-head"><h1 class="page-title">Nhập công thức mẫu</h1>
    <div class="toolbar">
      <button class="nn-btn nn-btn-secondary nn-btn-md" id="im-tpl">${icon("download")}Tải file mẫu chuẩn</button>
      <button class="nn-btn nn-btn-secondary nn-btn-md" id="im-manual">${icon("plus")}Nhập tay công thức mới</button>
    </div></div>
  <label class="dropzone" id="im-drop">
    <input type="file" id="im-file" accept=".xlsx" multiple hidden>
    <div style="display:flex;flex-direction:column;align-items:center;gap:8px">${icon("upload", 32)}<h3>Chọn hoặc kéo thả file Excel công thức</h3>
    <span class="small muted">Chọn được nhiều file cùng lúc. Mỗi sheet / mỗi cột "Tỷ lệ" được đọc thành 1 công thức. Hỗ trợ file lab test, file nhiều cột thử nghiệm và file mẫu chuẩn.</span></div>
  </label>
  <div id="im-list" style="margin-top:16px"></div>
  ${datalist("dl-products", products())}`;
  qs("#im-tpl").onclick = () => exportTemplate(S.ings, S.settings);
  qs("#im-manual").onclick = async () => {
    const r = newRecipe({ product: products()[0] || "" });
    const water = S.ings.find((i) => i.sub_group === "Nước");
    r.lines.push({ uid: uid(), group: "A", part: "syrup", ingredient_id: water?.id || null, value: null, balance: true });
    await db.upsert("recipes", r); await loadAll();
    location.hash = "#/recipe/" + r.id;
  };
  const input = qs("#im-file"), drop = qs("#im-drop");
  const handle = async (files) => {
    const list = qs("#im-list");
    list.innerHTML = `<div class="loading">Đang đọc ${files.length} file…</div>`;
    const errs = [];
    for (const f of files) {
      try {
        const parsed = await parseWorkbook(f);
        if (!parsed.length) errs.push(`${f.name}: không tìm thấy bảng tỷ lệ`);
        drafts.push(...parsed.map((d) => ({ ...resolveDraft(d, S.ings, S.settings), _keep: true })));
      } catch (e) { errs.push(`${f.name}: ${e.message}`); }
    }
    if (errs.length) toast(errs.join(" · "), "warning", 8000);
    renderDrafts();
  };
  input.onchange = () => { handle([...input.files]); input.value = ""; };
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("drag"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("drag"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("drag"); handle([...e.dataTransfer.files].filter((f) => /\.xlsx$/i.test(f.name))); });
  renderDrafts();
}

function renderDrafts() {
  const list = qs("#im-list");
  if (!list) return;
  if (!drafts.length) { list.innerHTML = ""; return; }
  const kept = drafts.filter((d) => d._keep).length;
  list.innerHTML = `
  <div class="card"><div class="card-head"><h2>Xem trước ${drafts.length} công thức</h2>
    <div class="toolbar"><button class="nn-btn nn-btn-secondary nn-btn-md" id="im-clear">Bỏ tất cả</button><button class="nn-btn nn-btn-primary nn-btn-md" id="im-save">${icon("save")}Lưu ${kept} công thức</button></div></div>
    <p class="small muted">Kiểm tra từng công thức: chọn lại nguyên liệu ở ô tô vàng, sửa ô lỗi, đổi chế độ tính nếu cần. Chi phí được tính ngay khi sửa.</p>
  </div>
  ${drafts.map((d, i) => {
    const res = calcRecipe(d, S.ingMap, S.settings);
    const unmatched = d.lines.filter((l) => l.part !== "absorb" && !l.ingredient_id).length;
    const errs = d.lines.filter((l) => l.err).length;
    return `<div class="card" data-draft="${i}">
      <div class="card-head"><div class="toolbar"><input type="checkbox" class="chk" data-keep ${d._keep ? "checked" : ""} aria-label="Chọn lưu"><h2>${esc(d.name || "(chưa đặt tên)")}</h2>
        ${unmatched ? status("warning", `${unmatched} NL chưa ghép`) : status("success", "Đã ghép đủ NL")}${errs ? status("danger", `${errs} ô lỗi`) : ""}</div>
        <div class="toolbar"><span class="nn-status nn-tone-info" data-cost>${icon("info", 14)}${fmt(res.materialCost, 1)} đ/chai</span><span class="small muted">${esc(d.source_file)} › ${esc(d.source_sheet)}</span></div></div>
      ${headerForm(d, `d${i}-`, { full: false })}
      <div style="margin-top:12px" data-lines>${linesTable(d, { showRaw: true })}</div>
    </div>`;
  }).join("")}`;
  qs("#im-clear").onclick = () => { drafts = []; renderDrafts(); };
  qs("#im-save").onclick = saveDrafts;
  qsa("[data-draft]").forEach((card) => {
    const d = drafts[+card.dataset.draft];
    const upd = debounce(() => { const res = refreshComputed(card, d); card.querySelector("[data-cost]").innerHTML = `${icon("info", 14)}${fmt(res.materialCost, 1)} đ/chai`; }, 150);
    bindHeader(card, d, (k) => { if (k === "mode") rerenderLines(); else upd(); });
    const rerenderLines = () => { card.querySelector("[data-lines]").innerHTML = linesTable(d, { showRaw: true }); upd(); };
    bindLines(card.querySelector("[data-lines]"), d, upd, rerenderLines);
    card.querySelector("[data-keep]").onchange = (e) => { d._keep = e.target.checked; qs("#im-save").innerHTML = `${icon("save")}Lưu ${drafts.filter((x) => x._keep).length} công thức`; };
  });
}

async function saveDrafts() {
  const keep = drafts.filter((d) => d._keep);
  if (!keep.length) return toast("Chưa chọn công thức nào", "warning");
  const bad = keep.filter((d) => !d.product || !d.weight);
  if (bad.length) return toast(`Điền Sản phẩm và Trọng lượng cho: ${bad.map((d) => d.name).join(", ")}`, "warning", 6000);
  const rows = keep.map(({ _keep, ...d }) => ({ ...d, lines: d.lines.map(({ matched, ...l }) => l), created_by_name: auth.displayName }));
  await db.upsertMany("recipes", rows);
  await loadAll();
  drafts = drafts.filter((d) => !d._keep);
  toast(`Đã lưu ${rows.length} công thức`);
  location.hash = "#/recipes?sel=" + rows.map((r) => r.id).join(",");
}

// ------------------------------------------------------------ danh sách công thức
export function viewRecipes(v, params) {
  const sel = new Set((params.get("sel") || "").split(",").filter(Boolean));
  let spec = prefSpec || S.packs[0]?.id;
  v.innerHTML = `
  <div class="page-head"><h1 class="page-title">Công thức</h1>
    <div class="toolbar">
      <button class="nn-btn nn-btn-secondary nn-btn-md" id="rc-compare">${icon("compare")}So sánh</button>
      <button class="nn-btn nn-btn-secondary nn-btn-md" id="rc-export">${icon("download")}Xuất báo cáo</button>
      <button class="nn-btn nn-btn-secondary nn-btn-md" id="rc-del">${icon("trash")}Xoá</button>
      <a class="nn-btn nn-btn-primary nn-btn-md" href="#/import">${icon("upload")}Nhập công thức</a>
    </div></div>
  <div class="card"><div class="grid-form">
    ${field({ id: "rc-q", label: "Tìm kiếm", attrs: 'placeholder="Tên, mã công thức…"' })}
    ${field({ id: "rc-prod", label: "Sản phẩm", type: "select", options: [{ value: "", label: "Tất cả sản phẩm" }, ...products()] })}
    ${field({ id: "rc-st", label: "Trạng thái", type: "select", options: [{ value: "", label: "Tất cả" }, { value: "cur", label: "Đang dùng" }, { value: "pass", label: "Đạt mục tiêu" }, { value: "fail", label: "Chưa đạt" }, { value: "opt", label: "Đề xuất tối ưu" }] })}
    ${field({ id: "rc-spec", label: "Quy cách tính giá vốn", type: "select", value: spec, options: S.packs.map((p) => ({ value: p.id, label: p.name })) })}
  </div></div>
  <div class="nn-table-wrap"><table class="nn-table"><thead><tr><th><input type="checkbox" class="chk" id="rc-all" aria-label="Chọn tất cả"></th><th>Sản phẩm</th><th>Công thức</th><th>Mã · PB</th><th>Ngày</th><th>Chế độ</th><th class="num">NVL / chai</th><th class="num">Giá vốn</th><th>Trạng thái</th><th></th></tr></thead><tbody id="rc-body"></tbody></table></div>
  <p class="small muted" id="rc-info"></p>`;
  const stBadge = (r, cost) => {
    const b = [];
    if (r.is_current) b.push(status("info", "Đang dùng"));
    if (r.target_cost) b.push(cost <= r.target_cost ? status("success", "Đạt") : status("danger", "Chưa đạt"));
    if (r.source === "optimize") b.push(status("warning", "Đề xuất"));
    return b.join(" ") || `<span class="muted small">Nháp</span>`;
  };
  const render = () => {
    const q = norm(val("rc-q")), p = val("rc-prod"), s = val("rc-st");
    spec = val("rc-spec"); rememberSpec(spec);
    const sp = specById(spec);
    const rows = S.recipes.map((r) => ({ r, res: calcRecipe(r, S.ingMap, S.settings) })).filter(({ r, res }) => {
      if (q && !norm([r.name, r.code, r.product, r.note].join(" ")).includes(q)) return false;
      if (p && r.product !== p) return false;
      if (s === "cur" && !r.is_current) return false;
      if (s === "pass" && !(r.target_cost && res.materialCost <= r.target_cost)) return false;
      if (s === "fail" && !(r.target_cost && res.materialCost > r.target_cost)) return false;
      if (s === "opt" && r.source !== "optimize") return false;
      return true;
    }).sort((a, b) => (a.r.product || "").localeCompare(b.r.product || "", "vi") || (b.r.is_current ? 1 : 0) - (a.r.is_current ? 1 : 0) || a.res.materialCost - b.res.materialCost);
    qs("#rc-body").innerHTML = rows.map(({ r, res }) => `<tr class="${sel.has(r.id) ? "is-selected" : ""}">
      <td><input type="checkbox" class="chk" data-sel="${r.id}" ${sel.has(r.id) ? "checked" : ""} aria-label="Chọn"></td>
      <td class="small">${esc(r.product)}</td>
      <td><a href="#/recipe/${r.id}"><b>${esc(r.name || "(chưa đặt tên)")}</b></a>${res.warnings.length ? `<div>${status("warning", res.warnings.length + " cảnh báo")}</div>` : ""}</td>
      <td class="nn-mono small">${esc([r.code, r.version].filter(Boolean).join(" · ") || "—")}</td>
      <td class="small">${fmtDate(r.date)}</td>
      <td class="small">${esc(MODES[r.mode] || "")}</td>
      <td class="num"><b>${fmt(res.materialCost, 1)}</b></td>
      <td class="num">${fmt(pricing(res.materialCost, sp, S.settings).cogs, 0)}</td>
      <td>${stBadge(r, res.materialCost)}</td>
      <td class="nowrap"><a class="nn-btn nn-btn-ghost nn-btn-sm" href="#/optimize/${r.id}">${icon("spark", 16)}Tối ưu</a></td></tr>`).join("") || `<tr><td colspan="10" class="muted">Chưa có công thức. <a href="#/import">Nhập công thức mẫu</a></td></tr>`;
    qs("#rc-info").textContent = `${rows.length} công thức · đã chọn ${sel.size}`;
  };
  ["rc-q", "rc-prod", "rc-st", "rc-spec"].forEach((id) => qs("#" + id).addEventListener("input", render));
  qs("#rc-body").addEventListener("change", (e) => {
    const c = e.target.closest("[data-sel]");
    if (!c) return;
    c.checked ? sel.add(c.dataset.sel) : sel.delete(c.dataset.sel);
    c.closest("tr").classList.toggle("is-selected", c.checked);
    qs("#rc-info").textContent = qs("#rc-info").textContent.replace(/đã chọn \d+/, `đã chọn ${sel.size}`);
  });
  qs("#rc-all").onchange = (e) => { qsa("[data-sel]").forEach((c) => { c.checked = e.target.checked; c.checked ? sel.add(c.dataset.sel) : sel.delete(c.dataset.sel); }); render(); };
  const picked = () => S.recipes.filter((r) => sel.has(r.id));
  qs("#rc-compare").onclick = () => { if (sel.size < 1) return toast("Chọn ít nhất 1 công thức", "warning"); location.hash = "#/compare?ids=" + [...sel].join(","); };
  qs("#rc-export").onclick = () => { if (!sel.size) return toast("Chọn công thức cần xuất", "warning"); exportDialog(orderForReport(picked())); };
  qs("#rc-del").onclick = async () => {
    if (!sel.size) return toast("Chọn công thức cần xoá", "warning");
    if (!(await confirmBox("Xoá công thức", `Xoá ${sel.size} công thức đã chọn? Không thể hoàn tác.`, "Xoá công thức"))) return;
    try { for (const id of sel) await db.remove("recipes", id); } catch (e) { toast(e.message, "danger"); }
    sel.clear(); await loadAll(); render(); toast("Đã xoá");
  };
  render();
}
const orderForReport = (list) => list.slice().sort((a, b) => (b.is_current ? 1 : 0) - (a.is_current ? 1 : 0));

// ------------------------------------------------------------ BƯỚC 2: chi tiết công thức
export function viewRecipe(v, id) {
  const orig = S.recipes.find((r) => r.id === id);
  if (!orig) { v.innerHTML = alertBox("warning", "Không tìm thấy công thức", `<a href="#/recipes">Về danh sách</a>`); return; }
  const r = clone(orig);
  let dirty = false, spec = prefSpec || S.packs[0]?.id, qty = 1;
  v.innerHTML = `
  <div class="page-head">
    <div class="toolbar"><a class="nn-btn nn-btn-ghost nn-btn-sm" href="#/recipes">${icon("back", 16)}Công thức</a><h1 class="page-title" id="rv-title">${esc(r.name || "(chưa đặt tên)")}</h1><span id="rv-dirty"></span></div>
    <div class="toolbar">
      <button class="nn-btn nn-btn-secondary nn-btn-md" id="rv-copy">${icon("copy")}Nhân bản</button>
      <button class="nn-btn nn-btn-secondary nn-btn-md" id="rv-del">${icon("trash")}Xoá</button>
      <button class="nn-btn nn-btn-secondary nn-btn-md" id="rv-export">${icon("download")}Xuất Excel</button>
      <a class="nn-btn nn-btn-secondary nn-btn-md" href="#/optimize/${r.id}" id="rv-opt">${icon("spark")}Tối ưu (Bước 3)</a>
      <button class="nn-btn nn-btn-primary nn-btn-md" id="rv-save">${icon("save")}Lưu công thức</button>
    </div></div>
  <div class="card" id="rv-head"><div class="card-head"><h2>Thông tin công thức</h2></div>${headerForm(r, "rv-")}</div>
  <div class="card"><div class="card-head"><h2>Thành phần</h2><span class="small muted">Nhập % theo chế độ tính (vd 0,35 = 0,35%) hoặc gram. Dòng "Cân bằng" tự tính phần còn lại.</span></div><div id="rv-lines">${linesTable(r)}</div></div>
  <div class="card no-print"><div class="grid-form">
    ${field({ id: "rv-spec", label: "Quy cách đóng gói", type: "select", value: spec, options: S.packs.map((p) => ({ value: p.id, label: `${p.name} — ${fmt(packCost(p), 0)} đ` })) })}
    ${field({ id: "rv-qty", label: "Số lượng sản xuất", unit: "chai", value: "1", attrs: 'inputmode="numeric"', hint: "Mặc định 1 chai; nhập số lớn hơn (vd 1800) để ra BOM cả mẻ" })}
  </div></div>
  <div id="rv-result"></div>
  ${datalist("dl-products", products())}`;
  const markDirty = () => { if (!dirty) { dirty = true; qs("#rv-dirty").innerHTML = status("warning", "Chưa lưu"); } };
  const renderResult = () => { const res = refreshComputed(qs("#rv-lines"), r); qs("#rv-result").innerHTML = resultPanel(r, res, spec, qty); };
  const upd = debounce(renderResult, 150);
  const rerenderLines = () => { qs("#rv-lines").innerHTML = linesTable(r); renderResult(); };
  bindHeader(qs("#rv-head"), r, (k) => { markDirty(); if (k === "name") qs("#rv-title").textContent = r.name || "(chưa đặt tên)"; if (k === "mode") convertMode(); else upd(); });
  bindLines(qs("#rv-lines"), r, () => { markDirty(); upd(); }, rerenderLines);
  // đổi chế độ tính: quy đổi giá trị để giữ nguyên gram/chai
  let lastMode = r.mode;
  const convertMode = () => {
    const tmp = { ...clone(r), mode: lastMode };
    const res = calcRecipe(tmp, S.ingMap, S.settings);
    r.lines.forEach((l, i) => {
      const cl = res.lines[i];
      if (l.balance || l.part === "absorb") return;
      if (r.mode === "gram") l.value = cl.grams;
      else if (r.mode === "pct_total") l.value = res.W ? cl.grams / res.W : 0;
      else l.value = l.part === "fiber" ? (res.W ? cl.grams / res.W : 0) : res.syrupMass ? cl.grams / res.syrupMass : 0;
    });
    lastMode = r.mode;
    rerenderLines();
    toast("Đã quy đổi giá trị sang chế độ tính mới, giữ nguyên gram/chai", "info");
  };
  qs("#rv-spec").onchange = (e) => { spec = e.target.value; rememberSpec(spec); renderResult(); };
  qs("#rv-qty").oninput = debounce((e) => { qty = parseNum(e.target.value) || 0; renderResult(); }, 300);
  const save = async () => {
    if (!r.product || !r.weight) { toast("Điền Sản phẩm và Trọng lượng", "warning"); return false; }
    const res = calcRecipe(r, S.ingMap, S.settings);
    r.status = r.target_cost ? (res.materialCost <= r.target_cost ? "pass" : "fail") : "draft";
    r.last_cost = res.materialCost;
    if (r.is_current) {
      // mỗi sản phẩm chỉ 1 công thức đang dùng
      const others = S.recipes.filter((x) => x.id !== r.id && x.product === r.product && x.is_current);
      for (const o of others) await db.upsert("recipes", { ...o, is_current: false });
    }
    await db.upsert("recipes", r);
    await loadAll();
    dirty = false; qs("#rv-dirty").innerHTML = "";
    toast("Đã lưu công thức");
    return true;
  };
  qs("#rv-save").onclick = save;
  qs("#rv-opt").onclick = async (e) => { if (dirty) { e.preventDefault(); if (await save()) location.hash = "#/optimize/" + r.id; } };
  qs("#rv-export").onclick = () => exportDialog([r]);
  qs("#rv-copy").onclick = async () => {
    const c = { ...clone(r), id: "ct_" + uid(), name: (r.name || "") + " (bản sao)", is_current: false, source: "manual", lines: r.lines.map((l) => ({ ...l, uid: uid() })) };
    await db.upsert("recipes", c); await loadAll(); toast("Đã nhân bản"); location.hash = "#/recipe/" + c.id;
  };
  qs("#rv-del").onclick = async () => {
    if (!(await confirmBox("Xoá công thức", `Xoá <b>${esc(r.name)}</b>? Không thể hoàn tác.`, "Xoá công thức"))) return;
    try { await db.remove("recipes", r.id); await loadAll(); toast("Đã xoá"); location.hash = "#/recipes"; } catch (e) { toast(e.message, "danger"); }
  };
  renderResult();
}

// ------------------------------------------------------------ so sánh nhiều công thức
export function viewCompare(v, params) {
  let ids = (params.get("ids") || "").split(",").filter((id) => S.recipes.find((r) => r.id === id));
  if (!ids.length) {
    v.innerHTML = `<div class="page-head"><h1 class="page-title">So sánh công thức</h1></div>
    <div class="card"><p>Chọn các công thức (cùng hoặc khác sản phẩm) để so sánh chi phí.</p>
    <div class="nn-table-wrap"><table class="nn-table dense"><thead><tr><th></th><th>Sản phẩm</th><th>Công thức</th><th class="num">NVL / chai</th></tr></thead><tbody>
    ${S.recipes.map((r) => `<tr><td><input type="checkbox" class="chk" value="${r.id}"></td><td class="small">${esc(r.product)}</td><td>${esc(r.name)}</td><td class="num">${fmt(calcRecipe(r, S.ingMap, S.settings).materialCost, 1)}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">Chưa có công thức</td></tr>`}
    </tbody></table></div>
    <div class="toolbar" style="margin-top:12px"><button class="nn-btn nn-btn-primary nn-btn-md" id="cp-go">${icon("compare")}So sánh</button></div></div>`;
    qs("#cp-go").onclick = () => { const s = qsa("input.chk:checked").map((c) => c.value); if (!s.length) return toast("Chọn ít nhất 1 công thức", "warning"); location.hash = "#/compare?ids=" + s.join(","); };
    return;
  }
  let spec = prefSpec || S.packs[0]?.id, qty = 1;
  const recipes = orderForReport(ids.map((id) => S.recipes.find((r) => r.id === id)));
  v.innerHTML = `
  <div class="page-head"><h1 class="page-title">So sánh ${recipes.length} công thức</h1>
    <div class="toolbar"><a class="nn-btn nn-btn-secondary nn-btn-md" href="#/compare">Chọn lại</a><button class="nn-btn nn-btn-primary nn-btn-md" id="cp-export">${icon("download")}Xuất báo cáo Excel</button></div></div>
  <div class="card"><div class="grid-form">
    ${field({ id: "cp-spec", label: "Quy cách đóng gói", type: "select", value: spec, options: S.packs.map((p) => ({ value: p.id, label: p.name })) })}
    ${field({ id: "cp-qty", label: "Số lượng sản xuất", unit: "chai", value: qty, attrs: 'inputmode="numeric"' })}
  </div></div>
  <div id="cp-body"></div>`;
  const render = () => {
    const sp = specById(spec);
    const data = recipes.map((r) => { const res = calcRecipe(r, S.ingMap, S.settings); return { r, res, pr: pricing(res.materialCost, sp, S.settings) }; });
    const base = data.find((d) => d.r.is_current) || data[0];
    const cols = data.map((d) => `<th class="num" style="min-width:140px;white-space:normal"><a href="#/recipe/${d.r.id}">${esc(d.r.name)}</a>${d.r.is_current ? `<div>${status("info", "Đang dùng")}</div>` : ""}<div class="small muted" style="text-transform:none;letter-spacing:0">${esc(d.r.product)}</div></th>`).join("");
    const line = (label, f, cls = "") => `<tr class="${cls}"><td>${label}</td>${data.map((d) => `<td class="num">${f(d)}</td>`).join("")}</tr>`;
    const diff = (d) => { const x = d.res.materialCost - base.res.materialCost; return d === base ? "—" : `<span class="${x > 0 ? "diff-up" : "diff-down"}">${x > 0 ? "+" : ""}${fmt(x, 1)} đ (${x > 0 ? "+" : ""}${fmtPct(x / (base.res.materialCost || 1), 1)})</span>`; };
    const keys = [];
    data.forEach((d) => d.res.lines.forEach((l) => { const k = l.key; if (!keys.find((x) => x.k === k)) keys.push({ k, name: l.label || l.name, part: l.part }); }));
    qs("#cp-body").innerHTML = `
    <div class="card"><div class="card-head"><h2>Chi phí 1 chai & giá bán</h2><span class="small muted">So với: ${esc(base.r.name)}</span></div>
    <div class="nn-table-wrap"><table class="nn-table dense"><thead><tr><th>Chỉ tiêu</th>${cols}</tr></thead><tbody>
      ${line("Trọng lượng (g)", (d) => fmtSmart(+d.r.weight))}
      ${line("Chế độ tính", (d) => `<span class="small">${esc(MODES[d.r.mode])}</span>`)}
      ${line("Phần syrup", (d) => fmt(d.res.syrupCost, 2))}
      ${line("Phần sợi + ngâm thấm", (d) => fmt(d.res.fiberCost + d.res.absorbCost, 2))}
      ${line("Nước ngâm yến", (d) => fmt(d.res.soak.cost, 2))}
      ${line("<b>Chi phí NVL / chai</b>", (d) => `<b>${fmt(d.res.materialCost, 1)}</b>`, "tot")}
      ${line("Chênh lệch NVL", diff)}
      ${line("Chi phí bao bì", (d) => fmt(d.pr.pack, 0))}
      ${line("Khấu hao & SX chung", (d) => fmt(d.pr.overhead, 0))}
      ${line("<b>Giá vốn hàng bán</b>", (d) => `<b>${fmt(d.pr.cogs, 0)}</b>`, "tot")}
      ${line("Giá sales in NPP", (d) => fmt(d.pr.salesInNpp, 0))}
      ${line("Giá đại lý (gồm VAT)", (d) => fmt(d.pr.agent, 0))}
      ${line("Giá người tiêu dùng (gồm VAT)", (d) => `<b>${fmt(d.pr.consumer, 0)}</b>`)}
      ${line("Độ ngọt (% đường)", (d) => fmtSmart(d.res.sweetness * 100))}
      ${line("Mục tiêu NVL", (d) => (d.r.target_cost ? (d.res.materialCost <= d.r.target_cost ? status("success", "Đạt") : status("danger", "Chưa đạt")) : "—"))}
      ${line(`<b>Chi phí ${fmt(qty)} chai</b> (NVL + bao bì, có hao hụt)`, (d) => `<b>${fmt(batchBom(d.res, qty, sp, S.settings).reduce((a, x) => a + x.cost, 0), qty < 10 ? 1 : 0)}</b>`, "tot")}
    </tbody></table></div></div>
    <div class="card"><div class="card-head"><h2>Định mức nguyên liệu (g / chai · đ)</h2></div>
    <div class="nn-table-wrap"><table class="nn-table dense"><thead><tr><th>Nguyên liệu</th>${cols}</tr></thead><tbody>
      ${keys.map((k) => `<tr><td>${esc(k.name)}${k.part !== "syrup" ? ` <span class="small muted">(${PARTS[k.part]})</span>` : ""}</td>${data.map((d) => { const l = d.res.lines.find((x) => x.key === k.k); return `<td class="num">${l ? `${fmtSmart(l.grams)} g<div class="small muted">${fmt(l.cost, 2)} đ</div>` : "—"}</td>`; }).join("")}</tr>`).join("")}
    </tbody></table></div></div>`;
  };
  qs("#cp-spec").onchange = (e) => { spec = e.target.value; rememberSpec(spec); render(); };
  qs("#cp-qty").oninput = debounce((e) => { qty = parseNum(e.target.value) || 0; render(); }, 300);
  qs("#cp-export").onclick = () => exportDialog(recipes);
  render();
}

// ------------------------------------------------------------ BƯỚC 3: tối ưu
export function viewOptimize(v, id) {
  const r = S.recipes.find((x) => x.id === id);
  if (!r) { v.innerHTML = alertBox("warning", "Không tìm thấy công thức"); return; }
  const st = S.settings;
  const bounds = defaultBounds(r, S.ingMap, st);
  const base = calcRecipe(r, S.ingMap, st);
  const pm = r.mode === "gram" ? "gram" : "pct";
  const unit = r.mode === "gram" ? "g" : "%";
  const noSugar = /không đường|khong duong/i.test(r.product + " " + r.name);
  // NL thay thế có thể dùng
  const groups = [...new Set(r.lines.map((l) => S.ingMap.get(l.ingredient_id)?.sub_group).filter((g) => g && !["Nước", "Yến"].includes(g)))];
  const alts = groups.map((g) => ({ g, items: S.ings.filter((i) => i.sub_group === g && +i.price > 0) }));
  v.innerHTML = `
  <div class="page-head"><div class="toolbar"><a class="nn-btn nn-btn-ghost nn-btn-sm" href="#/recipe/${r.id}">${icon("back", 16)}Công thức</a><h1 class="page-title">Tối ưu: ${esc(r.name)}</h1></div>
    <button class="nn-btn nn-btn-primary nn-btn-md" id="op-run">${icon("spark")}Đề xuất 3 công thức</button></div>
  <div class="grid-kpi">
    ${kpi("Chi phí NVL hiện tại", fmt(base.materialCost, 1), "đ/chai")}
    ${kpi("Độ ngọt hiện tại", fmtSmart(base.sweetness * 100), "% đường")}
  </div>
  <div class="card"><div class="card-head"><h2>Điều kiện chất lượng</h2></div><div class="grid-form">
    ${field({ id: "op-target", label: "Chi phí NVL mục tiêu", unit: "đ/chai", value: r.target_cost ? String(r.target_cost).replace(".", ",") : "", attrs: 'inputmode="decimal" placeholder="Không bắt buộc"' })}
    ${field({ id: "op-tol", label: "Độ ngọt cho phép lệch", unit: "±%", value: String(+(st.sweet_tolerance * 100).toFixed(2)).replace(".", ","), attrs: 'inputmode="decimal"' })}
  </div></div>
  <div class="card"><div class="card-head"><h2>Giới hạn từng nguyên liệu</h2><span class="small muted">Mặc định ±${fmtPct(st.default_range, 0)} so với hiện tại, hoặc theo min/max khai báo trong danh mục. Khoá để giữ nguyên.</span></div>
  <div class="nn-table-wrap"><table class="nn-table dense"><thead><tr><th>Nguyên liệu</th><th>Nhóm thay thế</th><th class="num">Hiện tại (${unit})</th><th class="num">Tối thiểu (${unit})</th><th class="num">Tối đa (${unit})</th><th>Khoá</th></tr></thead><tbody>
  ${r.lines.map((l) => { const b = bounds.find((x) => x.uid === l.uid); const ing = S.ingMap.get(l.ingredient_id); const fixed = l.balance || l.part === "absorb";
    return `<tr data-b="${l.uid}"><td>${esc(ing?.name || l.raw_name || (l.part === "absorb" ? "Dung dịch ngâm thấm" : "?"))}${fixed ? ` <span class="small muted">(tự tính)</span>` : ""}</td><td class="small">${esc(ing?.sub_group || "—")}</td>
    <td class="num">${fixed ? "—" : esc(valTxt(l.value, pm))}</td>
    <td class="num">${fixed ? "" : `<input class="cell-input num" data-lo inputmode="decimal" value="${esc(valTxt(b.lo, pm))}">`}</td>
    <td class="num">${fixed ? "" : `<input class="cell-input num" data-hi inputmode="decimal" value="${esc(valTxt(b.hi, pm))}">`}</td>
    <td>${fixed ? "" : `<input type="checkbox" class="chk" data-lock ${b.variable ? "" : "checked"}>`}</td></tr>`; }).join("")}
  </tbody></table></div></div>
  <div class="card"><div class="card-head"><h2>Nguyên liệu được phép thay thế</h2><span class="small muted">Chỉ thay trong cùng nhóm. Lượng chất tạo ngọt thay được quy đổi theo hệ số ngọt.</span></div>
    ${alts.map((a) => `<div style="margin-bottom:10px"><div class="nn-label" style="margin-bottom:6px">${esc(a.g)}</div><div class="chips">${a.items.map((i) => `<label class="chip"><input type="checkbox" class="chk" name="op-alt" value="${i.id}" ${noSugar && isSugar(i) ? "" : "checked"}>${esc(i.name)} <span class="muted">${fmtSmart(+i.price)} đ${+i.sweetness ? ` · ngọt ${fmtSmart(+i.sweetness)}` : ""}</span></label>`).join("")}</div></div>`).join("") || `<p class="muted">Công thức chưa có NL thuộc nhóm thay thế.</p>`}
    ${noSugar ? `<p class="small muted">Sản phẩm "không đường": đã bỏ chọn các loại đường mía/đường phèn.</p>` : ""}
  </div>
  <div id="op-out"></div>`;
  let last = null;
  qs("#op-run").onclick = () => {
    const bs = bounds.map((b) => {
      const tr = qs(`tr[data-b="${b.uid}"]`);
      const lo = tr?.querySelector("[data-lo]"), hi = tr?.querySelector("[data-hi]"), lock = tr?.querySelector("[data-lock]");
      if (!lo) return b;
      const l = r.lines.find((x) => x.uid === b.uid);
      return { ...b, lo: txtVal(lo.value, pm) ?? b.lo, hi: txtVal(hi.value, pm) ?? b.hi, variable: !lock.checked && +l.value > 0 };
    });
    const allowed = new Set(qsa('input[name="op-alt"]:checked').map((x) => x.value));
    const target = parseNum(val("op-target")) || null;
    const tol = (parseNum(val("op-tol")) || 0) / 100;
    last = optimize(r, S.ingMap, st, { bounds: bs, allowedSubs: allowed, tolerance: tol, targetCost: target });
    renderOut(target);
  };
  const renderOut = (target) => {
    const anyOk = target ? last.proposals.some((p) => p.meetsTarget && p.sweetOk) : null;
    qs("#op-out").innerHTML = `
    ${target && !anyOk ? alertBox("warning", "Chưa có phương án đạt chi phí mục tiêu", `Mục tiêu ${fmt(target, 1)} đ/chai. Bước 4: nhập thêm công thức mẫu hoặc nới giới hạn rồi chạy lại.`, `<a class="nn-btn nn-btn-secondary nn-btn-sm" href="#/import">Nhập thêm công thức</a>`) : ""}
    ${target && anyOk ? alertBox("success", "Có phương án đạt chi phí mục tiêu") : ""}
    ${last.shortfall > 0.001 ? alertBox("warning", "Giới hạn chất tạo ngọt quá hẹp", `Không đủ độ ngọt trong khoảng min/max (thiếu ${fmtPct(last.shortfall, 1)}). Nới giới hạn tối đa của chất tạo ngọt.`) : ""}
    <div class="steps" style="margin-top:16px">
    ${last.proposals.map((p, i) => `<div class="card proposal" style="margin:0">
      <div class="card-head"><h3>${esc(p.name)}</h3></div>
      <p class="small muted">${esc(p.desc)}</p>
      <div class="nn-kpi-value sm">${fmt(p.cost, 1)}<span class="nn-kpi-unit">đ/chai</span></div>
      <div class="toolbar" style="margin:8px 0">
        ${p.saving > 0.005 ? status("success", `Giảm ${fmt(p.saving, 1)} đ (${fmtPct(p.savingPct, 1)})`) : status("info", "Không giảm được")}
        ${p.sweetOk ? status("success", `Độ ngọt ${sgnPct(p.sweetDev)}`) : status("danger", `Độ ngọt lệch ${sgnPct(p.sweetDev)}`)}
        ${p.meetsTarget === null ? "" : p.meetsTarget ? status("success", "Đạt mục tiêu") : status("danger", "Chưa đạt mục tiêu")}
      </div>
      ${p.res.warnings.length ? alertBox("warning", "Cảnh báo", esc([...new Set(p.res.warnings)].join(" · "))) : ""}
      <table class="nn-table dense"><thead><tr><th>Thay đổi</th><th class="num">${unit}</th></tr></thead><tbody>
      ${p.changes.map((c) => `<tr><td>${esc(c.name)}${c.type === "add" ? " (thêm)" : c.type === "remove" ? " (bỏ)" : ""}</td><td class="num"><span class="muted">${dispVal(c.from, pm)}</span> → <b class="${c.to > c.from ? "diff-up" : "diff-down"}">${dispVal(c.to, pm)}</b></td></tr>`).join("") || `<tr><td colspan="2" class="muted">Không thay đổi</td></tr>`}
      </tbody></table>
      <div class="toolbar" style="margin-top:12px"><button class="nn-btn nn-btn-secondary nn-btn-sm" data-save="${i}">${icon("save", 16)}Lưu thành công thức</button></div>
    </div>`).join("")}
    </div>
    <div class="toolbar" style="margin-top:16px"><button class="nn-btn nn-btn-secondary nn-btn-md" id="op-export">${icon("download")}Xuất báo cáo: gốc + 3 phương án</button><button class="nn-btn nn-btn-secondary nn-btn-md" id="op-saveall">${icon("save")}Lưu cả 3 phương án</button></div>`;
    const mk = (p, i) => ({ ...clone(p.recipe), id: "ct_" + uid(), name: `${r.name} — PA${i + 1}`, is_current: false, source: "optimize", parent_id: r.id, target_cost: target || r.target_cost || null, status: target ? (p.meetsTarget ? "pass" : "fail") : "draft", note: p.desc, lines: p.recipe.lines.map((l) => ({ ...l, uid: uid(), min: null, max: null, locked: false })) });
    qsa("[data-save]").forEach((b) => (b.onclick = async () => { const n = mk(last.proposals[+b.dataset.save], +b.dataset.save); await db.upsert("recipes", n); await loadAll(); toast("Đã lưu " + n.name); b.disabled = true; }));
    qs("#op-saveall").onclick = async () => { const ns = last.proposals.map(mk); await db.upsertMany("recipes", ns); await loadAll(); toast("Đã lưu 3 phương án"); location.hash = "#/recipes?sel=" + [r.id, ...ns.map((n) => n.id)].join(","); };
    qs("#op-export").onclick = () => exportDialog([r, ...last.proposals.map(mk)], "Báo cáo tối ưu");
  };
}
