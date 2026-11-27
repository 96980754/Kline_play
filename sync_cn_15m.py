"""用 baostock 补齐 A 股 15 分钟历史，扩大时间跨度（缓解短周期题目同质化）。
只补充 15m；日线已有更长历史。
"""
import os, sys, time
from datetime import date
import baostock as bs
import pandas as pd
from drill_server import init_db, upsert_bars

# 沪市/深市代表性标的（不同板块，避免同一波情绪）
SYMBOLS = [
    ('sh.600519','贵州茅台'),('sh.601318','中国平安'),('sh.600036','招商银行'),
    ('sh.600030','中信证券'),('sh.601012','隆基绿能'),('sh.600900','长江电力'),
    ('sh.601899','紫金矿业'),('sh.600887','伊利股份'),('sh.601088','中国神华'),
    ('sh.600276','恒瑞医药'),('sh.603259','药明康德'),('sh.601166','兴业银行'),
    ('sh.600031','三一重工'),('sh.600438','通威股份'),('sh.601668','中国建筑'),
    ('sz.000001','平安银行'),('sz.000858','五粮液'),('sz.002594','比亚迪'),
    ('sz.300750','宁德时代'),('sz.300059','东方财富'),('sz.002475','立讯精密'),
    ('sz.000651','格力电器'),('sz.002415','海康威视'),('sz.300760','迈瑞医疗'),
    ('sz.002230','科大讯飞'),('sz.300124','汇川技术'),('sz.000725','京东方A'),
    ('sz.002714','牧原股份'),('sz.300274','阳光电源'),('sz.002050','三花智控'),
]
YEARS = [(2021,2021),(2022,2022),(2023,2023),(2024,2024),(2025,2025),(2026,2026)]

def code_of(bs_code: str) -> str:
    return bs_code.split('.')[1]

def main():
    init_db()
    lg = bs.login()
    if lg.error_code != '0':
        raise SystemExit('baostock login failed: ' + lg.error_msg)
    total = 0
    try:
        for bs_code, name in SYMBOLS:
            rows = []
            for y0, y1 in YEARS:
                end = min(date(y1, 12, 31), date.today()).isoformat()
                rs = bs.query_history_k_data_plus(
                    bs_code, 'date,time,open,high,low,close,volume',
                    start_date=f'{y0}-01-01', end_date=end,
                    frequency='15', adjustflag='2')   # 2=前复权
                if rs.error_code != '0':
                    print(f'  {bs_code} {y0}: query error {rs.error_msg}', flush=True)
                    continue
                while rs.next():
                    d = rs.get_row_data()
                    ts = f'{d[0]} {d[1][8:10]}:{d[1][10:12]}'
                    rows.append(dict(ts=ts, open=float(d[2]), high=float(d[3]),
                                     low=float(d[4]), close=float(d[5]), volume=float(d[6])))
                time.sleep(0.05)
            if not rows:
                print(f'{bs_code} {name}: no rows', flush=True)
                continue
            df = pd.DataFrame(rows).drop_duplicates('ts').sort_values('ts')
            n = upsert_bars('CN', code_of(bs_code), f'{name} ({code_of(bs_code)}) · 前复权', '15m', df)
            total += len(df)
            print(f'{bs_code} {name}: {len(df)} bars ({df.ts.iloc[0]} ~ {df.ts.iloc[-1]})', flush=True)
    finally:
        bs.logout()
    print(f'DONE total_rows={total}')

if __name__ == '__main__':
    main()
