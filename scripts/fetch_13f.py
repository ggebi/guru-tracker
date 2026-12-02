#!/usr/bin/env python3
"""
전설의 투자자 13F 트래커 — 데이터 수집/파싱 엔진

SEC EDGAR 의 13F-HR (기관 투자자 보유내역 공시) 원문 XML 을 직접 받아
거장별 최신 분기 포트폴리오와 전분기 대비 변동(신규/추가/축소/전량매도)을 계산해
data/portfolios.json, data/meta.json 으로 저장한다.

- Python 3.11+ 표준 라이브러리만 사용 (requests/bs4 불필요)
- SEC EDGAR 규칙: 설명형 User-Agent 필수, 초당 10건 이하 (여기서는 0.25s 간격)
- 종목 티커 매핑: OpenFIGI (키 없이 25 req/min) + 캐시(data/cusip_map.json) + SEC 이름 대조
  * OpenFIGI 가 막히거나 실패해도 캐시/이름 대조로 계속 동작한다 (fail-soft)

실행:
    python3 scripts/fetch_13f.py              # 전체 갱신
    python3 scripts/fetch_13f.py --no-figi    # 티커 신규 조회 없이 캐시만 사용
"""

from __future__ import annotations

import argparse
import json
import os
import re
import statistics
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
CACHE_PATH = DATA_DIR / "cusip_map.json"

# SEC EDGAR 는 연락 가능한 이메일이 담긴 User-Agent 를 요구한다 (없으면 403).
UA = "ggebi-guru-tracker/1.0 (contact@example.com)"
HEADERS = {
    "User-Agent": UA,
    "Accept-Encoding": "gzip, deflate",
    "Accept": "application/json, text/xml, application/xml, */*",
}

SEC_SLEEP = 0.25          # SEC: 초당 최대 10건 → 4 req/s 로 여유
OPENFIGI_SLEEP = 2.6      # OpenFIGI 무키 한도: 분당 25건 → 10건 배치당 2.6초
RETRIES = 4

# 최근 4분기 추이: 사이트에 그리는 분기 수 + 첫 분기 변동 계산용 직전 1개 분기
HISTORY_QUARTERS = 4
BASELINE_QUARTERS = 1
TOP_HOLDINGS = 12          # 분기별로 남기는 상위 종목 수(도넛·비중 변화용)

# ---------------------------------------------------------------------------
# 추적 대상 (2026-12-01 기준 CIK·최신 13F-HR 직접 검증 완료)
#   * 마이클 버리(Scion, 0001649339): 2025 Q3 이후 13F 공시 중단(등록 해지) → 제외
#   * 하워드 막스(Oaktree, 0000949509): 2026 Q2 부터 13F-NT 만 제출(보유내역이
#     타 매니저 보고서로 통합) → 자체 전체 포트폴리오 공시 중단 → 제외
#   * 빌 애크먼: 모회사인 Pershing Square Inc.(0002026053)가 2026년부터 13F-HR 제출
# ---------------------------------------------------------------------------
GURUS = [
    {
        "slug": "buffett",
        "cik": "0001067983",
        "name_ko": "워런 버핏",
        "name_en": "Warren Buffett",
        "fund_ko": "버크셔 해서웨이",
        "fund_en": "Berkshire Hathaway",
    },
    {
        "slug": "ackman",
        "cik": "0002026053",
        "name_ko": "빌 애크먼",
        "name_en": "Bill Ackman",
        "fund_ko": "퍼싱 스퀘어",
        "fund_en": "Pershing Square",
    },
    {
        "slug": "druckenmiller",
        "cik": "0001536411",
        "name_ko": "스탠리 드러켄밀러",
        "name_en": "Stanley Druckenmiller",
        "fund_ko": "듀케인 패밀리 오피스",
        "fund_en": "Duquesne Family Office",
    },
    {
        "slug": "dalio",
        "cik": "0001350694",
        "name_ko": "레이 달리오",
        "name_en": "Ray Dalio",
        "fund_ko": "브리지워터 어소시에이츠",
        "fund_en": "Bridgewater Associates",
    },
    {
        "slug": "tepper",
        "cik": "0001656456",
        "name_ko": "데이비드 테퍼",
        "name_en": "David Tepper",
        "fund_ko": "아팔루사 매니지먼트",
        "fund_en": "Appaloosa",
    },
    {
        "slug": "klarman",
        "cik": "0001061768",
        "name_ko": "세스 클라만",
        "name_en": "Seth Klarman",
        "fund_ko": "바우포스트 그룹",
        "fund_en": "Baupost Group",
    },
    {
        "slug": "coleman",
        "cik": "0001167483",
        "name_ko": "체이스 콜먼",
        "name_en": "Chase Coleman",
        "fund_ko": "타이거 글로벌",
        "fund_en": "Tiger Global Management",
    },
    {
        "slug": "smith",
        "cik": "0001569205",
        "name_ko": "테리 스미스",
        "name_en": "Terry Smith",
        "fund_ko": "펀드스미스",
        "fund_en": "Fundsmith",
    },
    {
        "slug": "hohn",
        "cik": "0001647251",
        "name_ko": "크리스 혼",
        "name_en": "Christopher Hohn",
        "fund_ko": "TCI 펀드 매니지먼트",
        "fund_en": "TCI Fund Management",
    },
    {
        "slug": "lilu",
        "cik": "0001709323",
        "name_ko": "리루",
        "name_en": "Li Lu",
        "fund_ko": "히말라야 캐피털",
        "fund_en": "Himalaya Capital",
    },
]

# 같은 경제적 권리인데 클래스만 다른 CUSIP 은 한 종목으로 합쳐서 '동시 보유'를 센다
CUSIP_ALIAS = {
    "02079K107": "02079K305",  # Alphabet Class C → Class A
    "02079K305": "02079K305",
    "09247X101": "09247X101",
}

