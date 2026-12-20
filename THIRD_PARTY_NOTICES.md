# Third-party notices

## Pronunciada

Tone scoring in the "Say this sentence" step uses Pronunciada 1.3.1 (Apache License 2.0,
Copyright © Moglearn), and `src/features/speech/pronunciation/target.ts` and `zhTwTones.ts` are
ported from its Python sources `pronunciada/reading/zh.py`, `pronunciada/text/_cjk_common.py`,
`pronunciada/core.py` (`target_from_reference`) and `pronunciada/data/cjk/zh_tw_tones.txt`.
Korean scoring uses its Korean bundle, and `src/features/speech/pronunciation/koreanTarget.ts` is
ported from `pronunciada/text/ko.py` and `pronunciada/hangul.py`.
The Apache License 2.0 text is at https://www.apache.org/licenses/LICENSE-2.0.

The acoustic model it downloads, ZIPA (anyspeech/zipa-small-crctc-500k), is CC BY 4.0:
Zhu et al., "ZIPA: A family of efficient models for multilingual phone recognition".
