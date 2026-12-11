# Đợt A2: Học được khi mất mạng

Ngày: 2026-12-11 · Trạng thái: chờ duyệt · Lộ trình: `2026-12-11-learner-roadmap.md`

## Vì sao

App chưa có service worker. Khi mất mạng, `index.html` và các file JS không tải được, nên app không mở dù khoá học, nét chữ và tiến độ đã nằm sẵn trên máy: khoá học và nét chữ trong IndexedDB, tiến độ trong localStorage. Spec khoá học 08/12 đã hứa làm phần offline. Mục tiêu là: đã mở app một lần khi có mạng thì từ đó học được ở mọi nơi, và các lần mở sau gần như tức thì.

## Cách làm

**Chọn cách 1: tự viết service worker, kèm một plugin Vite nhỏ.** Không thêm thư viện.

Hai cách không chọn:
- **vite-plugin-pwa (Workbox):** thêm một thư viện kéo theo nhiều thư viện con, và code sinh ra khó đọc khi gỡ lỗi.
- **Chỉ lưu những file đã từng tải:** phần nào chưa mở lúc có mạng thì không dùng được khi offline.

**Bỏ khỏi đợt này** (chủ dự án đồng ý): tải bộ dữ liệu HSK 1–4 sau khi trang hiện. 16 file dùng trực tiếp bộ dữ liệu này. Service worker đã làm các lần mở sau nhanh, chỉ lần đầu là còn tải khoảng 400 KB nén.

## Thay đổi

1. **Plugin build** (trong `vite.config.ts` hoặc một file cạnh nó): sau khi build xong, tạo `dist/sw.js` từ mẫu `src/sw/sw.js` (hoặc tương đương). Plugin chèn vào:
   - danh sách cần tải sẵn: mọi file trong `dist/assets/`, `index.html`, `manifest.webmanifest`, `favicon.svg`, `icons/*`, `word-images/*`. Không có `strokes/`, `examples/`, các trang SEO đã prerender, `404.html`.
   - một mã phiên bản (hash của danh sách) để đặt tên bộ nhớ đệm.
2. **Service worker:**
   - **Khi cài:** tải sẵn cả danh sách vào bộ nhớ đệm mới. Nếu một file tải hỏng thì lần cài đó hỏng, bản cũ vẫn chạy tiếp.
   - **Khi kích hoạt:** xoá các bộ nhớ đệm cũ của app.
   - **Mở trang (điều hướng):** tải từ mạng trước. Mất mạng thì dùng `index.html` đã lưu, và router của app hiển thị đúng trang.
   - **`assets/` và các file đã tải sẵn:** lấy từ bộ nhớ đệm trước.
   - **`strokes/` và `examples/`:** lấy từ bộ nhớ đệm trước, chưa có thì tải và lưu lại.
   - **Không đụng tới:** request khác tên miền (Supabase, jsDelivr, Tatoeba; khoá học và nét chữ ở đó đã có IndexedDB lo) và mọi request không phải GET.
3. **Đăng ký service worker:** trong `main.tsx`, chỉ ở bản build (`import.meta.env.PROD`) và khi trình duyệt hỗ trợ. Đường dẫn và phạm vi theo `import.meta.env.BASE_URL`, để chạy đúng cả khi GitHub Pages đặt app dưới thư mục con.
4. **Báo có bản mới:**
   - Khi có service worker mới đang chờ, app hiện một dải nhỏ "Có bản mới" với nút "Tải lại". Dải này theo kiểu của `InstallBanner`.
   - Bấm "Tải lại" thì service worker mới thay bản cũ và trang tải lại.
   - Không hiện trong lúc đang làm bài, luyện tập hay kiểm tra xếp lớp, theo cùng quy tắc của thông báo cài app.
   - Không bấm thì bản mới tự chạy ở lần mở app sau.
5. **Admin không đổi.** Không đăng ký service worker cho `vite.admin.config.ts`.

## Ràng buộc

- Không thêm thư viện.
- Không làm mất hay đổi dữ liệu người học. Service worker không đụng localStorage hay IndexedDB.
- Chuỗi mới có trong `vi.ts` và `en.ts`.
- Có test cho phần có logic: tạo danh sách tải sẵn (lọc đúng file) và quy tắc chọn cách trả lời theo đường dẫn. Phần quy tắc nên tách thành hàm thuần để test bằng Vitest.
- Thử bằng tay trên bản `npm run build && npm run preview`: mở một lần, tắt mạng trong DevTools, tải lại, học một bài.

## Để người làm tự quyết

- Tên file và cách viết mẫu service worker: JS thuần trong `public/` hoặc TS được build riêng.
- Kiểu dáng dải "Có bản mới".

## Ngoài phạm vi

- Nhắc học bằng web push.
- Tải sẵn nét chữ của mọi chữ: 1070 file, 4,3 MB.
- Đồng bộ tiến độ khi có mạng lại: đã có `features/sync`, không đổi.
