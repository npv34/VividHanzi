/** Plain TypeScript (no Deno APIs) so that vitest can test it. AI reads any kind of content and flags what a person should check. */
import { extractJson, type ChatRequest } from './provider.ts'
import { IMPORT_MAX_TOKENS } from './courseImport.ts'
import { contentOf, text, withJsonMode } from './reviewFixes.ts'

/** `course_flow`: every lesson of a course in short, to compare them with each other. */
export type ReviewUnitKind = 'grammar' | 'topic_set' | 'reading' | 'lesson' | 'course' | 'course_flow'
export interface ReviewUnit {
  id: string
  kind: ReviewUnitKind
  content: string
  /** A Korean course's unit; unset is Chinese. All units of a call share one language. */
  language?: 'ko'
}
export interface ReviewResult {
  id: string
  ok: boolean
  issues: string[]
}

/** One call is one AI charge; these keep the reply well inside max_tokens. */
export const UNIT_MAX_CHARS = 6000
export const CALL_MAX_CHARS = 12000
export const CALL_MAX_UNITS = 10
const ID_MAX = 100
const MAX_ISSUES = 10
const MAX_ISSUE_LENGTH = 300
const KINDS: readonly string[] = ['grammar', 'topic_set', 'reading', 'lesson', 'course', 'course_flow']

const bad = { ok: false, status: 400, error: 'bad_request' } as const

export function parseContentReviewRequest(body: unknown): { ok: true; kind: 'content_review'; units: ReviewUnit[] } | { ok: false; status: 400; error: 'bad_request' } {
  const units = (body as { units?: unknown } | null)?.units
  if (!Array.isArray(units) || units.length < 1 || units.length > CALL_MAX_UNITS) return bad
  const out: ReviewUnit[] = []
  let total = 0
  for (const raw of units) {
    const { id, kind, content, language } = (raw ?? {}) as Record<string, unknown>
    if (language !== undefined && language !== 'zh' && language !== 'ko') return bad
    // One prompt per call: a call is all Chinese or all Korean
    if (out.length > 0 && (out[0]!.language ?? 'zh') !== (language ?? 'zh')) return bad
    if (typeof id !== 'string' || id === '' || id.length > ID_MAX || out.some((u) => u.id === id)) return bad
    if (typeof kind !== 'string' || !KINDS.includes(kind)) return bad
    // A whole course in short takes a call of its own
    if (typeof content !== 'string' || content.length > (kind === 'course_flow' ? CALL_MAX_CHARS : UNIT_MAX_CHARS)) return bad
    total += content.length
    out.push({ id, kind: kind as ReviewUnitKind, content, ...(language === 'ko' && { language: 'ko' as const }) })
  }
  return total > CALL_MAX_CHARS ? bad : { ok: true, kind: 'content_review', units: out }
}

/** The checks that catch what a quick read misses; the same in both languages. */
const lessonRules = (language: string) => `Với "lesson", đọc lần lượt từng từ, từng câu, từng khối và từng câu hỏi, rồi kiểm tra thêm:
  1. Chính tả ${language}: sai một chữ, thiếu hoặc thừa dấu cách đều là lỗi, luôn báo.
  2. Câu đố và câu hỏi: thử từng lựa chọn một. Báo khi đáp án đánh dấu sai, khi còn lựa chọn khác cũng đúng, và khi câu nghe có hai lựa chọn đọc giống nhau.
  3. Quy tắc trong lời giảng: báo khi phát biểu quá rộng mà có từ thông dụng làm sai quy tắc, khi ví dụ không minh hoạ đúng quy tắc, và khi lời giảng tự mâu thuẫn với ví dụ hoặc với hội thoại của bài.
  4. Nghĩa của từ: động từ và tính từ ở dạng từ điển dịch ở dạng gốc ("ăn", không phải "đã ăn" hay "sẽ ăn").
  5. Chữ thừa: câu nháp, câu tự hỏi tự trả lời, phiên âm đặt ở chỗ của câu ví dụ, chữ ${language} lẫn vào giữa câu tiếng Việt không đúng chỗ.
  6. Tên bài: khi đơn vị có cả "title" và phần lớn "lecture", báo nếu bài giảng không dạy điều tên bài nói.`
