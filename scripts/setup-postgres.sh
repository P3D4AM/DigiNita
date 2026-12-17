#!/usr/bin/env bash
# ============================================================
# راه‌اندازی سرور PostgreSQL 16 (user-space، بدون نیاز به root)
# دیجی‌استور — دیتابیس روی پورت 54329
# مسیرها OUTSIDE پروژه هستند تا file-watcher خود Next تحریک نشود
# ============================================================
set -e

PG_HOME=/home/z/digistore-pg
PG_INSTALL=$PG_HOME/pginstall
PGDATA=$PG_HOME/pgdata
PG_PORT=54329
PG_BIN=$PG_INSTALL/bin

# ۱) اگر باینری‌ها هنوز کپی نشده‌اند، از venv موقت کپی کن
if [ ! -x "$PG_BIN/postgres" ]; then
  SRC=$(find /tmp -path "*/pgserver/pginstall/bin/postgres" 2>/dev/null | head -1)
  if [ -z "$SRC" ]; then
    echo "❌ باینری PostgreSQL پیدا نشد — ابتدا: uv venv /tmp/pgenv && uv pip install --python /tmp/pgenv/bin/python pgserver"
    exit 1
  fi
  mkdir -p "$PG_HOME"
  cp -r "$(dirname "$(dirname "$SRC")")" "$PG_INSTALL"
fi

# کتابخانه‌های runtime (نام‌های هش‌شده مثل libpq-*.so)
if [ ! -d "$PG_HOME/pgserver.libs" ]; then
  SRC_LIB=$(find /tmp -maxdepth 5 -type d -name "pgserver.libs" 2>/dev/null | head -1)
  [ -n "$SRC_LIB" ] && cp -r "$SRC_LIB" "$PG_HOME/pgserver.libs"
fi

export LD_LIBRARY_PATH="$PG_INSTALL/lib:$PG_HOME/pgserver.libs"

# ۲) initdb فقط بار اول
if [ ! -f "$PGDATA/PG_VERSION" ]; then
  echo "initdb در $PGDATA ..."
  mkdir -p "$PGDATA"
  "$PG_BIN/initdb" -D "$PGDATA" -U postgres -E UTF8 --locale=C.UTF-8 >/dev/null
  cat >> "$PGDATA/postgresql.conf" <<EOF
listen_addresses = '127.0.0.1'
port = $PG_PORT
max_connections = 100
shared_buffers = 128MB
EOF
fi

# ۳) اگر سرور در حال اجرا نیست، راه‌اندازی کن
if ! "$PG_BIN/pg_isready" -h 127.0.0.1 -p $PG_PORT -q 2>/dev/null; then
  echo "شروع PostgreSQL روی پورت $PG_PORT ..."
  "$PG_BIN/pg_ctl" -D "$PGDATA" -l "$PGDATA/server.log" -w start >/dev/null
else
  echo "PostgreSQL از قبل در حال اجراست ✓"
fi

# ۴) دیتابیس digistore
if ! "$PG_BIN/psql" -h 127.0.0.1 -p $PG_PORT -U postgres -lqt 2>/dev/null | cut -d'|' -f1 | grep -qw digistore; then
  "$PG_BIN/createdb" -h 127.0.0.1 -p $PG_PORT -U postgres digistore
  echo "دیتابیس digistore ساخته شد ✓"
else
  echo "دیتابیس digistore موجود است ✓"
fi

echo "✅ PostgreSQL آماده: postgresql://postgres@127.0.0.1:$PG_PORT/digistore"
