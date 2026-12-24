# SQL Dojo

**Learn SQL by reading, running queries, solving problems, and explaining your reasoning.**

[한국어 안내](README.ko.md)

SQL Dojo is a personal SQL and database learning app with Korean and English content. It runs real PostgreSQL in your browser through [PGlite](https://pglite.dev/), with a fictional shop dataset, guided lessons, automatic grading, and spaced review. The core web app needs no PostgreSQL installation, account, or application backend.

This repository contains SQL Dojo only. It is independent of the CMU course archive and does not require that archive to run.

## What you can practice

- **36 beginner problems** with small tables and visible expected results.
- **Six learning tracks:** foundations, data analysis, data engineering, performance and indexes, DBA operations, and database internals.
- **Five lesson steps:** read → follow along → solve → work on paper → explain in English.
- A schema map, a dated study plan, spaced review, and a free SQL playground.
- Seven database simulators covering B+ trees, buffer pools, external sorting, hashing, serializability, ARIES recovery, and join cost.
- Korean/English switching, spoken-answer practice, and progress export/import.
- An optional Mac app with an integrated two-session PostgreSQL console for Docker-based exercises.

## Choose how to run it

| Mode | Requirements | Progress storage | Limits |
| --- | --- | --- | --- |
| Hosted website, including GitHub Pages | A current desktop browser | That browser's local storage | No integrated Docker console or automatic device sync |
| Local web app on macOS, Windows, or Linux | Python 3.10+ and a current desktop browser | Browser storage plus `progress/` files | Start the local server while studying |
| Optional native Mac app | macOS 13+; Swift 5.9+ tools to build | `~/Library/Application Support/SQL Dojo/` | Mac only; integrated two-session exercises also need Docker |

The web app uses WebAssembly and module workers. Other operating systems do not need a separate SQL engine. Browser, microphone, and speech-voice availability can vary; support across every OS/browser combination has not been verified. Windows and Linux native installers are not included.

## Run locally

Download and extract this repository, or clone it. Open a terminal **in the repository folder**, where `server.py` is located.

**macOS / Linux**

```sh
python3 server.py
```

**Windows — PowerShell or Command Prompt**

```powershell
py -3 server.py
```

If the Python launcher is unavailable but Python is on your PATH, use `python server.py` instead.

Open **[http://localhost:4455/](http://localhost:4455/)** in your browser. Keep the terminal open while using the app; press `Ctrl+C` to stop the server. There are no Python packages to install: the server uses the standard library.

On macOS, you can also double-click [`시작.command`](시작.command). That launcher uses macOS commands and is not a Windows/Linux launcher.

If port 4455 is in use, choose another port:

```sh
python3 server.py 4456
```

On Windows, use `py -3 server.py 4456`. Then open `http://localhost:4456/`. The server listens only on your own computer (`127.0.0.1`); it is not a public hosting server.

**Serve the app over HTTP or HTTPS.** Opening `index.html` directly with `file://` cannot load the database engine correctly.

## Publish with GitHub Pages

The deployment configuration is in [`.github/workflows/pages.yml`](.github/workflows/pages.yml). It runs on pushes to `main` and can also be run manually. A live website is not created just by having this workflow file locally.

1. Create an **empty GitHub repository** for SQL Dojo. Leave the generated README, license, and `.gitignore` options unchecked when publishing this existing repository.
2. Push the local `main` branch to that repository. For a public repository, GitHub Pages is available on GitHub Free; private-repository availability depends on the account plan.
3. In the repository, open **Settings → Pages → Build and deployment → Source**, and choose **GitHub Actions**.
4. Open **Actions**, select the workflow defined in `pages.yml`, and choose **Run workflow** on `main`. If an earlier push ran before Pages was enabled, run the workflow again after completing step 3.
5. Open the website URL shown by the deployment job or **Settings → Pages**. Subsequent pushes to `main` deploy automatically.

For an ordinary project repository, the address has the form `https://<owner>.github.io/<repository>/`. The app uses relative asset paths and hash routes, so it can run under the repository subpath without hard-coding an owner or repository name.

The workflow validates the Python server and publication exclusions on Windows, macOS, and Ubuntu before deployment. Pull requests run these checks without deploying. These automated checks are separate from testing the hosted app in each browser.

The workflow builds a dedicated `_site/` directory and deploys that output. Personal progress, native build output, the Python server, and development tools are not part of the website.

See GitHub's [custom Pages workflow guide](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) for repository settings and permissions.

### Build and preview the static website

From the repository root:

```sh
python3 tools/build_site.py
python3 -m http.server 8000 --bind 127.0.0.1 --directory _site
```

On Windows, replace `python3` with `py -3`. Open [http://localhost:8000/](http://localhost:8000/). This preview has the same browser-only progress storage as a hosted static website; it does not run the local progress API.

To preview a repository subpath, serve the parent directory of a staged `sql-dojo/` folder and open `/sql-dojo/`. The asset links do not need rewriting.

## Progress and practice data

| Item | Where it lives |
| --- | --- |
| Hosted/static website progress | Browser local storage for that site's origin |
| Local Python-server progress | Browser local storage and `progress/progress.json`; the previous file is `progress/progress.previous.json` |
| Mac-app progress | `~/Library/Application Support/SQL Dojo/` |
| Progress transfer | **Guide → Download a progress backup / Load a backup** in the app |
| Microphone recordings | Temporary memory in the current page; not saved with progress |

There is no account or automatic sync between the hosted site, local server, Mac app, or other devices. Export a JSON backup before changing browsers or clearing browser data. A different hostname or port can use a different browser-storage area.

The fictional **Hanbit Mart** practice database is recreated when the page loads. Lesson/problem runs use rollback for repeatable practice. Free-playground database edits are temporary and are separate from saved progress, notes, and SQL drafts.

The core SQL engine and lesson assets are bundled locally. Audio recording needs browser permission and a supported secure context, such as HTTPS or localhost. Speech voices are supplied by the browser or operating system.

## Optional Mac app

Install Swift 5.9+ tools, such as an appropriate Xcode/Command Line Tools installation, then run on a Mac:

```sh
bash macos/build.sh
```

Open `dist/SQL Dojo.app`, or build and open it with:

```sh
bash macos/build.sh --open
```

The build bundles the web app, lessons, and database engine. Rebuild after changing those files. It builds for the host architecture; it does not produce a universal Intel/Apple Silicon binary. The current script uses ad-hoc signing, so Developer ID signing and notarization for general Mac distribution are separate work.

The **Lab → Two-session console** uses the Mac app's bridge to Docker and real PostgreSQL. It is unavailable inside an ordinary browser. Web users can follow the relevant lessons in two external terminals with Docker; the rest of the web app does not require Docker.

## Development and checks

The web app is plain HTML, CSS, and JavaScript; no npm install or frontend bundler is needed. Use **Node.js 22+** for the existing verification tools and **Python 3.10+** for local serving and static-site generation.

Run from the repository root:

```sh
node tools/verify.mjs
node tools/verify-en.mjs
node tools/verify-sims.mjs
node tools/verify-store.mjs
python3 tools/test_web.py
```

For a focused SQL check:

```sh
node tools/verify.mjs --track easy
node tools/verify.mjs --track t1
```

An optional Docker integration check is available on macOS/Linux with a POSIX shell and Docker running:

```sh
node tools/verify-terminal.mjs
```

That check runs terminal exercises against a disposable PostgreSQL container. It refuses to run if a container named `pg-dojo` already exists, and cleans up the test container and volume it creates.

| Path | Purpose |
| --- | --- |
| `app/` | Screens, SQL worker/client, grading, progress, and simulators |
| `content/` | Lessons, exercises, fictional data, and English content |
| `vendor/pglite/` | Bundled PostgreSQL/WebAssembly engine and its license |
| `server.py` | Local-only web server and file-based progress API |
| `tools/` | Content checks and static-site generation |
| `macos/` | Optional Swift/AppKit/WebKit wrapper |
| `.github/workflows/pages.yml` | GitHub Pages build and deployment |

Generated `_site/`, personal `progress/`, and native build directories are excluded from version control. Keep personal progress backups outside the repository.

## License and credits

The bundled **PGlite 0.6.0** dependency is distributed under Apache-2.0; see [`vendor/pglite/LICENSE`](vendor/pglite/LICENSE) and [`vendor/pglite/VERSION.txt`](vendor/pglite/VERSION.txt).

No license has been assigned to the original SQL Dojo app code and learning content yet. The third-party license does not define the license for the rest of this repository.
