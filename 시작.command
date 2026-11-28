#!/bin/zsh
# SQL Dojo 실행: 이 파일을 더블클릭하면 로컬 서버가 켜지고 브라우저가 열립니다.
# 이 터미널 창을 닫으면 서버도 꺼집니다. (학습 진도는 progress/progress.json 에 남습니다)
cd "$(dirname "$0")" || exit 1
PORT=4455
URL="http://localhost:$PORT/"

if lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  echo "이미 실행 중입니다 → $URL"
  open "$URL"
  exit 0
fi

PY="$(command -v python3 || echo /usr/bin/python3)"
( sleep 1; open "$URL" ) &
exec "$PY" server.py "$PORT"
