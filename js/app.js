// =====================================================================
//  R&D - Tính toán và Tối ưu Giá thành Sản phẩm — khung app
// =====================================================================
import { APP_NAME, APP_VERSION } from "./config.js";
import { db, auth, cloudEnabled } from "./db.js";
import { S, loadAll, icon, esc, status, alertBox, kpi, field, opts, toast, modal, confirmBox, qs, qsa, val } from "./ui.js";
import { fmt, fmtSmart, fmtPct, parseNum, fmtDate, calcRecipe, packCost, uid, ingY1, ingY2, defaultY2 } from "./calc.js";
import { norm } from "./importer.js";
import { exportTemplate } from "./exporter.js";
import * as RV from "./views-recipe.js";

const root = document.getElementById("app");
try { const t = localStorage.getItem("rd_theme"); if (t) document.documentElement.dataset.theme = t; } catch {}

const NAV = [
  { h: "#/", t: "Tổng quan", i: "home" },
  { h: "#/import", t: "Nhập công thức", i: "upload" },
  { h: "#/recipes", t: "Công thức", i: "list" },
  { h: "#/compare", t: "So sánh", i: "compare" },
  { h: "#/ingredients", t: "Nguyên liệu", i: "flask" },
  { h: "#/packaging", t: "Bao bì", i: "box" },
  { h: "#/settings", t: "Cài đặt", i: "gear" },
];

function shell() {
  root.innerHTML = `
  <div class="app-top">
    <header class="nn-header">
      <div class="nn-header-logo"><img src="icons/nutrinest-logo.png" alt="NutriNest" onerror="this.parentNode.innerHTML='<span>NutriNest</span>'"></div>
      <div class="nn-header-title">
        <span class="nn-header-dept">${icon("flask", 16)} R&amp;D</span>
        <span class="nn-header-app" title="${esc(APP_NAME)}">Tính toán và Tối ưu Giá thành Sản phẩm</span>
      </div>
      <div class="nn-header-end">
        <span class="nn-header-user hide-sm">${esc(auth.displayName)}${auth.isAdmin && cloudEnabled ? " · Admin" : ""}</span>
        <button class="header-menu-btn" id="btn-theme" title="Đổi giao diện sáng/tối" aria-label="Đổi giao diện sáng/tối">${icon("moon", 20)}</button>
        ${cloudEnabled ? `<button class="header-menu-btn" id="btn-logout" title="Đăng xuất" aria-label="Đăng xuất">${icon("logout", 20)}</button>` : ""}
      </div>
    </header>
    <nav class="tabs" id="tabs">${NAV.map((n) => `<a class="tab" href="${n.h}">${icon(n.i, 16)}${n.t}</a>`).join("")}</nav>
  </div>
  ${cloudEnabled ? "" : `<div class="banner">${alertBox("info", "Chế độ thử — dữ liệu chỉ lưu trên thiết bị này", "Điền địa chỉ Supabase trong js/config.js để lưu đám mây và dùng chung cho cả nhóm.")}</div>`}
  <main id="view"></main>`;
  qs("#btn-theme").onclick = () => {
    const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("rd_theme", t); } catch {}
  };
  const lo = qs("#btn-logout");
  if (lo) lo.onclick = async () => { await auth.signOut(); location.hash = "#/"; boot(); };
}

async function route() {
  const view = qs("#view");
  if (!view) return;
  const h = location.hash || "#/";
  const [path, query] = h.slice(1).split("?");
  const parts = path.split("/").filter(Boolean);
  const params = new URLSearchParams(query || "");
  qsa(".tab").forEach((a) => {
    const target = a.getAttribute("href").slice(1).split("/").filter(Boolean)[0] || "";
    const cur = parts[0] === "recipe" || parts[0] === "optimize" ? "recipes" : parts[0] || "";
    a.classList.toggle("active", target === cur);
  });
  window.scrollTo(0, 0);
  try {
    switch (parts[0]) {
      case undefined: return viewHome(view);
      case "import": return RV.viewImport(view);
      case "recipes": return RV.viewRecipes(view, params);
      case "recipe": return RV.viewRecipe(view, parts[1]);
      case "optimize": return RV.viewOptimize(view, parts[1]);
      case "compare": return RV.viewCompare(view, params);
      case "ingredients": return viewIngredients(view);
      case "packaging": return viewPackaging(view);
      case "settings": return viewSettings(view);
      default: view.innerHTML = alertBox("warning", "Không tìm thấy trang");
    }
  } catch (e) {
    console.error(e);
    view.innerHTML = alertBox("danger", "Có lỗi khi mở trang", esc(e.message || e));
  }
}
window.addEventListener("hashchange", route);

// ------------------------------------------------------------ đăng nhập
/** Ô mật khẩu có nút hiện/ẩn */
const passField = (id, label, autocomplete, hint = "") =>
  `<div class="nn-field"><label class="nn-label" for="${id}">${label}</label>
    <div class="nn-input-wrap nn-input-lg"><input id="${id}" class="nn-input" type="password" autocomplete="${autocomplete}" autocapitalize="off" autocorrect="off" spellcheck="false" minlength="6">
    <button type="button" class="nn-btn nn-btn-ghost nn-btn-sm" data-eye="${id}" aria-label="Hiện mật khẩu">Hiện</button></div>
    ${hint ? `<div class="nn-field-msg">${hint}</div>` : ""}</div>`;
const bindEyes = (el) => qsa("[data-eye]", el).forEach((b) => (b.onclick = () => {
  const inp = document.getElementById(b.dataset.eye);
  const show = inp.type === "password";
  inp.type = show ? "text" : "password";
  b.textContent = show ? "Ẩn" : "Hiện";
  b.setAttribute("aria-label", show ? "Ẩn mật khẩu" : "Hiện mật khẩu");
}));
const authMsg = (e) => {
  const m = e?.message || String(e);
  if (m === "Invalid login credentials") return "Sai email hoặc mật khẩu";
  if (/already registered/i.test(m)) return "Email này đã có tài khoản — chọn Đăng nhập hoặc Quên mật khẩu";
  if (/Email not confirmed/i.test(m)) return "Email chưa xác nhận — mở hộp thư và bấm link xác nhận";
  if (/Password should be at least/i.test(m)) return "Mật khẩu tối thiểu 6 ký tự";
  if (/rate limit/i.test(m)) return "Thao tác quá nhiều lần — đợi vài phút rồi thử lại";
  return m;
};

