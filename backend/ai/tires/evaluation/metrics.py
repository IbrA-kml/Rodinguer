"""Evaluation metrics. Sidewall reading and tread depth are kept strictly apart;
interval-classifier accuracy is never reported as mm error."""

from __future__ import annotations

import math
from collections import defaultdict

SIDEWALL_ATTRS = ("width_mm", "aspect_ratio", "rim_inches", "load_index", "speed_rating",
                  "construction", "brand", "dot_date")
CODE_ATTRS = ("width_mm", "aspect_ratio", "rim_inches", "load_index", "speed_rating")


def _norm(v):
    if v is None or (isinstance(v, float) and math.isnan(v)) or v == "":
        return None
    if isinstance(v, str):
        v = v.strip().upper()
        try:
            f = float(v)
            return int(f) if f.is_integer() else f
        except ValueError:
            return v
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return v


def sidewall_metrics(rows: list[dict]) -> dict:
    """rows: [{"gt": {attr: value}, "pred": {attr: value}, "rejected": bool}]

    * per-attribute accuracy is computed over images where the GT has the attribute
      and the prediction was NOT rejected; coverage = answered / total.
    * full-code accuracy needs all CODE_ATTRS correct.
    """
    n = len(rows)
    rejected = sum(1 for r in rows if r["rejected"])
    per = defaultdict(lambda: {"correct": 0, "answered": 0, "total": 0})
    full_ok = full_total = 0
    for r in rows:
        gt, pr = r["gt"], r["pred"]
        for a in SIDEWALL_ATTRS:
            g = _norm(gt.get(a))
            if g is None:
                continue
            per[a]["total"] += 1
            p = _norm(pr.get(a))
            if p is not None and not r["rejected"]:
                per[a]["answered"] += 1
                per[a]["correct"] += int(p == g)
        if all(_norm(gt.get(a)) is not None for a in CODE_ATTRS):
            full_total += 1
            full_ok += int(all(_norm(gt.get(a)) == _norm(pr.get(a)) for a in CODE_ATTRS))
    return {
        "images": n,
        "rejected": rejected,
        "rejection_rate": rejected / n if n else None,
        "full_code_accuracy": full_ok / full_total if full_total else None,
        "full_code_evaluated": full_total,
        "per_attribute": {
            a: {**v,
                "accuracy_when_answered": v["correct"] / v["answered"] if v["answered"] else None,
                "accuracy_overall": v["correct"] / v["total"] if v["total"] else None,
                "coverage": v["answered"] / v["total"] if v["total"] else None}
            for a, v in per.items()
        },
    }


def depth_metrics(rows: list[dict], zones=("inner", "center", "outer")) -> dict:
    """rows: [{"tire_id", "zone", "gt_mm", "pred_mm" (None if rejected)}]"""
    errs, by_zone, rejected = [], defaultdict(list), 0
    for r in rows:
        if r.get("pred_mm") is None:
            rejected += 1
            continue
        e = abs(float(r["pred_mm"]) - float(r["gt_mm"]))
        errs.append(e)
        by_zone[r["zone"]].append(e)

    def summ(es):
        if not es:
            return {"n": 0, "mae_mm": None, "within_0_5mm": None, "within_1mm": None}
        return {"n": len(es), "mae_mm": sum(es) / len(es),
                "max_err_mm": max(es),
                "within_0_5mm": sum(e <= 0.5 for e in es) / len(es),
                "within_1mm": sum(e <= 1.0 for e in es) / len(es)}

    out = {"measurements": len(rows), "rejected": rejected,
           "rejection_rate": rejected / len(rows) if rows else None, **summ(errs)}
    out["per_zone"] = {z: summ(by_zone.get(z, [])) for z in zones}
    tires = {r["tire_id"] for r in rows}
    out["tires"] = len(tires)
    mae = out["mae_mm"]
    out["challenge_band"] = (None if mae is None else "full (<=0.5 mm)" if mae <= 0.5
                             else "partial (<=1 mm)" if mae <= 1.0 else "none (>1 mm)")
    return out


def interval_metrics(y_true: list[str], y_pred: list[str | None]) -> dict:
    """Classification metrics for the experimental interval model."""
    labels = sorted(set(y_true))
    n = len(y_true)
    answered = [(t, p) for t, p in zip(y_true, y_pred) if p is not None]
    acc = sum(t == p for t, p in answered) / len(answered) if answered else None

    def adjacent(t, p):
        try:
            return abs(labels.index(t) - labels.index(p)) <= 1
        except ValueError:
            return False
    adj = sum(adjacent(t, p) for t, p in answered) / len(answered) if answered else None
    conf = {t: {p: 0 for p in labels} for t in labels}
    for t, p in answered:
        if p in conf[t]:
            conf[t][p] += 1
    return {"n": n, "answered": len(answered), "top1_accuracy": acc,
            "within_one_interval": adj, "confusion": conf,
            "note": "interval classification - not comparable with mm MAE"}