# OpenFIGI 가 미국 거래소 필터로 잡지 못하는 외국 상장 CUSIP 수동 보정
CUSIP_OVERRIDES = {
    "H1467J104": "CB",    # Chubb
    "G7997R103": "STX",   # Seagate Technology
    "N07059210": "ASML",  # ASML Holding
    "L8681T102": "SPOT",  # Spotify
    "G0403H108": "AON",   # Aon plc
    "G25508105": "CRH",   # CRH plc
    "N3167Y103": "RACE",  # Ferrari
    "H01301128": "ALC",   # Alcon
    "G0750C108": "AXTA",  # Axalta
    "G25457105": "CRDO",  # Credo Technology
    "N3168P101": "FER",   # Ferrovial
}

# 종목 한글명 (검색용). 티커 기준으로 병합한다.
TICKER_KO = {
    "AAPL": "애플", "MSFT": "마이크로소프트", "NVDA": "엔비디아", "GOOGL": "알파벳",
    "GOOG": "알파벳 C", "AMZN": "아마존", "META": "메타", "TSLA": "테슬라",
    "AVGO": "브로드컴", "BRK.B": "버크셔 해서웨이", "BRK-A": "버크셔 해서웨이 A",
    "JPM": "JP모건", "BAC": "뱅크오브아메리카", "WFC": "웰스파고", "C": "씨티그룹",
    "GS": "골드만삭스", "MS": "모건스탠리", "SCHW": "찰스슈왑", "AXP": "아메리칸 익스프레스",
    "KO": "코카콜라", "PEP": "펩시코", "MCD": "맥도날드", "SBUX": "스타벅스",
    "WMT": "월마트", "COST": "코스트코", "TGT": "타깃", "HD": "홈디포",
    "LOW": "로우스", "NKE": "나이키", "LULU": "룰루레몬", "SBUX ": "스타벅스",
    "CVX": "셰브런", "XOM": "엑슨모빌", "COP": "코노코필립스", "OXY": "옥시덴탈",
    "SLB": "슐럼버거", "EOG": "이오지리소시스", "PSX": "필립스66", "VLO": "발레로",
    "UNH": "유나이티드헬스", "JNJ": "존슨앤존슨", "LLY": "일라이릴리", "PFE": "화이자",
    "MRK": "머크", "ABBV": "애브비", "TMO": "써모피셔", "ABT": "애보트",
    "DHR": "다나허", "BMY": "브리스톨마이어스", "AMGN": "암젠", "GILD": "길리어드",
    "VRTX": "버텍스", "ISRG": "인튜이티브서지컬", "MDT": "메드트로닉", "CVS": "CVS헬스",
    "V": "비자", "MA": "마스터카드", "PYPL": "페이팔", "FI": "피서브",
    "FIS": "피델리티내셔널", "BRK.B ": "버크셔 해서웨이",
    "ORCL": "오라클", "CRM": "세일즈포스", "ADBE": "어도비", "NOW": "서비스나우",
    "INTU": "인튜이트", "IBM": "IBM", "CSCO": "시스코", "QCOM": "퀄컴",
    "TXN": "텍사스인스트루먼트", "AMD": "AMD", "INTC": "인텔", "MU": "마이크론",
    "AMAT": "어플라이드머티리얼즈", "LRCX": "램리서치", "KLAC": "KLA", "ASML": "ASML",
    "TSM": "TSMC", "ARM": "ARM", "MRVL": "마벨", "ADI": "아나로그디바이스",
    "SMCI": "슈퍼마이크로", "DELL": "델", "HPQ": "HP", "NFLX": "넷플릭스",
    "DIS": "월트디즈니", "CMCSA": "컴캐스트", "TMUS": "T모바일", "VZ": "버라이즌",
    "T": "AT&T", "UBER": "우버", "LYFT": "리프트", "ABNB": "에어비앤비",
    "BKNG": "부킹홀딩스", "EXPE": "익스피디아", "DASH": "도어대시", "SHOP": "쇼피파이",
    "SQ": "블록", "COIN": "코인베이스", "HOOD": "로빈후드", "PLTR": "팔란티어",
    "SNOW": "스노우플레이크", "CRWD": "크라우드스트라이크", "DDOG": "데이터독",
    "NET": "클라우드플레어", "ZS": "지스케일러", "OKTA": "옥타", "MDB": "몽고DB",
    "TEAM": "아틀라시안", "WDAY": "워크데이", "PANW": "팔로알토네트웍스",
    "FTNT": "포티넷", "ANET": "아리스타네트웍스", "DELL ": "델",
    "BA": "보잉", "CAT": "캐터필러", "DE": "디어", "GE": "GE에어로스페이스",
    "HON": "하니웰", "LMT": "록히드마틴", "RTX": "RTX", "NOC": "노스롭그루먼",
    "GD": "제너럴다이내믹스", "UNP": "유니온퍼시픽", "UPS": "UPS", "FDX": "페덱스",
    "F": "포드", "GM": "GM", "RIVN": "리비안", "LCID": "루시드",
    "MRNA": "모더나", "BNTX": "바이오엔텍", "REGN": "리제네론", "BIIB": "바이오젠",
    "NVO": "노보노디스크", "AZN": "아스트라제네카", "SNY": "사노피", "GSK": "GSK",
    "UL": "유니레버", "PG": "P&G", "CL": "콜게이트", "KMB": "킴벌리클라크",
    "MDLZ": "몬델리즈", "KHC": "크래프트하인즈", "GIS": "제너럴밀스", "HSY": "허쉬",
    "TGT ": "타깃", "MAR": "메리어트", "HLT": "힐튼", "YUM": "얌브랜즈",
    "CMG": "치폴레", "DPZ": "도미노피자", "KO ": "코카콜라",
    "BLK": "블랙록", "BX": "블랙스톤", "KKR": "KKR", "APO": "아폴로",
    "SPGI": "S&P글로벌", "MCO": "무디스", "MSCI": "MSCI", "ICE": "인터컨티넨탈익스체인지",
    "CME": "CME그룹", "NDAQ": "나스닥", "BRK-B": "버크셔 해서웨이 B",
    "TMUS ": "T모바일", "PM": "필립모리스", "MO": "알트리아", "STZ": "컨스텔레이션",
    "EL": "에스티로더", "SBUX2": "", "SHW": "셔윈윌리엄스",
    "LIN": "린데", "APD": "에어프로덕츠", "DOW": "다우", "DD": "듀폰",
    "FCX": "프리포트맥모란", "NEM": "뉴몬트", "NUE": "뉴코", "CTVA": "코르테바",
    "ACN": "액센츄어", "EPAM": "EPAM", "INFY": "인포시스", "WIT": "위프로",
    "BABA": "알리바바", "JD": "징둥", "PDD": "핀둬둬", "BIDU": "바이두",
    "TCEHY": "텐센트", "NIO": "니오", "XPEV": "샤오펑", "LI": "리오토",
    "MELI": "메르카도리브레", "SE": "씨", "GRAB": "그랩", "NU": "누뱅크",
    "BRKB": "버크셔 해서웨이 B", "SPOT": "스포티파이", "RBLX": "로블록스",
    "U": "유니티", "ONON": "온러닝", "DECK": "덱커스",
    "SPCX": "스페이스X", "QSR": "레스토랑 브랜즈", "VRSN": "베리사인", "GEV": "GE 버노바",
    "STX": "시게이트", "APP": "앱러빈", "ADMA": "아드마 바이오로직스", "PS": "퍼싱 스퀘어",
    "DAL": "델타항공", "DVA": "데비타", "CP": "캐나다 퍼시픽", "SIRI": "시리우스XM",
    "LEN": "레나", "KR": "크로거", "NTRA": "나테라", "CNI": "캐나다 내셔널",
    "NYT": "뉴욕타임스", "WAT": "워터스", "CPAY": "코페이", "ASML": "ASML", "SPOT": "스포티파이",
    "RACE": "페라리", "CVNA": "카바나", "MCK": "맥케슨", "PM": "필립모리스",
    "SOFI": "소파이", "AFRM": "어퍼머", "ROKU": "로쿠", "SPGI": "S&P글로벌",
    "ELV": "엘레반스 헬스", "QCOM": "퀄컴", "CB": "처브", "CRH": "CRH", "AON": "에이온",
    "ALC": "알콘", "AXTA": "악살타", "CRDO": "크레도", "FER": "페로비알",
}

