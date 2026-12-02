# R&D - Tính toán và Tối ưu Giá thành Sản phẩm — Hướng dẫn triển khai

App web cài được (PWA): chạy toàn màn hình trên iPhone/Android, dữ liệu lưu trên Supabase.
Chưa điền Supabase thì app vẫn chạy ở **chế độ thử** (dữ liệu chỉ lưu trên máy đang mở).

## 1. Tạo cơ sở dữ liệu Supabase (làm 1 lần)

1. Vào https://supabase.com, chọn **New project** (vùng gần nhất: Singapore).
2. Mở **SQL Editor**, bấm **New query**, dán toàn bộ nội dung file `supabase/schema.sql`, rồi bấm **Run**.
3. Vào **Project Settings › API**, chép 2 giá trị:
   - **Project URL**
   - **anon public key**
4. Mở file `js/config.js` và dán 2 giá trị vào:
   ```js
   export const SUPABASE_URL = "https://xxxx.supabase.co";
   export const SUPABASE_ANON_KEY = "eyJ...";
   ```
   Anon key được thiết kế để nằm trong app. Dữ liệu được bảo vệ bằng phân quyền (RLS) trong file SQL.
5. Tuỳ chọn: vào **Authentication › Providers › Email** và tắt *Confirm email* nếu muốn nhân viên tạo tài khoản là dùng được ngay, không cần xác nhận email.

## 2. Đưa app lên GitHub Pages

1. Trên GitHub, tạo repository mới, ví dụ `rd-gia-thanh`.
2. Tải **toàn bộ nội dung** thư mục `app-gia-thanh` lên repo (kéo thả vào trang *Add file › Upload files*).
3. Vào **Settings › Pages**, phần *Source* chọn `Deploy from a branch`, chọn nhánh `main` và thư mục `/ (root)`, rồi bấm **Save**.
4. Sau khoảng 1 phút, app có địa chỉ: `https://<tên-tài-khoản>.github.io/rd-gia-thanh/`
5. Quay lại Supabase, vào **Authentication › URL Configuration** và điền địa chỉ trên vào *Site URL* (để link đặt lại mật khẩu hoạt động).

## 3. Đăng nhập lần đầu

1. Mở app, bấm **Tạo tài khoản mới** và đăng ký bằng email `email-admin@vidu.com`. Email này tự động có quyền **Admin**.
2. Lần đăng nhập đầu tiên của Admin, app tự nạp:
   - 68 nguyên liệu (lấy từ "Bảng giá nguyên liệu" và file báo cáo);
   - 2 quy cách đóng gói: Hộp quà 6 chai, Lốc 6;
   - các tham số giá bán.
3. Nhân viên R&D tự tạo tài khoản; mặc định có quyền tạo và sửa công thức. Admin đổi quyền tại **Cài đặt › Người dùng & phân quyền**.

## 4. Cài lên điện thoại (Thêm vào màn hình chính)

- **iPhone (Safari):** mở địa chỉ app, bấm nút **Chia sẻ**, chọn **Thêm vào MH chính**.
- **Android (Chrome):** mở địa chỉ app, bấm menu **⋮**, chọn **Thêm vào màn hình chính** (hoặc **Cài đặt ứng dụng**).

App mở ra toàn màn hình, không có thanh địa chỉ, biểu tượng NutriNest.

## 5. Quy trình sử dụng

| Bước | Màn hình | Việc làm |
| --- | --- | --- |
| 1 | Nhập công thức | Chọn 1 hoặc nhiều file Excel → kiểm tra bản xem trước (ghép NL ở ô vàng, sửa ô lỗi, điền trọng lượng) → **Lưu** |
| 2 | Công thức › chi tiết | Xem chi phí 1 chai, giá vốn, giá bán; nhập số chai/mẻ để ra BOM + hao hụt. Chọn nhiều công thức → **So sánh** |
| 3 | Tối ưu | Đặt chi phí mục tiêu, giới hạn min/max, NL được thay → **Đề xuất 3 công thức** → lưu hoặc xuất báo cáo |
| 4 | Nhập công thức | Nếu chưa có phương án đạt, nhập thêm công thức mẫu và lặp lại |

