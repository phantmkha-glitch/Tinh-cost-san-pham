// Service worker: chạy được khi mạng yếu, luôn ưu tiên bản mới nhất
const CACHE = "rd-giathanh-v4";
const SHELL = [
  "./", "index.html", "css/app.css", "manifest.webmanifest",
  "js/app.js", "js/ui.js", "js/views-recipe.js", "js/calc.js", "js/config.js", "js/db.js", "js/exporter.js", "js/importer.js", "js/optimize.js", "js/seed.js", "js/seed-ingredients.js",
  "icons/nutrinest-logo.png", "icons/icon-192.png", "icons/apple-touch-icon.png",
];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.hostname.endsWith("supabase.co")) return; // dữ liệu luôn lấy trực tiếp
  const sameOrigin = url.origin === location.origin;
  if (sameOrigin) {
    // mạng trước, lỗi mạng thì dùng bản lưu
    // cache: "no-cache" = luôn hỏi máy chủ xem có bản mới không (tránh dùng file JS cũ)
    e.respondWith(fetch(req, { cache: "no-cache" }).then((res) => { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); return res; }).catch(() => caches.match(req).then((r) => r || caches.match("index.html"))));
  } else {
    // thư viện CDN: dùng bản lưu, cập nhật nền
    e.respondWith(caches.match(req).then((hit) => {
      const net = fetch(req).then((res) => { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); return res; }).catch(() => hit);
      return hit || net;
    }));
  }
});