# 이름 기반 폴백에서 자주 걸리는 표기 정리
NAME_OVERRIDES = {
    "BERKSHIRE HATHAWAY": "BRK.B",
    "ALPHABET INC": "GOOGL",
    "META PLATFORMS": "META",
    "MICROSOFT CORP": "MSFT",
    "APPLE INC": "AAPL",
    "AMAZON COM": "AMZN",
    "NVIDIA CORP": "NVDA",
    "TESLA INC": "TSLA",
}


# ---------------------------------------------------------------------------
# HTTP helpers
# ---------------------------------------------------------------------------
def _decode(raw: bytes) -> str:
    if raw[:2] == b"\x1f\x8b":
        import gzip

        raw = gzip.decompress(raw)
    return raw.decode("utf-8", "replace")


def http_get(url: str, *, headers=None, data=None, timeout=45) -> str:
    hdrs = dict(HEADERS)
    if headers:
        hdrs.update(headers)
    last_err = None
    for attempt in range(RETRIES):
        try:
            req = urllib.request.Request(url, headers=hdrs, data=data)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return _decode(resp.read())
        except urllib.error.HTTPError as e:  # 403/429/5xx 재시도
            last_err = e
            if e.code in (403, 429) or e.code >= 500:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise
        except Exception as e:  # noqa: BLE001 - 네트워크 계열은 재시도
            last_err = e
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"GET 실패 {url}: {last_err}")


def http_get_json(url: str):
    return json.loads(http_get(url))


# ---------------------------------------------------------------------------
# SEC data
# ---------------------------------------------------------------------------
def cik10(cik: str) -> str:
    return str(cik).zfill(10)


