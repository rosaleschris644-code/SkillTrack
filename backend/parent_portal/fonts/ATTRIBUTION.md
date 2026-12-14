# Parent report PDF fonts

The PDF renderer bundles Noto Sans JP 2.004-H2, published by Google Fonts and
derived from the Adobe and Google Noto CJK project. The
[pinned Google Fonts source](https://github.com/google/fonts/tree/97b86ff6f36da243cc5de16185f9e82eebec2970/ofl/notosansjp)
contains the variable TrueType font and original license. The SHA-256 of the
upstream file is `c2f3b4d463500a2ddcd3849cded1fceeb9fd6d1c32e6cbecd568453ba50fc68f`.

Both files are static instances of that font, generated with FontTools 4.61.1.
They are distributed under the [SIL Open Font License 1.1](OFL-NotoSansJP.txt),
which permits redistribution, modification and document embedding under its
terms. The derivative files do not use the reserved font name “Source”.

| File | Style and coverage | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| `NotoSansJP-Regular.ttf` | Weight 400, full upstream Noto Sans JP character map | 5,766,884 | `57458d02bb14502d7ae98abe1e2f79b52783ceda9e4628df145faae23a3d31d2` |
| `NotoSansJP-Bold.ttf` | Weight 700, subset for fixed report headings and labels | 60,720 | `8553ee23d2d0a457ebe7821fc2b5b25947eced15ff9678a0968e798d9cc86906` |

The Bold asset retains U+0020–024F, U+0300–036F, U+1E00–1EFF and U+2000–206F
where mapped in the source. ReportLab embeds per-document TrueType subsets.
User-authored text uses Regular, tested with English, Filipino accented Latin
and mixed Japanese names, assessment titles, skills and recommendations.
Coverage is limited to this font and the existing renderer. Emoji, complex-script
shaping, bidirectional layout and additional writing systems were outside
verification.
