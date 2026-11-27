"""拆股后向复权（独立模块，便于单测）。"""
from statistics import median

SPLIT_RATIOS = [2, 3, 4, 5, 6, 7, 8, 10, 15, 20]
TOL = 0.07          # 与 1/k 的允许偏差
VOL_SPIKE = 1.2     # 拆股通常伴随放量


def detect_and_adjust(bars):
    """bars: list[dict(ts,open,high,low,close,volume)] 升序。
    返回 (adjusted_bars, splits) —— splits: [(ts, k)]
    """
    n = len(bars)
    if n < 2:
        return bars, []
    vols = [b['volume'] for b in bars if b['volume'] > 0]
    base_vol = median(vols) if vols else 0

    splits = []
    for i in range(1, n):
        prev_c = bars[i - 1]['close']
        cur_c = bars[i]['close']
        if prev_c <= 0 or cur_c <= 0:
            continue
        ratio = cur_c / prev_c
        if ratio >= 0.62:
            continue
        for k in SPLIT_RATIOS:
            inv = 1.0 / k
            if abs(ratio - inv) / inv <= TOL:
                vol_ok = base_vol <= 0 or bars[i]['volume'] >= base_vol * VOL_SPIKE
                if vol_ok:
                    splits.append((i, k))
                break

    if not splits:
        return bars, []

    out = [dict(b) for b in bars]
    for idx, k in splits:
        for j in range(idx):
            for f in ('open', 'high', 'low', 'close'):
                out[j][f] = out[j][f] / k
            out[j]['volume'] = out[j]['volume'] * k
    return out, [(bars[i]['ts'], k) for i, k in splits]
