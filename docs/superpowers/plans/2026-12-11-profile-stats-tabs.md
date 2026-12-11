# Gộp Tiến độ vào Hồ sơ — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hồ sơ có hai tab: Tổng quan (`/profile`) và Thống kê (`/profile/stats`). Thống kê là nội dung của trang Tiến độ cũ.

**Architecture:**
- `ProfileLayout` mới, chép khuôn của `src/pages/study/StudyLayout.tsx`, dùng làm route cha cho `profile`.
- `ProfilePage` và `ProgressPage` thành nội dung của hai tab, cả hai bỏ `PageHeader` riêng.
- `/progress` chuyển sang `/profile/stats` bằng `<Navigate replace>`.

**Tech Stack:** React 19, react-router, TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-profile-stats-tabs-design.md`

## Global Constraints

- Không thêm thư viện. Chuỗi mới có trong cả `src/i18n/vi.ts` và `en.ts`.
- Không đổi biểu đồ và cách tính số liệu.
- `npm run check` phải qua trước khi commit.

## Review Focus

- **Bấm tab Thống kê rồi bấm Back:** quay về Tổng quan, vì tab là link. Test bằng cách mở `/profile/stats` và kiểm tra tab đang chọn (`aria-current="page"`).
- **Tab Tổng quan không được tô sáng khi đang ở `/profile/stats`:** `NavLink` của `/profile` phải có `end`. Test trong Task 1.
- **Link cũ `/progress` đã lưu trong bookmark:** vẫn mở được tab Thống kê. Test trong Task 1.

---

### Task 1: Tab Tổng quan / Thống kê trong Hồ sơ

**Files:**
- Create: `src/pages/ProfileLayout.tsx`
- Modify:
  - `src/app/AppRoutes.tsx`: `profile` thành route cha `element={<ProfileLayout />}`, gồm `index` là `ProfilePage` và `stats` là `ProgressPage`. Route `progress` thành `<Navigate to="/profile/stats" replace />`, đặt cùng chỗ với các URL cũ.
  - `src/pages/ProfilePage.tsx`: bỏ `PageHeader` và nút `/progress`.
  - `src/pages/ProgressPage.tsx`: bỏ `PageHeader`, bỏ `StatCard` "Số lần trả lời" (`stats.answers`) và "Chuỗi ngày" (`stats.streak`).
  - `src/pages/PracticePage.tsx:292`: link tới `/profile/stats`, chữ `profile.statsTab`.
  - `src/i18n/vi.ts`, `en.ts`: thêm `profile.tabs` (vi "Phần của hồ sơ", en "Profile sections"), `profile.overviewTab` (vi "Tổng quan", en "Overview"), `profile.statsTab` (vi "Thống kê", en "Statistics"). Xoá `profile.statistics` nếu không còn chỗ nào dùng. `nav.progress` và `progress.description` cũng xoá nếu không còn chỗ nào dùng.
  - Test: `src/pages/ProfilePage.test.tsx`, `src/pages/ProgressPage.test.tsx`, và test của PracticePage nếu đang kiểm tra link cũ.

**Interfaces:** `export function ProfileLayout(): JSX.Element`. Header dùng `t('nav.profile')` và `t('profile.description')`, thanh tab có `aria-label={t('profile.tabs')}`.

- [ ] **Step 1: Viết test hỏng.** Tạo `src/pages/ProfileLayout.test.tsx`, dùng `renderWithProviders(<AppRoutes />, { path })` như `CoursePages.test.tsx`.
  - `/profile`: có link "Overview" với `aria-current="page"`, và có link "Statistics" trỏ tới `/profile/stats`.
  - `/profile/stats`: link "Statistics" có `aria-current="page"`, link "Overview" thì không. Khi chưa có dữ liệu thì hiện "No statistics yet".
  - `/progress`: hiện link "Statistics" với `aria-current="page"`.
  - `/profile/stats` sau khi đã có câu trả lời: có ô "Accuracy", không có ô "Answers" (tìm theo `selector: 'dt'`).
- [ ] **Step 2: Chạy và thấy hỏng.** Chạy `npx vitest run src/pages/ProfileLayout.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Viết code** theo phần Files.
- [ ] **Step 4: Chạy lại.** Chạy `npx vitest run src/pages`. Expected: PASS, sau khi đã sửa các test cũ đang kiểm tra ô số liệu hoặc nút đã bỏ. Rồi chạy `npm run check`.
- [ ] **Step 5: Commit** `Profile: Overview and Statistics tabs; the Progress page moves into Profile`
