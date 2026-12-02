// Dữ liệu mặc định ngoài bảng nguyên liệu (bao bì, tham số, danh sách xổ xuống)
export { SEED_INGREDIENTS } from "./seed-ingredients.js";

export const SEED_PACKAGING = [
  {
    id: "pk_hopqua6",
    name: "Hộp quà 6 chai",
    items: [
      { name: "Chai", wms: "", price: 1486, per: 1, source: "Sương", note: "" },
      { name: "Nắp", wms: "", price: 730, per: 1, source: "Sương", note: "" },
      { name: "Nhãn thân", wms: "", price: 324, per: 1, source: "Trinh", note: "" },
      { name: "Vỏ hộp", wms: "", price: 9500, per: 6, source: "Sương/ Trinh", note: "" },
      { name: "Màng co", wms: "", price: 0, per: 1, source: "Vy", note: "Không dùng màng co" },
      { name: "Phun date", wms: "", price: 20, per: 1, source: "", note: "" },
      { name: "Thùng carton", wms: "", price: 9600, per: 48, source: "Trinh", note: "1 ctn x 8 lốc x 6 chai" },
    ],
  },
  {
    id: "pk_loc6",
    name: "Lốc 6",
    items: [
      { name: "Chai", wms: "", price: 1486, per: 1, source: "Sương", note: "" },
      { name: "Nắp", wms: "", price: 730, per: 1, source: "Sương", note: "" },
      { name: "Nhãn thân", wms: "", price: 324, per: 1, source: "Trinh", note: "" },
      { name: "Vỏ hộp", wms: "", price: 5700, per: 6, source: "Sương/ Trinh", note: "" },
      { name: "Màng co", wms: "", price: 0, per: 1, source: "Vy", note: "Không dùng màng co" },
      { name: "Phun date", wms: "", price: 20, per: 1, source: "", note: "" },
      { name: "Thùng carton", wms: "", price: 9600, per: 48, source: "Trinh", note: "1 ctn x 8 lốc x 6 chai" },
    ],
  },
];

export const SEED_SETTINGS = {
  id: "main",
  overhead: 500,          // Chi phí khấu hao & sản xuất chung (đ/chai)
  margin: 0.4,            // Biên lợi nhuận kỳ vọng
  ck_npp: 0.23,           // Chiết khấu NPP
  ck_dl: 0.18,            // Chiết khấu đại lý
  vat: 0.1,               // Thuế suất VAT
  sweet_tolerance: 0.05,  // Độ ngọt cho phép lệch ±5%
  default_range: 0.2,     // Khoảng thay đổi mặc định ±20% khi NL chưa có min/max
  default_weight: 72,
  default_yield: 1.03,    // Y1 mặc định: định mức bán thành phẩm
  default_y2: 1.0101,     // Y2 mặc định: định mức sản xuất = 1 / (1 − 1% hao hụt)
  absorb_total: 117,      // Dung dịch ngâm thấm = sợi × (117 − 20) / 20
  absorb_base: 20,
  soak_factor: 20,        // Nước ngâm yến = khối lượng sợi × 20
  soak_calcium_pct: 0.01,
  categories: ["Phụ gia", "Nguyên liệu", "Nước", "Bán thành phẩm", "Khác"],
  units: ["Gram", "Kg", "ml", "Lít", "Cái"],
  sub_groups: [
    "Chất tạo ngọt", "Canxi", "Chất tạo sánh", "Chất tạo mạng", "Hương",
    "Chất tạo sợi", "Điều vị", "Yến", "Nước",
  ],
  groups: ["A", "B", "C", "D", "E"],
  reporters: ["Phan Thị Mộng Kha"],
  products: ["NƯỚC YẾN THẬT NUTRINEST KHÔNG ĐƯỜNG"],
};
