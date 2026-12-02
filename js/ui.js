// Tiện ích giao diện dùng chung
import { db } from "./db.js";

export const S = { ings: [], packs: [], settings: {}, recipes: [], ingMap: new Map() };
export async function loadAll(force = false) {
  const [ings, packs, recipes] = await Promise.all([db.list("ingredients", force), db.list("packaging", force), db.list("recipes", force)]);
  S.ings = ings.slice().sort((a, b) => a.name.localeCompare(b.name, "vi"));
  S.packs = packs.slice().sort((a, b) => a.name.localeCompare(b.name, "vi"));
  S.recipes = recipes;
  S.settings = await db.settings();
  S.ingMap = new Map(S.ings.map((i) => [i.id, i]));
}

const P = {
  qa: "M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z|M8.5 12l2.5 2.5 4.5-5",
  pass: "M5 12.5l4.5 4.5L19 7.5",
  hold: "M12 7v5l3 2|M12 21a9 9 0 100-18 9 9 0 000 18z",
  fail: "M6 6l12 12M18 6L6 18",
  info: "M12 11v6|M12 7.5v.5|M12 21a9 9 0 100-18 9 9 0 000 18z",
  warn: "M12 4l9 16H3l9-16z|M12 10v4|M12 17v.5",
  flask: "M9 3h6|M10 3v6l-5 9a2 2 0 002 3h10a2 2 0 002-3l-5-9V3|M7.5 15h9",
  upload: "M12 16V4|M7 9l5-5 5 5|M4 20h16",
  download: "M12 4v12|M7 11l5 5 5-5|M4 20h16",
  list: "M8 6h13M8 12h13M8 18h13|M3.5 6h.5M3.5 12h.5M3.5 18h.5",
  compare: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  box: "M3 8l9-5 9 5v9l-9 4-9-4V8z|M3 8l9 4 9-4|M12 12v9",
  gear: "M12 15a3 3 0 100-6 3 3 0 000 6z|M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z",
  home: "M3 11l9-8 9 8|M5 10v10h14V10",
  plus: "M12 5v14M5 12h14",
  trash: "M4 7h16|M10 11v6M14 11v6|M6 7l1 13h10l1-13|M9 7V4h6v3",
  copy: "M9 9h11v11H9z|M5 15H4V4h11v1",
  save: "M5 3h11l3 3v15H5z|M8 3v5h8|M8 21v-7h8v7",
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4|M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6",
  edit: "M4 20h4L19 9l-4-4L4 16v4z|M14 6l4 4",
  history: "M3 12a9 9 0 109-9 9 9 0 00-7 3.3|M3 4v4h4|M12 7v5l3 2",
  logout: "M15 4h4v16h-4|M10 17l5-5-5-5|M15 12H3",
  moon: "M21 13A9 9 0 1111 3a7 7 0 0010 10z",
  back: "M15 6l-6 6 6 6",
  x: "M6 6l12 12M18 6L6 18",
};
export const icon = (name, size = 18) =>
  `<svg class="nn-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${(P[name] || "").split("|").map((d) => `<path d="${d}"/>`).join("")}</svg>`;

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const status = (tone, text) => {
  const ic = { success: "pass", warning: "hold", danger: "fail", info: "info" }[tone];
  return `<span class="nn-status nn-tone-${tone}">${icon(ic, 14)}${esc(text)}</span>`;
};
export const alertBox = (tone, title, text = "", extra = "") => {
  const ic = { success: "pass", warning: "warn", danger: "fail", info: "info" }[tone];
  return `<div class="nn-alert nn-alert-${tone}" role="${tone === "danger" ? "alert" : "status"}"><span class="nn-alert-icon nn-tone-${tone}">${icon(ic, 20)}</span><div class="nn-alert-body"><div class="nn-alert-title">${esc(title)}</div>${text ? `<div class="nn-alert-text">${text}</div>` : ""}</div>${extra}</div>`;
};
export const kpi = (label, value, unit = "", foot = "", badge = "", small = false) =>
  `<div class="nn-kpi"><div class="nn-kpi-top"><span class="nn-label">${esc(label)}</span>${badge}</div><div class="nn-kpi-value${small ? " sm" : ""}">${value}<span class="nn-kpi-unit">${esc(unit)}</span></div>${foot ? `<div class="nn-kpi-foot">${foot}</div>` : ""}</div>`;

