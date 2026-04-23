SET @current_db = DATABASE();

SET @sql = IF (
  EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = @current_db
      AND table_name = 'course'
      AND column_name = 'instructor_name'
  ),
  'SELECT 1',
  'ALTER TABLE course ADD COLUMN instructor_name VARCHAR(255)'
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
      AND column_name = 'instructor_email'
  ),
  'SELECT 1',
  'ALTER TABLE course ADD COLUMN instructor_email VARCHAR(512)'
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
      AND column_name = 'ta_name'
  ),
  'SELECT 1',
  'ALTER TABLE course ADD COLUMN ta_name VARCHAR(255)'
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
      AND column_name = 'ta_email'
  ),
  'SELECT 1',
  'ALTER TABLE course ADD COLUMN ta_email VARCHAR(512)'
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
      AND column_name = 'preferred_contact_method'
  ),
  'SELECT 1',
  'ALTER TABLE course ADD COLUMN preferred_contact_method VARCHAR(100)'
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
      AND column_name = 'preferred_contact_notes'
  ),
  'SELECT 1',
  'ALTER TABLE course ADD COLUMN preferred_contact_notes VARCHAR(2000)'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
