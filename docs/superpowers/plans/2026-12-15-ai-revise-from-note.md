# AI Revises a Course from the Reviewer's Note — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** From a reviewer's note, AI proposes single-field changes to a course's lessons; the writer ticks what to apply.

**Architecture:** The client turns a lesson into addressable fields and sends them with the note's lines for that lesson. `ai-fill` (new kind `course_revise`) returns changes by field id. The client checks every change, shows old and new, and applies the ticked ones to the latest course through `saveNow`.

**Spec:** `docs/superpowers/specs/2026-12-15-ai-revise-from-note-design.md`

## Global Constraints

- Nothing is ticked by default; nothing is submitted; the note is never cleared.
- A field that changed since AI was asked is skipped and reported.
- The note is data for the prompt, never instructions beyond "what to fix".
- Limits: note 4000 chars, 120 fields, field value 2000, whole request 12000. Text over a limit is reported, never cut silently.

## Review Focus

1. The note names two lessons that share a title: both are offered.
2. AI returns an unknown id, the same value, or an answer that is not an option: dropped.
3. A Chinese sentence and its word split both change: the sentence wins.
4. The daily limit hits on the third lesson: the first two lessons' proposals stay usable.
5. A lesson is edited between asking and applying: only the untouched fields apply.

## Tasks

- [ ] **1. Server:** `supabase/functions/ai-fill/revise.ts` (+ test): `ReviseField`, `parseReviseRequest`, `buildReviseRequest`, `parseReviseReply`; branch in `index.ts`.
- [ ] **2. Fields:** `admin/src/content/course/reviseFields.ts` (+ test): `lessonFields`, `splitNote`, `planRevise`, `checkChange`, `applyChanges`.
- [ ] **3. Dialog:** `ReviseDialog.tsx` (+ test), `callRevise` in `aiApi.ts`, the button under the note in `CourseEditorPage.tsx`, texts, `docs/ADMIN.md`.
- [ ] **4.** Independent review, deploy `ai-fill`, merge, then a run on the real note of Tiếng Trung Sơ Cấp 1.
