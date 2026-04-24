#!/bin/sh
set -eu

DB_HOST="${MYSQL_HOST:-db}"
DB_PORT="${MYSQL_PORT:-3306}"
DB_NAME="${MYSQL_DATABASE:-chatbot_db}"
DB_USER="${MYSQL_USER:-chatbot_user}"
DB_PASSWORD="${MYSQL_PASSWORD:-chatbot_pass}"

export MYSQL_PWD="$DB_PASSWORD"

# Wait until MySQL accepts connections before checking the schema state.
echo "Waiting for MySQL at ${DB_HOST}:${DB_PORT}..."
until mysqladmin ping -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" --silent; do
  sleep 2
done

MISSING_CORE_TABLES="$(mysql -N -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='${DB_NAME}' AND table_name IN ('app_user','todo_item','chat_session','document_chunk','sync_checkpoint');")"

# Apply the extension schema only when the expected core tables are absent.
if [ "$MISSING_CORE_TABLES" != "5" ]; then
  echo "Applying extension-first schema patch to ${DB_NAME}..."
  mysql --force -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" < /schema/01-schema.sql
  echo "Schema bootstrap finished."
else
  echo "Detected existing extension schema. Skipping bootstrap."
fi

if [ -f /schema/02-course-contact-fields.sql ]; then
  echo "Applying course contact metadata patch to ${DB_NAME}..."
  mysql --force -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" < /schema/02-course-contact-fields.sql
fi

if [ -f /schema/03-course-piazza-fields.sql ]; then
  echo "Applying course Piazza metadata patch to ${DB_NAME}..."
  mysql --force -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" < /schema/03-course-piazza-fields.sql
fi

if [ -f /schema/03-assignment-rubric-json.sql ]; then
  echo "Applying assignment rubric_json patch to ${DB_NAME}..."
  mysql --force -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" < /schema/03-assignment-rubric-json.sql
fi