/** mode: login | signup | recovery (đặt mật khẩu mới từ link email) */
function viewLogin(msg = "", mode = "login") {
  const titles = { login: "Đăng nhập", signup: "Tạo tài khoản", recovery: "Đặt mật khẩu mới" };
  const body = {
    login: `
      ${field({ id: "lg-email", label: "Email", type: "email", attrs: 'autocomplete="username" inputmode="email" autocapitalize="off"' })}
      ${passField("lg-pass", "Mật khẩu", "current-password")}`,
    signup: `
      ${field({ id: "lg-name", label: "Họ tên", attrs: 'autocomplete="name"' })}
      ${field({ id: "lg-email", label: "Email", type: "email", attrs: 'autocomplete="username" inputmode="email" autocapitalize="off"' })}
      ${passField("lg-pass", "Mật khẩu", "new-password", "Tối thiểu 6 ký tự. Bấm Hiện để kiểm tra lại.")}
      ${passField("lg-pass2", "Nhập lại mật khẩu", "new-password")}`,
    recovery: `
      ${passField("lg-pass", "Mật khẩu mới", "new-password", "Tối thiểu 6 ký tự")}
      ${passField("lg-pass2", "Nhập lại mật khẩu mới", "new-password")}`,
  }[mode];
  root.innerHTML = `
  <div class="app-top"><header class="nn-header">
    <div class="nn-header-logo"><img src="icons/nutrinest-logo.png" alt="NutriNest"></div>
    <div class="nn-header-title"><span class="nn-header-dept">${icon("flask", 16)} R&amp;D</span><span class="nn-header-app">Tính toán và Tối ưu Giá thành</span></div>
  </header></div>
  <main><form class="card login" id="lg-form" novalidate>
    <h1 style="margin-bottom:16px">${titles[mode]}</h1>
    ${msg ? alertBox("info", msg) : ""}
    <div class="nn-stack" style="padding:0">
      ${body}
      <button type="submit" class="nn-btn nn-btn-primary nn-btn-lg" id="lg-go">${mode === "recovery" ? "Lưu mật khẩu mới" : titles[mode]}</button>
      ${mode === "recovery" ? "" : `<div class="toolbar" style="justify-content:space-between">
        <button type="button" class="nn-btn nn-btn-ghost nn-btn-sm" id="lg-toggle">${mode === "signup" ? "Đã có tài khoản? Đăng nhập" : "Tạo tài khoản mới"}</button>
        ${mode === "login" ? `<button type="button" class="nn-btn nn-btn-ghost nn-btn-sm" id="lg-forgot">Quên mật khẩu</button>` : ""}
      </div>`}
    </div>
  </form></main>`;
  bindEyes(root);
  const email0 = viewLogin._email || "";
  if (qs("#lg-email")) { qs("#lg-email").value = email0; qs("#lg-email").oninput = (e) => (viewLogin._email = e.target.value); }
  const tg = qs("#lg-toggle");
  if (tg) tg.onclick = () => viewLogin("", mode === "signup" ? "login" : "signup");
  const fg = qs("#lg-forgot");
  if (fg) fg.onclick = async () => {
    const email = val("lg-email").trim();
    if (!email) return toast("Nhập email trước rồi bấm Quên mật khẩu", "warning");
    try { await auth.resetPassword(email); toast("Đã gửi email đặt lại mật khẩu. Mở link trong email để đặt mật khẩu mới.", "success", 7000); } catch (e) { toast(authMsg(e), "danger"); }
  };
  qs("#lg-form").onsubmit = async (ev) => {
    ev.preventDefault();
    const pass = val("lg-pass");
    const email = qs("#lg-email") ? val("lg-email").trim() : "";
    if (mode !== "recovery" && !email) return toast("Nhập email", "warning");
    if (pass.length < 6) return toast("Mật khẩu tối thiểu 6 ký tự", "warning");
    if (mode !== "login" && pass !== val("lg-pass2")) return toast("Hai lần nhập mật khẩu chưa giống nhau", "warning");
    const btn = qs("#lg-go");
    btn.disabled = true;
    try {
      if (mode === "signup") {
        const r = await auth.signUp(email, pass, val("lg-name").trim());
        if (!r.session) { viewLogin("Đã tạo tài khoản. Mở email để xác nhận rồi quay lại đăng nhập.", "login"); return; }
        auth.user = r.user; await auth.loadProfile();
      } else if (mode === "recovery") {
        await auth.updatePassword(pass);
        toast("Đã đổi mật khẩu");
        history.replaceState(null, "", location.pathname + "#/");
      } else await auth.signIn(email, pass);
      boot();
    } catch (e) {
      toast(authMsg(e), "danger", 6000);
      btn.disabled = false;
    }
  };
}
// Mở link "đặt lại mật khẩu" trong email → hiện màn hình đặt mật khẩu mới
auth.onRecovery(() => viewLogin("Nhập mật khẩu mới cho tài khoản của bạn.", "recovery"));

