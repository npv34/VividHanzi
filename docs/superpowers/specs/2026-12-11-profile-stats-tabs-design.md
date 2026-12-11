# Gộp trang Tiến độ vào Hồ sơ

Ngày: 2026-12-11 · Trạng thái: đã duyệt (11/12)

## Vì sao

Trang Tiến độ (`/progress`) không có trên thanh điều hướng, chỉ vào được qua nút "Thống kê chi tiết" ở cuối Hồ sơ và một link trong Ôn tập. Vì vậy người học gần như không thấy. Hai trang còn trùng số liệu: chuỗi ngày có ở cả hai, và "số lần ôn" với "số lần trả lời" là cùng một con số.

## Cách làm

Đã cân nhắc:
- **A. Hai tab trong Hồ sơ (chủ dự án chọn).**
- B. Một trang dài: trên điện thoại khoảng 10 khối, trái với mong muốn trang gọn.
- C. Khối thu gọn ở cuối Hồ sơ: thống kê vẫn bị giấu.

**Thiết kế**
- `ProfileLayout`, theo khuôn của `StudyLayout`:
  - `PageHeader` "Hồ sơ";
  - thanh tab `NavLink`: **Tổng quan** (`/profile`) và **Thống kê** (`/profile/stats`);
  - `<Outlet />`.
- **Tab Tổng quan:** nội dung Hồ sơ hiện nay, bỏ `PageHeader` riêng và bỏ nút "Thống kê chi tiết". Nút "Cài đặt" giữ nguyên.
- **Tab Thống kê:** nội dung trang Tiến độ, bỏ `PageHeader` riêng.
  - Hàng ô số liệu chỉ giữ **Độ chính xác** và **Chuỗi dài nhất**. "Số lần trả lời" và "Chuỗi ngày" đã có ở Tổng quan.
  - Khi chưa có câu trả lời nào thì vẫn hiện thông báo trống và nút bắt đầu như hiện nay.
- **Link cũ:**
  - `/progress` chuyển sang `/profile/stats` (`<Navigate replace>`), như các URL cũ khác trong `AppRoutes`.
  - Link trong Ôn tập (`PracticePage`) trỏ thẳng tới `/profile/stats`. Chữ của link đổi thành "Thống kê".
- **Chuỗi mới (vi/en):** `profile.tabs` (nhãn của thanh tab, cho trình đọc màn hình), `profile.overviewTab` "Tổng quan", `profile.statsTab` "Thống kê". Các chuỗi không còn dùng (`profile.statistics`, có thể cả `nav.progress`) thì xoá.

**Không làm:** đổi nội dung biểu đồ hay số liệu; thêm Thống kê vào thanh điều hướng.

**Để người làm tự quyết:** tên file của các thành phần. Có thể đổi tên `ProgressPage` thành `ProfileStatsPage` hoặc giữ tên cũ.

**Kiểm tra:** test sẵn có của Hồ sơ và Tiến độ vẫn chạy được, có sửa cho hợp nếu cần. Thêm test cho:
- `/profile` có hai tab, và tab Tổng quan đang chọn;
- `/profile/stats` hiện thống kê;
- `/progress` chuyển sang `/profile/stats`;
- tab Thống kê không có ô "Số lần trả lời".