const FLOW_RULES = `- "course_flow": tóm tắt cả khóa, mỗi bài có "no" (số thứ tự), "title", "wordCount" (số từ mới), "words" (từ mới, có thể bị cắt bớt) và "lecture" (phần đầu của từng khối giảng, cách nhau bằng " / "). Làm lần lượt bốn việc:
  a. Từng bài một, từ bài đầu đến bài cuối: tên bài hứa dạy gì, và "lecture" có khối nào dạy đúng điều đó không? Báo mọi bài không dạy, hoặc chỉ dạy một phần nhỏ của điều tên bài hứa, và cả tên bài dịch sai thuật ngữ.
  b. Liệt kê cho mình kiến thức nền mà một khóa như thế này phải có (chào hỏi, câu "là", trợ từ hoặc trật tự từ cơ bản, số đếm, hỏi đáp đơn giản, thì, phủ định), rồi báo điều nào không bài nào dạy.
  c. Báo hai bài dạy trùng nội dung, và bài dùng kiến thức quan trọng mà chưa bài nào trước đó dạy.
  d. Báo bài có trên 30 từ mới hoặc quá ít từ so với các bài khác, và bài hoặc từ quá khó so với trình độ của khóa.
  Không báo chỗ bị cắt ngắn. Mỗi vấn đề bắt đầu bằng "Bài N:", với N là "no" của bài cần sửa.`

const REVIEW_PROMPT = `Bạn là người soát giáo trình tiếng Trung cho người Việt mới học. Bạn nhận một danh sách đơn vị nội dung, mỗi đơn vị có "id", "kind" và "content" (nội dung dạng chữ). "kind" là một trong các loại sau.
- "grammar": ghi chú ngữ pháp (từ hoặc cấu trúc chính, pinyin, mẫu câu, giải thích tiếng Việt, câu ví dụ kèm bản dịch). Kiểm tra:
  1. Giải thích và mẫu câu có đúng với điểm ngữ pháp không.
  2. Mỗi câu ví dụ có tự nhiên, đúng ngữ pháp và có dùng đúng điểm ngữ pháp này không.
  3. Bản dịch tiếng Việt có khớp nghĩa câu không.
  4. "pinyin" có đúng âm với "word" không. Trường này cố ý viết chữ thường, không dấu thanh (ví dụ "bu guo" cho 不过): đó là dạng đúng, tuyệt đối không báo thiếu dấu thanh và không đề nghị thêm dấu.
  5. Có điều gì dễ gây hiểu nhầm cho người mới học không.
- "topic_set": bộ từ vựng theo chủ đề (tên, mô tả và danh sách từ). Kiểm tra nghĩa tiếng Việt của từng từ có khớp với chữ Hán không, và tên cùng mô tả có phù hợp với các từ trong bộ không.
- "reading": bài đọc. Kiểm tra pinyin và thanh điệu, bản dịch của từng câu, nghĩa của từng từ ("words", "vocabulary"), tiếng Trung có tự nhiên không, và các câu hỏi có trả lời được từ nội dung bài không.
- "lesson": bài học trong khóa. Kiểm tra nghĩa của từ, câu ví dụ và bản dịch, từ để trống "blank" của câu (nếu có) có hợp để làm bài điền từ không, hội thoại (tiêu đề, tên người nói, pinyin, bản dịch, câu hỏi, từ vựng), và với mỗi câu hỏi thì đáp án đánh dấu "answer" (ghi nguyên văn một mục trong "options") có thật sự đúng theo hội thoại không. Nếu có "lecture" (bài giảng lý thuyết: khối "say" là lời giảng kèm ví dụ, "note" là lời giảng riêng của ví dụ đó; khối "ask" là câu đố, "listen" là chữ Hán học viên nghe, "explain" là lời giải thích), kiểm tra thêm: lý thuyết có đúng không, ví dụ có khớp với lời giảng không, "note" có đúng với ví dụ của nó không, đáp án "answer" của từng câu đố có đúng không, và có điều gì dễ gây hiểu nhầm cho người Việt mới học không. Bài dài được gửi thành nhiều đơn vị, "text" là lời thoại rút gọn để đối chiếu câu hỏi; đừng coi phần không gửi là lỗi.
- "course": tên, mô tả khóa học, tên các chương và tên các bài. Kiểm tra tên và mô tả có đúng, rõ và khớp với nhau không. Mô tả để trống thì không tính là vấn đề.
${FLOW_RULES}
Trong "reading" và "lesson", pinyin cố ý viết mỗi chữ Hán một âm tiết, cách nhau bằng dấu cách, và 儿 hóa viết "r" tách riêng ("nǎ r" cho 哪儿), có ghi biến điệu ("yí gè", "bú shì"): đó là dạng đúng, không báo lỗi.
${lessonRules('tiếng Trung')}
Cách diễn đạt tiếng Việt khác mà vẫn đúng thì không tính là vấn đề.
Đơn vị không có vấn đề: "ok": true và "issues": []. Có vấn đề: "ok": false và "issues" gồm mọi lỗi tìm được, nặng nhất trước, tối đa 10; mỗi lỗi một câu ngắn bằng tiếng Việt, trích nguyên văn chỗ sai và nói nên sửa thế nào. "issues" chỉ gồm lỗi: không nêu điều đang đúng, điều không tính là lỗi, hay chỗ bạn không có đủ nội dung để kiểm tra.
Chỉ trả về JSON đúng dạng {"results":[{"id":"…","ok":true,"issues":[]}]}, mỗi đơn vị một mục, không thêm chữ nào khác.`

