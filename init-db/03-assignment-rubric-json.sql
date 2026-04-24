-- Idempotent patch: add assignment.rubric_json column on existing volumes.
-- Fresh volumes already have this column via 01-schema.sql; this file is a
-- no-op there and an in-place ALTER on volumes created before rubric support.

SET @current_db = DATABASE();

SET @sql = IF (
  EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = @current_db
      AND table_name = 'assignment'
      AND column_name = 'rubric_json'
  ),
  'SELECT 1',
  'ALTER TABLE assignment ADD COLUMN rubric_json JSON'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