**Xuất Excel:** báo cáo giữ đúng bố cục "Báo cáo phân tích chi phí sản phẩm", các ô vẫn là công thức Excel, mỗi công thức một nhóm cột, kèm sheet BOM cho từng công thức.

### Ba chế độ tính

- **% syrup (trừ phần sợi yến):** KL = % × trọng lượng × (100% − %sợi − %dung dịch ngâm thấm). Giống file báo cáo.
- **% trên tổng chai:** KL = % × trọng lượng; tổng mọi thành phần = 100%. Giống file mẫu nhập lab test.
- **Gram / chai:** nhập thẳng số gram.

Đổi chế độ trong một công thức có sẵn thì app tự quy đổi số liệu, giữ nguyên số gram mỗi chai.

### Dung dịch ngâm thấm và nước ngâm yến

- **Dung dịch ngâm thấm** = sợi × (tổng − gốc) / gốc. Mặc định là 117 và 20, sửa được cho từng công thức.
- **Giá dung dịch** tính theo tỷ lệ pha: nhập canxi 2% thì nước tự là 98%.
- **Nước ngâm yến** = khối lượng sợi × hệ số (mặc định 20).

## 6. Cập nhật app sau này

- Sửa file rồi tải đè lên GitHub. Điện thoại tự nhận bản mới khi mở app có mạng.
- Nếu đổi nhiều file, tăng số phiên bản ở dòng `CACHE = "rd-giathanh-v3"` trong `sw.js` (v2, v3…).

## 7. Supabase bị tạm dừng (Paused) — mở lại và phòng ngừa

**Mở lại khi đã bị tạm dừng:**
1. Vào https://supabase.com/dashboard, chọn project.
2. Bấm **Restore project** (hoặc *Unpause*), chờ vài phút đến khi trạng thái là Active.
3. Dữ liệu vẫn còn. Mở lại app để dùng. (Gói Free chỉ cho khôi phục trong khoảng 90 ngày sau khi bị tạm dừng; quá hạn thì chỉ tải được bản sao lưu.)

**Phòng ngừa — tự động gọi Supabase mỗi 3–4 ngày bằng GitHub Actions:**
1. Đảm bảo repo GitHub có file `.github/workflows/keep-alive.yml` (đã có sẵn trong thư mục `app-gia-thanh`; tải cả thư mục `.github` lên repo).
2. Trên GitHub: **Settings › Secrets and variables › Actions › New repository secret**, tạo 2 secret:
   - `SUPABASE_URL` = Project URL (dạng `https://xxxx.supabase.co`)
   - `SUPABASE_ANON_KEY` = anon public key
3. Vào tab **Actions**, chọn *Giữ Supabase luôn hoạt động* › **Run workflow** để chạy thử. Dấu tích xanh là thành công.
4. Sau đó workflow tự chạy mỗi thứ Hai và thứ Năm lúc 09:00 giờ Việt Nam.

Lưu ý: GitHub tự tắt workflow theo lịch nếu repo không có commit nào trong 60 ngày. Khi đó vào tab **Actions** bấm **Enable workflow**, hoặc sửa nhỏ 1 file để kích hoạt lại.

## Cấu trúc thư mục

```
index.html, manifest.webmanifest, sw.js   khung app + PWA
css/app.css                                giao diện chuẩn NutriNest
js/config.js                               địa chỉ Supabase, email Admin
js/calc.js                                 công thức tính giá thành
js/optimize.js                             đề xuất 3 công thức tối ưu
js/importer.js                             đọc file Excel công thức
js/exporter.js                             xuất báo cáo Excel + BOM + file mẫu
js/app.js, js/views-recipe.js, js/ui.js    các màn hình
js/seed*.js                                dữ liệu ban đầu
supabase/schema.sql                        tạo bảng + phân quyền
```