const KO_REVIEW_PROMPT = `Bạn là người soát giáo trình tiếng Hàn cho người Việt mới học. Bạn nhận một danh sách đơn vị nội dung, mỗi đơn vị có "id", "kind" và "content" (nội dung dạng chữ). "kind" là một trong các loại sau.
- "lesson": bài học trong khóa. "vocab" là từ vựng của bài (từ tiếng Hàn và nghĩa). Kiểm tra: nghĩa tiếng Việt của từng từ có đúng không; câu ví dụ tiếng Hàn có đúng chính tả và ngữ pháp không, bản dịch có khớp không; từ để trống "blank" của câu (nếu có) có hợp để làm bài điền từ không; hội thoại (tiêu đề, người nói, bản dịch, câu hỏi) và với mỗi câu hỏi thì đáp án "answer" (ghi nguyên văn một mục trong "options") có thật sự đúng theo hội thoại không. Nếu có "lecture" (khối "say" là lời giảng kèm ví dụ, "note" là lời giảng riêng của ví dụ đó; khối "ask" là câu đố, "listen" là chữ Hàn học viên nghe, "explain" là lời giải thích), kiểm tra thêm: lý thuyết có đúng không, ví dụ có khớp với lời giảng không, đáp án từng câu đố có đúng không, và có điều gì dễ gây hiểu nhầm cho người Việt mới học không. Bài dài được gửi thành nhiều đơn vị; đừng coi phần không gửi là lỗi.
- "course": tên, mô tả khóa học, tên các chương và tên các bài. Kiểm tra tên và mô tả có đúng, rõ và khớp với nhau không. Mô tả để trống thì không tính là vấn đề.
${FLOW_RULES}
Tiếng Hàn trong bài viết bằng Hangul, không có phiên âm Latin: đó là dạng đúng, không báo thiếu phiên âm.
${lessonRules('tiếng Hàn')}
  7. Trợ từ và phụ âm cuối: tách từng khối chữ ra chữ cái để kiểm tra. Danh từ có phụ âm cuối đi với 은, 이, 을, 이에요; không có thì đi với 는, 가, 를, 예요. Mọi câu nói "có" hay "không có" phụ âm cuối nào phải đúng với chữ đang viết.
Cách diễn đạt tiếng Việt khác mà vẫn đúng thì không tính là vấn đề.
Đơn vị không có vấn đề: "ok": true và "issues": []. Có vấn đề: "ok": false và "issues" gồm mọi lỗi tìm được, nặng nhất trước, tối đa 10; mỗi lỗi một câu ngắn bằng tiếng Việt, trích nguyên văn chỗ sai và nói nên sửa thế nào. "issues" chỉ gồm lỗi: không nêu điều đang đúng, điều không tính là lỗi, hay chỗ bạn không có đủ nội dung để kiểm tra.
Chỉ trả về JSON đúng dạng {"results":[{"id":"…","ok":true,"issues":[]}]}, mỗi đơn vị một mục, không thêm chữ nào khác.`

export function buildContentReviewRequest(units: ReviewUnit[], model: string, opts: { jsonMode?: boolean } = {}): ChatRequest {
  return withJsonMode(
    {
      model,
      messages: [
        { role: 'system' as const, content: units[0]?.language === 'ko' ? KO_REVIEW_PROMPT : REVIEW_PROMPT },
        { role: 'user' as const, content: JSON.stringify({ units }) },
      ],
      max_tokens: IMPORT_MAX_TOKENS,
    },
    opts,
  )
}

/** Units the reply leaves out are not in the result: the caller treats them as not reviewed, never as fine. */
export function parseReviewReply(body: unknown, askedIds: Set<string>): ReviewResult[] | null {
  const content = contentOf(body)
  if (typeof content !== 'string') return null
  const parsed = extractJson(content) as { results?: unknown } | null
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.results)) return null
  const out: ReviewResult[] = []
  for (const raw of parsed.results) {
    const { id, ok, issues } = (raw ?? {}) as { id?: unknown; ok?: unknown; issues?: unknown }
    if (typeof id !== 'string' || !askedIds.has(id) || typeof ok !== 'boolean' || out.some((r) => r.id === id)) continue
    const list = ok || !Array.isArray(issues) ? [] : issues.map(text).filter((s) => s !== '').slice(0, MAX_ISSUES).map((s) => s.slice(0, MAX_ISSUE_LENGTH))
    out.push({ id, ok, issues: list })
  }
  return out.length > 0 ? out : null
}