// ------------------------------------------------------------ tổng quan
function viewHome(v) {
  const missing = S.ings.filter((i) => i.price === null || i.price === undefined || i.price === "").length;
  const cur = S.recipes.filter((r) => r.is_current);
  const recent = S.recipes.slice().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))).slice(0, 8);
  const spec = S.packs[0];
  v.innerHTML = `
  <div class="page-head"><h1 class="page-title">Tổng quan</h1></div>
  <div class="grid-kpi">
    ${kpi("Công thức", S.recipes.length, "CT", `<span>Đang dùng: <b>${cur.length}</b></span>`)}
    ${kpi("Nguyên liệu", S.ings.length, "NL", `<span>Thiếu giá: <b>${missing}</b></span>`, missing ? status("warning", "Cần bổ sung") : status("success", "Đủ giá"))}
    ${kpi("Quy cách bao bì", S.packs.length, "", spec ? `<span>${esc(spec.name)}: <b>${fmt(packCost(spec))} đ</b></span>` : "")}
    ${kpi("Đạt mục tiêu", S.recipes.filter((r) => r.status === "pass").length, "CT", `<span>Chưa đạt: <b>${S.recipes.filter((r) => r.status === "fail").length}</b></span>`)}
  </div>
  <div class="card"><div class="card-head"><h2>Quy trình 4 bước</h2></div>
    <div class="steps">
      <div class="step"><div class="step-no">1</div><h3>Nhập công thức mẫu</h3><p class="muted small">Chọn một hoặc nhiều file Excel. App tự đọc tỷ lệ, ghép nguyên liệu, cho sửa trước khi lưu.</p><a class="nn-btn nn-btn-primary nn-btn-md" href="#/import">${icon("upload")}Nhập file Excel</a></div>
      <div class="step"><div class="step-no">2</div><h3>Tính chi phí</h3><p class="muted small">Chi phí 1 chai, theo mẻ sản xuất (BOM + hao hụt) và so sánh nhiều sản phẩm.</p><a class="nn-btn nn-btn-secondary nn-btn-md" href="#/recipes">${icon("list")}Danh sách công thức</a></div>
      <div class="step"><div class="step-no">3</div><h3>Đề xuất 3 công thức tối ưu</h3><p class="muted small">Giữ độ ngọt tương đương, trong giới hạn min/max, thay NL cùng nhóm rẻ hơn.</p><a class="nn-btn nn-btn-secondary nn-btn-md" href="#/recipes">${icon("spark")}Chọn công thức để tối ưu</a></div>
      <div class="step"><div class="step-no">4</div><h3>Chưa đạt? Nhập thêm</h3><p class="muted small">Nếu chưa có phương án đạt giá mục tiêu, nhập thêm công thức mẫu và lặp lại.</p><a class="nn-btn nn-btn-secondary nn-btn-md" href="#/import">${icon("plus")}Nhập thêm công thức</a></div>
    </div>
  </div>
  ${missing ? alertBox("warning", `${missing} nguyên liệu chưa có giá`, "Chi phí của các công thức dùng NL này sẽ bị thiếu. Bổ sung tại mục Nguyên liệu.", `<a class="nn-btn nn-btn-secondary nn-btn-sm" href="#/ingredients?missing=1">Bổ sung giá</a>`) : ""}
  <div class="card" style="margin-top:16px"><div class="card-head"><h2>Công thức gần đây</h2><a class="nn-btn nn-btn-ghost nn-btn-sm" href="#/recipes">Xem tất cả</a></div>
  ${recent.length ? `<div class="nn-table-wrap"><table class="nn-table"><thead><tr><th>Sản phẩm</th><th>Công thức</th><th class="num">Chi phí NVL/chai</th><th>Cập nhật</th></tr></thead><tbody>
    ${recent.map((r) => `<tr><td>${esc(r.product)}</td><td><a href="#/recipe/${r.id}">${esc(r.name || "(chưa đặt tên)")}</a></td><td class="num">${fmt(calcRecipe(r, S.ingMap, S.settings).materialCost, 1)} đ</td><td class="small muted">${fmtDate(r.updated_at)}</td></tr>`).join("")}
  </tbody></table></div>` : `<p class="muted">Chưa có công thức. Bắt đầu bằng Bước 1.</p>`}
  </div>`;
}

