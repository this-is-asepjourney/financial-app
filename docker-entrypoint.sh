#!/bin/sh
set -e

export HOME=/tmp
export NPM_CONFIG_CACHE=/tmp/.npm

strip_quotes() {
  val="$1"
  val="${val#\"}"
  val="${val%\"}"
  val="${val#\'}"
  val="${val%\'}"
  printf '%s' "$val"
}

if [ -n "$DATABASE_URL" ]; then
  DATABASE_URL="$(strip_quotes "$DATABASE_URL")"
fi
if [ -n "$NEXTAUTH_URL" ]; then
  NEXTAUTH_URL="$(strip_quotes "$NEXTAUTH_URL")"
fi
if [ -n "$NEXTAUTH_SECRET" ]; then
  NEXTAUTH_SECRET="$(strip_quotes "$NEXTAUTH_SECRET")"
fi

# Construct DATABASE_URL if missing
if [ -z "$DATABASE_URL" ]; then
  if [ -n "$POSTGRES_URL" ]; then
    DATABASE_URL="$(strip_quotes "$POSTGRES_URL")"
  elif [ -n "$MYSQL_URL" ]; then
    DATABASE_URL="$(strip_quotes "$MYSQL_URL")"
  elif [ -n "$DB_HOST" ] && [ -n "$DB_DATABASE" ]; then
    DB_CONN_CLEAN="$(printf '%s' "${DB_CONNECTION:-postgres}" | tr '[:upper:]' '[:lower:]')"
    DB_USER_VAL="${DB_USERNAME:-${DB_USER:-fadb}}"
    DB_PASS_VAL="${DB_PASSWORD:-}"
    case "$DB_CONN_CLEAN" in
      mysql|mariadb)
        DB_PORT_VAL="${DB_PORT:-3306}"
        DATABASE_URL="mysql://${DB_USER_VAL}:${DB_PASS_VAL}@${DB_HOST}:${DB_PORT_VAL}/${DB_DATABASE}"
        ;;
      *)
        DB_PORT_VAL="${DB_PORT:-5432}"
        DATABASE_URL="postgresql://${DB_USER_VAL}:${DB_PASS_VAL}@${DB_HOST}:${DB_PORT_VAL}/${DB_DATABASE}"
        ;;
    esac
  fi
fi

# Normalize SQLAlchemy / MariaDB protocols for Prisma compatibility
case "$DATABASE_URL" in
  mysql+pymysql://*)
    DATABASE_URL="mysql://${DATABASE_URL#mysql+pymysql://}"
    ;;
  mysql+mysqldb://*)
    DATABASE_URL="mysql://${DATABASE_URL#mysql+mysqldb://}"
    ;;
  mariadb://*)
    DATABASE_URL="mysql://${DATABASE_URL#mariadb://}"
    ;;
  postgresql+psycopg2://*)
    DATABASE_URL="postgresql://${DATABASE_URL#postgresql+psycopg2://}"
    ;;
  postgresql+psycopg://*)
    DATABASE_URL="postgresql://${DATABASE_URL#postgresql+psycopg://}"
    ;;
  postgres://*)
    DATABASE_URL="postgresql://${DATABASE_URL#postgres://}"
    ;;
esac

export DATABASE_URL NEXTAUTH_URL NEXTAUTH_SECRET

# Auto-detect Prisma datasource provider from DATABASE_URL
TARGET_PROVIDER=""
case "$DATABASE_URL" in
  postgresql://*)
    TARGET_PROVIDER="postgresql"
    ;;
  mysql://*)
    TARGET_PROVIDER="mysql"
    ;;
esac

if [ -n "$TARGET_PROVIDER" ] && [ -f "prisma/schema.prisma" ]; then
  CURRENT_PROVIDER="$(sed -n 's/^[[:space:]]*provider[[:space:]]*=[[:space:]]*"\(mysql\|postgresql\)".*/\1/p' prisma/schema.prisma | head -n 1)"
  if [ -n "$CURRENT_PROVIDER" ] && [ "$CURRENT_PROVIDER" != "$TARGET_PROVIDER" ]; then
    echo "[Entrypoint] Switching Prisma datasource provider from '$CURRENT_PROVIDER' to '$TARGET_PROVIDER'..."
    sed -i "s/provider *= *\"\(mysql\|postgresql\)\"/provider = \"$TARGET_PROVIDER\"/" prisma/schema.prisma
    ./node_modules/.bin/prisma generate
  fi
fi

# Sync database schema with retry
if [ -n "$DATABASE_URL" ] && [ "${SKIP_DB_PUSH:-false}" != "true" ]; then
  echo "[Entrypoint] Syncing Prisma schema with database..."
  MAX_ATTEMPTS=10
  ATTEMPT=1
  SYNC_OK=0
  while [ "$ATTEMPT" -le "$MAX_ATTEMPTS" ]; do
    if [ -d "prisma/migrations" ] && [ -n "$(ls -A prisma/migrations 2>/dev/null)" ]; then
      if ./node_modules/.bin/prisma migrate deploy; then
        SYNC_OK=1
        break
      fi
    else
      if ./node_modules/.bin/prisma db push --skip-generate; then
        SYNC_OK=1
        break
      fi
    fi
    echo "[Entrypoint] Database not ready or sync failed (attempt $ATTEMPT/$MAX_ATTEMPTS), retrying in 3s..."
    ATTEMPT=$((ATTEMPT + 1))
    sleep 3
  done

  if [ "$SYNC_OK" -ne 1 ]; then
    echo "[Entrypoint] WARNING: Could not sync Prisma schema after $MAX_ATTEMPTS attempts. Starting server anyway..."
  fi
fi

exec ./node_modules/.bin/next start -H "${HOSTNAME:-0.0.0.0}" -p "${PORT:-3000}"
