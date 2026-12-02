// =====================================================================
//  LỚP DỮ LIỆU: Supabase (đám mây) hoặc localStorage (chế độ thử)
//  Mỗi bảng có cột: id (text), data (jsonb), updated_at, updated_by
// =====================================================================
import { SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_EMAILS } from "./config.js";
import { SEED_INGREDIENTS, SEED_PACKAGING, SEED_SETTINGS } from "./seed.js";

export const TABLES = ["ingredients", "packaging", "settings", "recipes", "price_history"];
export const cloudEnabled = !!(SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase);
let sb = null;
if (cloudEnabled) sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true } });

const LS = "rd_gt_";
const lsGet = (t) => { try { return JSON.parse(localStorage.getItem(LS + t) || "null"); } catch { return null; } };
const lsSet = (t, v) => { try { localStorage.setItem(LS + t, JSON.stringify(v)); } catch (e) { console.warn(e); } };

export const auth = {
  user: null,
  profile: null,
  get isAdmin() {
    if (!cloudEnabled) return true;
    return this.profile?.role === "admin" || ADMIN_EMAILS.includes((this.user?.email || "").toLowerCase());
  },
  get displayName() {
    if (!cloudEnabled) return "Chế độ thử";
    return this.profile?.full_name || this.user?.email || "";
  },
  async init() {
    if (!cloudEnabled) return true;
    const { data } = await sb.auth.getSession();
    this.user = data.session?.user || null;
    if (this.user) await this.loadProfile();
    return !!this.user;
  },
  async loadProfile() {
    const { data } = await sb.from("profiles").select("*").eq("id", this.user.id).maybeSingle();
    this.profile = data;
  },
  async signIn(email, password) {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    this.user = data.user;
    await this.loadProfile();
  },
  async signUp(email, password, full_name) {
    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name } } });
    if (error) throw error;
    return data;
  },
  async resetPassword(email) {
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if (error) throw error;
  },
  async updatePassword(password) {
    const { error } = await sb.auth.updateUser({ password });
    if (error) throw error;
  },
  /** Gọi cb khi người dùng mở link đặt lại mật khẩu từ email */
  onRecovery(cb) {
    if (!sb) return;
    this.recovering = /type=recovery/.test(location.hash);
    sb.auth.onAuthStateChange((event) => { if (event === "PASSWORD_RECOVERY") { this.recovering = true; setTimeout(cb, 0); } });
  },
  async signOut() {
    if (sb) await sb.auth.signOut();
    this.user = null; this.profile = null;
  },
  async listProfiles() {
    if (!cloudEnabled) return [];
    const { data, error } = await sb.from("profiles").select("*").order("email");
    if (error) throw error;
    return data;
  },
  async setRole(id, role) {
    const { error } = await sb.from("profiles").update({ role }).eq("id", id);
    if (error) throw error;
  },
  async updateName(full_name) {
    if (!cloudEnabled) return;
    const { error } = await sb.from("profiles").update({ full_name }).eq("id", this.user.id);
    if (error) throw error;
    this.profile = { ...(this.profile || {}), full_name };
  },
};

export const db = {
  cache: {},
  async list(table, force = false) {
    if (this.cache[table] && !force) return this.cache[table];
    let rows;
    if (cloudEnabled) {
      const out = [];
      let from = 0;
      for (;;) {
        const { data, error } = await sb.from(table).select("id,data,updated_at,updated_by").range(from, from + 999);
        if (error) throw error;
        out.push(...data);
        if (data.length < 1000) break;
        from += 1000;
      }
      rows = out.map((r) => ({ ...r.data, id: r.id, updated_at: r.updated_at, updated_by: r.updated_by }));
    } else {
      rows = lsGet(table) || [];
    }
    this.cache[table] = rows;
    return rows;
  },
  async get(table, id) {
    return (await this.list(table)).find((r) => r.id === id) || null;
  },
  async upsert(table, row) {
    const now = new Date().toISOString();
    const by = auth.displayName;
    const clean = { ...row, updated_at: now, updated_by: by };
    if (cloudEnabled) {
      const { id, updated_at, updated_by, ...data } = clean;
      const { error } = await sb.from(table).upsert({ id, data, updated_at, updated_by });
      if (error) throw error;
    }
    const list = await this.list(table);
    const i = list.findIndex((r) => r.id === row.id);
    if (i >= 0) list[i] = clean; else list.push(clean);
    if (!cloudEnabled) lsSet(table, list);
    return clean;
  },
  async upsertMany(table, rows) {
    if (!rows.length) return;
    const now = new Date().toISOString();
    const by = auth.displayName;
    const cleaned = rows.map((r) => ({ ...r, updated_at: now, updated_by: by }));
    if (cloudEnabled) {
      for (let i = 0; i < cleaned.length; i += 200) {
        const chunk = cleaned.slice(i, i + 200).map(({ id, updated_at, updated_by, ...data }) => ({ id, data, updated_at, updated_by }));
        const { error } = await sb.from(table).upsert(chunk);
        if (error) throw error;
      }
    }
    const list = await this.list(table);
    for (const c of cleaned) {
      const i = list.findIndex((r) => r.id === c.id);
      if (i >= 0) list[i] = c; else list.push(c);
    }
    if (!cloudEnabled) lsSet(table, list);
  },
  async remove(table, id) {
    if (cloudEnabled) {
      const { error } = await sb.from(table).delete().eq("id", id);
      if (error) throw error;
    }
    const list = await this.list(table);
    const i = list.findIndex((r) => r.id === id);
    if (i >= 0) list.splice(i, 1);
    if (!cloudEnabled) lsSet(table, list);
  },
  /** Nạp dữ liệu ban đầu khi bảng còn trống */
  async ensureSeed() {
    const [ings, packs, sets] = await Promise.all([this.list("ingredients"), this.list("packaging"), this.list("settings")]);
    const need = !ings.length || !packs.length || !sets.length;
    if (!need) return false;
    if (cloudEnabled && !auth.isAdmin) return "need-admin";
    if (!ings.length) await this.upsertMany("ingredients", SEED_INGREDIENTS);
    if (!packs.length) await this.upsertMany("packaging", SEED_PACKAGING);
    if (!sets.length) await this.upsert("settings", SEED_SETTINGS);
    return true;
  },
  async settings() {
    const s = (await this.list("settings")).find((x) => x.id === "main");
    return { ...SEED_SETTINGS, ...(s || {}) };
  },
};