// ------------------------------------------------------------ nguyên liệu
const hasPrice = (i) => !(i.price === null || i.price === undefined || i.price === "");
const fmtY = (v) => fmt(v, 4); // định mức Y1, Y2, Y tổng: 4 số lẻ
const yTxt = (v) => (v === null || v === undefined || v === "" ? "" : String(+(+v).toFixed(6)).replace(".", ","));
function viewIngredients(v) {
  const q = new URLSearchParams(location.hash.split("?")[1] || "");
  const st = S.settings;
  v.innerHTML = `
  <div class="page-head"><h1 class="page-title">Nguyên liệu</h1>
    <div class="toolbar">
      ${auth.isAdmin ? `<label class="nn-btn nn-btn-secondary nn-btn-md">${icon("upload")}Cập nhật giá từ Excel<input type="file" id="ing-xlsx" accept=".xlsx" hidden></label>
      <button class="nn-btn nn-btn-primary nn-btn-md" id="ing-add">${icon("plus")}Thêm nguyên liệu</button>` : ""}
    </div></div>
  ${auth.isAdmin ? "" : alertBox("info", "Chỉ Admin được sửa giá nguyên liệu")}
  <div class="card"><div class="grid-form">
    ${field({ id: "f-q", label: "Tìm kiếm", attrs: 'placeholder="Tên, mã WMS, tên khác…"' })}
    ${field({ id: "f-cat", label: "Loại nguyên liệu", type: "select", options: [{ value: "", label: "Tất cả" }, ...st.categories, { value: "__none", label: "(Chưa phân loại)" }] })}
    ${field({ id: "f-grp", label: "Nhóm thay thế", type: "select", options: [{ value: "", label: "Tất cả" }, ...st.sub_groups, { value: "__none", label: "(Chưa có nhóm)" }] })}
    ${field({ id: "f-miss", label: "Giá", type: "select", options: [{ value: "", label: "Tất cả" }, { value: "1", label: "Chưa có giá" }], value: q.get("missing") || "" })}
  </div></div>
  <div class="nn-table-wrap"><table class="nn-table dense"><thead><tr>
    <th>Mã WMS</th><th>Nguyên liệu</th><th>Loại</th><th>ĐVT</th><th class="num">Đơn giá (đ)</th><th>Nhóm thay thế</th><th class="num">Hệ số ngọt</th><th class="num" title="Định mức bán thành phẩm">Y1</th><th class="num" title="Định mức sản xuất">Y2</th><th class="num" title="Y1 × Y2">Y tổng</th><th class="num">Min–Max</th><th></th>
  </tr></thead><tbody id="ing-body"></tbody></table></div>
  <p class="small muted" id="ing-count"></p>`;
  const render = () => {
    const qq = norm(val("f-q")), cat = val("f-cat"), grp = val("f-grp"), miss = val("f-miss");
    const rows = S.ings.filter((i) => {
      if (qq && !norm([i.name, i.wms, ...(i.aliases || [])].join(" ")).includes(qq)) return false;
      if (cat === "__none" ? i.category : cat && i.category !== cat) return false;
      if (grp === "__none" ? i.sub_group : grp && i.sub_group !== grp) return false;
      if (miss && hasPrice(i)) return false;
      return true;
    });
    qs("#ing-body").innerHTML = rows.map((i) => `<tr>
      <td class="nn-mono">${esc(i.wms || "—")}</td>
      <td><b>${esc(i.name)}</b>${i.aliases?.length ? `<div class="small muted">${esc(i.aliases.slice(0, 3).join(", "))}</div>` : ""}</td>
      <td>${i.category ? esc(i.category) : status("warning", "Chưa phân loại")}</td>
      <td>${esc(i.unit || "")}</td>
      <td class="num">${hasPrice(i) ? fmtSmart(+i.price) : status("warning", "Chưa có giá")}</td>
      <td>${esc(i.sub_group || "—")}</td>
      <td class="num">${+i.sweetness ? fmtSmart(+i.sweetness) : "—"}</td>
      <td class="num">${fmtY(ingY1(i, st))}</td>
      <td class="num">${fmtY(ingY2(i, st))}</td>
      <td class="num"><b>${fmtY(ingY1(i, st) * ingY2(i, st))}</b></td>
      <td class="num small">${i.min_pct !== null && i.min_pct !== undefined && i.min_pct !== "" ? fmtPct(+i.min_pct) : "—"} – ${i.max_pct !== null && i.max_pct !== undefined && i.max_pct !== "" ? fmtPct(+i.max_pct) : "—"}</td>
      <td class="nowrap">
        <button class="icon-btn" data-hist="${i.id}" title="Lịch sử giá" aria-label="Lịch sử giá">${icon("history")}</button>
        ${auth.isAdmin ? `<button class="icon-btn" data-edit="${i.id}" title="Sửa" aria-label="Sửa">${icon("edit")}</button><button class="icon-btn" data-del="${i.id}" title="Xoá" aria-label="Xoá">${icon("trash")}</button>` : ""}
      </td></tr>`).join("") || `<tr><td colspan="12" class="muted">Không có nguyên liệu phù hợp</td></tr>`;
    qs("#ing-count").textContent = `${rows.length} / ${S.ings.length} nguyên liệu`;
  };
  ["f-q", "f-cat", "f-grp", "f-miss"].forEach((id) => qs("#" + id).addEventListener("input", render));
  render();
  qs("#ing-body").onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.edit) editIngredient(S.ingMap.get(b.dataset.edit)).then(render);
    if (b.dataset.hist) priceHistory(S.ingMap.get(b.dataset.hist));
    if (b.dataset.del) {
      const i = S.ingMap.get(b.dataset.del);
      const used = S.recipes.filter((r) => r.lines?.some((l) => l.ingredient_id === i.id)).length;
      if (await confirmBox("Xoá nguyên liệu", `Xoá <b>${esc(i.name)}</b>?${used ? ` Đang dùng trong ${used} công thức — các dòng đó sẽ báo "chưa ghép nguyên liệu".` : ""}`, "Xoá nguyên liệu")) {
        await db.remove("ingredients", i.id); await loadAll(); render(); toast("Đã xoá nguyên liệu");
      }
    }
  };
  const add = qs("#ing-add");
  if (add) add.onclick = () => editIngredient(null).then(render);
  const xl = qs("#ing-xlsx");
  if (xl) xl.onchange = () => importPrices(xl.files[0]).then(render).finally(() => (xl.value = ""));
}

async function editIngredient(ing) {
  const st = S.settings;
  const i = ing ? { ...ing } : { id: "ing_" + uid(), name: "", wms: "", unit: "Gram", category: "", price: null, sub_group: "", sweetness: 0, yield_factor: st.default_yield, y2: defaultY2(st), min_pct: null, max_pct: null, aliases: [], note: "" };
  const pctTxt = (x) => (x === null || x === undefined || x === "" ? "" : String(+(x * 100).toFixed(6)).replace(".", ","));
  const body = `<div class="grid-form">
    ${field({ id: "e-name", label: "Tên nguyên liệu", value: i.name })}
    ${field({ id: "e-wms", label: "Mã WMS", value: i.wms })}
    ${field({ id: "e-cat", label: "Loại nguyên liệu", type: "select", value: i.category, options: [{ value: "", label: "(Chưa phân loại)" }, ...st.categories] })}
    ${field({ id: "e-unit", label: "Đơn vị", type: "select", value: i.unit, options: st.units })}
    ${field({ id: "e-price", label: "Đơn giá", unit: "đ / đơn vị", value: hasPrice(i) ? String(i.price).replace(".", ",") : "", attrs: 'inputmode="decimal" placeholder="Chưa có giá"' })}
    ${field({ id: "e-grp", label: "Nhóm thay thế", type: "select", value: i.sub_group, options: [{ value: "", label: "(Không thay thế)" }, ...st.sub_groups] })}
    ${field({ id: "e-sweet", label: "Hệ số ngọt (đường = 1)", value: String(i.sweetness ?? 0).replace(".", ","), attrs: 'inputmode="decimal"' })}
    ${field({ id: "e-y", label: "Y1 — Định mức bán thành phẩm", value: yTxt(ingY1(i, st)), attrs: 'inputmode="decimal"' })}
    ${field({ id: "e-y2", label: "Y2 — Định mức sản xuất", value: yTxt(ingY2(i, st)), attrs: 'inputmode="decimal"' })}
    ${field({ id: "e-yt", label: "Y tổng = Y1 × Y2", value: fmtY(ingY1(i, st) * ingY2(i, st)), attrs: "readonly tabindex=\"-1\"", hint: "Tự tính, dùng cho chi phí 1 chai và BOM" })}
    ${field({ id: "e-min", label: "Tỷ lệ tối thiểu", unit: "%", value: pctTxt(i.min_pct), attrs: 'inputmode="decimal" placeholder="Không giới hạn"' })}
    ${field({ id: "e-max", label: "Tỷ lệ tối đa", unit: "%", value: pctTxt(i.max_pct), attrs: 'inputmode="decimal" placeholder="Không giới hạn"' })}
  </div>
  <div style="margin-top:12px">${field({ id: "e-alias", label: "Tên khác trong file công thức (mỗi dòng 1 tên)", type: "textarea", value: (i.aliases || []).join("\n") })}</div>
  <div style="margin-top:12px">${field({ id: "e-note", label: "Ghi chú", value: i.note || "" })}</div>`;
  const yInput = (id) => { const t = val(id).trim(); const v = parseNum(t); return t === "" || isNaN(v) || v <= 0 ? null : v; };
  return modal({
    title: ing ? "Sửa nguyên liệu" : "Thêm nguyên liệu", body,
    onOpen: (d) => {
      const upd = () => { const y1 = yInput("e-y"), y2 = yInput("e-y2"); qs("#e-yt").value = y1 && y2 ? fmtY(y1 * y2) : "—"; };
      d.querySelector("#e-y").addEventListener("input", upd);
      d.querySelector("#e-y2").addEventListener("input", upd);
    },
    onOk: async () => {
      const y1 = yInput("e-y"), y2 = yInput("e-y2");
      if (!y1 || !y2) { toast("Y1 và Y2 phải là số lớn hơn 0", "warning"); return false; }
      const name = val("e-name").trim();
      if (!name) { toast("Nhập tên nguyên liệu", "warning"); return false; }
      const pv = val("e-price").trim();
      const price = pv === "" ? null : parseNum(pv);
      if (pv !== "" && isNaN(price)) { toast("Đơn giá không hợp lệ", "warning"); return false; }
      const pct = (id) => { const t = val(id).trim(); return t === "" ? null : parseNum(t) / 100; };
      const next = {
        ...i, name, wms: val("e-wms").trim(), category: val("e-cat"), unit: val("e-unit"), price, sub_group: val("e-grp"),
        sweetness: parseNum(val("e-sweet")) || 0, yield_factor: y1, y2,
        min_pct: pct("e-min"), max_pct: pct("e-max"), aliases: val("e-alias").split("\n").map((x) => x.trim()).filter(Boolean), note: val("e-note"),
      };
      delete next.loss_pct; // đã chuyển sang Y2
      if (ing && (ing.price ?? null) !== (price ?? null)) {
        await db.upsert("price_history", { id: "ph_" + uid(), ingredient_id: i.id, name, old_price: ing.price ?? null, new_price: price, changed_at: new Date().toISOString(), changed_by: auth.displayName });
      }
      await db.upsert("ingredients", next);
      await loadAll();
      toast("Đã lưu nguyên liệu");
    },
  });
}