def quarterly_filings(cik: str) -> tuple[str, list[dict]]:
    """13F-HR/HRA 를 reportDate(분기말)별로 모은다.

    각 분기마다 {'base': 최초 원본 13F-HR, 'amendments': 이후 수정본들} 로 묶는다.
    수정본(13F-HR/A)은 일부 종목만 고치는 '부분 수정'이 흔하므로(예: 퍼싱 스퀘어
    2026 Q2 수정본은 1개 종목만 담고 있음) 원본을 바탕으로 겹치는 종목만 덮어쓴다.
    """
    subs = http_get_json(f"https://data.sec.gov/submissions/CIK{cik10(cik)}.json")
    time.sleep(SEC_SLEEP)
    name = subs.get("name", "")
    recent = subs.get("filings", {}).get("recent", {})
    periods: dict[str, dict] = {}
    entries = []
    for form, fdate, acc, rdate, pdoc in zip(
        recent.get("form", []),
        recent.get("filingDate", []),
        recent.get("accessionNumber", []),
        recent.get("reportDate", []),
        recent.get("primaryDocument", []),
    ):
        if form not in ("13F-HR", "13F-HR/A") or not rdate:
            continue
        entries.append(
            {
                "report_date": rdate,
                "filing_date": fdate,
                "form": form,
                "accession": acc,
                "primary_document": pdoc,
            }
        )
    entries.sort(key=lambda e: (e["report_date"], e["filing_date"], e["form"].endswith("/A")))
    for e in entries:
        p = periods.setdefault(e["report_date"], {"report_date": e["report_date"], "base": None, "amendments": []})
        if not e["form"].endswith("/A"):
            if p["base"] is None:  # 같은 분기 원본이 여러 번이면 첫 원본을 기준으로
                p["base"] = e
            else:
                p["amendments"].append(e)
        else:
            p["amendments"].append(e)
    out = [p for p in periods.values() if p["base"]]
    out.sort(key=lambda p: p["report_date"], reverse=True)
    return name, out


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def fetch_infotable(cik: str, accession: str) -> tuple[list[dict], str]:
    """공시 폴더의 information table XML 을 찾아 행을 파싱한다."""
    nodash = accession.replace("-", "")
    base = f"https://www.sec.gov/Archives/edgar/data/{int(cik)}/{nodash}"
    idx = http_get_json(f"{base}/index.json")
    time.sleep(SEC_SLEEP)
    items = [i["name"] for i in idx.get("directory", {}).get("item", [])]
    xmls = [n for n in items if n.lower().endswith(".xml") and n.lower() != "primary_doc.xml"]
    # 우선순위: 이름에 infotable 이 들어간 것 → 나머지
    xmls.sort(key=lambda n: (0 if "infotable" in n.lower() else 1, len(n)))
    rows: list[dict] = []
    used = ""
    for name in xmls:
        raw = http_get(f"{base}/{name}")
        time.sleep(SEC_SLEEP)
        # 루트 태그는 <informationTable> 또는 <ns1:informationTable> 형태로 온다
        if not re.search(r"<(\w+:)?informationTable\b", raw):
            continue
        root = ET.fromstring(raw)
        if _local(root.tag) != "informationTable":
            continue
        used = name
        for it in root:
            if _local(it.tag) != "infoTable":
                continue

            def g(*path: str) -> str:
                node = it
                for p in path:
                    node = next((c for c in node if _local(c.tag) == p), None)
                    if node is None:
                        return ""
                return (node.text or "").strip()

            rows.append(
                {
                    "issuer": g("nameOfIssuer"),
                    "title": g("titleOfClass"),
                    "cusip": g("cusip").upper(),
                    "value": g("value"),
                    "shares": g("shrsOrPrnAmt", "sshPrnamt"),
                    "share_type": g("shrsOrPrnAmt", "sshPrnamtType") or "SH",
                    "put_call": (g("putCall") or "").upper(),
                }
            )
        if rows:
            break
    if not rows:
        raise RuntimeError(f"정보 테이블을 찾지 못했습니다: {base}")
    return rows, used


def detect_value_unit(rows: list[dict]) -> tuple[int, float]:
    """<value> 가 달러인지 천달러($1,000s)인지 실제 숫자로 판정한다.

    13F XML 의 value 는 '보유 금액'(전체 금액)이다. 2023년 개정 이후 대부분 달러로
    기재되지만 오래된 양식을 따르는 운용사는 여전히 천달러로 쓴다.
    주식 수(SH)로 나눈 주당 환산가격의 중앙값을 보고 단위를 정한다:
      - 중앙값이 1달러 미만  → 천달러 단위
      - 그 외               → 달러 단위
    """
    prices = []
    for r in rows:
        try:
            v = float(r["value"] or 0)
            s = float(r["shares"] or 0)
        except ValueError:
            continue
        if r["share_type"] == "SH" and v > 0 and s > 0:
            prices.append(v / s)
    if not prices:
        return 1, 0.0
    med = statistics.median(prices)
    return (1000 if med < 1.0 else 1), round(med, 4)


def norm_rows(rows: list[dict], multiplier: int) -> dict[tuple[str, str], dict]:
    """CUSIP(+옵션 구분) 기준으로 중복 행을 합산한다."""
    agg: dict[tuple[str, str], dict] = {}
    for r in rows:
        try:
            value = float(r["value"] or 0) * multiplier
            shares = float(r["shares"] or 0)
        except ValueError:
            continue
        key = (r["cusip"], r["put_call"])
        cur = agg.setdefault(
            key,
            {
                "cusip": r["cusip"],
                "name": r["issuer"],
                "title": r["title"],
                "put_call": r["put_call"],
                "shares": 0.0,
                "value": 0.0,
                "share_type": r["share_type"],
            },
        )
        cur["shares"] += shares
        cur["value"] += value
    return agg


# ---------------------------------------------------------------------------
# 티커 매핑
# ---------------------------------------------------------------------------
def load_cache() -> dict:
    if CACHE_PATH.exists():
        try:
            return json.loads(CACHE_PATH.read_text("utf-8"))
        except json.JSONDecodeError:
            return {}
    return {}


def openfigi_map(cusips: list[str], cache: dict | None = None, us_only: bool = True) -> dict[str, dict]:
    """OpenFIGI 배치 조회 (10건/요청, 무키 25 req/min). 실패는 조용히 건너뛴다.

    cache 를 주면 배치마다 즉시 저장해 중간에 끊겨도 결과가 남는다.
    us_only=False 면 미국 거래소 필터 없이 조회한다(외국 상장 CUSIP: G/H/L/N/T…).
    """
    out: dict[str, dict] = {}
    batch = 10
    for i in range(0, len(cusips), batch):
        chunk = cusips[i : i + batch]
        jobs = []
        for c in chunk:
            job = {"idType": "ID_CUSIP", "idValue": c}
            if us_only:
                job["exchCode"] = "US"
            jobs.append(job)
        payload = json.dumps(jobs).encode()
        try:
            raw = http_get(
                "https://api.openfigi.com/v3/mapping",
                headers={"Content-Type": "application/json"},
                data=payload,
                timeout=40,
            )
            res = json.loads(raw)
        except Exception as e:  # noqa: BLE001 - 매핑 실패는 치명적이지 않다
            print(f"  [warn] OpenFIGI 배치 실패({len(chunk)}건): {e}")
            break
        for cusip, item in zip(chunk, res):
            data = (item or {}).get("data") or []
            pick = next(
                (d for d in data if d.get("marketSector") == "Equity"), data[0] if data else None
            )
            entry: dict = {"_none": True}
            if pick and pick.get("ticker"):
                entry = {
                    "ticker": pick["ticker"].replace("/", "."),
                    "name": pick.get("name") or "",
                    "type": pick.get("securityType") or "",
                }
            if not us_only:
                entry["_tried_global"] = True
            out[cusip] = entry
        print(f"  OpenFIGI {min(i + batch, len(cusips))}/{len(cusips)}")
        if cache is not None:
            cache.update(out)
            DATA_DIR.mkdir(exist_ok=True)
            CACHE_PATH.write_text(
                json.dumps(cache, ensure_ascii=False, indent=0, sort_keys=True), "utf-8"
            )
        time.sleep(OPENFIGI_SLEEP)
    return out