/** Ô nhập theo chuẩn (type: text|select|textarea) */
export function field({ id, label, value = "", unit = "", type = "text", options = [], hint = "", attrs = "", list = "" }) {
  let ctl;
  if (type === "select") {
    ctl = `<select id="${id}" class="nn-input" ${attrs}>${options.map((o) => { const v = typeof o === "object" ? o.value : o; const t = typeof o === "object" ? o.label : o; return `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(t)}</option>`; }).join("")}</select>`;
  } else if (type === "textarea") {
    ctl = `<textarea id="${id}" class="nn-input" ${attrs}>${esc(value)}</textarea>`;
  } else {
    ctl = `<input id="${id}" class="nn-input" type="${type}" value="${esc(value)}" ${list ? `list="${list}"` : ""} ${attrs}>`;
  }
  return `<div class="nn-field"><label class="nn-label" for="${id}">${esc(label)}</label><div class="nn-input-wrap nn-input-md${type === "textarea" ? " ta" : ""}">${ctl}${unit ? `<span class="nn-input-unit">${esc(unit)}</span>` : ""}</div>${hint ? `<div class="nn-field-msg">${hint}</div>` : ""}</div>`;
}
export const datalist = (id, items) => `<datalist id="${id}">${[...new Set(items.filter(Boolean))].map((x) => `<option value="${esc(x)}">`).join("")}</datalist>`;

/** <option> nguyên liệu, nhóm theo nhóm thay thế */
export function ingOptions(selected, { allowEmpty = true } = {}) {
  const groups = new Map();
  for (const i of S.ings) {
    const g = i.sub_group || i.category || "Khác";
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(i);
  }
  const keys = [...groups.keys()].sort((a, b) => a.localeCompare(b, "vi"));
  return (allowEmpty ? `<option value="">— Chọn nguyên liệu —</option>` : "") +
    keys.map((g) => `<optgroup label="${esc(g)}">${groups.get(g).map((i) => `<option value="${i.id}" ${i.id === selected ? "selected" : ""}>${esc(i.name)}${i.price === null || i.price === undefined || i.price === "" ? " (chưa có giá)" : ""}</option>`).join("")}</optgroup>`).join("");
}
export const opts = (arr, sel) => arr.map((o) => { const v = typeof o === "object" ? o.value : o; const t = typeof o === "object" ? o.label : o; return `<option value="${esc(v)}" ${String(v) === String(sel) ? "selected" : ""}>${esc(t)}</option>`; }).join("");

export function toast(msg, tone = "success", ms = 3200) {
  const box = document.getElementById("toasts");
  const el = document.createElement("div");
  el.innerHTML = alertBox(tone, msg);
  box.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

/** Hộp thoại; trả về Promise<boolean> */
export function modal({ title, body, okText = "Lưu", cancelText = "Huỷ", danger = false, onOpen, onOk, wide = false }) {
  const d = document.getElementById("dlg");
  d.style.width = wide ? "min(1100px, calc(100vw - 32px))" : "";
  d.innerHTML = `<form method="dialog"><div class="dlg-head"><h2>${esc(title)}</h2><button class="icon-btn" value="cancel" aria-label="Đóng">${icon("x")}</button></div><div class="dlg-body">${body}</div><div class="dlg-foot">${cancelText ? `<button class="nn-btn nn-btn-secondary nn-btn-md" value="cancel">${esc(cancelText)}</button>` : ""}${okText ? `<button class="nn-btn ${danger ? "nn-btn-danger" : "nn-btn-primary"} nn-btn-md" value="ok" id="dlg-ok">${esc(okText)}</button>` : ""}</div></form>`;
  return new Promise((resolve) => {
    const form = d.querySelector("form");
    form.addEventListener("submit", async (e) => {
      const v = e.submitter?.value;
      if (v === "ok" && onOk) {
        e.preventDefault();
        try { const r = await onOk(d); if (r === false) return; d.close("ok"); } catch (err) { toast(err.message || String(err), "danger", 6000); }
      }
    });
    d.addEventListener("close", () => resolve(d.returnValue === "ok"), { once: true });
    d.returnValue = "";
    d.showModal();
    onOpen && onOpen(d);
  });
}
export const confirmBox = (title, text, okText = "Xác nhận", danger = true) => modal({ title, body: `<p>${text}</p>`, okText, danger });

export const debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const qs = (s, el = document) => el.querySelector(s);
export const qsa = (s, el = document) => [...el.querySelectorAll(s)];
export const val = (id) => document.getElementById(id)?.value ?? "";
