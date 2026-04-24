USE chatbot_db;

-- Core user identity and extension preference tables.
CREATE TABLE IF NOT EXISTS app_user (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    canvas_id BIGINT NOT NULL UNIQUE,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    api_token VARCHAR(512),
    last_login DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS extension_preference (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL UNIQUE,
    theme VARCHAR(50) DEFAULT 'light',
    sidebar_collapsed BOOLEAN DEFAULT FALSE,
    chat_expanded BOOLEAN DEFAULT TRUE,
    reminders_enabled BOOLEAN DEFAULT TRUE,
    popup_reminders_enabled BOOLEAN DEFAULT TRUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_extension_preference_user
        FOREIGN KEY (user_id) REFERENCES app_user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS course (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    canvas_course_id BIGINT NOT NULL UNIQUE,
    course_name VARCHAR(255) NOT NULL,
    course_code VARCHAR(100),
    term_name VARCHAR(255),
    instructor_name VARCHAR(255),
    instructor_email VARCHAR(512),
    ta_name VARCHAR(255),
    ta_email VARCHAR(512),
    preferred_contact_method VARCHAR(100),
    preferred_contact_notes VARCHAR(2000),
    piazza_enabled BOOLEAN,
    piazza_canvas_url VARCHAR(1024),
    piazza_last_synced DATETIME,
    last_synced DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS enrollment (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    course_id BIGINT NOT NULL,
    canvas_enrollment_id BIGINT,
    role VARCHAR(50) NOT NULL,
    workflow_state VARCHAR(50) DEFAULT 'active',
    last_synced DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_enrollment_user
        FOREIGN KEY (user_id) REFERENCES app_user(id) ON DELETE CASCADE,
    CONSTRAINT fk_enrollment_course
        FOREIGN KEY (course_id) REFERENCES course(id) ON DELETE CASCADE,
    CONSTRAINT uk_enrollment_user_course UNIQUE KEY (user_id, course_id)
);

CREATE TABLE IF NOT EXISTS assignment (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    course_id BIGINT NOT NULL,
    canvas_assignment_id BIGINT NOT NULL,
    title VARCHAR(500) NOT NULL,
    description TEXT,
    due_at DATETIME,
    points_possible DECIMAL(10, 2),
    submission_status VARCHAR(50),
    html_url VARCHAR(512),
    rubric_json JSON,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_assignment_course
        FOREIGN KEY (course_id) REFERENCES course(id) ON DELETE CASCADE,
    CONSTRAINT uk_assignment_course_canvas UNIQUE KEY (course_id, canvas_assignment_id)
);

-- Productivity tables for tags, todos, and reminders.
CREATE TABLE IF NOT EXISTS tag (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    tag_name VARCHAR(100) NOT NULL,
    color_hex VARCHAR(7) DEFAULT '#2563eb',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_tag_user
        FOREIGN KEY (user_id) REFERENCES app_user(id) ON DELETE CASCADE,
    CONSTRAINT uk_tag_user_name UNIQUE KEY (user_id, tag_name)
);

CREATE TABLE IF NOT EXISTS todo_item (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    course_id BIGINT,
    assignment_id BIGINT,
    source_type VARCHAR(50) NOT NULL,
    title VARCHAR(255) NOT NULL,
    details TEXT,
    status VARCHAR(50) DEFAULT 'pending',
    priority VARCHAR(50) DEFAULT 'medium',
    due_at DATETIME,
    reminder_enabled BOOLEAN DEFAULT TRUE,
    completed_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_todo_user
        FOREIGN KEY (user_id) REFERENCES app_user(id) ON DELETE CASCADE,
    CONSTRAINT fk_todo_course
        FOREIGN KEY (course_id) REFERENCES course(id) ON DELETE SET NULL,
    CONSTRAINT fk_todo_assignment
        FOREIGN KEY (assignment_id) REFERENCES assignment(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS todo_item_tag (
    todo_item_id BIGINT NOT NULL,
    tag_id BIGINT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (todo_item_id, tag_id),
    CONSTRAINT fk_todo_tag_todo
        FOREIGN KEY (todo_item_id) REFERENCES todo_item(id) ON DELETE CASCADE,
    CONSTRAINT fk_todo_tag_tag
        FOREIGN KEY (tag_id) REFERENCES tag(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reminder_rule (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    channel VARCHAR(50) NOT NULL,
    offset_minutes INT NOT NULL,
    enabled BOOLEAN DEFAULT TRUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_reminder_rule_user
        FOREIGN KEY (user_id) REFERENCES app_user(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reminder_delivery (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    reminder_rule_id BIGINT NOT NULL,
    todo_item_id BIGINT NOT NULL,
    scheduled_for DATETIME NOT NULL,
    sent_at DATETIME,
    status VARCHAR(50) DEFAULT 'pending',
    error_message VARCHAR(500),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_reminder_delivery_rule
        FOREIGN KEY (reminder_rule_id) REFERENCES reminder_rule(id) ON DELETE CASCADE,
    CONSTRAINT fk_reminder_delivery_todo
        FOREIGN KEY (todo_item_id) REFERENCES todo_item(id) ON DELETE CASCADE,
    CONSTRAINT uk_reminder_delivery_unique UNIQUE KEY (reminder_rule_id, todo_item_id)
);

-- Chat persistence and retrieval-oriented document storage.
CREATE TABLE IF NOT EXISTS chat_session (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    course_id BIGINT,
    title VARCHAR(255) NOT NULL,
    canvas_page_url VARCHAR(512),
    canvas_context_type VARCHAR(100),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_chat_session_user
        FOREIGN KEY (user_id) REFERENCES app_user(id) ON DELETE CASCADE,
    CONSTRAINT fk_chat_session_course
        FOREIGN KEY (course_id) REFERENCES course(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS chat_message (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    session_id BIGINT NOT NULL,
    role_type VARCHAR(50) NOT NULL,
    content TEXT NOT NULL,
    citations_json JSON,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_chat_message_session
        FOREIGN KEY (session_id) REFERENCES chat_session(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS course_document (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    course_id BIGINT NOT NULL,
    source_type VARCHAR(50) NOT NULL,
    source_identifier VARCHAR(255) NOT NULL,
    title VARCHAR(255) NOT NULL,
    content_text LONGTEXT NOT NULL,
    source_url VARCHAR(512),
    last_synced DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT uk_course_document_source
        UNIQUE KEY (course_id, source_type, source_identifier),
    CONSTRAINT fk_course_document_course
        FOREIGN KEY (course_id) REFERENCES course(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS document_chunk (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    document_id BIGINT NOT NULL,
    chunk_index INT NOT NULL,
    content_text TEXT NOT NULL,
    metadata_json JSON,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_document_chunk_document
        FOREIGN KEY (document_id) REFERENCES course_document(id) ON DELETE CASCADE,
    CONSTRAINT uk_document_chunk_order UNIQUE KEY (document_id, chunk_index)
);

-- Sync metadata and targeted indexes for common query paths.
CREATE TABLE IF NOT EXISTS sync_checkpoint (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    course_id BIGINT NOT NULL,
    resource_type VARCHAR(50) NOT NULL,
    last_synced DATETIME,
    status VARCHAR(50) DEFAULT 'idle',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_sync_checkpoint_course
        FOREIGN KEY (course_id) REFERENCES course(id) ON DELETE CASCADE,
    CONSTRAINT uk_sync_checkpoint_resource UNIQUE KEY (course_id, resource_type)
);

CREATE INDEX idx_course_last_synced ON course(last_synced);
CREATE INDEX idx_assignment_due_at ON assignment(due_at);
CREATE INDEX idx_todo_due_status ON todo_item(due_at, status);
CREATE INDEX idx_todo_user_status ON todo_item(user_id, status);
CREATE INDEX idx_reminder_scheduled_status ON reminder_delivery(scheduled_for, status);
CREATE INDEX idx_chat_session_user ON chat_session(user_id, created_at);
CREATE INDEX idx_course_document_course ON course_document(course_id, source_type);
