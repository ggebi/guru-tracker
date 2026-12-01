# 🦅 GURU 13F — 전설의 투자자 포트폴리오 트래커

워런 버핏, 빌 애크먼, 레이 달리오, 스탠리 드러켄밀러… **전설의 투자자 10인**이 미국 SEC에 제출하는
**13F-HR 공시 원문**을 직접 파싱해, 최신 분기 포트폴리오와 전분기 대비 변동을 보여주는 정적 웹 서비스입니다.

- 서버·DB·유료 API **0원** (SEC EDGAR 공개 데이터 + GitHub Pages)
- 빌드 도구 없음: `index.html` + `styles.css` + `app.js` + `data/portfolios.json`
- 데이터 갱신은 GitHub Actions가 주 2회 자동 수행

```
https://<계정>.github.io/guru-tracker/
```

---

## 무엇을 보여주나

| 화면 | 내용 |
| --- | --- |
| 요약 | 추적 거장 수, 이번 분기 총 주식 평가액, 커버 종목 수, 개별 포지션 수 |
| ⭐ 내 관심종목 | 브라우저에 저장되는 관심종목별 **보유 거장 수**, 이번 분기 **매수/매도 건수** 배지, 클릭 시 종목 크로스체크 |
| 거장 컨센서스 | ① 여러 거장이 **동시에 보유한 종목** ② 이번 분기 **가장 많이 사들인 종목**(신규+추가) ③ **가장 많이 줄이거나 전량 매도한 종목**(축소+매도) |
| 거장 카드 | 인물·운용사, **투자 스타일 배지**, 최신 분기·공시일, 총 평가액과 QoQ 변화, TOP3 비중, 신규/추가/축소/매도 건수 |
| 투자 스타일 필터 | `전체` / `가치·장기` / `매크로·멀티` / `성장·행동주의` 칩으로 거장 카드 그리드 즉시 필터링 |
| ⚔️ 거장 1:1 비교 | 두 거장의 총 평가액·보유 종목 수·TOP3 집중도, **공통 보유 종목**(비중·평가액·이번 분기 액션 나란히), **각자만의 TOP 5** |
| 거장 상세(드로어) | 상위 10종목 도넛 차트, `전체 보유 / 신규 매수 / 비중 확대 / 비중 축소 / 전량 매도` 탭, **비중·평가액·변동폭 정렬** 표, SEC 원문 링크 |
| 종목 크로스체크 | 한 종목을 **몇 명의 거장이, 각자 포트폴리오의 몇 %로, 얼마어치** 들고 있는지 나란히 비교 |
| 검색 | 티커(`NVDA`)·영문명(`Nvidia`)·한글명(`엔비디아`) 모두 검색, 키보드 `/` 단축키 |

13F 특성상 **분기 종료 후 45일**이 지나야 공시되므로, 화면의 데이터는 최대 약 1.5개월 전 스냅샷입니다.

---

## 관심종목·필터·비교 (v2)

- **⭐ 내 관심종목** — 히어로 바로 아래에서 관심종목별 거장 보유 현황을 봅니다.
  - 저장 위치: 브라우저 `localStorage` 키 `guru13f_watchlist_v1` (서버 전송 없음, 계정·보유 수량 같은 개인 정보는 저장하지 않음)
  - 첫 방문(localStorage가 비어 있을 때)에만 기본값 `NVDA, GOOGL, SNDK, TSLA, AAPL`을 채웁니다. 사용자가 모두 지우면 다시 채우지 않습니다.
  - 카드의 `★` 버튼, 검색 결과의 `☆/★`, 종목 크로스체크 모달의 `☆ 관심 추가 / ★ 관심 중` 어디서든 토글됩니다.
  - 같은 티커의 복수 주식 클래스는 합산하고 옵션 포지션은 제외해 집계합니다. 목록에 없는 티커는 `공시 데이터에 없는 티커`로 표시됩니다.
- **📉 매도 집중** — 컨센서스 세 번째 카드. `REDUCE`(축소)와 `SOLD`(전량 매도)를 종목 단위로 합산해
  줄인 거장 수 순으로 정렬하고, 축소 인원과 전량 매도 인원을 구분해 보여줍니다.
- **🧭 스타일 필터** — 거장 카드 그리드 상단 칩. 카드마다 스타일 배지가 붙고, 칩을 누르면 그리드가 즉시 필터링됩니다.
  - 가치·장기: 워런 버핏, 세스 클라만, 리루, 테리 스미스, 크리스 혼
  - 매크로·멀티: 레이 달리오, 스탠리 드러켄밀러, 데이비드 테퍼
  - 성장·행동주의: 체이스 콜먼, 빌 애크먼
