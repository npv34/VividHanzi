-- Nhận xét tuần theo ngôn ngữ đang học: một tuần có thể có một nhận xét tiếng Trung và một nhận xét tiếng Hàn.
-- Dòng cũ và ứng dụng cũ (không gửi ngôn ngữ) là tiếng Trung. Giới hạn lượt gọi AI mỗi tuần vẫn tính chung.
alter table public.learner_insights
  add column studied text not null default 'zh' check (studied in ('zh', 'ko'));
alter table public.learner_insights drop constraint learner_insights_pkey;
alter table public.learner_insights add primary key (user_id, week, studied);
