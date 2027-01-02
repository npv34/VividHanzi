/**
 * The grammar notes of grammar.ts in Vietnamese, by note id. Our own translation; a note published from the admin
 * replaces both. `examples` are the translations of the note's examples, in the same order.
 */
export interface GrammarTranslation {
  title: string
  pattern: string
  explanation: string
  examples: readonly string[]
}

export const grammarVi: Readonly<Record<string, GrammarTranslation>> = {
  'de-possession': {
    title: 'Sở hữu với 的',
    pattern: 'Danh từ / Đại từ + 的 + Danh từ',
    explanation: 'Đặt 的 giữa người sở hữu và vật được sở hữu, giống "của" nhưng thứ tự ngược với tiếng Việt: 我的电脑 là "máy tính của tôi". Khi đã rõ nghĩa, có thể bỏ danh từ phía sau: 谁的 là "của ai". Với người thân như gia đình, thường bỏ luôn 的: 我妈妈.',
    examples: ['Đây là máy tính của tôi.', 'Đây là mẹ của tôi.', 'Cái ô này của ai?'],
  },
  'de-modifier': {
    title: 'Miêu tả danh từ với 的',
    pattern: 'Tính từ / Cụm từ + 的 + Danh từ',
    explanation: 'Trong tiếng Trung, mọi thành phần miêu tả đều đứng trước danh từ và nối bằng 的: một tính từ, một cụm từ hay cả một mệnh đề. Tính từ một âm tiết thường không cần 的 (好人), phần miêu tả dài hơn thì cần. Cũng có thể bỏ danh từ: 新的 là "cái mới".',
    examples: ['Đây là những quyển sách rất cũ.', 'Đây là một quyển sách về các vì sao.', 'Cái này là cái mới.'],
  },
  'le-completion': {
    title: 'Hành động đã hoàn thành với 了',
    pattern: 'Động từ + 了 + (Số lượng) + Tân ngữ',
    explanation: '了 đứng ngay sau động từ cho biết hành động đã xong, gần với "đã... rồi". Nó chỉ sự hoàn thành chứ không phải thì quá khứ, nên không phải việc nào đã qua cũng dùng 了. Khi tân ngữ có số lượng hoặc khoảng thời gian, 了 đứng ngay sau động từ. Muốn nói việc chưa xảy ra, đặt 没 trước động từ và bỏ 了.',
    examples: ['Tôi đã mua hai cái quần.', 'Cậu ấy đã học hai tiếng.', 'Cô ấy đã ngủ mấy tiếng.'],
  },
  'le-change': {
    title: 'Thay đổi trạng thái với 了',
    pattern: 'Câu + 了',
    explanation: 'Ở cuối câu, 了 cho biết tình hình đã khác trước: điều này bây giờ đúng mà trước đó thì chưa. 下雨了 là "mưa rồi", không chỉ là "trời mưa". Cũng dùng được với tính từ, tuổi và thời gian.',
    examples: ['Mưa rồi.', 'Trời lạnh rồi.', 'Tôi hai mươi lăm tuổi rồi.'],
  },
  'ma-questions': {
    title: 'Câu hỏi có/không với 吗',
    pattern: 'Câu kể + 吗？',
    explanation: 'Thêm 吗 vào cuối câu kể là thành câu hỏi có/không, trật tự từ giữ nguyên. Tiếng Trung không có một từ riêng cho "có" hay "không": khi trả lời, lặp lại động từ, thêm 不 hoặc 没 nếu phủ định (是 / 不是, 有 / 没有).',
    examples: ['Bạn có phải là học sinh không?', 'Ông/bà có điện thoại di động không?', 'Bạn có muốn đi cùng không?'],
  },
  'ne-questions': {
    title: 'Hỏi "còn... thì sao?" với 呢',
    pattern: 'Danh từ / Đại từ + 呢？',
    explanation: 'Sau một danh từ hoặc đại từ, 呢 hỏi lại đúng câu vừa hỏi: 你呢？ là "còn bạn?". Nếu tự nhiên hỏi về một người hay một vật, nó có nghĩa là "... đâu rồi?".',
    examples: ['Còn bạn thì sao?', 'Thế còn tôi?', 'Mẹ bạn đâu?'],
  },
  'ba-suggestions': {
    title: 'Đề nghị với 吧',
    pattern: 'Cụm động từ + 吧',
    explanation: '吧 ở cuối câu biến mệnh lệnh thành lời đề nghị nhẹ nhàng, giống "... đi" hay "... nhé". Với 我们 là rủ cùng làm; với 我 là ngỏ ý làm giúp.',
    examples: ['Đi thôi.', 'Chúng ta bắt đầu nhé.', 'Để tôi đưa bạn về nhà nhé.'],
  },
  'ba-softening': {
    title: 'Nói giảm nhẹ với 吧',
    pattern: 'Câu kể + 吧',
    explanation: '吧 cũng làm câu kể bớt chắc chắn hoặc bớt thẳng thừng. Khi dùng để hỏi, người nói đã đoán câu trả lời là "có" và chờ người kia đồng ý, giống "... đúng không?" hay "... nhỉ?". Trong câu trả lời, nó nghe thoải mái: 好吧 là "thôi được".',
    examples: ['Bạn thích buổi biểu diễn tối qua chứ?', 'Thôi được.', 'Có lẽ để lần sau đi.'],
  },
  'guo-experience': {
    title: 'Trải nghiệm đã có với 过',
    pattern: 'Động từ + 过 + Tân ngữ',
    explanation: '过 sau động từ cho biết ai đó đã từng làm việc gì ít nhất một lần, giống "đã từng". Nó nói về trải nghiệm, không nói việc xảy ra lúc nào. Muốn nói chưa từng làm, đặt 没 trước động từ và vẫn giữ 过.',
    examples: ['Anh ấy đã từng đi nhiều nơi.', 'Bạn đã từng đi những nước nào?', 'Tôi chưa từng đi Mỹ.'],
  },
  'zhe-continuous': {
    title: 'Trạng thái đang kéo dài với 着',
    pattern: 'Động từ + 着',
    explanation: '着 sau động từ cho biết hành động, hoặc trạng thái do nó để lại, vẫn đang tiếp diễn: 穿着 là "đang mặc", 亮着 là "đang sáng". Nó tả tình trạng tại một thời điểm chứ không kể một sự việc. Trong các từ như 着急 và 睡着, chữ này đọc là zháo và không phải trợ từ này.',
    examples: ['Con mèo đang nhìn con cá.', 'Cô ấy mặc váy đỏ.', 'Đèn đang sáng.'],
  },
  'de-degree': {
    title: 'Làm việc gì như thế nào: động từ + 得',
    pattern: 'Động từ + 得 + Nhận xét',
    explanation: '得 sau động từ dẫn ra lời nhận xét về cách làm: tốt, nhanh, trôi chảy... Nếu động từ có tân ngữ, lặp lại động từ (说法语说得...) hoặc đưa tân ngữ lên trước. Khi phủ định, đặt 不 sau 得, không đặt trước động từ.',
    examples: ['Anh ấy đàn rất hay.', 'Anh ấy nói tiếng Pháp rất trôi chảy.', 'Cô ấy nói tiếng Pháp không trôi chảy.'],
  },
  'de-adverb': {
    title: 'Cách thức của hành động với 地',
    pattern: 'Tính từ + 地 + Động từ',
    explanation: '地 biến phần miêu tả thành trạng ngữ đứng trước động từ, giống "một cách...". 的, 得 và 地 ở đây đều đọc là de: 的 đứng trước danh từ, 得 đứng sau động từ, 地 đứng trước động từ.',
    examples: ['Anh ấy đi chậm rãi.', 'Cô ấy làm một cách cẩn thận.', 'Xin hãy giải thích chi tiết.'],
  },
  'a-interjection': {
    title: 'Thêm cảm xúc với 啊',
    pattern: 'Câu + 啊',
    explanation: '啊 ở cuối câu thêm cảm xúc mà không đổi nghĩa: phấn khích trong câu cảm thán (多...啊！ là "... quá!"), thúc giục trong câu mệnh lệnh, nhấn mạnh hoặc ngạc nhiên trong câu hỏi.',
    examples: ['Đáng yêu quá!', 'Nói đi!', 'Anh ta là người đàn ông như thế nào vậy?'],
  },
  'bei-passive': {
    title: 'Câu bị động với 被',
    pattern: 'Đối tượng chịu tác động + 被 + (Người làm) + Động từ + Kết quả',
    explanation: '被 đưa đối tượng chịu tác động lên đầu câu, giống "bị" hoặc "được". Người làm đứng ngay sau 被 và có thể bỏ. Động từ hiếm khi đứng một mình: sau nó thường có 了 hoặc kết quả (踢开, 吃了一半). 被 hay dùng nhất cho việc không mong muốn hoặc có kết quả xấu.',
    examples: ['Cửa bị đá tung ra.', 'Cái bánh mì bị ăn mất một nửa.', 'Ông ấy được bầu làm thị trưởng.'],
  },
  'ba-disposal': {
    title: 'Tác động lên một vật: câu chữ 把',
    pattern: 'Chủ ngữ + 把 + Tân ngữ + Động từ + Kết quả',
    explanation: '把 đưa tân ngữ lên trước động từ để nhấn vào điều xảy ra với nó: nó ở đâu, về tay ai, thành ra thế nào. Tân ngữ là vật cụ thể mà cả hai người đều biết, và sau động từ phải có thành phần khác (给我, 刻在树上, 放下来), không dùng động từ trơ trọi. Đây là dạng chủ động tương ứng với 被.',
    examples: ['Đưa quyển sách cho tôi.', 'Cậu bé khắc tên mình lên cây.', 'Tôi đặt quyển sách xuống rồi bật đèn.'],
  },
  'bi-comparison': {
    title: 'So sánh với 比',
    pattern: 'A + 比 + B + Tính từ',
    explanation: '比 so sánh hai đối tượng: "A ... hơn B". Trước tính từ không dùng 很 (nói 我比他高, không nói 我比他很高), nhưng có thể thêm 更 để nhấn mạnh (比他更高). Khi B lặp lại danh từ của A thì rút gọn được: 我的 thay cho 我的手表.',
    examples: ['Tôi cao hơn anh ấy.', 'Đồng hồ của bạn đắt hơn của tôi.', 'Trái đất nhỏ hơn mặt trời.'],
  },
  'zai-progressive': {
    title: 'Hành động đang diễn ra với 在',
    pattern: 'Chủ ngữ + (正)在 + Động từ',
    explanation: '在 trước động từ cho biết hành động đang diễn ra, giống "đang". 正在 cùng nghĩa nhưng nhấn hơn vào "đúng lúc này". Nếu sau 在 là một nơi chốn thì nó cho biết hành động xảy ra ở đâu.',
    examples: ['Anh ấy đang xem tivi.', 'Cô ấy đang ngủ.', 'Tôi đang rửa bát.'],
  },
  'zai-location': {
    title: 'Việc xảy ra ở đâu: 在 + nơi chốn',
    pattern: 'Chủ ngữ + 在 + Nơi chốn + Động từ',
    explanation: 'Trong tiếng Trung, nơi xảy ra hành động đứng trước động từ và đi sau 在, khác với tiếng Việt: "tôi ở ngân hàng làm việc". Những nơi như 椅子上 hay 家里 thêm từ chỉ vị trí (上, 里) sau danh từ.',
    examples: ['Tôi làm việc ở ngân hàng.', 'Anh ấy làm việc ở Bắc Kinh.', 'Con mèo ngủ trên ghế.'],
  },
  'yue-more-and-more': {
    title: '"Càng ngày càng" với 越来越',
    pattern: '越来越 + Tính từ',
    explanation: '越来越 trước tính từ cho biết mức độ tăng dần: "càng ngày càng...". Cuối câu thường có 了. Với hai vế khác nhau, 越 A 越 B là "càng A càng B".',
    examples: ['Anh ấy càng ngày càng nổi tiếng.', 'Anh ấy càng nói càng phấn khích.', 'Càng nhanh càng tốt.'],
  },
  'suiran-danshi': {
    title: '"Tuy... nhưng" với 虽然...但是',
    pattern: '虽然 + Sự thật + 但是 + Điều trái ngược',
    explanation: 'Giống cặp "tuy... nhưng..." trong tiếng Việt: 虽然 ở vế đầu, 但是 (hoặc 可是) ở vế sau. Có thể bỏ một trong hai từ. 虽然 đứng trước hoặc sau chủ ngữ đều được.',
    examples: ['Quyển sách này tuy dày nhưng không đắt.', 'Anh ấy tuy trẻ nhưng là một bác sĩ giỏi.', 'Tuy còn rất sớm nhưng trời đã nóng rồi.'],
  },
  'yinwei-suoyi': {
    title: 'Nguyên nhân và kết quả với 因为...所以',
    pattern: '因为 + Nguyên nhân + 所以 + Kết quả',
    explanation: 'Giống "vì... nên...": 因为 dẫn ra lý do, 所以 dẫn ra kết quả. Lý do thường đứng trước; dùng cả hai từ hoặc chỉ một từ đều được. Khi lý do đứng sau thì chỉ dùng 因为.',
    examples: ['Vì tắc đường nên tôi đến cuộc họp muộn.', 'Tôi rất mệt nên đã ngủ sớm.', 'Bạn không thể uống nước biển vì nó quá mặn.'],
  },
  'ruguo-jiu': {
    title: '"Nếu... thì" với 如果...就',
    pattern: '如果 + Điều kiện + 就 + Kết quả',
    explanation: '如果 mở đầu điều kiện, còn 就 đứng trước động từ của vế kết quả, sau chủ ngữ của vế đó (你就必须...). Có thể bỏ 就, nhất là khi vế sau là lời đề nghị hoặc mệnh lệnh.',
    examples: ['Nếu thị thực hết hạn, bạn phải rời Trung Quốc.', 'Nếu đói thì ăn đi.', 'Nếu thử thì ai cũng làm được.'],
  },
  yibian: {
    title: 'Làm hai việc cùng lúc với 一边',
    pattern: 'Chủ ngữ + 一边 + Động từ 1 + 一边 + Động từ 2',
    explanation: 'Đặt 一边 trước mỗi hành động mà cùng một người làm cùng lúc: "vừa... vừa...". Hai động từ chung một chủ ngữ, chỉ nói một lần ở đầu câu.',
    examples: ['Anh ấy vừa hát vừa làm việc.', 'Họ vừa hát vừa đi bộ.'],
  },
  'chule-yiwai': {
    title: '"Trừ" và "ngoài" với 除了',
    pattern: '除了 + A + (以外), + 都 / 也 / 还...',
    explanation: '除了 A (以外) tách A riêng ra, còn phó từ ở vế sau quyết định nghĩa. Với 都 là loại A ra: "trừ A, tất cả đều...". Với 也 hoặc 还 là thêm vào A: "ngoài A, còn...". 以外 ở cuối vế đầu có thể bỏ.',
    examples: ['Trừ chủ nhật, ngày nào anh ấy cũng làm việc.', 'Ngoài ngôn ngữ, tôi cũng quan tâm đến công nghệ.', 'Ngoài nghẹt mũi, tôi còn đang sốt cao.'],
  },
  'budan-erqie': {
    title: '"Không những... mà còn" với 不但...而且',
    pattern: '不但 + A + 而且 + B',
    explanation: '不但 nêu ý thứ nhất, 而且 thêm ý thứ hai, thường mạnh hơn: "không những A mà còn B". 而且 cũng dùng một mình để bổ sung thông tin, giống "hơn nữa".',
    examples: ['Cô ấy không những xinh đẹp mà còn thông minh.', 'Tôi đã kết hôn, hơn nữa còn có hai con.'],
  },
  yiyang: {
    title: '"Giống như" với 跟...一样',
    pattern: 'A + 跟 / 和 + B + 一样 + (Tính từ)',
    explanation: 'A 跟 B 一样 cho biết hai đối tượng giống nhau; thêm tính từ để nói giống về mặt nào: "cao bằng". 和 dùng y như 跟. Muốn nói khác nhau thì dùng 不一样.',
    examples: ['Bạn bằng tuổi tôi.', 'Anh ấy cao bằng tôi.'],
  },
  'haishi-huozhe': {
    title: '"Hay" trong câu hỏi: 还是 và 或者',
    pattern: 'A + 还是 + B？',
    explanation: 'Tiếng Trung có hai từ cho "hay / hoặc". 还是 dùng trong câu hỏi yêu cầu chọn một, và không cần 吗. 或者 dùng trong câu kể, khi cái nào cũng được.',
    examples: ['Bạn ăn mì hay ăn cơm?', 'Đây là báo hay tạp chí?'],
  },
  huozhe: {
    title: '"Hoặc" trong câu kể với 或者',
    pattern: 'A + 或者 + B',
    explanation: '或者 nối hai lựa chọn khi cái nào cũng được hoặc chưa chắc là cái nào: "đi bộ hoặc đạp xe". Nó cũng dùng để mời chọn trong câu hỏi có 吗 ("sữa hoặc đường không?"). Muốn hỏi chọn A hay B thì dùng 还是.',
    examples: ['Anh ấy sẽ đi bộ hoặc đạp xe đến.', 'Bạn hoặc tôi sẽ được chọn.', 'Có muốn thêm chút sữa hoặc đường không?'],
  },
  'tai-le': {
    title: '"Quá" với 太...了',
    pattern: '太 + Tính từ + 了',
    explanation: '太 trước tính từ, cuối câu có 了, nghĩa là "... quá": 太贵了 là "đắt quá". Mẫu này cũng dùng để khen: 太好了！ là "tốt quá!".',
    examples: ['Đắt quá!', 'Tôi lùn quá.', 'Quần áo của bạn đẹp quá.'],
  },
  'hui-skill': {
    title: 'Kỹ năng đã học với 会',
    pattern: 'Chủ ngữ + 会 + Động từ',
    explanation: '会 trước động từ cho biết ai đó đã học và biết làm việc gì: bơi, nói một ngoại ngữ, hát. Khi nói lúc này có làm được không hoặc có được phép không thì dùng 能 và 可以. 会 cũng có nghĩa là "sẽ" khi nói về tương lai.',
    examples: ['Anh ấy biết bơi.', 'Bạn có biết nói tiếng phổ thông không?', 'Ông/bà có biết hát không?'],
  },
  'lian-dou': {
    title: '"Ngay cả" với 连...都',
    pattern: '连 + Trường hợp đặc biệt + 都 / 也 + Động từ',
    explanation: '连 nhấn vào một trường hợp đáng ngạc nhiên, và trước động từ phải có 都 hoặc 也: "ngay cả trẻ con cũng làm được". Mẫu này hay đi với phủ định: 连...都没 là "ngay cả... cũng không".',
    examples: ['Ngay cả trẻ con cũng biết làm.', 'Ngay cả nói đùa cũng có giới hạn.'],
  },
}