- **⚔️ 1:1 비교** — 거장 섹션 상단 버튼. 두 거장을 드롭다운으로 고르면 요약·공통 보유·독자 TOP 5가 갱신됩니다.
  공통/독자 종목을 누르면 종목 크로스체크 모달이 비교 패널 위에 열립니다.
  기본값은 스탠리 드러켄밀러 vs 레이 달리오입니다(2026 Q3 데이터에서 공통 보유 27종목으로 가장 대비가 잘 보이는 조합).

---

## 추적 중인 거장 (2026-12-01 검증)

| # | 인물 | 운용사 | CIK | 최신 13F-HR |
| --- | --- | --- | --- | --- |
| 1 | 워런 버핏 | Berkshire Hathaway | `0001067983` | 2026 Q3 |
| 2 | 빌 애크먼 | Pershing Square | `0002026053` | 2026 Q3 |
| 3 | 스탠리 드러켄밀러 | Duquesne Family Office | `0001536411` | 2026 Q3 |
| 4 | 레이 달리오 | Bridgewater Associates | `0001350694` | 2026 Q3 |
| 5 | 데이비드 테퍼 | Appaloosa | `0001656456` | 2026 Q3 |
| 6 | 세스 클라만 | Baupost Group | `0001061768` | 2026 Q3 |
| 7 | 체이스 콜먼 | Tiger Global | `0001167483` | 2026 Q3 |
| 8 | 테리 스미스 | Fundsmith | `0001569205` | 2026 Q3 |
| 9 | 크리스 혼 | TCI Fund Management | `0001647251` | 2026 Q3 |
| 10 | 리루 | Himalaya Capital | `0001709323` | 2026 Q3 |

### 검증하면서 조정한 부분

- **마이클 버리 (Scion Asset Management, `0001649339`)** — 2025 Q3 공시 이후 13F 제출이 끊겨(등록 해지) 제외했습니다.
- **하워드 막스 (Oaktree, `0000949509`)** — 2026 Q2부터 `13F-HR` 대신 `13F-NT`(보유내역이 타 매니저 보고서로 통합)만 제출해
  자체 포트폴리오 공시가 없습니다. 그래서 최신 분기를 맞추기 위해 제외했습니다.
- **빌 애크먼** — 2026년부터 모회사 **Pershing Square Inc.(`0002026053`)** 가 13F-HR을 제출합니다. 상위 엔티티 CIK로 교체.
- 위 10인 모두 `https://data.sec.gov/submissions/CIK{cik}.json`에서 최신 `13F-HR`(2026-09-30 기준)을 직접 확인했습니다.

> 다른 인물로 바꾸고 싶으면 `scripts/fetch_13f.py` 의 `GURUS` 목록만 수정하면 됩니다.
> 13F-HR을 실제로 내는 CIK인지 꼭 확인하세요(`13F-NT`만 내는 CIK는 포트폴리오가 비어 보입니다).

---

## 데이터 엔진 (`scripts/fetch_13f.py`)

Python 3.11+ 표준 라이브러리만 사용합니다(`urllib`, `xml.etree`, `json`). 별도 설치 없음.

1. `data.sec.gov/submissions/CIK##########.json` → 분기별 `13F-HR`/`13F-HR/A` 목록
2. 최신 2개 분기의 공시 폴더 `.../index.json` → **information table XML** 자동 탐색
   (`infotable.xml`, `form13fInfoTable.xml`, `baupost13fq32026.xml` 등 이름이 제각각)
3. `<infoTable>` 행 파싱: `nameOfIssuer`, `titleOfClass`, `cusip`, `value`, `sshPrnamt`, `putCall`
4. **금액 단위 자동 판별** — 13F의 `<value>` 는 운용사에 따라 **달러** 또는 **천달러($1,000s)** 로 기재됩니다.
   주식수로 나눈 주당 환산가격의 중앙값이 1달러 미만이면 천달러로 보고 1,000을 곱합니다.
   (검증: 118개 중복 보유 CUSIP의 주당 환산가격이 거장 간 불일치 **0건**)
5. **수정본(13F-HR/A) 병합** — 수정본은 일부 종목만 담은 '부분 수정'이 흔합니다
   (예: Pershing Square 2026 Q2 수정본은 1개 종목만 포함). 원본을 기준으로 **수정본에 담긴 종목만 교체**합니다.