async function priceHistory(ing) {
  const hist = (await db.list("price_history")).filter((h) => h.ingredient_id === ing.id).sort((a, b) => String(b.changed_at).localeCompare(String(a.changed_at)));
  modal({
    title: `Lịch sử giá — ${ing.name}`, okText: "", cancelText: "Đóng",
    body: hist.length ? `<div class="nn-table-wrap"><table class="nn-table"><thead><tr><th>Ngày</th><th class="num">Giá cũ</th><th class="num">Giá mới</th><th class="num">Thay đổi</th><th>Người sửa</th></tr></thead><tbody>
      ${hist.map((h) => { const d = h.old_price ? h.new_price / h.old_price - 1 : null; return `<tr><td>${fmtDate(h.changed_at)} ${new Date(h.changed_at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</td><td class="num">${fmtSmart(h.old_price)}</td><td class="num">${fmtSmart(h.new_price)}</td><td class="num ${d > 0 ? "diff-up" : "diff-down"}">${d === null ? "—" : (d > 0 ? "+" : "") + fmtPct(d, 1)}</td><td>${esc(h.changed_by || "")}</td></tr>`; }).join("")}
    </tbody></table></div>` : `<p class="muted">Chưa có thay đổi giá nào được ghi nhận.</p>`,
  });
}

/** Cập nhật giá hàng loạt từ file Excel có cột "Tên mặt hàng"/"Mã"/"Đơn giá" */
async function importPrices(file) {
  if (!file) return;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  let hr = 0, cName = 0, cCode = 0, cPrice = 0, cUnit = 0, cCat = 0;
  ws.eachRow((row, r) => {
    if (hr) return;
    row.eachCell((c, col) => {
      const t = norm(typeof c.value === "string" ? c.value : c.value?.richText?.map((x) => x.text).join("") || "");
      if (/ten mat hang|nguyen lieu|ten nl/.test(t) && !/loai/.test(t)) cName = col;
      if (/^ma/.test(t)) cCode = col;
      if (/don gia|gia thanh/.test(t)) cPrice = col;
      if (/^don vi/.test(t)) cUnit = col;
      if (/loai/.test(t)) cCat = col;
    });
    if (cName && cPrice) hr = r;
  });
  if (!hr) return toast("Không tìm thấy cột Tên mặt hàng / Đơn giá", "danger");
  const cv = (c) => { const v = c.value; return v && typeof v === "object" ? v.result ?? v.text ?? "" : v ?? ""; };
  const changes = [], added = [];
  ws.eachRow((row, r) => {
    if (r <= hr) return;
    const name = String(cv(row.getCell(cName)) || "").replace(/\s+/g, " ").trim();
    if (!name) return;
    const code = cCode ? String(cv(row.getCell(cCode)) || "").trim() : "";
    const p = cv(row.getCell(cPrice));
    const price = p === "" || p === null ? null : +p;
    const ex = S.ings.find((i) => (code && i.wms === code) || norm(i.name) === norm(name));
    if (ex) { if (price !== null && !isNaN(price) && +ex.price !== price) changes.push({ ing: ex, price }); }
    else added.push({ id: "ing_" + uid(), name, wms: code, unit: cUnit ? String(cv(row.getCell(cUnit)) || "Gram") : "Gram", category: cCat ? String(cv(row.getCell(cCat)) || "") : "", price: isNaN(price) ? null : price, sub_group: "", sweetness: 0, yield_factor: S.settings.default_yield, y2: defaultY2(S.settings), min_pct: null, max_pct: null, aliases: [], note: "" });
  });
  const ok = await modal({
    title: "Cập nhật giá từ Excel", okText: `Cập nhật ${changes.length} giá, thêm ${added.length} NL`,
    body: `<p>Đổi giá <b>${changes.length}</b> nguyên liệu, thêm mới <b>${added.length}</b>.</p>
      ${changes.length ? `<div class="nn-table-wrap"><table class="nn-table dense"><thead><tr><th>Nguyên liệu</th><th class="num">Giá cũ</th><th class="num">Giá mới</th></tr></thead><tbody>${changes.map((c) => `<tr><td>${esc(c.ing.name)}</td><td class="num">${fmtSmart(c.ing.price)}</td><td class="num">${fmtSmart(c.price)}</td></tr>`).join("")}</tbody></table></div>` : ""}
      ${added.length ? `<p class="small muted" style="margin-top:8px">Thêm: ${esc(added.map((a) => a.name).join(", "))}</p>` : ""}`,
  });
  if (!ok) return;
  const now = new Date().toISOString();
  await db.upsertMany("price_history", changes.map((c) => ({ id: "ph_" + uid(), ingredient_id: c.ing.id, name: c.ing.name, old_price: c.ing.price ?? null, new_price: c.price, changed_at: now, changed_by: auth.displayName })));
  await db.upsertMany("ingredients", [...changes.map((c) => ({ ...c.ing, price: c.price })), ...added]);
  await loadAll();
  toast("Đã cập nhật bảng giá");
}

// ------------------------------------------------------------ bao bì
function viewPackaging(v) {
  const admin = auth.isAdmin;
  v.innerHTML = `
  <div class="page-head"><h1 class="page-title">Bao bì & quy cách đóng gói</h1>
    ${admin ? `<button class="nn-btn nn-btn-primary nn-btn-md" id="pk-add">${icon("plus")}Thêm quy cách</button>` : ""}</div>
  ${admin ? "" : alertBox("info", "Chỉ Admin được sửa chi phí bao bì")}
  <div id="pk-list"></div>`;
  const render = () => {
    qs("#pk-list").innerHTML = S.packs.map((p) => `
    <div class="card" data-pk="${p.id}">
      <div class="card-head"><div class="toolbar"><h2>${esc(p.name)}</h2>${status("info", fmt(packCost(p), 1) + " đ / chai")}</div>
        ${admin ? `<div class="toolbar"><button class="nn-btn nn-btn-secondary nn-btn-sm" data-act="rename">${icon("edit", 16)}Đổi tên</button><button class="nn-btn nn-btn-secondary nn-btn-sm" data-act="copy">${icon("copy", 16)}Nhân bản</button><button class="nn-btn nn-btn-secondary nn-btn-sm" data-act="del">${icon("trash", 16)}Xoá</button></div>` : ""}</div>
      <div class="nn-table-wrap"><table class="nn-table dense"><thead><tr><th>Hạng mục</th><th>Mã WMS</th><th class="num">Đơn giá (đ)</th><th class="num">Dùng chung cho (chai)</th><th class="num">đ / chai</th><th>Nguồn</th><th>Ghi chú</th><th></th></tr></thead><tbody>
      ${p.items.map((it, k) => `<tr data-k="${k}">
        <td>${admin ? `<input class="cell-input" data-f="name" value="${esc(it.name)}">` : esc(it.name)}</td>
        <td>${admin ? `<input class="cell-input" data-f="wms" value="${esc(it.wms || "")}">` : esc(it.wms || "")}</td>
        <td class="num">${admin ? `<input class="cell-input num" data-f="price" inputmode="decimal" value="${esc(String(it.price ?? 0).replace(".", ","))}">` : fmt(it.price)}</td>
        <td class="num">${admin ? `<input class="cell-input num" data-f="per" inputmode="decimal" value="${esc(String(it.per ?? 1))}">` : it.per}</td>
        <td class="num"><b>${fmt((+it.price || 0) / (+it.per || 1), 1)}</b></td>
        <td>${admin ? `<input class="cell-input" data-f="source" value="${esc(it.source || "")}">` : esc(it.source || "")}</td>
        <td>${admin ? `<input class="cell-input" data-f="note" value="${esc(it.note || "")}">` : esc(it.note || "")}</td>
        <td>${admin ? `<button class="icon-btn" data-act="rm" aria-label="Xoá dòng">${icon("trash")}</button>` : ""}</td></tr>`).join("")}
      </tbody></table></div>
      ${admin ? `<div class="toolbar" style="margin-top:8px"><button class="nn-btn nn-btn-ghost nn-btn-sm" data-act="addrow">${icon("plus", 16)}Thêm hạng mục</button><span class="small muted">Thay đổi được lưu tự động</span></div>` : ""}
    </div>`).join("") || `<p class="muted">Chưa có quy cách nào.</p>`;
  };
  render();
  const save = async (p) => { await db.upsert("packaging", p); await loadAll(); };
  qs("#pk-list").addEventListener("change", async (e) => {
    const inp = e.target.closest("input[data-f]");
    if (!inp) return;
    const p = S.packs.find((x) => x.id === inp.closest("[data-pk]").dataset.pk);
    const k = +inp.closest("tr").dataset.k;
    const f = inp.dataset.f;
    p.items[k][f] = f === "price" || f === "per" ? parseNum(inp.value) || 0 : inp.value;
    await save(p); render(); toast("Đã lưu");
  });
  qs("#pk-list").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const p = S.packs.find((x) => x.id === b.closest("[data-pk]").dataset.pk);
    const act = b.dataset.act;
    if (act === "addrow") { p.items.push({ name: "Hạng mục mới", wms: "", price: 0, per: 1, source: "", note: "" }); await save(p); render(); }
    if (act === "rm") { p.items.splice(+b.closest("tr").dataset.k, 1); await save(p); render(); }
    if (act === "copy") { await save({ ...JSON.parse(JSON.stringify(p)), id: "pk_" + uid(), name: p.name + " (bản sao)" }); render(); }
    if (act === "rename") {
      await modal({ title: "Đổi tên quy cách", body: field({ id: "pk-name", label: "Tên quy cách", value: p.name }), onOk: async () => { p.name = val("pk-name").trim() || p.name; await save(p); } });
      render();
    }
    if (act === "del" && (await confirmBox("Xoá quy cách", `Xoá quy cách <b>${esc(p.name)}</b>?`, "Xoá quy cách"))) { await db.remove("packaging", p.id); await loadAll(); render(); }
  });
  const add = qs("#pk-add");
  if (add) add.onclick = async () => {
    await modal({ title: "Thêm quy cách đóng gói", body: field({ id: "pk-name", label: "Tên quy cách", attrs: 'placeholder="Ví dụ: Lốc 8, Hộp 10 chai…"' }), onOk: async () => {
      const name = val("pk-name").trim();
      if (!name) { toast("Nhập tên quy cách", "warning"); return false; }
      const base = S.packs[0];
      await save({ id: "pk_" + uid(), name, items: base ? JSON.parse(JSON.stringify(base.items)) : [] });
    } });
    render();
  };
}

