#!/usr/bin/env python
"""Train the CRNN Size/DOT recognizer on synthetic strips + transcribed real strips.

    python scripts/train_crnn.py --device mps                  # Mac
    python scripts/train_crnn.py --steps 200 --device cpu      # smoke test
    python scripts/train_crnn.py --preview 24                  # save synthetic samples, no training

Real strips: rows of data/ocr_labels/labels_todo.tsv (or --tsv) with a non-empty
'transcription', label Size or DOT. split=train rows train, split=val rows validate,
split=test rows are never touched here (scripts/evaluate.py crnn).
"""
from __future__ import annotations

import argparse
import csv
import json
import random
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import cv2  # noqa: E402
import numpy as np  # noqa: E402
import torch  # noqa: E402
from torch.utils.data import DataLoader, IterableDataset  # noqa: E402

from ai.tires.ocr_reader.crnn import CRNN, DEFAULT_WEIGHTS, ctc_greedy, encode, normalize_label, prepare  # noqa: E402
from ai.tires.ocr_reader.synth import available_fonts, random_text, render  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def load_real(tsv: Path, split: str) -> list[tuple[np.ndarray, str]]:
    if not tsv.exists():
        return []
    out = []
    for r in csv.DictReader(open(tsv), delimiter="\t"):
        t = normalize_label(r.get("transcription", ""))
        if r["split"] == split and r["label"] in ("Size", "DOT") and t:
            img = cv2.imread(str(tsv.parent / r["crop"]), cv2.IMREAD_GRAYSCALE)
            if img is not None:
                out.append((img, t))
    return out


class Mixed(IterableDataset):
    def __init__(self, real, real_ratio, seed):
        self.real, self.real_ratio, self.seed = real, real_ratio, seed

    def __iter__(self):
        info = torch.utils.data.get_worker_info()
        rng = random.Random(self.seed + (info.id if info else 0) + int(time.time()))
        np.random.seed(rng.randint(0, 2**31))
        fonts = available_fonts()
        while True:
            if self.real and rng.random() < self.real_ratio:
                img, text = rng.choice(self.real)
                if rng.random() < 0.5:  # light augmentation of real strips
                    img = cv2.GaussianBlur(img, (0, 0), rng.uniform(0.3, 1.0))
            else:
                text = random_text(rng)
                img = render(text, rng, fonts)
            yield torch.from_numpy(prepare(img))[None], text


def collate(batch):
    xs = torch.stack([b[0] for b in batch])
    labels = [encode(b[1]) for b in batch]
    targets = torch.tensor([c for l in labels for c in l], dtype=torch.long)
    lengths = torch.tensor([len(l) for l in labels], dtype=torch.long)
    return xs, targets, lengths, [b[1] for b in batch]


@torch.no_grad()
def evaluate(model, samples, device):
    if not samples:
        return None
    model.eval()
    correct, preds = 0, []
    for i in range(0, len(samples), 64):
        chunk = samples[i:i + 64]
        x = torch.stack([torch.from_numpy(prepare(img))[None] for img, _ in chunk]).to(device)
        for (_, t), (p, _) in zip(chunk, ctc_greedy(model(x).float().cpu())):
            correct += int(p.replace(" ", "") == t.replace(" ", ""))
            preds.append((t, p))
    model.train()
    return {"n": len(samples), "exact_match": correct / len(samples), "examples": preds[:8]}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tsv", type=Path, nargs="+", default=[ROOT / "data/ocr_labels/labels_todo.tsv"])
    ap.add_argument("--steps", type=int, default=6000)
    ap.add_argument("--batch", type=int, default=96)
    ap.add_argument("--lr", type=float, default=1e-3)
    ap.add_argument("--real-ratio", type=float, default=0.3)
    ap.add_argument("--device", default="cpu")
    ap.add_argument("--workers", type=int, default=6)
    ap.add_argument("--out", type=Path, default=DEFAULT_WEIGHTS)
    ap.add_argument("--preview", type=int, default=0)
    ap.add_argument("--init", type=Path, help="start from these weights (fine-tuning)")
    args = ap.parse_args()

    if args.preview:
        rng, fonts = random.Random(0), available_fonts()
        rows = []
        for _ in range(args.preview):
            t = random_text(rng)
            img = (prepare(render(t, rng, fonts)) * 255).astype(np.uint8)
            cv2.putText(img, t, (2, 9), 0, 0.3, 255, 1)
            rows.append(img)
        p = ROOT / "data/reports/crnn_synth_preview.png"
        cv2.imwrite(str(p), np.vstack(rows))
        print(f"fonts: {len(fonts)}; preview -> {p}")
        return

    train_real = [x for t in args.tsv for x in load_real(t, "train")]
    val_real = [x for t in args.tsv for x in load_real(t, "val")]
    print(f"real strips: train {len(train_real)}, val {len(val_real)}; fonts {len(available_fonts())}")
    ds = Mixed(train_real, args.real_ratio if train_real else 0.0, 42)
    dl = DataLoader(ds, batch_size=args.batch, num_workers=args.workers, collate_fn=collate)
    rng, fonts = random.Random(123), available_fonts()
    synth_val = [(render(t, rng, fonts), normalize_label(t)) for t in (random_text(rng) for _ in range(500))]

    model = CRNN()
    if args.init:
        model.load_state_dict(torch.load(args.init, map_location="cpu"))
        print(f"init from {args.init}")
    model = model.to(args.device)
    opt = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=args.lr, total_steps=args.steps)
    ctc = torch.nn.CTCLoss(blank=0, zero_infinity=True)
    best, best_key, t0 = None, -1.0, time.time()
    history = []
    for step, (x, targets, lengths, _) in enumerate(dl, 1):
        x = x.to(args.device)
        logits = model(x).float().log_softmax(-1).cpu()
        in_len = torch.full((x.shape[0],), logits.shape[0], dtype=torch.long)
        loss = ctc(logits, targets, in_len, lengths)
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 5.0)
        opt.step()
        sched.step()
        if step % 500 == 0 or step == args.steps:
            sv = evaluate(model, synth_val, args.device)
            rv = evaluate(model, val_real, args.device)
            key = rv["exact_match"] if rv else sv["exact_match"]
            history.append({"step": step, "loss": float(loss.detach()), "synth_val": sv["exact_match"],
                            "real_val": rv["exact_match"] if rv else None})
            print(f"step {step} loss {loss.item():.3f} synth_val {sv['exact_match']:.3f} "
                  f"real_val {rv['exact_match'] if rv else '-'} ({time.time() - t0:.0f}s)", flush=True)
            if key >= best_key:
                best_key, best = key, {k: v.detach().cpu().clone() for k, v in model.state_dict().items()}
        if step >= args.steps:
            break
    args.out.parent.mkdir(parents=True, exist_ok=True)
    torch.save(best, args.out)
    meta = {"steps": args.steps, "init": str(args.init) if args.init else None, "train_real": len(train_real), "val_real": len(val_real),
            "best_val_exact_match": best_key, "selected_on": "real_val" if val_real else "synth_val",
            "history": history}
    args.out.with_suffix(".json").write_text(json.dumps(meta, indent=2))
    print(f"weights -> {args.out} (best {meta['selected_on']} exact match {best_key:.3f})")


if __name__ == "__main__":
    main()