def build_ticker_lookup(agg_by_cusip: dict[str, dict], use_figi: bool) -> dict[str, dict]:
    cache = load_cache()
    cusip_names = {c: v["name"] for c, v in agg_by_cusip.items()}
    missing = [c for c in cusip_names if c and c not in cache]

    if missing and use_figi:
        print(f"  티커 조회 대상 {len(missing)}건 (캐시 {len(cache)}건)")
        cache.update(openfigi_map(missing, cache))
        # 아직 모르는 CUSIP 은 표시만 남겨 재조회 폭주를 막는다
        for c in missing:
            cache.setdefault(c, {"_none": True})
        DATA_DIR.mkdir(exist_ok=True)
        CACHE_PATH.write_text(json.dumps(cache, ensure_ascii=False, indent=0, sort_keys=True), "utf-8")

    # 2차: 미국 거래소 필터에서 빠진 외국 상장 종목은 전역 조회
    if use_figi:
        retry = [
            c
            for c in cusip_names
            if c in cache
            and not cache[c].get("ticker")
            and not cache[c].get("_tried_global")
        ]
        if retry:
            print(f"  외국 상장 종목 전역 조회 {len(retry)}건")
            cache.update(openfigi_map(retry, cache, us_only=False))
            CACHE_PATH.write_text(
                json.dumps(cache, ensure_ascii=False, indent=0, sort_keys=True), "utf-8"
            )

    lookup = {}
    for cusip, name in cusip_names.items():
        info = cache.get(cusip) or {}
        ticker = (CUSIP_OVERRIDES.get(cusip) or info.get("ticker") or "").upper()
        if not ticker:
            ticker = guess_ticker(name)
        lookup[cusip] = {
            "ticker": ticker,
            "name_ko": TICKER_KO.get(ticker, "") if ticker else "",
        }
    return lookup


def guess_ticker(issuer: str) -> str:
    up = re.sub(r"[^A-Z0-9 &.]", "", (issuer or "").upper())
    for key, tk in NAME_OVERRIDES.items():
        if up.startswith(key):
            return tk
    return ""


# ---------------------------------------------------------------------------
# 계산
# ---------------------------------------------------------------------------
def change_label(prev_sh: float, cur_sh: float) -> tuple[str, float | None]:
    if prev_sh <= 0 and cur_sh > 0:
        return "NEW", None
    if cur_sh <= 0 and prev_sh > 0:
        return "SOLD", None
    if cur_sh > prev_sh * 1.0005:
        return "ADD", (cur_sh / prev_sh - 1) * 100
    if cur_sh < prev_sh * 0.9995:
        return "REDUCE", (cur_sh / prev_sh - 1) * 100
    return "HOLD", 0.0


def quarter_label(report_date: str) -> str:
    y, m, _ = report_date.split("-")
    q = {"03": "Q1", "06": "Q2", "09": "Q3", "12": "Q4"}.get(m, "")
    return f"{y} {q}".strip()


def quarter_label_ko(report_date: str) -> str:
    y, m, _ = report_date.split("-")
    q = {"03": "1분기", "06": "2분기", "09": "3분기", "12": "4분기"}.get(m, "")
    return f"{y}년 {q}".strip()


def load_period(cik: str, period: dict) -> tuple[dict, int, float, list[str]]:
    """한 분기의 보유내역(원본 + 수정본 병합)을 만든다."""
    base = period["base"]
    rows, used = fetch_infotable(cik, base["accession"])
    unit, med = detect_value_unit(rows)
    agg = norm_rows(rows, unit)
    files = [used]
    for amd in period["amendments"]:
        arows, aused = fetch_infotable(cik, amd["accession"])
        aunit, _ = detect_value_unit(arows)
        aagg = norm_rows(arows, aunit)
        for key in aagg:  # 수정본에 담긴 종목만 교체, 나머지는 유지
            agg.pop(key, None)
        agg.update(aagg)
        files.append(aused)
    return agg, unit, med, files


def _norm_quarter(cik: str, period: dict) -> dict:
    """한 분기의 정보 테이블을 파싱해 정규화된 보유내역과 합계를 만든다."""
    agg, unit, med, files = load_period(cik, period)
    total = sum(r["value"] for r in agg.values())
    last = max([period["base"]] + period["amendments"], key=lambda f: f["filing_date"])
    positions = {}
    for key, r in agg.items():
        positions[key] = {
            "cusip": r["cusip"],
            "put_call": r["put_call"],
            "title": r["title"],
            "name": r["name"].title() if r["name"].isupper() else r["name"],
            "shares": int(round(r["shares"])),
            "value": int(round(r["value"])),
            "weight": round((r["value"] / total * 100) if total else 0.0, 2),
        }
    return {
        "report_date": period["report_date"],
        "quarter": quarter_label(period["report_date"]),
        "quarter_ko": quarter_label_ko(period["report_date"]),
        "filing_date": last["filing_date"],
        "form": last["form"],
        "accession": last["accession"],
        "amended": bool(period["amendments"]),
        "xml_file": ", ".join(files),
        "total_value": int(round(total)),
        "value_unit": "dollars" if unit == 1 else "thousands",
        "implied_median_price": med,
        "position_count": len([1 for r in agg.values() if r["shares"] > 0]),
        "positions": positions,
    }


