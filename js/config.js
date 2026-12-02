// =====================================================================
//  CẤU HÌNH APP — chỉ cần sửa file này khi triển khai
// =====================================================================
// 1) Vào Supabase > Project Settings > API, chép "Project URL" và "anon public key".
// 2) Dán vào 2 dòng dưới. Để trống = chạy chế độ thử (dữ liệu chỉ lưu trên máy này).
export const SUPABASE_URL = "https://zgvgbalqlracxqmznpxj.supabase.co";
export const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpndmdiYWxxbHJhY3hxbXpucHhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxODk3NjQsImV4cCI6MjExMTc2NTc2NH0.iN_gEbXsW96XlL7xiUdLcUv3ztdK0mQIoChqPkOkAqY";

// Email được tự động cấp quyền Admin khi đăng ký (sửa giá NL, bao bì, tham số).
export const ADMIN_EMAILS = ["email-admin@vidu.com"];

export const APP_NAME = "R&D - Tính toán và Tối ưu Giá thành Sản phẩm";
export const APP_SHORT = "R&D Giá thành";
export const APP_VERSION = "1.0.0";
