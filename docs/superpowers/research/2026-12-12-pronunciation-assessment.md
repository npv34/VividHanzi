# Có nên trả tiền cho dịch vụ chấm phát âm tiếng Trung? (nấc 2 của đợt D)

Ngày: 2026-12-12 · Loại: ghi chú để chủ dự án quyết định · Liên quan: `specs/2026-12-11-learner-roadmap.md` (mục D), `specs/2026-12-11-speak-practice-design.md`

## Đề xuất ngắn

1. **Có, nhưng chỉ chạy thử trả phí nhỏ trước (2–4 tuần), chưa cam kết dài hạn.** Lý do: ngày 11/12 đã thấy nhận dạng của trình duyệt không bắt được lỗi thanh. Muốn chấm thanh điệu thì phải dùng dịch vụ chuyên dụng.
2. **Ứng viên số 1: SpeechSuper.** Đây là dịch vụ duy nhất mà tài liệu ghi rõ, cho từng chữ, người học **đọc thành thanh mấy** (`tone_sound_like`). Ví dụ: chữ 是 cần thanh 4 nhưng nghe ra thanh 3. Dịch vụ cũng báo phụ âm đầu hay vần bị đọc thành âm nào (`sound_like`, ví dụ j nghe ra q). Có chế độ chấm nhẹ tay cho người nước ngoài (`accent_dialect: non_native`), có máy chủ ở Việt Nam, gọi bằng HTTP thường, nhận opus/ogg. Nhược điểm: đắt nhất (khoảng 360 USD/tháng ở mức dùng tối đa giả định), và là công ty ở Tô Châu.
3. **Mốc so sánh giá rẻ: Azure Pronunciation Assessment (zh-CN).** Rẻ nhất (khoảng 50–85 USD/tháng), dễ mua từ Việt Nam. Nhưng với zh-CN, tài liệu **không có điểm thanh điệu riêng** và không cho biết "đọc thành âm/thanh gì" (tính năng này chỉ có cho en-US). Chỉ có điểm độ chính xác của từng âm vị/từ. Chưa biết Azure có hạ điểm đúng khi chỉ sai thanh hay không. Phải thử mới biết.
4. **Dự phòng: iFlytek bản quốc tế.** Rẻ, có điểm thanh (`tone_score`) và mã lỗi "sai thanh" ở mức âm vị. Nhưng phải gọi qua WebSocket, chỉ nhận PCM/MP3/speex, và tài liệu tiếng Anh khó đọc.
5. **Loại:** Tencent SOE (trang quốc tế không còn sản phẩm này, phải dùng tài khoản Tencent Cloud Trung Quốc), Speechace (không có tiếng Trung), Google (không có API chấm phát âm), Alibaba (có chấm thanh nhưng không thấy giá, có vẻ chỉ ở bản Trung Quốc đại lục).
6. **Quyết định sau khi chạy thử, theo con số đo được.** Dịch vụ phải bắt được lỗi thanh trong các bản ghi đọc sai thanh, và không báo sai quá nhiều khi người học đọc đúng. Nếu không đạt thì không trả tiền, giữ nguyên bài "Nói câu này" không chấm điểm.

## Cập nhật 13/12: Pronunciada, mã nguồn mở và miễn phí, nên thử trước khi trả tiền

