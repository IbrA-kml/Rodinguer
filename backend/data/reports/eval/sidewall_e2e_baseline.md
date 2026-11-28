# Sidewall end-to-end baseline (2026-11-28)

Test split: 19 physical tires never seen in training (leak-free split, one image per tire).

## Model A — region detector (yolo11s, 60 epochs, MPS)

| class | precision | recall | mAP50 | mAP50-95 |
|---|---|---|---|---|
| all | 0.974 | 0.978 | 0.991 | 0.914 |
| Brand | 0.966 | 1.000 | 0.972 | 0.931 |
| DOT | 0.948 | 0.963 | 0.995 | 0.842 |
| Model | 0.991 | 0.947 | 0.997 | 0.957 |
| Size | 0.992 | 1.000 | 1.000 | 0.928 |

## Full pipeline (detector -> polar unwrap -> pretrained PaddleOCR -> parser)

- Tire size with valid format: **1/19**, and that one is wrong (`185/95R16`; the strip reads `185/55 R16 V`).
- Brand matched: 4/19.
- Unwrapped strips are legible by eye (e.g. `195/55 R15 V`, `UltraContact UC7`), so the bottleneck
  is text recognition at this resolution (~10 px text in 512 px photos), not detection.

Size-strip recognition sweep (count of strips giving a parseable size, not accuracy):

| recognizer | strip height 32 / 64 / 96 px, raw + CLAHE, 0/180 deg | best |
|---|---|---|
| en_PP-OCRv5_mobile_rec | 0-1 / 19 | 1/19 |
| PP-OCRv5_server_rec | 0-1 / 19 | 1/19 |

Conclusion: pretrained OCR is not usable on these photos; the recognizer must be fine-tuned on
tire sidewall strips. No end-to-end accuracy on real Rodi photos has been measured yet.
