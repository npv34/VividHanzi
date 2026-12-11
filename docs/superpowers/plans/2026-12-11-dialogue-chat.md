# Bài khoá dạng khung chat — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Phần Bài khoá hiện hội thoại thành một danh sách khung chat theo người nói. "Nghe cả bài" và nút nghe từng câu tô viền câu đang đọc, và tô từ đang đọc khi máy có báo vị trí.

**Architecture:**
- `speakLines` nhận thêm tuỳ chọn `{ rate, onLine, onBoundary }`.
- Các hàm thuần nằm trong `dialogueLayout.ts`: dựng lượt thoại, chọn bên trái hoặc phải và màu, đổi `charIndex` ra chỉ số từ.
- `DialogueView` mới thay cho `ReadingView` cùng danh sách câu trong `DialogueStep`. Nó dùng lại `WordButton` và `WordDetails` (export từ `ReadingView.tsx`).

**Tech Stack:** React 19, TypeScript, Web Speech API, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-dialogue-chat-design.md`

## Global Constraints

- Không thêm thư viện. Chuỗi mới có trong `src/i18n/vi.ts` và `en.ts`.
- Nút bấm cao tối thiểu 44 px (`min-h-11`). Giao diện sáng và tối đều đúng: chỉ dùng token màu có sẵn.
- Tô từ chỉ dựa vào sự kiện `boundary`; **không đoán** theo thời gian.
- Bản dịch mặc định **ẩn**.
- Người gọi `speakLines` cũ không phải đổi gì.
- **Không chạy `prettier --write`.** Giữ kiểu code của dự án: nháy đơn, không chấm phẩy ở file `.tsx`; riêng `speech.ts` dùng chấm phẩy như hiện nay.
- `npm run check` phải qua trước mỗi commit.

## Review Focus

- **Bấm 🔊 câu khác trong lúc "Nghe cả bài":** cái đang đọc dừng, câu mới được tô, và câu cũ thôi được tô. Test ở Task 2.
- **Máy không có giọng tiếng Trung:** không có nút nghe nào, nhưng khung chat vẫn đọc và bấm từ được. Test ở Task 2.
- **Đoạn không có người nói** (bài đọc thường bị dùng làm hội thoại): khung không có tên, không lỗi. Test ở Task 1.
- **`charIndex` rơi vào dấu câu hoặc vượt quá độ dài câu:** không tô từ nào, không lỗi. Test ở Task 1.
- **Rời bài lúc đang đọc:** ngừng đọc, không còn tô. Test ở Task 2.

---

### Task 1: Giọng đọc báo câu và vị trí; hàm thuần dựng khung chat

**Files:**
- Modify: `src/features/speech/speech.ts` (+ `speech.test.ts`)
- Create: `src/features/lessons/dialogueLayout.ts` (+ `dialogueLayout.test.ts`)

**Interfaces (Produces):**
```ts
// speech.ts
export function speakLines(
  lines: readonly { text: string; speaker: string }[],
  onEnd: (completed: boolean) => void,
  options?: { rate?: number; onLine?: (index: number) => void; onBoundary?: (index: number, charIndex: number) => void },
): void
// dialogueLayout.ts
export interface DialogueTurn {
  sentence: ReadingContentSentence      // từ content.paragraphs[p].sentences[s]
  speaker: ReadingContentSentence | null
  speakerName: string                   // chữ của speaker, '' khi không có
  speakerIndex: number                  // thứ tự xuất hiện của người nói, -1 khi không có
  showSpeaker: boolean                  // true ở câu đầu của mỗi đoạn có người nói
  side: 'start' | 'end'                 // 'end' chỉ khi cả bài có đúng 2 người nói và đây là người thứ hai
  text: string                          // chữ của câu (nối words[].text)
}
export function dialogueTurns(content: ReadingContent): DialogueTurn[]
export function wordAt(words: readonly { text: string }[], charIndex: number): number   // -1 khi ngoài câu hoặc là từ không có chữ Hán
```
- **`speakLines`:**
  - `u.onstart` của câu `i` gọi `onLine?.(i)`. Phải giữ cơ chế gỡ kẹt: `queue` đã bọc `onstart` của câu đầu, nên gán `onstart` **trước** khi gọi `queue`.
  - `u.onboundary` gọi `onBoundary?.(i, event.charIndex)`.
  - `rate` truyền vào `utterance(..., rate)`.
- **`wordAt`:** cộng dồn độ dài (`Array.from(text).length`) của từng từ; ký tự thứ `charIndex` thuộc từ nào thì trả từ đó, miễn từ đó có chữ Hán. Nếu không thì trả `-1`.

- [ ] **Step 1: Viết test hỏng.**
  - **`speech.test.ts`**, dùng `FakeUtterance` sẵn có:
    - `speakLines` 2 câu với `onLine`: gọi `onstart` của utterance thứ 2 thì `onLine` nhận `1`.
    - Gọi `onboundary({ charIndex: 3 })` trên utterance 0 thì `onBoundary` nhận `(0, 3)`.
    - `rate: 0.6` thì mọi utterance có `rate === 0.6`.
    - Gọi không kèm `options` thì vẫn chạy như cũ (các test cũ không đổi).
  - **`dialogueLayout.test.ts`:**
    - 2 người nói (王, 李, 王): `side` lần lượt là `start`, `end`, `start`; `speakerIndex` là 0, 1, 0.
    - 3 người nói: mọi `side` là `start`.
    - Đoạn 王 có 2 câu: `showSpeaker` là true rồi false.
    - Đoạn không có người nói: `speakerName ''`, `speakerIndex -1`, `side 'start'`.
    - `wordAt([{text:'王老师'},{text:'好'},{text:'！'}], 3) === 1`; `wordAt(..., 4) === -1` (dấu câu); `wordAt(..., 99) === -1`; `wordAt(..., 0) === 0`.
- [ ] **Step 2: Chạy và thấy hỏng.** Chạy `npx vitest run src/features/speech src/features/lessons/dialogueLayout.test.ts`. Expected: FAIL.
- [ ] **Step 3: Viết code.**
- [ ] **Step 4: Chạy lại lệnh trên.** Expected: PASS. Rồi chạy `npm run check`.
- [ ] **Step 5: Commit** `Speech: lines report which one is read and where; dialogue turns laid out by speaker`

### Task 2: `DialogueView` khung chat trong phần Bài khoá

**Files:**
- Create: `src/features/lessons/components/DialogueView.tsx`
- Modify: `src/features/lessons/components/DialogueStep.tsx` (+ `DialogueStep.test.tsx`): render `DialogueView` thay cho `ReadingView` và danh sách câu. Nút "Tiếp tục" giữ nguyên.
- Modify: `src/features/readings/components/ReadingView.tsx`: chỉ thêm `export` cho `WordButton` và `WordDetails`, không đổi gì khác.
- Modify: `src/i18n/vi.ts`, `en.ts`

**Interfaces:**
- Consumes: `speakLines` với options, `stopSpeaking`, `useCanSpeak`, `SLOW_RATE` (speech); `dialogueTurns`, `wordAt` (Task 1); `WordButton`, `WordDetails`, `toReading` hoặc chuỗi đã chọn theo `meaningLanguage`.
- Produces: `export function DialogueView({ content }: { content: ReadingContent }): JSX.Element`

**Hành vi** (theo bản phác trong spec):
- **Thanh trên cùng:**
  - nút `lesson.listenAll` ("Nghe cả bài"), khi đang đọc thì là `lesson.stopListening`;
  - nút `lesson.showTranslations` / `lesson.hideTranslations` ("Hiện dịch" / "Ẩn dịch").
- **`<ol aria-label={t('lesson.dialogueLines')}>`**, mỗi `DialogueTurn` là một `<li>`:
  - `side 'end'` thì căn phải (`self-end`); khung rộng tối đa `max-w-[85%]`.
  - Màu người nói: `speakerIndex % 4` chọn một trong 4 cặp viền và nền dùng token có sẵn (ví dụ `border-accent` / `bg-accent-soft`, `border-success` / `bg-success-soft`, …). Người làm chọn 4 cặp đúng cả sáng và tối.
  - `showSpeaker` thì hiện tên người nói ở đầu khung; phần tên nằm trong `<span lang="zh-Hans">`, kèm ":" chỉ cho trình đọc màn hình.
  - Câu là các `WordButton`; từ không có pinyin là chữ thường. Bấm từ thì hiện `WordDetails` trong một khung "Nghĩa của từ" dính trên đầu, giống `ReadingView`.
  - Khi bật dịch thì hiện bản dịch dưới câu.
  - Nút 🔊 và 0.6× (như `SpeakButtons`, nhưng gọi `speakLines([{ text, speaker: speakerName }], …, { rate, onLine, onBoundary })`) để câu được tô và đọc bằng đúng giọng của người nói. Chỉ hiện khi `useCanSpeak()`.
- **Đang đọc:** `<li>` của câu đang đọc có `aria-current="true"` và viền nhấn (`ring-2 ring-accent`), và gọi `scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' })`. `reduceMotion` lấy từ `matchMedia('(prefers-reduced-motion: reduce)')`; jsdom không có thì coi là false, và có kiểm tra `scrollIntoView` tồn tại.
- **Từ đang đọc:** `onBoundary(i, c)` thì từ `wordAt(turn.sentence.words, c)` có nền `bg-accent-soft` và `data-reading="true"`. Đổi câu, dừng hay hết bài thì bỏ tô.
- **Dừng:** `onEnd` hoặc nút dừng thì bỏ mọi tô. Rời bài thì `stopSpeaking()` (giữ `useEffect` sẵn có).
- **Chuỗi mới:**

  | Khoá | vi | en |
  |---|---|---|
  | `lesson.listenAll` | `Nghe cả bài` | `Listen to the whole dialogue` |
  | `lesson.showTranslations` | `Hiện dịch` | `Show translations` |
  | `lesson.hideTranslations` | `Ẩn dịch` | `Hide translations` |
  | `lesson.wordMeaning` | `Nghĩa của từ` | `Word meaning` |

  Có thể dùng lại `lesson.listenDialogue` nếu nghĩa trùng; khi đó bỏ `listenAll` và ghi lại.