[Pronunciada](https://github.com/moglearn/Pronunciada) là thư viện chấm phát âm chạy ngay trên máy, không gọi dịch vụ ngoài.

- **Giấy phép:** mã nguồn Apache-2.0, mô hình CC BY 4.0. Không cấm dùng thương mại (trang `docs/LICENSING.md` chưa đọc).
- **Đầu vào, đầu ra:** nhận một file ghi âm kèm câu chữ Hán. Trả về, cho từng chữ: thanh mong đợi (`tone_expected`), thanh nghe được (`tone_heard`), xác suất giáo viên chấp nhận thanh (`tone_prob`) và cả chữ (`prob`). Có điểm từng âm vị và điểm cả câu.
- **Chạy ở đâu:** gói Python, CLI, máy chủ HTTP cục bộ, Dockerfile, lõi C++ có bản WebAssembly và [trang thử trên trình duyệt](https://demo.pronunciada.dev). Chưa có thư viện đóng gói sẵn cho iOS và Android.
- **Kích thước, tốc độ:** mô hình 52 MB, tải từ [Hugging Face](https://huggingface.co/kimitonatsu/pronunciada) ở lần dùng đầu. Bộ nhớ khoảng 0,36 GB.
- **Số do dự án tự công bố:** với tiếng Trung, so với Azure qua 16 phép thử: tốt hơn ở 7, ngang ở 9, không thua phép nào. Chưa so với SpeechSuper. Một hãng cạnh tranh ([TonePerfect](https://pypi.org/project/toneperfect/)) tự đo thấy Pronunciada bắt được 71% lỗi cài sẵn. Chưa rõ phần thử tiếng Trung có dùng giọng người học thật không.
- **Người duy trì:** một người làm app học ngôn ngữ (Moglearn). Dự án nhỏ: 68 sao trên GitHub.

**Chạy thử trên máy ngày 13/12** (bản 1.3.1, mặc định `strictness 0.5`, gọi qua Python):

- **Cách thử:** chưa có ghi âm học viên, nên dùng giọng đọc tiếng Trung của macOS (Tingting) đọc 3 câu, mỗi câu hai bản: một bản đúng, một bản thay một chữ bằng chữ cùng âm khác thanh. Cả hai bản đều chấm với câu chuẩn.
- **Kết quả theo từng chữ** (`thanh mong đợi>thanh nghe được (tone_prob)`, ! = báo lệch):

| Bản ghi | Kết quả |
|---|---|
| 我家有四口人, đúng | 我3>4! (0,10) · 家1>1 · 有3>3 · 四4>4 (0,93) · 口3>3 · 人2>2 |
| Cùng câu, 四 đọc thành 丝 sī | 我3>4! (0,17) · … · **四4>1! (0,03)** · … |
| 你好，我是学生, đúng | 你2>2 (0,76) · 好3>3 (0,52) · 我3>5! (0,24) · … · 生5>1 (0,97) |
| Cùng câu, 好 đọc thành 号 hào | 你2>4! (0,12) · **好3>4! (0,02)** · 我3>5! (0,25) · … |
| 他是我的老师, đúng | không chữ nào bị báo |
| Cùng câu, 老 đọc thành 捞 lāo | 是4>2! (0,23) · **老3>4! (0,04)** · … |

- **Lỗi thật:** bắt được cả 3, `tone_prob` từ 0,02 đến 0,04.
- **Báo nhầm:** chữ đọc đúng bị báo lệch nằm ở mức 0,10–0,25. Ngưỡng khoảng 0,05 tách được hai nhóm, nhưng khoảng cách còn mỏng. 生5>1 có `tone_prob` 0,97, tức là vẫn được chấp nhận. Riêng 你 trong bản 号 bị báo lệch là có lý: đứng trước thanh 4 thì 你 không biến thành thanh 2.
- **Biến thanh:** nó biết luật, 你 trong 你好 được tính là thanh 2.
- **Bản tóm tắt dễ bỏ sót lỗi:** lệnh `check` mặc định vẫn ghi "Good 95%" cho bản 四 và bản 老. Muốn bắt lỗi phải đọc `tone_prob` từng chữ, không dựa vào điểm cả câu.
- **Câu khác hẳn:** đọc nhầm sang một câu khác thì chỉ được 15% và báo "Try again".
- **Tốc độ:** 70–130 ms một câu trên Mac.
- **Giới hạn của lần thử:** giọng máy đọc chuẩn và sạch hơn học viên thật, nên lần thử này chỉ cho thấy nó chạy được, chưa đo được độ chính xác thật. Bản WebAssembly chưa thử.

**Đề xuất mới, thay cho thứ tự ở trên:**

1. Ghi âm 10–20 câu của học viên thật, có cả câu đúng lẫn câu sai thanh. Chấm bằng Pronunciada rồi so với đánh giá của giáo viên.
2. Nếu đạt (bắt được lỗi thanh, ít báo nhầm), thử bản WebAssembly để chấm ngay trên điện thoại học viên. Cách này không cần máy chủ, không tốn phí theo lượt, và ghi âm không rời khỏi máy.
3. Chỉ chạy thử SpeechSuper hoặc Azure trả phí nếu Pronunciada không đạt.

## Bảng so sánh

| | SpeechSuper | Azure Speech (zh-CN) | iFlytek quốc tế (ISE) | Tencent SOE | Alibaba | Speechace | Google |
|---|---|---|---|---|---|---|---|
| Chấm tiếng phổ thông | Có | Có | Có | Có | Có (theo tài liệu) | **Không** | **Không có API chấm** |
| Điểm thanh điệu | Có: điểm `tone` cho câu, từng chữ, từng âm tiết | **Không có điểm riêng.** Prosody chỉ có cho en-US | Có: `tone_score` cho câu và từ, mã lỗi sai thanh cho âm vị | Có "phát hiện thanh" (câu; pinyin tối đa 4 âm) | Có (pinyin, từ) | – | – |
| Cho biết "đọc thành thanh mấy" | **Có** (`tone_sound_like`) | Không | Chưa xác minh (chỉ thấy cờ "sai thanh") | Chưa xác minh | Chưa xác minh | – | – |
| Âm đầu/vần đọc thành gì | Có (`sound_like`) | Không với zh-CN (NBest chỉ có cho en-US) | Có mã lỗi, không rõ có "thành gì" không | Chưa xác minh | Chưa xác minh | – | – |
| Cách gọi | HTTPS multipart POST hoặc WebSocket | REST cho audio ngắn (≤30 s khi chấm) hoặc SDK | WebSocket, ký HMAC | API Tencent Cloud | Chưa xem | – | – |
| Định dạng âm thanh | wav, mp3, **opus, ogg**, amr | WAV PCM 16 kHz, **OGG/Opus** | PCM/WAV, MP3, speex (16 kHz) | pcm, wav, mp3, speex | – | – | – |
| Giá | 0,006 USD/câu (trả theo dùng); 0,0051 khi nạp trước ≥500 USD; tối thiểu 20 USD/tháng | 1,00 USD/giờ âm thanh (S1, Đông Nam Á), tính theo giây | 0,003 USD/lần; gói 100k lần giá 150 USD/năm | Không tìm thấy | Không tìm thấy | – | – |
| Miễn phí | Dùng thử 14 ngày (không ghi hạn mức) | F0: 5 giờ/tháng | 100k lần trong 3 tháng (tài khoản cá nhân; chưa chắc áp dụng cho ISE) | – | – | – | – |
| Ước tính 60k câu/tháng | **~360 USD** | **~50–85 USD** | **~180 USD** (hoặc ~85 USD/tháng nếu mua gói năm) | – | – | – | – |
| Nơi xử lý | Chọn theo vùng; có máy chủ ở Việt Nam và Singapore | Vùng tự chọn (vd. Southeast Asia) | Có vẻ ở Singapore (`ise-api-sg`) | Trung Quốc đại lục | Trung Quốc đại lục (?) | – | – |
| Mua từ Việt Nam | Đăng ký trên web, cấp key qua email; chưa rõ cách thanh toán | Dễ: thẻ quốc tế, tài khoản Azure | Có tài khoản quốc tế; chưa rõ cách thanh toán | Khó: cần tài khoản Trung Quốc và xác minh danh tính (chưa xác minh) | Khó (chưa xác minh) | – | – |

## Ghi chú từng dịch vụ

### SpeechSuper

- **Tiếng Trung có các loại chấm:** chữ đơn (`word.eval.cn`), câu ngắn (`sent.eval.cn`), câu ngắn kèm chẩn đoán lỗi (`sent.eval.promax.cn`), đoạn dài, và nói tự do. Ta cần `sent.eval.promax.cn`. Nguồn: [danh mục tài liệu](https://docs.speechsuper.com/#/), tệp [`sent.eval.promax.cn.md`](https://docs.speechsuper.com/Languages/Mandarin%20Chinese/sent.eval.promax.cn.md).
- **Kết quả cho từng chữ:**
  - `tone`: thanh đúng.
  - `tone_sound_like`: "the tone that was actually recognized… May differ from `tone` if the tone was mispronounced." Ví dụ trong tài liệu: 是 `tone: tone4`, `tone_sound_like: tone3`.
  - `tone_sandhi`: thanh sau khi biến điệu. Cần thiết với 你好 và 不.
  - Điểm `tone` và `pronunciation` cho từng chữ.
  - `sound_like` cho phụ âm đầu và vần.
  - Đủ dữ liệu để hiện câu như "shì: bạn đọc thành shǐ".
- **Tham số hữu ích:**
  - `refPinyin` (vd. `ni3 hao3`) hoặc chỉ định cách đọc chữ đa âm (`会{kuai4}`). Ta đã có pinyin trong dữ liệu bài.
  - `accent_dialect: non_native`.
  - `tone_weight`: tỷ trọng của thanh điệu trong điểm tổng, mặc định 0,2.
  - `slack`: chỉnh độ khắt khe khi chấm.
- **Âm thanh:** nhận wav, mp3, opus, ogg, amr. Nên dùng 16 kHz, mono ([Introduction](https://docs.speechsuper.com/Introduction.md)). Chưa xác minh dịch vụ có nhận thẳng **webm**/opus của Chrome và mp4/aac của Safari hay không. Xem mục "Định dạng âm thanh" bên dưới.
- **Cách gọi:**
  - `POST https://api.speechsuper.com/{coreType}`, multipart gồm `text` (JSON tham số) và `audio`.
  - Chữ ký SHA-1 tạo từ appKey, timestamp và secretKey ([communication_protocol](https://docs.speechsuper.com/communication_protocol.md)).
  - Tài liệu khuyên không để key ở phía trình duyệt. Làm trong Edge Function là đúng cách.
- **Máy chủ:** tự chọn theo vùng. Danh sách có Việt Nam, Singapore, Hồng Kông… ([server](https://docs.speechsuper.com/server.md)).
- **Giá** ([pricing](https://www.speechsuper.com/pricing.html)):
  - Tính theo **lượt gọi**, không theo thời lượng.
  - Mức chấm có kịch bản: chữ 0,004 USD, câu 0,006 USD, đoạn 0,008 USD (trả theo dùng, **tối thiểu 20 USD/tháng**, xuất hóa đơn theo quý).
  - Nạp trước 500–1.999 USD: câu còn 0,0051 USD. Nạp trước 2.000–4.999 USD: 0,0042 USD.
  - Dùng thử 14 ngày, xin gia hạn được qua email ([FAQ](https://docs.speechsuper.com/FAQ.md)).
  - Chưa xác minh: bảng giá không tách riêng tiếng Trung, và không ghi giá riêng cho bản `promax.cn`. Cần hỏi bên bán.
- **Quyền riêng tư:** chính sách ghi audio "promptly and permanently discarded" sau khi phân tích. Chính sách không nói có dùng dữ liệu để huấn luyện hay không, cũng không nói nơi xử lý. Công ty ở Tô Châu, Trung Quốc ([privacy](https://www.speechsuper.com/privacy.html)).
- **Thời gian phản hồi:** chưa xác minh.

### Microsoft Azure Speech: Pronunciation Assessment (zh-CN)

- **Mức chi tiết:** `Granularity=Phoneme` trả điểm độ chính xác cho cả câu, từng từ và từng âm vị. Có điểm Fluency, Completeness và kiểu lỗi theo từ (`Mispronunciation`, `Omission`…).
  - Riêng zh-CN: tên âm vị theo bảng **SAPI**.
  - Nhóm âm tiết (syllable), **spoken phoneme/NBestPhonemes** ("đọc thành âm gì") và **prosody** chỉ có cho **en-US** ([how-to](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment), [tool](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/pronunciation-assessment-tool)).
  - Bảng SAPI zh-CN ghi thanh bằng một số đứng riêng (`ni 3 hao 3`) ([phonetic sets](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/speech-ssml-phonetic-sets)).
  - **Chưa xác minh:** kết quả chấm có trả về con số thanh như một "âm vị" có điểm riêng hay không. Nếu có, ta sẽ biết "thanh của chữ này thấp điểm", nhưng vẫn không biết đọc thành thanh mấy.
- **Đánh giá:** theo tài liệu, Azure chỉ báo được "chữ này đọc chưa chuẩn". Không có gì cho thấy nó tách được lỗi thanh khỏi lỗi âm. Microsoft cũng nói điểm chỉ là "similarity distance to the native speakers" ([characteristics and limitations](https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/speech-service/pronunciation-assessment/characteristics-and-limitations-pronunciation-assessment)). Chưa ai kiểm chứng việc Azure có hạ điểm đúng khi chỉ sai thanh, nhất là với câu sai thanh mà vẫn có nghĩa (和茶 thay cho 喝茶).
- **REST cho audio ngắn** ([rest-speech-to-text-short](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-speech-to-text-short)):
  - `POST https://<resource>.cognitiveservices.azure.com/stt/speech/recognition/conversation/cognitiveservices/v1?language=zh-CN&format=detailed`.
  - Header `Pronunciation-Assessment`: JSON mã hóa base64 (`ReferenceText`, `GradingSystem`, `Granularity`, `Dimension`, `EnableMiscue`).
  - Âm thanh: chỉ nhận `audio/wav; codecs=audio/pcm; samplerate=16000` hoặc `audio/ogg; codecs=opus`. Tối đa **30 giây** khi chấm phát âm.
  - Key nằm trong header `Ocp-Apim-Subscription-Key`.
  - Gọi bằng `fetch` từ Deno được, không cần SDK.
- **Giá:**
  - Lấy từ [Azure Retail Prices API](https://prices.azure.com/api/retail/prices) ngày 12/12/2026, vùng `southeastasia`. Trang giá chính thức không hiện số khi tải tự động.
  - "S1 Speech To Text": **1,00 USD/giờ**, tính theo giây.
  - "S1 Speech to Text Enhanced Feature Audio": 0,30 USD/giờ. Đây là phí cộng thêm cho prosody, mà prosody không dùng được cho zh-CN.
  - Chấm phát âm tính giá như chuyển giọng nói thành văn bản ([tool#pricing](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/pronunciation-assessment-tool#pricing)).
  - Bậc miễn phí F0: 5 giờ âm thanh mỗi tháng.
- **Vùng:** chọn Southeast Asia (Singapore). Chưa xác minh trong bảng vùng rằng tính năng chấm phát âm có ở Southeast Asia.
- **Mua từ Việt Nam:** tài khoản Azure, trả bằng thẻ quốc tế. Ít trở ngại nhất.

### iFlytek bản quốc tế (global.xfyun.cn), Pronunciation Assessment / ISE

- **API:** dạng WebSocket `ise-api-sg.xf-yun.com/v2/ise` (tên miền có "sg"; trang không nói rõ là Singapore). Ký HMAC-SHA256 bằng APIKey và APISecret. Các loại bài tiếng Trung: `read_syllable`, `read_word`, `read_sentence`, `read_chapter` (`ent=cn_vip`) ([API](https://global.xfyun.cn/doc/voiceservice/ise/API.html)).
- **Kết quả liên quan đến thanh:**
  - `tone_score` ở mức câu và từ.
  - `symbol`: pinyin có số thanh.
  - `mono_tone`: thanh theo âm vị.
  - `perr_msg` ở mức âm vị: mã 1/2/3 tương ứng sai âm, sai thanh, sai cả hai (diễn giải từ bảng trong tài liệu).
  - **Chưa xác minh:** có trả "thanh thực tế đã đọc" hay không. Nếu không có, ta chỉ hiện được "sai thanh, phải là thanh 3".
- **Âm thanh:** PCM/WAV, MP3, speex-wb. 16 kHz, 16 bit, mono. Tối đa 5 phút. **Không nhận opus.** Gửi từng khung khoảng 1.280 byte mỗi 40 ms.
- **Giá** ([pricing](https://global.xfyun.cn/doc/platform/pricing.html)):
  - Trả theo dùng: 0,003 USD/lần.
  - Gói một năm: 100k lần giá 150 USD, 200k lần giá 280 USD, từ 1 triệu lần giá 1.300 USD.
  - Miễn phí 100k lần trong 3 tháng (tài khoản cá nhân) và 5 yêu cầu đồng thời khi dùng thử.
  - **Chưa xác minh:** hạn mức miễn phí có áp dụng cho ISE không, và cách thanh toán.
- **Nhận xét:** iFlytek có lẽ mạnh nhất về chấm tiếng phổ thông (họ làm bài thi phổ thông cho Trung Quốc). Nhưng bản quốc tế có tài liệu kém, và phải chuyển âm thanh sang PCM.

### Tencent Cloud SOE (智聆口语评测, bản mới SOE-N)

- **Chế độ chấm:** 8 chế độ tiếng Trung.
  - Chế độ câu: ≤30 chữ, âm thanh ≤60 s, có "声调检测".
  - Chế độ pinyin: có "声调评测", nhưng phát hiện thanh chỉ cho ≤4 âm tiết.
  - Nguồn: [chế độ chấm](https://cloud.tencent.com/document/product/1774/107338).
- **Âm thanh:** pcm, wav, mp3, speex. Tối đa 300 s ([audio](https://cloud.tencent.com/document/product/1774/107339)).
- **Giá:** không tìm thấy trang giá. **Chưa xác minh.**
- **Mua từ Việt Nam:** trang sản phẩm trên tencentcloud.com (bản quốc tế) trả về 404, nên chỉ còn bản Trung Quốc đại lục. Bản này thường cần xác minh danh tính (实名认证). **Chưa xác minh** người/công ty Việt Nam có xác minh được không. Âm thanh sẽ được xử lý ở Trung Quốc.
- **Kết luận:** chỉ xem lại nếu ba lựa chọn trên đều không đạt.

### Lựa chọn khác

- **Alibaba Cloud:** hệ thống chấm phát âm trong "Smart Science and Education Content Platform" có chấm thanh cho pinyin và từ ([tài liệu](https://help.aliyun.com/en/document_detail/2996297.html)). Không thấy giá. Có vẻ chỉ ở bản Trung Quốc đại lục. **Chưa xác minh.**
- **Speechace:** không hỗ trợ tiếng Trung. Chỉ có en, fr, es, de ([supported languages](https://api-docs.speechace.com/getting-started/supported-languages)).
- **Google Cloud Speech-to-Text:** chỉ nhận dạng giọng nói, không có API chấm phát âm. Gặp lại vấn đề như nhận dạng của trình duyệt: tự sửa lỗi thanh. Chưa đọc lại tài liệu Google mới nhất để khẳng định.
- **Tự dựng mô hình** (wav2vec2 hoặc mô hình nhận dạng thanh mã nguồn mở): không đề xuất. Rất tốn công huấn luyện và vận hành, trong khi đội chỉ có một người.

## Định dạng âm thanh: một quyết định chung cho mọi dịch vụ

Hiện Chrome ghi webm/opus, Safari iOS ghi mp4/aac. Không dịch vụ nào ghi rõ là nhận webm hay mp4/aac. Supabase Edge Function (Deno) không có ffmpeg để chuyển định dạng.

**Cách gọn nhất: thu thẳng WAV PCM 16 kHz mono ngay trong trình duyệt bằng Web Audio**, không dùng MediaRecorder cho bản gửi đi chấm. Cụ thể: `AudioContext` + `AudioWorklet` lấy mẫu PCM, ghép header WAV 44 byte. Đây là API sẵn có của trình duyệt, không cần thêm thư viện.

- Cả bốn dịch vụ đều nhận WAV/PCM.
- Một câu 5 giây khoảng 160 KB. Đủ nhỏ để tải lên qua mạng di động.
- Cần thử trên Safari iOS: trình duyệt có tôn trọng `sampleRate: 16000` không. Nếu không thì phải tự giảm tần số lấy mẫu.

## Ước tính chi phí

**Giả định:**
- 100 người học × 20 câu/ngày × 30 ngày = **60.000 lượt chấm/tháng**. Đây là mức trần: thực tế thường chỉ khoảng nửa số ngày có học.
- Mỗi bản ghi dài 3–5 giây (câu HSK 1–3 kèm khoảng lặng đầu/cuối).
- Mỗi câu tối đa 1 lượt chấm. Số lần ghi lại được đếm như các lượt chấm khác, và có giới hạn, xem phần chạy thử.

| Dịch vụ | Cách tính | Mỗi tháng (60k lượt) | Nếu chỉ 50% ngày có học |
|---|---|---|---|
| Azure | 60k × 3–5 s = 50–83 giờ × 1 USD (trừ 5 giờ miễn phí nếu dùng F0, nhưng F0 giới hạn tốc độ) | **~50–83 USD** | ~25–42 USD |
| iFlytek | 60k × 0,003 USD; hoặc gói 1 triệu lần/năm 1.300 USD ≈ 108 USD/tháng (dư lượt) | **~180 USD** (trả theo dùng) | ~90 USD |
| SpeechSuper | 60k × 0,006 USD (câu); nạp trước: 0,0051 USD | **~360 USD** (306 USD nếu nạp trước) | ~180 USD |

Tính theo một người học: SpeechSuper khoảng 3,6 USD/tháng ở mức trần, Azure khoảng 0,5–0,8 USD/tháng.

**Cách giảm chi phí:**
- Chỉ chấm khi người học bấm "Chấm thử". Nghe lại giọng mình thì miễn phí, như hiện nay.
- Mỗi câu chấm tối đa 3 lần mỗi ngày.
- Cắt bớt khoảng lặng ở đầu và cuối trước khi gửi. Cách này chỉ giảm tiền với Azure, vì Azure tính theo giây.

## Rủi ro và điều chưa biết

1. **Độ đúng khi chấm thanh cho người Việt chưa ai đo.** Đây là rủi ro lớn nhất. Người Việt hay nhầm thanh 3 với thanh 2 và nhầm thanh 1 với thanh 4. Nếu dịch vụ báo sai, người học sẽ mất lòng tin nhanh hơn so với khi không chấm.
2. **Biến điệu:** 你好 (thanh 3 đứng trước thanh 3 đọc thành thanh 2), 不, 一. SpeechSuper có `tone_sandhi`. Azure và iFlytek chưa rõ cách xử lý. Nếu xử lý sai, người học đọc đúng vẫn bị báo lỗi.
3. **Thanh nhẹ (thanh 5)** và từ có hai cách đọc: cần truyền đúng pinyin của bài (`refPinyin` hoặc `会{kuai4}`), tránh để máy tự đoán.
4. **Thời gian phản hồi:** chưa đo với dịch vụ nào. Mục tiêu dưới 2–3 giây kể từ lúc bấm Dừng.
5. **Pháp lý và dữ liệu:**
   - Giọng nói là dữ liệu cá nhân. Luật Bảo vệ dữ liệu cá nhân của Việt Nam (hiệu lực từ 2026) có quy định về chuyển dữ liệu ra nước ngoài. **Chưa xác minh chi tiết**, nên hỏi tư vấn nếu triển khai rộng.
   - SpeechSuper và iFlytek là công ty Trung Quốc, dù xử lý ở máy chủ Singapore hoặc Việt Nam.
   - Nên ghi rõ trên màn hình rằng bản ghi được gửi đi chấm, và không lưu bản ghi phía ta.
6. **Giá của SpeechSuper cho `promax.cn`** và cách thanh toán của SpeechSuper và iFlytek: chưa xác minh, cần hỏi bên bán.
7. **Ràng buộc nhà cung cấp:** ta chỉ lưu kết quả đã quy đổi về dạng chung (điểm câu, thanh đúng/sai và "nghe ra" cho từng chữ), không lưu JSON gốc của dịch vụ. Muốn đổi dịch vụ thì chỉ sửa trong Edge Function.

## Chạy thử trả phí nhỏ

**Mục tiêu:** trong 2–4 tuần, chi dưới 50 USD, trả lời được: "Dịch vụ X có bắt được lỗi thanh của người Việt đủ đúng để hiện cho người học không?"

**Bước 1 (vài ngày, chưa đụng tới người học): thử nghiệm trên bàn.**
- Ghi bộ mẫu khoảng 60 bản: 20 câu HSK 1–2, mỗi câu 3 bản.
  - Bản 1: giáo viên đọc đúng.
  - Bản 2: giáo viên cố ý đọc sai thanh 1 chữ. Lấy lại các ca của ngày 11/12, như 和茶/喝茶 và 买/卖.
  - Bản 3: một học viên thật đọc, rồi giáo viên ghi lại những lỗi thật.
- Gửi cùng một bộ cho SpeechSuper (dùng thử 14 ngày) và Azure (F0 miễn phí). Thêm iFlytek nếu kịp (miễn phí khi dùng thử).
- Đo:
  - **Tỷ lệ bắt lỗi thanh:** số bản sai thanh bị báo đúng chữ sai. Đạt khi ≥ 80%.
  - **Tỷ lệ báo nhầm:** số bản đọc đúng bị báo sai thanh. Đạt khi ≤ 10%.
  - **Đúng thanh đã đọc:** chỉ với SpeechSuper, kiểm tra `tone_sound_like` có nêu đúng thanh đã đọc không.
  - **Thời gian phản hồi** từ Việt Nam: trung vị và p90.
- Công cụ: một script Deno trong thư mục tạm gọi API. Chưa cần giao diện.

**Bước 2 (2 tuần, một lớp thật khoảng 10–15 học viên), chỉ làm nếu bước 1 đạt:**
- **Edge Function `assess-speech`:**
  - Kiểm tra JWT của người học.
  - Nhận file WAV (giới hạn ≤ 15 s và ≤ 600 KB) cùng `sentenceId`. Lấy chữ Hán và pinyin từ CSDL, không tin dữ liệu trình duyệt gửi lên.
  - Gọi dịch vụ bằng key lưu trong Supabase secrets.
  - Trả về dạng chung: `{ score, chars: [{ hanzi, pinyin, toneOk, heardTone, initialOk, finalOk }] }`.
  - Giới hạn lượt chấm cho mỗi người mỗi ngày, ghi lại lượt dùng để theo dõi tiền.
  - Không lưu âm thanh.
- **Trình duyệt:**
  - Thêm cách thu WAV 16 kHz bằng Web Audio vào bước `speak` sẵn có.
  - Thêm nút "Chấm thử". Chỉ hiện cho tài khoản thuộc nhóm thử, bật bằng cờ.
  - Tô màu từng chữ, kèm dòng "nghe ra thanh 3" dưới chữ sai.
- **Đo:**
  - Số lượt chấm trên mỗi người mỗi ngày và chi phí thật.
  - Tỷ lệ người học bấm ghi lại sau khi bị báo lỗi.
  - Ý kiến giáo viên: khi xem lại 30 lượt ngẫu nhiên, máy chấm có giống giáo viên không.
  - Một câu hỏi cho học viên: "Phần chấm có giúp bạn sửa thanh không?"
- **Quyết định sau chạy thử:**
  - Bật cho mọi người với dịch vụ thắng.
  - Hoặc giữ nguyên bài không chấm điểm, nếu dịch vụ báo nhầm nhiều hoặc chi phí trên mỗi người học vượt mức trung tâm chấp nhận được.

## Nguồn

- Pronunciada: [GitHub](https://github.com/moglearn/Pronunciada) · [trang chủ](https://pronunciada.dev/) · [mô hình](https://huggingface.co/kimitonatsu/pronunciada)
- Azure: [how-to pronunciation assessment](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment) · [REST short audio](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-speech-to-text-short) · [assessment tool + pricing](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/pronunciation-assessment-tool) · [SAPI phonetic sets](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/speech-ssml-phonetic-sets) · [Retail Prices API](https://prices.azure.com/api/retail/prices) · [Q&A về giá, chỉ để tham khảo](https://learn.microsoft.com/en-us/answers/questions/5608069/pricing-and-usage-of-pronunciation-assessment-feat)
- SpeechSuper: [docs](https://docs.speechsuper.com/) · [pricing](https://www.speechsuper.com/pricing.html) · [privacy](https://www.speechsuper.com/privacy.html) · [samples](https://github.com/speechsuper/SpeechSuper-API-Samples)
- iFlytek: [ISE API](https://global.xfyun.cn/doc/voiceservice/ise/API.html) · [pricing](https://global.xfyun.cn/doc/platform/pricing.html)
- Tencent: [SOE-N chế độ chấm](https://cloud.tencent.com/document/product/1774/107338) · [định dạng âm thanh](https://cloud.tencent.com/document/product/1774/107339)
- Alibaba: [speech evaluation](https://help.aliyun.com/en/document_detail/2996297.html) · Speechace: [supported languages](https://api-docs.speechace.com/getting-started/supported-languages)
