"""标的池与板块定义（供切片索引与加权抽样使用）。

层级：
  CRYPTO: core(BTC/ETH) / alt(主流山寨)
  CN    : tech / newenergy / cyclical / consumer / pharma / finance
  US    : gics 11 个板块的子集
"""

# ---------------- 加密货币 ----------------
CRYPTO_CORE = {'BTCUSDT': 'BTCUSDT', 'ETHUSDT': 'ETHUSDT'}

# 长期市值前列、流动性充足的合约标的（避开三线小币）
CRYPTO_ALT = {
    'SOLUSDT': 'SOLUSDT', 'BNBUSDT': 'BNBUSDT', 'XRPUSDT': 'XRPUSDT',
    'DOGEUSDT': 'DOGEUSDT', 'ADAUSDT': 'ADAUSDT', 'AVAXUSDT': 'AVAXUSDT',
    'LINKUSDT': 'LINKUSDT', 'DOTUSDT': 'DOTUSDT', 'LTCUSDT': 'LTCUSDT',
    'BCHUSDT': 'BCHUSDT', 'UNIUSDT': 'UNIUSDT', 'AAVEUSDT': 'AAVEUSDT',
    'NEARUSDT': 'NEARUSDT', 'SUIUSDT': 'SUIUSDT', 'APTUSDT': 'APTUSDT',
    'ARBUSDT': 'ARBUSDT', 'OPUSDT': 'OPUSDT', 'ATOMUSDT': 'ATOMUSDT',
    'FILUSDT': 'FILUSDT', 'INJUSDT': 'INJUSDT', 'TIAUSDT': 'TIAUSDT',
    'SEIUSDT': 'SEIUSDT', 'PEPEUSDT': 'PEPEUSDT', 'WIFUSDT': 'WIFUSDT',
    'JUPUSDT': 'JUPUSDT', 'ENAUSDT': 'ENAUSDT', 'LDOUSDT': 'LDOUSDT',
    'MATICUSDT': 'MATICUSDT', 'TRXUSDT': 'TRXUSDT', 'ETCUSDT': 'ETCUSDT',
}

# ---------------- A 股：6 大板块 ----------------
CN_SECTORS = {
    'tech': [('002415', '海康威视'), ('000725', '京东方A'),
             ('002230', '科大讯飞'), ('300124', '汇川技术'), ('688981', '中芯国际'),
             ('603501', '韦尔股份'), ('002371', '北方华创'), ('300308', '中际旭创'),
             ('300782', '卓胜微')],
    'newenergy': [('300750', '宁德时代'), ('002594', '比亚迪'), ('601012', '隆基绿能'),
                  ('300274', '阳光电源'), ('002050', '三花智控'), ('600438', '通威股份'),
                  ('300207', '欣旺达'), ('002460', '赣锋锂业'), ('688599', '天合光能'),
                  ('300014', '亿纬锂能')],
    'cyclical': [('601899', '紫金矿业'), ('601088', '中国神华'), ('600031', '三一重工'),
                 ('601668', '中国建筑'), ('600019', '宝钢股份'), ('601225', '陕西煤业'),
                 ('600585', '海螺水泥'), ('601857', '中国石油'), ('000983', '山西焦煤'),
                 ('601600', '中国铝业')],
    'consumer': [('600519', '贵州茅台'), ('000858', '五粮液'), ('601888', '中国中免'), ('600887', '伊利股份'), ('000651', '格力电器'),
                 ('600690', '海尔智家'), ('603288', '海天味业'), ('000568', '泸州老窖'),
                 ('600809', '山西汾酒'), ('002714', '牧原股份'), ('603833', '欧派家居'),
                 ('002304', '洋河股份')],
    'pharma': [('600276', '恒瑞医药'), ('603259', '药明康德'), ('300760', '迈瑞医疗'),
               ('600436', '片仔癀'), ('000538', '云南白药'), ('300122', '智飞生物'),
               ('600196', '复星医药'), ('002007', '华兰生物'), ('688180', '君实生物'),
               ('300347', '泰格医药')],
    'finance': [('601318', '中国平安'), ('600036', '招商银行'), ('600030', '中信证券'),
                ('000001', '平安银行'),
                ('601166', '兴业银行'), ('601398', '工商银行'), ('601288', '农业银行'),
                ('600900', '长江电力'), ('601728', '中国电信'), ('600016', '民生银行'),
                ('601211', '国泰君安')],
}

# ---------------- 美股：GICS 板块子集 ----------------
US_SECTORS = {
    'tech': ['AAPL', 'MSFT', 'NVDA', 'AMD', 'AVGO', 'ORCL', 'CRM', 'ADBE', 'MSTR'],
    'comm': ['GOOGL', 'META', 'NFLX', 'DIS', 'TMUS', 'VZ'],
    'consumer_disc': ['AMZN', 'TSLA', 'HD', 'MCD', 'NKE', 'SBUX'],
    'consumer_stap': ['COST', 'WMT', 'KO', 'PEP', 'PG', 'MDLZ'],
    'health': ['LLY', 'UNH', 'JNJ', 'ABBV', 'MRK', 'PFE'],
    'finance': ['JPM', 'GS', 'BAC', 'WFC', 'MS', 'C', 'V', 'MA', 'COIN'],
    'industrial': ['CAT', 'BA', 'GE', 'HON', 'UPS', 'LMT'],
    'energy': ['XOM', 'CVX', 'COP', 'SLB', 'EOG'],
    'materials': ['FCX', 'NEM', 'DOW', 'LIN', 'SHW'],
    'utilities': ['NEE', 'DUK', 'SO', 'AEP'],
    'reits': ['AMT', 'PLD', 'SPG', 'O'],
}

# 不属于任何板块、且不应参与抽题的标的（早期遗留）
CRYPTO_EXCLUDE = set()
CN_EXCLUDE = set()
US_EXCLUDE = set()

# 山寨币单根极值熔断阈值
EXTREME_BAR = {
    '15m': 0.18,
    '1H': 0.25,
    '4H': 0.30,
    '1D': 0.55,
}


def crypto_sector(symbol: str) -> str:
    if symbol in CRYPTO_CORE:
        return 'core'
    if symbol in CRYPTO_ALT:
        return 'alt'
    return 'alt'


def excluded(market: str) -> set:
    return {'CRYPTO': CRYPTO_EXCLUDE, 'CN': CN_EXCLUDE, 'US': US_EXCLUDE}.get(market, set())


def sector_map(market: str):
    """返回 symbol -> sector 映射。"""
    if market == 'CRYPTO':
        out = {s: 'core' for s in CRYPTO_CORE}
        out.update({s: 'alt' for s in CRYPTO_ALT})
        return out
    if market == 'CN':
        out = {}
        for sec, items in CN_SECTORS.items():
            for code, _name in items:
                out[code] = sec
        return out
    if market == 'US':
        out = {}
        for sec, syms in US_SECTORS.items():
            for s in syms:
                out[s] = sec
        return out
    return {}


def crypto_symbols(core=True, alt=True):
    out = []
    if core:
        out += list(CRYPTO_CORE)
    if alt:
        out += list(CRYPTO_ALT)
    return out


def cn_symbols():
    return [c for items in CN_SECTORS.values() for c, _ in items]


def us_symbols():
    return [s for syms in US_SECTORS.values() for s in syms]
