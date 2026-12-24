# SQL Dojo

**읽고, SQL을 실행하고, 문제를 풀고, 자신의 말로 설명하며 배우는 학습 도구입니다.**

[English](README.md)

SQL Dojo는 한국어·영어로 SQL과 데이터베이스를 공부하는 개인 학습 앱입니다. [PGlite](https://pglite.dev/)를 통해 실제 PostgreSQL이 브라우저 안에서 실행되며, 가상 쇼핑몰 데이터, 단계별 레슨, 자동 채점과 간격 반복 복습을 제공합니다. 핵심 웹 기능에는 PostgreSQL 설치, 계정, 별도의 앱 백엔드가 필요하지 않습니다.

이 저장소에는 SQL Dojo만 들어 있습니다. CMU 강의 자료 아카이브에서 분리된 독립 프로젝트이며, 그 아카이브 없이 실행할 수 있습니다.

## 학습 기능

- 작은 표와 기대 결과를 함께 보며 푸는 **기초 문제 36개**
- **6개 트랙:** 기초, 데이터 분석, 데이터 엔지니어링, 성능·인덱스, DBA 운영, 데이터베이스 내부 원리
- **5단계 레슨:** 읽기 → 따라하기 → 풀기 → 종이 → 영어로 설명하기
- 스키마 지도, 날짜별 학습 플랜, 간격 반복 복습, 자유 SQL 놀이터
- B+ 트리, 버퍼 풀, 외부 정렬, 해싱, 직렬 가능성, ARIES 복구, 조인 비용을 다루는 시뮬레이터 7종
- 한국어·영어 전환, 말하기 연습, 학습 진도 내보내기·불러오기
- Docker 실습용 두 세션 PostgreSQL 콘솔이 포함된 선택적인 Mac 앱

## 실행 방식 선택

| 방식 | 필요한 환경 | 진도 저장 위치 | 제한 |
| --- | --- | --- | --- |
| GitHub Pages 등 웹사이트 | 최신 데스크톱 브라우저 | 해당 브라우저의 로컬 저장소 | 통합 Docker 콘솔 및 기기 간 자동 동기화 없음 |
| macOS·Windows·Linux 로컬 웹 | Python 3.10 이상, 최신 데스크톱 브라우저 | 브라우저 저장소 + `progress/` 파일 | 학습 중 로컬 서버를 켜 두어야 함 |
| 선택적인 Mac 앱 | macOS 13 이상; 빌드 시 Swift 5.9 이상 | `~/Library/Application Support/SQL Dojo/` | Mac 전용; 통합 두 세션 실습에는 Docker도 필요 |

웹 앱은 WebAssembly와 모듈 워커를 사용합니다. 운영체제마다 별도의 SQL 엔진을 설치할 필요는 없습니다. 브라우저, 마이크, 음성 지원은 환경에 따라 다르며, 모든 운영체제·브라우저 조합의 동작을 검증한 것은 아닙니다. Windows·Linux 설치형 앱은 포함되어 있지 않습니다.

## 내 컴퓨터에서 실행

저장소를 내려받아 압축을 풀거나 복제한 뒤, **`server.py`가 있는 저장소 폴더에서** 터미널을 엽니다.

**macOS / Linux**

```sh
python3 server.py
```

**Windows — PowerShell 또는 명령 프롬프트**

```powershell
py -3 server.py
```

Python 실행기가 없지만 Python이 PATH에 등록되어 있다면 `python server.py`를 사용합니다.

브라우저에서 **[http://localhost:4455/](http://localhost:4455/)** 를 엽니다. 사용하는 동안 터미널을 켜 두고, 종료할 때는 `Ctrl+C`를 누릅니다. Python 표준 라이브러리만 사용하므로 추가 패키지를 설치할 필요가 없습니다.

macOS에서는 [`시작.command`](시작.command)를 더블클릭해도 됩니다. 이 파일은 macOS 명령을 사용하므로 Windows·Linux용 실행 파일은 아닙니다.

4455 포트를 이미 사용하고 있다면 다른 포트를 지정합니다.

```sh
python3 server.py 4456
```

Windows에서는 `py -3 server.py 4456`을 사용합니다. 이후 `http://localhost:4456/`을 엽니다. 서버는 자신의 컴퓨터(`127.0.0.1`)에서만 접속할 수 있으며, 인터넷 공개용 서버가 아닙니다.

**HTTP 또는 HTTPS로 접속해야 합니다.** `index.html`을 더블클릭해 `file://`로 열면 데이터베이스 엔진을 정상적으로 불러올 수 없습니다.

## GitHub Pages로 공개

배포 설정은 [`.github/workflows/pages.yml`](.github/workflows/pages.yml)에 있습니다. `main` 브랜치에 push하면 실행되며, 수동 실행도 가능합니다. 로컬에 이 파일이 있다고 웹사이트가 이미 공개된 것은 아닙니다.

1. GitHub에 SQL Dojo용 **빈 저장소**를 만듭니다. 기존 로컬 저장소를 올릴 때는 GitHub의 README·라이선스·`.gitignore` 자동 생성 옵션을 선택하지 않습니다.
2. 로컬 `main` 브랜치를 해당 저장소로 push합니다. 공개 저장소는 GitHub Free에서 Pages를 사용할 수 있고, 비공개 저장소 지원 여부는 계정 요금제에 따라 다릅니다.
3. 저장소의 **Settings → Pages → Build and deployment → Source**에서 **GitHub Actions**를 선택합니다.
4. **Actions**에서 `pages.yml`에 정의된 워크플로를 선택하고, `main` 브랜치의 **Run workflow**를 실행합니다. Pages를 활성화하기 전에 첫 push가 실행되었다면 3단계 이후 워크플로를 다시 실행합니다.
5. 배포 작업 또는 **Settings → Pages**에 표시된 웹사이트 주소를 엽니다. 이후 `main`에 push하면 자동으로 다시 배포됩니다.

일반적인 프로젝트 저장소의 주소는 `https://<owner>.github.io/<repository>/` 형식입니다. 앱은 상대 자원 경로와 해시 라우팅을 사용하므로, 소스에 계정명이나 저장소 이름을 고정하지 않고 저장소 하위 경로에서 실행할 수 있습니다.

워크플로는 배포 전에 Windows·macOS·Ubuntu에서 Python 서버와 공개 대상 제외 규칙을 검사합니다. 풀 리퀘스트에서도 같은 검사를 실행하지만 배포하지는 않습니다. 이 자동 검사는 각 브라우저에서 공개된 앱의 동작을 확인하는 검사와는 별개입니다.

워크플로는 배포용 `_site/` 폴더를 만든 뒤 그 결과물만 공개합니다. 개인 진도, Mac 빌드 결과, Python 서버, 개발 도구는 웹사이트에 포함되지 않습니다.

저장소 설정과 권한은 GitHub의 [사용자 지정 Pages 워크플로 안내](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)를 참고하세요.

### 정적 웹사이트 빌드·미리보기

저장소 최상위 폴더에서 실행합니다.

```sh
python3 tools/build_site.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory _site
```

Windows에서는 `python3` 대신 `py -3`을 사용합니다. [http://localhost:8000/](http://localhost:8000/)을 엽니다. 이 미리보기는 공개된 정적 웹사이트와 마찬가지로 브라우저에만 진도를 저장하며, 로컬 진도 API를 실행하지 않습니다.

저장소 하위 경로를 시험하려면 생성한 사이트를 `sql-dojo/` 폴더에 두고 그 상위 폴더를 서버로 제공한 뒤 `/sql-dojo/`로 접속합니다. 자원 경로를 수정할 필요는 없습니다.

## 진도와 실습 데이터

| 항목 | 저장 위치 |
| --- | --- |
| 공개·정적 웹사이트의 진도 | 해당 사이트 출처의 브라우저 로컬 저장소 |
| Python 로컬 서버의 진도 | 브라우저 저장소와 `progress/progress.json`; 직전 파일은 `progress/progress.previous.json` |
| Mac 앱의 진도 | `~/Library/Application Support/SQL Dojo/` |
| 진도 옮기기 | 앱의 **학습법 → 진도 백업 내려받기 / 백업 불러오기** |
| 마이크 녹음 | 현재 페이지의 임시 메모리; 진도 파일에 저장하지 않음 |

계정이나 자동 동기화 기능은 없습니다. 웹사이트, 로컬 서버, Mac 앱, 다른 기기의 진도는 자동으로 합쳐지지 않습니다. 브라우저를 바꾸거나 브라우저 데이터를 삭제하기 전에 JSON 백업을 내보내세요. 호스트명이나 포트가 달라지면 브라우저 저장 영역도 달라질 수 있습니다.

가상의 **Hanbit Mart** 실습 데이터베이스는 페이지를 불러올 때 다시 만들어집니다. 레슨·문제 실행은 반복 연습을 위해 롤백하며, 자유 놀이터에서 바꾼 데이터베이스 내용은 임시 데이터입니다. 저장되는 진도·메모·작성 중 SQL과는 별개입니다.

핵심 SQL 엔진과 레슨 자원은 로컬에 포함됩니다. 녹음에는 브라우저 권한과 HTTPS 또는 localhost 등 지원되는 보안 환경이 필요합니다. 읽어 주기 음성은 브라우저 또는 운영체제가 제공합니다.

## 선택적인 Mac 앱

적절한 Xcode 또는 Command Line Tools 등을 통해 Swift 5.9 이상을 설치한 뒤, Mac에서 실행합니다.

```sh
bash macos/build.sh
```

`dist/SQL Dojo.app`을 열거나, 빌드 후 바로 실행합니다.

```sh
bash macos/build.sh --open
```

빌드 결과에는 웹 화면, 레슨과 데이터베이스 엔진이 포함됩니다. 해당 파일을 수정하면 다시 빌드해야 합니다. 현재 스크립트는 빌드한 Mac의 아키텍처를 대상으로 하며, Intel·Apple Silicon 공용 바이너리를 만들지 않습니다. 임시(ad-hoc) 서명을 사용하므로, 일반 사용자용 Mac 배포를 위한 Developer ID 서명과 공증은 별도 작업입니다.

**실험실 → 두 세션 콘솔**은 Mac 앱의 연결 기능을 통해 Docker의 실제 PostgreSQL을 사용합니다. 일반 브라우저 안에서는 사용할 수 없습니다. 웹 사용자는 관련 레슨을 따라 외부 터미널 두 개와 Docker로 실습할 수 있습니다. 그 밖의 핵심 웹 기능에는 Docker가 필요하지 않습니다.

## 개발과 검증

웹 앱은 HTML·CSS·JavaScript로 구성되며, npm 설치나 프런트엔드 번들러가 필요하지 않습니다. 기존 검증 도구에는 **Node.js 22 이상**, 로컬 서버와 정적 사이트 생성에는 **Python 3.10 이상**을 사용합니다.

저장소 최상위 폴더에서 실행합니다.

```sh
node tools/verify.mjs
node tools/verify-en.mjs
node tools/verify-sims.mjs
node tools/verify-store.mjs
python3 tools/test_web.py
```

특정 SQL 문제만 검사할 수도 있습니다.

```sh
node tools/verify.mjs --track easy
node tools/verify.mjs --track t1
```

POSIX 셸과 실행 중인 Docker가 있는 macOS·Linux에서는 선택적으로 통합 검사를 실행할 수 있습니다.

```sh
node tools/verify-terminal.mjs
```

이 검사는 임시 PostgreSQL 컨테이너에서 터미널 실습을 실행합니다. `pg-dojo`라는 컨테이너가 이미 있으면 실행을 거부하며, 검사에서 만든 컨테이너와 볼륨은 종료 시 정리합니다.

| 경로 | 역할 |
| --- | --- |
| `app/` | 화면, SQL 워커·클라이언트, 채점, 진도, 시뮬레이터 |
| `content/` | 레슨, 문제, 가상 데이터, 영어 콘텐츠 |
| `vendor/pglite/` | 포함된 PostgreSQL/WebAssembly 엔진과 라이선스 |
| `server.py` | 로컬 전용 웹 서버와 파일 진도 API |
| `tools/` | 콘텐츠 검사와 정적 사이트 생성 |
| `macos/` | 선택적인 Swift/AppKit/WebKit 앱 |
| `.github/workflows/pages.yml` | GitHub Pages 빌드·배포 |

생성된 `_site/`, 개인 `progress/`, Mac 빌드 폴더는 버전 관리에서 제외됩니다. 개인 진도 백업 파일은 저장소 밖에 보관하세요.

## 라이선스와 출처

포함된 **PGlite 0.6.0**은 Apache-2.0으로 배포됩니다. [`vendor/pglite/LICENSE`](vendor/pglite/LICENSE)와 [`vendor/pglite/VERSION.txt`](vendor/pglite/VERSION.txt)를 참고하세요.

직접 작성한 SQL Dojo 앱 코드와 학습 콘텐츠에는 아직 라이선스를 지정하지 않았습니다. 외부 라이브러리의 라이선스가 저장소 전체에 적용되는 것은 아닙니다.