def build_guru(guru: dict) -> tuple[dict, list[dict]]:
    """최신 분기 상세 + 최근 4분기 시계열을 만든다.

    변동(NEW/ADD/REDUCE/SOLD) 표시가 정확하도록 표시할 4개 분기보다
    한 분기 더 앞선 공시까지 읽어 기준점으로 쓴다.
    반환: (guru dict, [오래된 분기 → 최신 분기] 원본 positions 포함 목록)
    """
    cik = guru["cik"]
    print(f"- {guru['name_ko']} ({guru['name_en']}) CIK {cik}")
    sec_name, periods = quarterly_filings(cik)
    if not periods:
        raise RuntimeError(f"{cik}: 13F-HR 없음")

    need = HISTORY_QUARTERS + BASELINE_QUARTERS
    quarters = [_norm_quarter(cik, p) for p in periods[:need]]
    latest = quarters[0]
    prev = quarters[1] if len(quarters) > 1 else None
    cur = latest["positions"]
    prev_pos = prev["positions"] if prev else {}
    total = latest["total_value"]
    prev_total = prev["total_value"] if prev else 0.0

    holdings = []
    for key, r in cur.items():
        p = prev_pos.get(key)
        psh = p["shares"] if p else 0.0
        action, chg = change_label(psh, r["shares"])
        holdings.append(
            {
                "cusip": r["cusip"],
                "name": r["name"],
                "title": r["title"],
                "put_call": r["put_call"] or None,
                "shares": r["shares"],
                "value": r["value"],
                "weight": r["weight"],
                "prev_shares": psh,
                "prev_value": p["value"] if p else 0,
                "prev_weight": p["weight"] if p else 0,
                "action": action,
                "change_pct": round(chg, 2) if chg is not None else None,
                "change_shares": r["shares"] - psh,
            }
        )
    for key, p in prev_pos.items():
        if key in cur:
            continue
        holdings.append(
            {
                "cusip": p["cusip"],
                "name": p["name"],
                "title": p["title"],
                "put_call": p["put_call"] or None,
                "shares": 0.0,
                "value": 0.0,
                "weight": 0.0,
                "prev_shares": p["shares"],
                "prev_value": p["value"],
                "prev_weight": p["weight"],
                "action": "SOLD",
                "change_pct": -100.0,
                "change_shares": -p["shares"],
            }
        )
    holdings.sort(key=lambda h: h["value"], reverse=True)

    counts = {"NEW": 0, "ADD": 0, "REDUCE": 0, "HOLD": 0, "SOLD": 0}
    for h in holdings:
        counts[h["action"]] += 1

    # ---- 분기별 매매 카운트 (바로 앞 분기와 비교) ----
    asc = quarters[::-1]
    disp = asc[-HISTORY_QUARTERS:]
    disp_dates = [q["report_date"] for q in disp]
    for i, q in enumerate(asc):
        q["counts"] = None
        if i == 0:
            continue
        p = asc[i - 1]
        c = {"NEW": 0, "ADD": 0, "REDUCE": 0, "HOLD": 0, "SOLD": 0}
        for key, r in q["positions"].items():
            pp = p["positions"].get(key)
            a, _ = change_label(pp["shares"] if pp else 0.0, r["shares"])
            c[a] += 1
        for key in p["positions"]:
            if key not in q["positions"]:
                c["SOLD"] += 1
        q["counts"] = c

    # ---- 최근 4분기 시계열 (오래된 분기 → 최신) ----
    quarterly_history = []
    for i, q in enumerate(asc):
        if q["report_date"] not in disp_dates:
            continue
        p = asc[i - 1] if i > 0 else None
        top = sorted(q["positions"].values(), key=lambda r: -r["value"])[:TOP_HOLDINGS]
        quarterly_history.append(
            {
                "report_date": q["report_date"],
                "quarter": q["quarter"],
                "quarter_ko": q["quarter_ko"],
                "filing_date": q["filing_date"],
                "form": q["form"],
                "amended": q["amended"],
                "total_value": q["total_value"],
                "prev_total_value": p["total_value"] if p else None,
                "aum_change_pct": (
                    (q["total_value"] / p["total_value"] - 1) * 100
                    if (p and p["total_value"])
                    else None
                ),
                "position_count": q["position_count"],
                "counts": q["counts"],
                "top": [
                    {k: t[k] for k in ("cusip", "put_call", "name", "title", "shares", "value", "weight")}
                    for t in top
                ],
            }
        )

    def series_of(key: tuple[str, str]) -> dict:
        # quarterly_history 와 같은 순서(오래된 분기 → 최신)의 4개 값
        s = {"shares": [], "value": [], "weight": []}
        for q in disp:
            r = q["positions"].get(key)
            s["shares"].append(int(round(r["shares"])) if r else 0)
            s["value"].append(int(round(r["value"])) if r else 0)
            s["weight"].append(round(r["weight"], 2) if r else 0)
        return s

    for h in holdings:
        h["series"] = series_of((h["cusip"], h["put_call"] or ""))

    out = {
        **{k: guru[k] for k in ("slug", "name_ko", "name_en", "fund_ko", "fund_en", "cik")},
        "sec_name": sec_name,
        "report_date": latest["report_date"],
        "filing_date": latest["filing_date"],
        "form": latest["form"],
        "quarter": latest["quarter"],
        "quarter_ko": latest["quarter_ko"],
        "prev_report_date": prev["report_date"] if prev else None,
        "prev_quarter": prev["quarter"] if prev else None,
        "prev_quarter_ko": prev["quarter_ko"] if prev else None,
        "filing_url": (
            "https://www.sec.gov/Archives/edgar/data/"
            f"{int(cik)}/{latest['accession'].replace('-', '')}/"
        ),
        "total_value": total,
        "prev_total_value": prev_total,
        "aum_change_pct": ((total / prev_total - 1) * 100) if prev_total else None,
        "value_unit": latest["value_unit"],
        "implied_median_price": latest["implied_median_price"],
        "xml_file": latest["xml_file"],
        "prev_xml_file": prev["xml_file"] if prev else "",
        "amended": latest["amended"],
        "position_count": latest["position_count"],
        "counts": counts,
        "holdings": holdings,
        "quarterly_history": quarterly_history,
    }
    print(
        f"  {out['quarter']} · ${total/1e9:,.1f}B · {out['position_count']}종목 · "
        f"단위 {'달러' if latest['value_unit'] == 'dollars' else '천달러'} · "
        f"NEW {counts['NEW']} ADD {counts['ADD']} REDUCE {counts['REDUCE']} SOLD {counts['SOLD']} · "
        f"시계열 {len(quarterly_history)}분기"
    )
    return out, asc