- [ ] **Step 1: Viết test hỏng** (`DialogueStep.test.tsx`, giữ cách mock `speech.ts` như hiện có và thêm `speakLines` nhận options):
  - 2 người nói thì `<li>` của người thứ hai có lớp `self-end`; tên người nói chỉ có ở câu đầu của đoạn.
  - Bấm "Listen to the whole dialogue" thì gọi `speakLines` với 2 câu. Lấy `options.onLine` gọi `onLine(1)` thì `<li>` thứ 2 có `aria-current="true"` còn `<li>` thứ nhất thì không.
  - `onBoundary(1, 0)` thì đúng một phần tử có `data-reading="true"`, chứa chữ của từ đầu câu 2. Gọi `onEnd(true)` thì không còn `aria-current` và `data-reading`.
  - Bấm 🔊 của câu 1 thì `speakLines` được gọi với `[{ text: '你好', speaker: '王' }]`.
  - Bản dịch ẩn lúc đầu; bấm "Show translations" thì thấy bản dịch.
  - Bấm một từ thì hiện khung "Word meaning".
  - `canSpeak` false thì không có nút nghe nào, nhưng vẫn có danh sách câu.
  - Unmount thì `stopSpeaking` được gọi.
  - Hội thoại **không còn hiện hai lần**: chữ của câu 1 chỉ xuất hiện trong một `<li>`.
- [ ] **Step 2: Chạy và thấy hỏng.** Chạy `npx vitest run src/features/lessons/components/DialogueStep.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Viết code.**
- [ ] **Step 4: Chạy lại** `npx vitest run src/features/lessons src/features/readings`. Expected: PASS. Rồi chạy `npm run check`.
- [ ] **Step 5: Commit** `Lessons: the dialogue as chat bubbles by speaker; the line and the word being read are highlighted`
