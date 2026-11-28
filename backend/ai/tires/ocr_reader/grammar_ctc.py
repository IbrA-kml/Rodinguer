"""Grammar-constrained CTC decoding of the tyre size.

The recognizer's greedy text breaks on embossed, curved sidewall text: 'T125/R0DI7-98'
for T125/70D17 98M (field test 2026-11-29, Falken spare). Filtering that text afterwards
throws the whole line away. Here the per-frame character probabilities are kept and the
most likely *valid* size is searched directly (CTC Viterbi over the size grammar): the
'R' read in '70' still had '7' as a strong second choice, so the size comes out.

A size is accepted only if every character of it was a reasonable choice of the model
(min/mean probability thresholds below); otherwise nothing is returned (never invented).
"""

from __future__ import annotations

import numpy as np

D = "0123456789"
SPEEDS = "LMNPQRSTUHVWY"
NEG = -1e9

# probability floor of each character of the size, and of the mean (tuned on eval_photos)
MIN_CHAR_P = 0.02
MIN_MEAN_P = 0.25


def _templates():
    """(name, slots); each slot is a string of allowed characters."""
    out = []
    for pre in ("", "T"):
        for con in ("R", "D", "ZR"):
            for sep in (True, False):
                slots = ([("T", "T")] if pre else []) + [
                    ("w", "123"), ("w", D), ("w", "5")]
                if sep:
                    slots.append(("sep", "/"))
                # temporary spares (T125/70D17, T155/90D18) are always high profile
                slots += [("a", "6789" if pre else "2345678"), ("a", "05")]
                slots += [("c", ch) for ch in con]
                slots += [("r", "12"), ("r", D)]
                out.append(slots)
    return out


TEMPLATES = _templates()
SERVICE = [("li", D), ("li", D), ("sp", SPEEDS)]
SERVICE3 = [("li", "1"), ("li", D), ("li", D), ("sp", SPEEDS)]


def _plausible_text(text: str) -> bool:
    from .sidewall_fast import plausible
    pre = "T" if text.startswith("T") else ""
    body = text[len(pre):].replace("/", "")
    try:
        return plausible(int(body[:3]), int(body[3:5]), int(body[-2:]), pre)
    except ValueError:
        return False


class GrammarDecoder:
    def __init__(self, characters: list[str]):
        # characters[0] is the CTC blank
        self.chars = characters
        self.idx = {c: i for i, c in enumerate(characters)}
        self.cache: dict[str, np.ndarray] = {}

    def _ids(self, allowed: str) -> np.ndarray:
        if allowed not in self.cache:
            self.cache[allowed] = np.array([self.idx[c] for c in allowed if c in self.idx], int)
        return self.cache[allowed]

    def _viterbi(self, logp: np.ndarray, slots) -> tuple[float, list[tuple[int, int, int]]]:
        """Best CTC path that emits exactly `slots` somewhere in the line (free text around).

        Returns (score, [(slot, t_start, t_end)]) where score is the summed log-prob of the
        frames covered by the slots relative to the unconstrained best (<= 0)."""
        T = logp.shape[0]
        K = len(slots)
        best_any = logp.max(1)                     # free text before / after: no penalty
        cls = np.stack([logp[:, self._ids(s)].max(1) for _, s in slots], 1)  # T x K
        blank = logp[:, 0]
        # states: 0 = before; 2k+1 = in slot k; 2k+2 = blank after slot k; 2K+1 = after
        S = 2 * K + 2
        score = np.full(S, NEG)
        back = np.zeros((T, S), int)
        score[0] = 0.0
        for t in range(T):
            new = np.full(S, NEG)
            for s in range(S):
                cands = []
                if s == 0:
                    cands = [(score[0] + best_any[t] - best_any[t], 0)]
                elif s == S - 1:
                    cands = [(score[S - 1], S - 1), (score[S - 2], S - 2), (score[S - 3], S - 3)]
                    new_s = max(cands)
                    new[s] = new_s[0]
                    back[t, s] = new_s[1]
                    continue
                elif s % 2 == 1:  # in slot k
                    k = (s - 1) // 2
                    gain = cls[t, k] - best_any[t]
                    cands = [(score[s], s)]
                    if k == 0:
                        cands.append((score[0], 0))
                    else:
                        cands.append((score[s - 1], s - 1))        # after blank
                        cands.append((score[s - 2], s - 2))        # straight from previous slot
                    v, b = max(cands)
                    new[s] = v + gain
                    back[t, s] = b
                    continue
                else:  # blank after slot k
                    gain = blank[t] - best_any[t]
                    v, b = max([(score[s], s), (score[s - 1], s - 1)])
                    new[s] = v + gain
                    back[t, s] = b
                    continue
                v, b = max(cands)
                new[s] = v
                back[t, s] = b
            score = new
        end = max(range(S - 3, S), key=lambda s: score[s])
        if score[end] <= NEG / 2:
            return NEG, []
        # backtrack the frames of each slot
        path = []
        s = end
        for t in range(T - 1, -1, -1):
            path.append(s)
            s = back[t, s]
        path.reverse()
        spans = []
        for k in range(K):
            ts = [t for t, s in enumerate(path) if s == 2 * k + 1]
            if not ts:
                return NEG, []
            spans.append((k, ts[0], ts[-1]))
        return float(score[end]), spans

    def _chars(self, probs: np.ndarray, slots, spans) -> tuple[str, list[float]]:
        text, ps = "", []
        for k, t0, t1 in spans:
            ids = self._ids(slots[k][1])
            seg = probs[t0:t1 + 1][:, ids]
            j = int(seg.max(0).argmax())
            text += self.chars[ids[j]]
            ps.append(float(seg[:, j].max()))
        return text, ps

    def decode_size(self, probs: np.ndarray) -> dict | None:
        """probs: T x C softmax output of one line. Best valid size, or None."""
        logp = np.log(np.clip(probs, 1e-9, 1.0))
        best = None
        for slots in TEMPLATES:
            sc, spans = self._viterbi(logp, slots)
            if not spans:
                continue
            text, ps = self._chars(probs, slots, spans)
            if min(ps) < MIN_CHAR_P or float(np.mean(ps)) < MIN_MEAN_P:
                continue
            if not _plausible_text(text):
                continue
            if best is None or sc > best[0]:
                best = (sc, text, ps, slots, spans)
        if best is None:
            return None
        sc, text, ps, slots, spans = best
        pre = "T" if text.startswith("T") else ""
        body = text[len(pre):].replace("/", "")
        w, a = int(body[:3]), int(body[3:5])
        con = "ZR" if "ZR" in body else ("D" if "D" in body else "R")
        r = int(body[-2:])
        out = {"size": f"{pre}{w}/{a}{con}{r}", "width": w, "p_min": round(min(ps), 3),
               "p_mean": round(float(np.mean(ps)), 3)}
        # load/speed right after the rim, decoded on the frames that follow it
        t_end = spans[-1][2] + 1
        if t_end < probs.shape[0] - 2:
            tail = logp[t_end:]
            for svc in (SERVICE, SERVICE3):
                s2, sp2 = self._viterbi(tail, svc)
                if not sp2:
                    continue
                st, ps2 = self._chars(probs[t_end:], svc, sp2)
                if min(ps2) >= 0.1 and float(np.mean(ps2)) >= 0.4:
                    out["service_raw"] = st
                    break
        return out