def build_stock_history(
    guru_data: list[tuple[dict, list[dict]]], display_dates: list[str]
) -> dict[str, dict]:
    """종목별 최근 4분기 시계열.

    같은 종목의 클래스(A/C 등)는 CUSIP_ALIAS 로 한 줄로 합친다.
    저장 형태(용량을 아끼려고 분기 라벨은 meta.quarterly_totals 에 한 번만 둔다):

        "history": {
          "holder_counts": [분기별 보유 거장 수],       # display_dates 순서
          "total_values":  [분기별 합산 평가액($)],
          "holders": [{"slug": .., "shares": [4], "value": [4], "weight": [4]}]
        }

    거장별 NEW/ADD/REDUCE/SOLD 는 shares 배열의 앞 분기 비교로 화면에서 계산한다.
    """
    by_key: dict[str, dict] = {}
    for guru, asc in guru_data:
        for q in asc:
            date = q["report_date"]
            if date not in display_dates:
                continue
            for (cusip, put_call), r in q["positions"].items():
                key = CUSIP_ALIAS.get(cusip, cusip) + (("|" + put_call) if put_call else "")
                slot = by_key.setdefault(key, {})
                acc = slot.setdefault(guru["slug"], {})
                cur = acc.setdefault(date, {"shares": 0.0, "value": 0.0, "weight": 0.0})
                cur["shares"] += r["shares"]
                cur["value"] += r["value"]
                cur["weight"] += r["weight"]

    out: dict[str, dict] = {}
    for key, by_slug in by_key.items():
        holders = []
        for slug, dates in by_slug.items():
            shares = [int(round(dates.get(d, {}).get("shares", 0))) for d in display_dates]
            if not any(shares):
                continue
            holders.append(
                {
                    "slug": slug,
                    "shares": shares,
                    "value": [int(round(dates.get(d, {}).get("value", 0))) for d in display_dates],
                    "weight": [round(dates.get(d, {}).get("weight", 0), 2) for d in display_dates],
                }
            )
        if not holders:
            continue
        holders.sort(key=lambda h: (-h["value"][-1], -h["shares"][-1]))
        holder_counts, total_values = [], []
        for i in range(len(display_dates)):
            live = [h for h in holders if h["shares"][i] > 0]
            holder_counts.append(len(live))
            total_values.append(int(round(sum(h["value"][i] for h in live))))
        out[key] = {
            "holder_counts": holder_counts,
            "total_values": total_values,
            "holders": holders,
        }
    return out


def build_stocks(gurus: list[dict]) -> list[dict]:
    """종목 관점 집계: 몇 명이 들고 있는지, 누가 사고팔았는지."""
    ACTION_RANK = {"NEW": 4, "ADD": 3, "HOLD": 2, "REDUCE": 1, "SOLD": 0}
    buckets: dict[str, dict] = {}
    for g in gurus:
        for h in g["holdings"]:
            key = CUSIP_ALIAS.get(h["cusip"], h["cusip"]) + (
                "|" + h["put_call"] if h["put_call"] else ""
            )
            b = buckets.setdefault(
                key,
                {
                    "key": key,
                    "cusip": CUSIP_ALIAS.get(h["cusip"], h["cusip"]),
                    "name": h["name"],
                    "put_call": h["put_call"],
                    "holders": [],
                    "total_value": 0.0,
                    "holder_count": 0,
                },
            )
            b["holders"].append(
                {
                    "slug": g["slug"],
                    "guru": g["name_ko"],
                    "guru_en": g["name_en"],
                    "value": h["value"],
                    "weight": h["weight"],
                    "shares": h["shares"],
                    "action": h["action"],
                    "change_pct": h["change_pct"],
                    "_rank": ACTION_RANK[h["action"]],
                }
            )
    # 같은 거장이 여러 클래스(A/C 등)로 나눠 담은 경우 한 줄로 합친다
    for b in buckets.values():
        merged: dict[str, dict] = {}
        for h in b["holders"]:
            cur = merged.get(h["slug"])
            if cur is None:
                merged[h["slug"]] = dict(h)
                continue
            if h["_rank"] > cur["_rank"]:
                cur["action"] = h["action"]
                cur["change_pct"] = h["change_pct"]
                cur["_rank"] = h["_rank"]
            cur["value"] += h["value"]
            cur["weight"] += h["weight"]
            cur["shares"] += h["shares"]
        b["holders"] = list(merged.values())
        b["total_value"] = sum(h["value"] for h in b["holders"] if h["action"] != "SOLD")
        b["holder_count"] = len([h for h in b["holders"] if h["action"] != "SOLD"])
    stocks = []
    for b in buckets.values():
        holders = [h for h in sorted(b["holders"], key=lambda x: -x["value"]) if h["action"] != "SOLD"]
        sold_by = [h for h in b["holders"] if h["action"] == "SOLD"]
        stocks.append({**b, "holders": holders, "sold_by": sold_by,
                       "holder_count": len(holders)})
    stocks = [s for s in stocks if s["holder_count"] > 0 or s["sold_by"]]
    stocks.sort(key=lambda s: (-s["holder_count"], -s["total_value"]))
    return stocks


