# Nhắc học hằng ngày

Học viên bật trong Cài đặt → Nhắc học. Khi chưa làm các bước dưới đây, mục này không hiện và không có gì được gửi.

## Cách hoạt động

- Trình duyệt cấp cho mỗi máy một địa chỉ thông báo. App lưu địa chỉ đó cùng giờ nhắc, múi giờ và ngày học gần nhất vào bảng `study_reminders`. Không có tên, email hay tài khoản.
- Mỗi giờ, pg_cron gọi hàm `study-reminders`. Hàm lấy những máy đến giờ, hôm nay chưa học, và có học trong 14 ngày qua, rồi "gõ cửa" từng máy. Thông báo gửi đi không kèm nội dung.
- Máy học viên tự viết lời nhắc (`src/sw/reminder.ts`) từ những gì app để sẵn trên máy.
- Mỗi máy nhiều nhất một lần một ngày, kể cả khi hàm bị gọi hai lần.
- Máy đã tắt thông báo hoặc gỡ app thì bị xoá khỏi bảng ở lần gửi kế tiếp.

## Cài đặt (làm một lần)

1. **Tạo khoá** trên máy của bạn:

   ```
   node scripts/reminders/keys.ts
   ```

   Lệnh in ra ba dòng. Giữ kín `VAPID_PRIVATE_KEY` và `REMINDER_SECRET`, không commit, không gửi qua chat. Đổi khoá sau này thì mọi học viên phải bật lại.

2. **Tạo bảng** trên Supabase:

   ```
   npx supabase db push
   ```

3. **Đặt bí mật cho hàm**: Supabase → Edge Functions → Secrets, thêm bốn dòng: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `REMINDER_SECRET`, và `VAPID_SUBJECT` là địa chỉ trang, ví dụ `https://npv34.github.io`.

4. **Đưa hàm lên**:

   ```
   npx supabase functions deploy study-reminders
   ```

5. **Cất bí mật cho lịch**: Supabase → Integrations → Vault → thêm bí mật tên `study_reminder_secret`, giá trị là `REMINDER_SECRET`. Đừng dán bí mật vào SQL Editor, vì nơi đó lưu lại các câu lệnh.

6. **Hẹn giờ**: Supabase → SQL Editor, chạy đoạn sau sau khi thay `<mã dự án>`:

   ```sql
   create extension if not exists pg_cron;
   create extension if not exists pg_net;
   select cron.schedule('study-reminders', '2 * * * *', $$
     select net.http_post(
       url := 'https://<mã dự án>.supabase.co/functions/v1/study-reminders',
       headers := jsonb_build_object('x-reminder-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'study_reminder_secret')),
       timeout_milliseconds := 60000
     )
   $$);
   ```

7. **Hiện mục Nhắc học trong app**: thêm `VITE_VAPID_PUBLIC_KEY=<VAPID_PUBLIC_KEY>` vào `.env.production`. Khoá này công khai được. Commit và merge để triển khai.

## Kiểm tra

- Bật nhắc học trên một máy **chưa học hôm nay**, chọn giờ sắp tới, và chờ thông báo.
- Các lần gọi gần đây: `select status_code, content from net._http_response order by created desc limit 5;`. Mỗi dòng ghi số máy đã gửi, lỗi và bị xoá.

## Tắt hẳn

Chạy `select cron.unschedule('study-reminders');` và `truncate public.study_reminders;` (học viên không còn nút để tự xoá), rồi bỏ `VITE_VAPID_PUBLIC_KEY` khỏi `.env.production`.

## Giới hạn

- iPhone và iPad: phải thêm app vào màn hình chính trước (iOS 16.4 trở lên).
- Múi giờ lệch nửa tiếng được nhắc vào đầu giờ của nơi đó, trễ tối đa khoảng nửa giờ.
- Mỗi máy nhắc riêng. Học trên máy khác thì máy này chưa biết cho tới khi mở app ở đây. Đổi múi giờ khi đi xa cũng vậy.
- Nhiều nhất 20.000 máy. Gửi hỏng trong ngày thì không gửi lại; hỏng 5 ngày liền thì xoá.
- Học lúc mất mạng thì máy chủ chưa biết; thông báo khi đó ghi "Hôm nay bạn đã học rồi, giỏi lắm!".