// ------------------------------------------------------------ cài đặt
async function viewSettings(v) {
  const st = S.settings;
  const admin = auth.isAdmin;
  const dis = admin ? "" : "disabled";
  const pct = (x) => String(+(x * 100).toFixed(4)).replace(".", ",");
  v.innerHTML = `
  <div class="page-head"><h1 class="page-title">Cài đặt</h1>${admin ? `<button class="nn-btn nn-btn-primary nn-btn-md" id="st-save">${icon("save")}Lưu cài đặt</button>` : ""}</div>
  ${admin ? "" : alertBox("info", "Chỉ Admin được sửa tham số")}
  <div class="card"><div class="card-head"><h2>Tham số giá bán</h2></div><div class="grid-form">
    ${field({ id: "s-oh", label: "Chi phí khấu hao & SX chung", unit: "đ/chai", value: st.overhead, attrs: `inputmode="decimal" ${dis}` })}
    ${field({ id: "s-m", label: "Biên lợi nhuận kỳ vọng", unit: "%", value: pct(st.margin), attrs: `inputmode="decimal" ${dis}` })}
    ${field({ id: "s-npp", label: "Chiết khấu NPP", unit: "%", value: pct(st.ck_npp), attrs: `inputmode="decimal" ${dis}` })}
    ${field({ id: "s-dl", label: "Chiết khấu đại lý", unit: "%", value: pct(st.ck_dl), attrs: `inputmode="decimal" ${dis}` })}
    ${field({ id: "s-vat", label: "Thuế suất VAT", unit: "%", value: pct(st.vat), attrs: `inputmode="decimal" ${dis}` })}
  </div></div>
  <div class="card"><div class="card-head"><h2>Mặc định công thức & tối ưu</h2></div><div class="grid-form">
    ${field({ id: "s-w", label: "Trọng lượng mặc định", unit: "g", value: st.default_weight, attrs: `inputmode="decimal" ${dis}` })}
    ${field({ id: "s-y", label: "Y1 mặc định (định mức bán thành phẩm)", value: yTxt(st.default_yield), attrs: `inputmode="decimal" ${dis}` })}
    ${field({ id: "s-y2", label: "Y2 mặc định (định mức sản xuất)", value: yTxt(defaultY2(st)), attrs: `inputmode="decimal" ${dis}`, hint: "Dùng cho nguyên liệu mới. Y tổng = Y1 × Y2" })}
    ${field({ id: "s-at", label: "Hệ số ngâm thấm — tổng", value: st.absorb_total, attrs: `inputmode="decimal" ${dis}`, hint: "Dung dịch ngâm thấm = sợi × (tổng − gốc) / gốc" })}
    ${field({ id: "s-ab", label: "Hệ số ngâm thấm — gốc", value: st.absorb_base, attrs: `inputmode="decimal" ${dis}` })}
    ${field({ id: "s-sf", label: "Hệ số nước ngâm yến", unit: "× sợi", value: st.soak_factor, attrs: `inputmode="decimal" ${dis}` })}
    ${field({ id: "s-sc", label: "Tỷ lệ canxi trong nước ngâm", unit: "%", value: pct(st.soak_calcium_pct), attrs: `inputmode="decimal" ${dis}` })}
    ${field({ id: "s-tol", label: "Độ ngọt cho phép lệch", unit: "±%", value: pct(st.sweet_tolerance), attrs: `inputmode="decimal" ${dis}` })}
    ${field({ id: "s-rg", label: "Khoảng thay đổi mặc định", unit: "±%", value: pct(st.default_range), attrs: `inputmode="decimal" ${dis}`, hint: "Dùng khi NL chưa khai báo min/max" })}
  </div></div>
  <div class="card"><div class="card-head"><h2>Danh sách xổ xuống</h2><span class="small muted">Mỗi dòng một mục</span></div><div class="grid-form">
    ${field({ id: "s-cat", label: "Loại nguyên liệu", type: "textarea", value: st.categories.join("\n"), attrs: dis })}
    ${field({ id: "s-grp", label: "Nhóm thay thế", type: "textarea", value: st.sub_groups.join("\n"), attrs: dis })}
    ${field({ id: "s-unit", label: "Đơn vị", type: "textarea", value: st.units.join("\n"), attrs: dis })}
    ${field({ id: "s-rep", label: "Người lập báo cáo", type: "textarea", value: st.reporters.join("\n"), attrs: dis })}
    ${field({ id: "s-prod", label: "Sản phẩm", type: "textarea", value: st.products.join("\n"), attrs: dis })}
  </div></div>
  <div class="card"><div class="card-head"><h2>Tài khoản</h2></div>
    <div class="grid-form">${cloudEnabled ? field({ id: "s-myname", label: "Họ tên hiển thị", value: auth.profile?.full_name || "" }) : ""}</div>
    <div class="toolbar" style="margin-top:12px">
      ${cloudEnabled ? `<button class="nn-btn nn-btn-secondary nn-btn-md" id="s-name-save">Lưu họ tên</button><button class="nn-btn nn-btn-secondary nn-btn-md" id="s-pass">Đổi mật khẩu</button>` : ""}
      <span class="small muted">Lưu trữ: ${cloudEnabled ? "Supabase (đám mây)" : "Thiết bị này (chế độ thử)"} · Phiên bản ${APP_VERSION}</span>
    </div>
    <div id="users" style="margin-top:12px"></div>
  </div>
  <div class="card"><div class="card-head"><h2>Dữ liệu</h2></div><div class="toolbar">
    <button class="nn-btn nn-btn-secondary nn-btn-md" id="s-tpl">${icon("download")}Tải file mẫu nhập công thức</button>
    <button class="nn-btn nn-btn-secondary nn-btn-md" id="s-backup">${icon("download")}Sao lưu dữ liệu (JSON)</button>
    ${admin ? `<label class="nn-btn nn-btn-secondary nn-btn-md">${icon("upload")}Khôi phục từ bản sao lưu<input type="file" id="s-restore" accept=".json" hidden></label>` : ""}
  </div></div>`;
  qs("#s-tpl").onclick = () => exportTemplate(S.ings, st);
  qs("#s-backup").onclick = async () => {
    const data = { app: "rd-giathanh", version: APP_VERSION, at: new Date().toISOString() };
    for (const t of ["ingredients", "packaging", "settings", "recipes", "price_history"]) data[t] = await db.list(t);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
    a.download = `rd-giathanh-saoluu-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
  const rs = qs("#s-restore");
  if (rs) rs.onchange = async () => {
    try {
      const data = JSON.parse(await rs.files[0].text());
      if (data.app !== "rd-giathanh") throw new Error("File không phải bản sao lưu của app");
      if (!(await confirmBox("Khôi phục dữ liệu", "Ghi đè các bản ghi trùng mã bằng dữ liệu trong file sao lưu?", "Khôi phục"))) return;
      for (const t of ["ingredients", "packaging", "settings", "recipes", "price_history"]) if (Array.isArray(data[t])) await db.upsertMany(t, data[t]);
      await loadAll(true); toast("Đã khôi phục dữ liệu"); route();
    } catch (e) { toast(e.message, "danger"); }
  };
  const ns = qs("#s-name-save");
  if (ns) ns.onclick = async () => { try { await auth.updateName(val("s-myname").trim()); toast("Đã lưu họ tên"); shell(); route(); } catch (e) { toast(e.message, "danger"); } };
  const ps = qs("#s-pass");
  if (ps) ps.onclick = () => modal({
    title: "Đổi mật khẩu", okText: "Lưu mật khẩu mới",
    body: `<div class="nn-stack" style="padding:0">${passField("cp-1", "Mật khẩu mới", "new-password", "Tối thiểu 6 ký tự")}${passField("cp-2", "Nhập lại mật khẩu mới", "new-password")}</div>`,
    onOpen: (d) => bindEyes(d),
    onOk: async () => {
      const p1 = val("cp-1");
      if (p1.length < 6) { toast("Mật khẩu tối thiểu 6 ký tự", "warning"); return false; }
      if (p1 !== val("cp-2")) { toast("Hai lần nhập mật khẩu chưa giống nhau", "warning"); return false; }
      try { await auth.updatePassword(p1); toast("Đã đổi mật khẩu"); } catch (e) { toast(authMsg(e), "danger"); return false; }
    },
  });
  const sv = qs("#st-save");
  if (sv) sv.onclick = async () => {
    const n = (id) => parseNum(val(id));
    const p = (id) => parseNum(val(id)) / 100;
    const lines = (id) => val(id).split("\n").map((x) => x.trim()).filter(Boolean);
    const next = {
      ...st, overhead: n("s-oh"), margin: p("s-m"), ck_npp: p("s-npp"), ck_dl: p("s-dl"), vat: p("s-vat"),
      default_weight: n("s-w"), default_yield: n("s-y"), default_y2: n("s-y2"), absorb_total: n("s-at"), absorb_base: n("s-ab"),
      soak_factor: n("s-sf"), soak_calcium_pct: p("s-sc"), sweet_tolerance: p("s-tol"), default_range: p("s-rg"),
      categories: lines("s-cat"), sub_groups: lines("s-grp"), units: lines("s-unit"), reporters: lines("s-rep"), products: lines("s-prod"), id: "main",
    };
    for (const k of ["overhead", "margin", "ck_npp", "ck_dl", "vat", "default_weight", "default_yield", "default_y2"]) if (isNaN(next[k])) return toast("Có ô số không hợp lệ", "danger");
    await db.upsert("settings", next); await loadAll(); toast("Đã lưu cài đặt");
  };
  if (admin && cloudEnabled) {
    try {
      const users = await auth.listProfiles();
      qs("#users").innerHTML = `<h3 style="margin-bottom:8px">Người dùng & phân quyền</h3><div class="nn-table-wrap"><table class="nn-table dense"><thead><tr><th>Email</th><th>Họ tên</th><th>Quyền</th></tr></thead><tbody>
        ${users.map((u) => `<tr><td>${esc(u.email)}</td><td>${esc(u.full_name || "")}</td><td><select class="cell-input" data-uid="${u.id}" ${u.id === auth.user.id ? "disabled" : ""}>${opts([{ value: "admin", label: "Admin" }, { value: "rd", label: "R&D (tạo công thức)" }, { value: "viewer", label: "Chỉ xem" }], u.role)}</select></td></tr>`).join("")}
      </tbody></table></div>`;
      qs("#users").onchange = async (e) => { const s = e.target.closest("select[data-uid]"); if (!s) return; try { await auth.setRole(s.dataset.uid, s.value); toast("Đã đổi quyền"); } catch (er) { toast(er.message, "danger"); } };
    } catch (e) { qs("#users").innerHTML = alertBox("warning", "Không tải được danh sách người dùng", esc(e.message)); }
  }
}

// ------------------------------------------------------------ khởi động
async function boot() {
  root.innerHTML = `<div class="loading">Đang tải dữ liệu…</div>`;
  try {
    const logged = await auth.init();
    if (auth.recovering) { auth.recovering = false; return viewLogin("Nhập mật khẩu mới cho tài khoản của bạn.", "recovery"); }
    if (!logged) return viewLogin();
    const seeded = await db.ensureSeed();
    if (seeded === "need-admin") toast("Dữ liệu ban đầu chưa có. Admin cần đăng nhập một lần để nạp bảng nguyên liệu.", "warning", 8000);
    await loadAll(true);
    shell();
    route();
  } catch (e) {
    console.error(e);
    root.innerHTML = `<main>${alertBox("danger", "Không kết nối được dữ liệu", esc(e.message || e) + "<br>Kiểm tra mạng, địa chỉ Supabase trong js/config.js và đã chạy file supabase/schema.sql.")}</main>`;
  }
}
boot();