def attach_tickers(gurus: list[dict], stocks: list[dict]) -> None:
    """CUSIP → 티커/한글명을 붙인다 (모든 분기 종목 대상, 캐시 증분 갱신)."""
    names: dict[str, dict] = {}
    for g in gurus:
        for h in g["holdings"]:
            if h["cusip"]:
                names.setdefault(h["cusip"], {"name": h["name"]})
        for q in g.get("quarterly_history", []):
            for t in q.get("top", []):
                if t["cusip"]:
                    names.setdefault(t["cusip"], {"name": t["name"]})
    lookup = build_ticker_lookup(names, USE_FIGI)
    for g in gurus:
        for h in g["holdings"]:
            info = lookup.get(h["cusip"], {})
            h["ticker"] = info.get("ticker") or ""
            h["name_ko"] = info.get("name_ko") or ""
        for q in g.get("quarterly_history", []):
            for t in q.get("top", []):
                info = lookup.get(t["cusip"], {})
                t["ticker"] = info.get("ticker") or ""
                t["name_ko"] = info.get("name_ko") or ""
    for s in stocks:
        info = lookup.get(s["cusip"], {})
        s["ticker"] = info.get("ticker") or ""
        s["name_ko"] = info.get("name_ko") or ""


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-figi", action="store_true", help="OpenFIGI 신규 조회 생략")
    args = ap.parse_args()

    global USE_FIGI
    USE_FIGI = not args.no_figi

    DATA_DIR.mkdir(exist_ok=True)
    print(f"SEC EDGAR 13F 수집 시작 · {datetime.now(timezone.utc):%Y-%m-%d %H:%M} UTC")
    gurus = []
    guru_data: list[tuple[dict, list[dict]]] = []
    for guru in GURUS:
        try:
            out, asc = build_guru(guru)
            gurus.append(out)
            guru_data.append((out, asc))
        except Exception as e:  # noqa: BLE001 - 한 명 실패가 전체를 막지 않게
            print(f"  [error] {guru['slug']}: {e}")

    if not gurus:
        print("수집된 거장이 없습니다.", file=sys.stderr)
        return 1

    stocks = build_stocks(gurus)
    attach_tickers(gurus, stocks)

    # 종목별 최근 4분기 시계열(보유 거장 수·합산 평가액·거장별 변동)
    display_dates = sorted(
        {h["report_date"] for g in gurus for h in g.get("quarterly_history", [])}
    )[-HISTORY_QUARTERS:]
    stock_history = build_stock_history(guru_data, display_dates)
    for s in stocks:
        s["history"] = stock_history.get(
            s["key"], {"holder_counts": [], "total_values": [], "holders": []}
        )

    # 10명 합산 4분기 추이 (거장 수가 같은 분기끼리만 증감률 계산)
    totals_by_date: dict[str, dict] = {}
    for g in gurus:
        for h in g.get("quarterly_history", []):
            e = totals_by_date.setdefault(
                h["report_date"],
                {
                    "report_date": h["report_date"],
                    "quarter": h["quarter"],
                    "quarter_ko": h["quarter_ko"],
                    "total_value": 0.0,
                    "position_count": 0,
                    "gurus_count": 0,
                },
            )
            e["total_value"] += h["total_value"]
            e["position_count"] += h["position_count"]
            e["gurus_count"] += 1
    quarterly_totals = [totals_by_date[d] for d in sorted(totals_by_date)]
    for i, e in enumerate(quarterly_totals):
        p = quarterly_totals[i - 1] if i else None
        e["aum_change_pct"] = (
            (e["total_value"] / p["total_value"] - 1) * 100
            if (p and p["total_value"] and p["gurus_count"] == e["gurus_count"])
            else None
        )
    if quarterly_totals:
        print(
            "\n합산 추이: "
            + " → ".join(
                f"{e['quarter']} ${e['total_value']/1e9:,.1f}B" for e in quarterly_totals
            )
        )

    quarters = sorted({g["quarter"] for g in gurus})
    latest_quarter = max(quarters, key=lambda q: (q.split()[0], q.split()[-1]))
    payload = {
        "meta": {
            "updated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "quarter": latest_quarter,
            "quarter_ko": quarter_label_ko(
                max(g["report_date"] for g in gurus)
            ),
            "gurus": [
                {
                    "slug": g["slug"],
                    "name_ko": g["name_ko"],
                    "fund_ko": g["fund_ko"],
                    "quarter": g["quarter"],
                    "report_date": g["report_date"],
                }
                for g in gurus
            ],
            "total_value": sum(g["total_value"] for g in gurus),
            "gurus_count": len(gurus),
            "stock_count": len(stocks),
            "quarterly_totals": quarterly_totals,
            "source": "SEC EDGAR 13F-HR",
            "source_url": "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&type=13F-HR",
        },
        "gurus": gurus,
        "stocks": stocks,
    }

    out_path = DATA_DIR / "portfolios.json"
    # 공시 내용이 그대로면 파일을 건드리지 않는다 (불필요한 커밋·배포 방지)
    if out_path.exists():
        try:
            old = json.loads(out_path.read_text("utf-8"))
            old_ts = old.get("meta", {}).get("updated_at")
            probe = json.loads(json.dumps(payload))
            probe["meta"]["updated_at"] = old_ts
            if probe == old:
                print(f"\n변경 없음 — data/portfolios.json 유지 (마지막 갱신 {old_ts})")
                return 0
        except Exception:  # noqa: BLE001 - 깨진 파일이면 그냥 새로 쓴다
            pass

    out_path.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")), "utf-8"
    )
    (DATA_DIR / "meta.json").write_text(
        json.dumps(payload["meta"], ensure_ascii=False, indent=2), "utf-8"
    )
    size = out_path.stat().st_size
    print(
        f"\n저장 완료: data/portfolios.json ({size/1024:.0f} KB) · "
        f"거장 {len(gurus)}명 · 종목 {len(stocks)}개 · 최신분기 {latest_quarter}"
    )
    return 0


USE_FIGI = True

if __name__ == "__main__":
    sys.exit(main())
