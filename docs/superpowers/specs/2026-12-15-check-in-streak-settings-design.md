# Điểm danh, trang chuỗi ngày học và Cài đặt dạng danh sách

Ngày: 2026-12-15 · Trạng thái: chủ dự án đã duyệt thiết kế trong chat.

## Vì sao

Chủ dự án gửi ba màn hình của một app khác và muốn app học viên có màn tương ứng. Lý do cụ thể chưa được nói ra. Giả định của Claude: khích lệ học viên quay lại mỗi ngày, và làm Cài đặt dễ tìm hơn trên điện thoại.

## Mục tiêu

1. **Điểm danh thành công:** sau màn tổng kết của bài học hoặc phiên ôn đầu tiên trong ngày, hiện số ngày trong thử thách 5 ngày.
2. **Trang chuỗi ngày học:** câu trả lời hôm nay so với mục tiêu, thử thách 5 ngày, chuỗi hiện tại, chuỗi dài nhất, lịch theo tháng.
3. **Cài đặt:** danh sách gọn, mỗi dòng hiện giá trị đang chọn và mở trang riêng. Giữ mọi tuỳ chọn hiện có.

## Không làm đợt này

- Xu ảo và rương: tính sau *(chủ dự án)*.
- Khiên giữ chuỗi, thông báo nhắc học, chia sẻ, chữ phồn thể, đổi biểu tượng app, đo số phút học.

## Không được phép

- Chen ngang lúc đang học, hoặc hiện điểm danh hai lần một ngày trên cùng thiết bị.
- Hiện điểm danh trong phần xem thử bài của trang admin.
- Làm mất tuỳ chọn, phần ghi nguồn dữ liệu hay giấy phép trong Cài đặt.
- Chép hình của app kia.

## Cách làm đã cân nhắc

1. **Tính từ lịch sử học đã có (đã chọn).** `progress.activity` ghi số câu trả lời mỗi ngày, nên những ngày học trước đây được tính ngay và không phải sửa database.
2. Lưu điểm danh thành dữ liệu riêng và đồng bộ. Chỉ cần khi có xu hoặc khiên giữ chuỗi.

## Quy tắc

- **Ngày đã học:** có ít nhất một câu trả lời, giống `getCurrentStreak`.
- **Thử thách 5 ngày:** vị trí trong chuỗi hiện tại, `(chuỗi - 1) % 5 + 1`. Chuỗi 7 ngày là 2/5. Hôm nay chưa học thì hiện các ngày đã có và hôm nay còn trống. Hôm qua vừa đủ 5/5 thì hôm nay là 0/5.
- **Khi nào hiện điểm danh:** hôm nay đã học, và thiết bị này chưa hiện trong ngày. Màn hiện khi học viên bấm rời màn tổng kết, rồi "Tiếp tục" làm đúng việc họ vừa bấm. Bấm ✕ hoặc "Học lại" thì không hiện, và lần sau vẫn hiện.
- **Vòng cung** dùng số câu trả lời so với mục tiêu ngày, vì app chưa đo số phút.
- **Lịch** bắt đầu từ thứ Hai, như lịch ở tab Thống kê. Lùi tới tháng học đầu tiên, không tiến quá tháng này.
- **Lối vào trang chuỗi:** bấm vào số ngày ở trang chủ và trang khoá. *(Claude)*

## Cài đặt

Các dòng: Ngôn ngữ, Học tập, Thanh điệu, Âm thanh, Giao diện, Tài khoản (mở Hồ sơ, nơi đã có đăng nhập), Cài app, Dữ liệu (xuất và đặt lại), Giới thiệu.

## Ràng buộc

- Dùng token màu và component sẵn có, sáng và tối đều đúng. Không thêm thư viện.
- Mọi chuỗi có trong `src/i18n/vi.ts` và `en.ts`.
- Hai PR: điểm danh và trang chuỗi trước, Cài đặt sau.
