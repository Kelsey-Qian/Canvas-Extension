SET @current_db = DATABASE();

SET @sql = IF (
  EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = @current_db
      AND table_name = 'course'
      AND column_name = 'piazza_enabled'
  ),
  'SELECT 1',
  'ALTER TABLE course ADD COLUMN piazza_enabled BOOLEAN'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = IF (
  EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = @current_db
      AND table_name = 'course'
      AND column_name = 'piazza_canvas_url'
  ),
  'SELECT 1',
  'ALTER TABLE course ADD COLUMN piazza_canvas_url VARCHAR(1024)'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql = IF (
  EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = @current_db
      AND table_name = 'course'
      AND column_name = 'piazza_last_synced'
  ),
  'SELECT 1',
  'ALTER TABLE course ADD COLUMN piazza_last_synced DATETIME'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
