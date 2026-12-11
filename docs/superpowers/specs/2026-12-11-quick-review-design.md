# Đợt B: Ôn nhanh mỗi ngày

Ngày: 2026-12-11 · Trạng thái: chủ dự án đã duyệt (phương án a) · Lộ trình: `2026-12-11-learner-roadmap.md`

## Vì sao

Nút "Ôn hôm nay: N từ" trên trang chủ dẫn tới `/study/practice`. Phiên đó dài 10 câu: lấy từ đến hạn trước, thiếu thì **chêm từ HSK mới** theo tần suất. Người học theo khoá bấm "Ôn" lại bị dạy từ ngoài khoá. Phiên đó cũng không ưu tiên các từ hay sai. Ngày không có từ đến hạn thì trang chủ không có lối vào ôn.

## Cách làm

Chọn: **thêm phiên "Ôn nhanh" `/study/practice?focus=review`**, làm theo khuôn phiên "Từ khó" (`?focus=difficult`) đã có.
- Phiên gồm tối đa 10 câu và chỉ có từ đã học.
- Dùng các dạng bài tập, màn bắt đầu và màn tổng kết sẵn có.

Không chọn:
- **Bỏ từ mới khỏi phiên thường:** người học theo bộ từ HSK sẽ mất cách học từ mới nhanh.
- **Đặt giới hạn 3 phút bằng đồng hồ:** 10 câu đã vào khoảng 3 phút.

## Thay đổi

1. **Chọn từ** (hàm thuần, có test):
   - Chỉ lấy từ đã học (`isLearned`), bỏ từ bị loại trừ. Không bao giờ có từ mới.
   - Thứ tự: từ đến hạn (sớm nhất trước), rồi từ hay sai (theo `getDifficultItems`), rồi các từ còn lại theo ngày ôn sớm nhất. Từ "basic" xếp cuối.
   - Không lấy trùng, và lấy tối đa 10 từ (`DEFAULT_SESSION_SIZE`).
2. **Trang `/study/practice?focus=review`:**
   - Tiêu đề "Ôn nhanh", mô tả ngắn.
   - Chưa có từ nào đã học thì hiện lời nhắn và link sang Khoá học.
3. **Trang chủ, thẻ Hôm nay:**
   - Có từ đến hạn: nút "Ôn hôm nay: N từ".
   - Không có từ đến hạn nhưng đã học ít nhất một từ: nút "Ôn nhanh".
   - Cả hai nút đều dẫn tới `?focus=review`.
   - Chưa học từ nào: không có nút.
4. **Phiên thường** `/study/practice` và nút "Bắt đầu ôn" ở các nơi khác giữ nguyên.

## Ràng buộc

- Không đổi dữ liệu tiến độ hay cách tính lịch ôn.
- Mọi chuỗi mới có trong `vi.ts` và `en.ts`.
- Dùng component và cách làm sẵn có.

## Ngoài phạm vi

- Báo cáo mức thành thạo, ôn theo chủ đề tự chọn.
