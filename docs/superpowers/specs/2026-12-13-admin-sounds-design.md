# Admin tải lên âm báo đúng/sai/xong bài

Ngày: 2026-12-13 · Trạng thái: chờ duyệt

Liên quan: `2026-12-13-answer-sounds-design.md` (âm máy tạo, đã chạy).

## Vì sao

Chủ dự án muốn admin tự đổi các âm báo bằng cách tải file âm thanh lên, không cần lập trình viên. Âm mới áp dụng chung cho mọi học viên.

## Mục tiêu

- **Trang admin mới "Âm thanh"** (`/sounds`), chỉ admin vào được. Ba ô: **Đúng**, **Sai**, **Xong bài**. Mỗi ô có:
  - nút ▶ nghe thử âm đang dùng: file đã tải lên, hoặc âm mặc định;
  - nút **Tải lên**: nhận mp3, m4a/aac, wav; tối đa 200 KB; dài tối đa 3 giây. Không nhận ogg và webm, vì iPhone không phát được (mình tự chọn, học viên phần lớn dùng điện thoại);
  - nút **Dùng âm mặc định**: bỏ file, quay về âm máy tạo.
- **App học viên:**
  - phát file admin đã tải lên thay cho âm máy tạo;
  - vẫn chờ giọng đọc tiếng Trung dứt mới phát, vẫn theo công tắc "Âm hiệu ứng";
  - vẫn chạy khi mất mạng, nếu trước đó đã tải được file.

**Không làm:**
- âm riêng cho từng lớp hay từng học viên;
- cho học viên chọn bộ âm;
- tải lên âm khác ngoài ba âm này;
- chỉnh hay cắt âm trong admin.

**Điều không được xảy ra:**
- người không phải admin ghi được file hoặc cài đặt;
- một file lỗi hay mạng chậm làm câu trả lời im lặng (luôn có âm máy tạo dự phòng);
- học viên nghe âm cũ sau khi admin đã đổi, quá một lần mở app.

## Cách làm

Đã cân nhắc hai cách:
- **Kho file Supabase (Storage) cộng một bảng cài đặt một dòng.** Chủ dự án chọn cách này.
  - File phục vụ qua đường dẫn công khai, trình duyệt và Cache Storage giữ được.
  - Kiểu "bảng một dòng" đã có sẵn: `ai_settings`.
- **Lưu file thẳng trong bảng dưới dạng base64.** Không chọn.
  - Không cần Storage, nhưng làm phình dữ liệu.
  - Khó giữ lại khi mất mạng, và phải tải lại cùng mỗi lần đọc cài đặt.

## Phần đã chốt

### Dữ liệu (migration mới)

- **Bucket `app-sounds`:**
  - `public = true`, `file_size_limit = 204800`;
  - `allowed_mime_types`: `audio/mpeg`, `audio/mp4`, `audio/x-m4a`, `audio/aac`, `audio/wav`, `audio/x-wav`.
  - Policy trên `storage.objects` cho bucket này: chỉ `public.is_admin()` được insert, update, delete. Ai cũng đọc được qua đường dẫn công khai.
- **Bảng `public.app_sounds`, một dòng** (`id boolean primary key default true check (id)`), như `ai_settings`:
  - các cột `correct`, `wrong`, `finish`: kiểu `text`, null được. Mỗi cột là đường dẫn file trong bucket, ví dụ `correct-1765612345678.mp3`; null nghĩa là dùng âm mặc định;
  - `updated_at timestamptz`.
  - RLS: ai cũng đọc được (`anon` và `authenticated`), chỉ admin sửa được. Không ai thêm hay xoá dòng.
  - Dòng mặc định được insert sẵn.
- **Mỗi lần tải lên dùng một tên file mới,** gồm loại âm, dấu thời gian và đuôi. Đường dẫn đổi thì cache phía học viên không giữ file cũ. File cũ bị xoá sau khi lưu đường dẫn mới thành công.

### Admin

- **Trang `SoundsPage`**, có mục "Âm thanh" trong menu cạnh "AI", và route `sounds` chỉ dành cho admin, như route `ai`.
- **Khi chọn file:**
  - kiểm tra **đuôi** (`.mp3`, `.m4a`, `.aac`, `.wav`) và kích thước trước. Không dựa vào `File.type`, vì trình duyệt điện thoại có thể báo trống hoặc lạ. Khi tải lên thì gửi kèm `contentType` suy ra từ đuôi;
  - giải mã bằng `AudioContext.decodeAudioData` để đo độ dài: dài quá 3 giây hoặc không giải mã được thì báo lỗi và không tải;
  - tải lên bucket, rồi cập nhật cột trong `app_sounds`, rồi xoá file cũ. Lỗi ở bước xoá file cũ thì bỏ qua. Nếu cập nhật cột lỗi thì xoá file vừa tải lên, để không sót file mồ côi (mình tự chọn).
- **Nghe thử:**
  - phát file đang dùng bằng thẻ `<audio>`;
  - âm mặc định thì gọi `playSound` của app. Admin vốn đã import từ `src/`, nên dùng chung module.
- **Toast** báo thành công hoặc lỗi, theo kiểu các trang admin khác.

### App học viên

- **Lúc mở app** (trong nền, không chặn giao diện):
  - đọc `GET {url}/rest/v1/app_sounds?select=correct,wrong,finish` bằng publishable key, như `publishedSource.ts`;
  - lưu kết quả vào `localStorage` (`hanzivocab.appSounds`) để dùng khi mất mạng;
  - với mỗi đường dẫn khác null, tải file qua đường dẫn công khai của bucket và giữ trong Cache Storage `vividhanzi-sounds`. Khi đường dẫn đổi thì xoá bản cũ khỏi cache.
- **Admin vừa đổi âm:** lần mở app đầu tiên sau đó không phải chờ. File mới được dùng ngay khi tải xong; trước đó vẫn phát file cũ trong cache, hoặc âm máy tạo (mình tự chọn: không làm chậm lúc mở app).
- **`playSound(kind)`:**
  - có file cho loại âm đó thì giải mã một lần (giữ `AudioBuffer`), rồi phát bằng `AudioBufferSourceNode` trên cùng `AudioContext`, cùng âm lượng tương đối;
  - không có file, chưa tải xong, hoặc giải mã lỗi thì dùng âm máy tạo như hiện nay;
  - tạo và `resume` context vẫn xảy ra ngay trong cú chạm (iOS), và vẫn chờ giọng đọc như hiện nay.
- **Service worker** không đổi: request tới supabase.co đi thẳng, việc giữ file do app tự làm bằng Cache Storage.

### Chuỗi

- Admin dùng `admin/src/text.ts`, tiếng Việt.
- App học viên không có chuỗi mới.

## Để người làm tự quyết

- Bố cục trang admin, miễn đủ ba ô và ba nút như trên.
- Tên module và cách chia file phía app.
- Cách giả lập Storage và Cache trong test.

## Sau khi làm xong

- `public.is_admin()` là `security definer` và đã dùng trong RLS của bảng. Policy của `storage.objects` gọi được hàm này; lần chạy migration thật sẽ xác nhận điều đó.

- Chạy migration lên Supabase (`npx supabase db push`) **trước khi** gộp vào `main`, vì gộp xong là admin và app tự triển khai.
- Chủ dự án tải thử một âm trên admin, rồi nghe trên điện thoại.