6. **CUSIP 단위 합산** — 같은 종목을 여러 서브매니저가 나눠 보고한 행을 합칩니다.
7. **옵션 분리** — `putCall`(CALL/PUT)은 주식과 별도 포지션으로 집계하고 화면에서 `CALL`/`PUT` 배지로 구분합니다.
8. **전분기 대비 변동** — 주식수 기준 `NEW`(신규) / `ADD`(추가, %변화) / `HOLD`(유지) / `REDUCE`(축소, %변화) / `SOLD`(전량 매도)
9. **티커 매핑** — [OpenFIGI](https://www.openfigi.com/api) 무키 API(10건/요청) + `data/cusip_map.json` 캐시 + 외국 상장 CUSIP 수동 보정.
   실패해도 캐시로 동작하며, 한글 종목명은 스크립트 안 `TICKER_KO` 사전에서 붙습니다.
10. 출력: `data/portfolios.json`(화면용 전체 데이터), `data/meta.json`(요약), `data/cusip_map.json`(티커 캐시)
    - 새 공시가 없어 결과가 동일하면 파일을 건드리지 않아 불필요한 커밋·배포가 생기지 않습니다.

### SEC 예절

- `User-Agent` 에 연락처를 넣습니다: `ggebi-guru-tracker/1.0 (contact@example.com)`
  → **배포 전 본인 이메일로 바꾸는 것을 권장합니다.** (SEC는 연락 불가 UA를 403으로 막습니다)
- 요청 간 0.25초 대기(초당 4건) — SEC 권고치는 초당 10건 이하입니다.
- OpenFIGI는 무키 분당 25건 한도에 맞춰 10건 배치당 2.6초 대기, 배치마다 캐시를 저장해 중단되어도 이어집니다.

### 로컬 실행

```bash
python3 scripts/fetch_13f.py            # 전체 갱신 (티커 신규 조회 포함)
python3 scripts/fetch_13f.py --no-figi  # 캐시된 티커만 사용 (빠름)

python3 -m http.server 8000             # http://localhost:8000
```

> `index.html` 을 `file://` 로 바로 열면 브라우저가 `fetch('./data/portfolios.json')` 을 막습니다. 간단한 웹 서버로 여세요.

---

## 배포 (GitHub Pages)

1. GitHub에서 **Public** 저장소를 만들고 이 폴더를 push 합니다.
2. 저장소 → **Settings → Pages → Build and deployment → Source: GitHub Actions** 로 변경합니다.
3. `.github/workflows/update-and-deploy.yml` 을 저장소에 올립니다.
   (GitHub App 토큰으로는 `.github/workflows/*.yml` push가 403으로 막히는 경우가 있어,
   웹 UI에서 **Add file → Create new file** 로 `update-and-deploy.yml` 을 붙여넣으면 됩니다.)
4. **Actions** 탭에서 `Update 13F data and deploy` → **Run workflow** 로 한 번 수동 실행합니다.
   - `scripts/fetch_13f.py` 실행 → `data/` 변경분 커밋 → Pages 배포
   - 이후 매주 **월·목 22:00 UTC**(화·금 07:00 KST) 자동 갱신

워크플로 권한은 `contents: write`(데이터 커밋), `pages: write`, `id-token: write`(Pages 배포) 입니다.

---

## 파일 구조

```
index.html                       화면 (상대경로 ./data/... → 루트/서브패스 모두 동작)
styles.css                       디자인 토큰·다크/라이트 테마·반응형
app.js                           렌더링·검색·드로어·모달·관심종목(localStorage)·스타일 필터·1:1 비교 (프레임워크 없음)
data/portfolios.json             거장 포트폴리오 + 종목 집계 (이 파일 하나로 전체 화면 구성)
data/meta.json                   갱신 시각·분기·총계 요약
data/cusip_map.json              CUSIP→티커 캐시 (증분 갱신)
scripts/fetch_13f.py             수집·파싱·계산 엔진 (표준 라이브러리)
.github/workflows/update-and-deploy.yml  자동 갱신 + Pages 배포
```

## 데이터에 대해

- 값은 13F 원문의 **보고 금액**이며, 시가총액이나 실시간 평가액이 아닙니다.
- 숏 포지션·공매도·현금·채권(일부)은 13F에 나오지 않습니다. 해외 상장 주식도 일부 누락될 수 있습니다.
- `SOLD`(전량 매도)는 "직전 분기에는 있었는데 이번 분기 보고서에 없는 종목"이라는 뜻입니다.
- 본 서비스는 **투자 권유가 아니며**, 투자 판단의 참고 자료입니다.

## 크레딧

데이터: [SEC EDGAR](https://www.sec.gov/edgar/searchedgar/companysearch) 13F-HR 공시 원문 ·
티커 매핑: [OpenFIGI](https://www.openfigi.com/) · made by [@ggebi](https://github.com/ggebi)

MIT License
