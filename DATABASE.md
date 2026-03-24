# Database Documentation

## Scope
This document only covers the database foundation added for the extension-first backend. It does not describe frontend behavior, API endpoints, or other teammates' application-layer work.

## Current Database Stack
- Database engine: MySQL 8
- Schema source of truth: `init-db/01-schema.sql`
- Bootstrap script: `scripts/bootstrap-db.sh`
- Local orchestration: `docker-compose.yml`
- Backend validation mode: Spring JPA runs with `spring.jpa.hibernate.ddl-auto=validate`, so the app expects the schema to already exist and match the entity mappings.

## Initialization Flow
```mermaid
flowchart TD
    dockerCompose[DockerComposeStartup] --> db[MySQLContainer]
    db --> dbBootstrap[db-bootstrapService]
    dbBootstrap --> schemaSql[init-db/01-schema.sql]
    schemaSql --> appSchema[chatbot_dbSchema]
    appSchema --> backend[SpringBootBackend]
    appSchema --> llm[LLMService]
```

1. `docker-compose.yml` starts the MySQL container as `db`.
2. `db-bootstrap` waits until MySQL is healthy.
3. `scripts/bootstrap-db.sh` checks for core extension tables.
4. If those tables are missing, it applies `init-db/01-schema.sql`.
5. The backend then connects and validates the schema instead of generating it.

## Design Goals
- Store a local user model tied to Canvas identities.
- Cache course and assignment data fetched from Canvas.
- Support extension-specific productivity features such as todos, tags, and reminders.
- Persist chatbot conversations and course documents for future retrieval and LLM workflows.
- Track synchronization state so Canvas-derived resources can be refreshed safely.

## Schema Overview

### 1. User And Preferences
- `app_user`: local user record, Canvas identity, email, API token, and login timestamps
- `extension_preference`: one-to-one preferences record for each user, including UI and popup reminder toggles

### 2. Course And Enrollment Data
- `course`: cached Canvas course metadata
- `enrollment`: join table connecting users to courses, with role and workflow state
- `assignment`: Canvas assignment cache tied to a course

### 3. Productivity Features
- `tag`: user-defined labels for organization
- `todo_item`: task records that can optionally point to a course or assignment
- `todo_item_tag`: many-to-many mapping between todos and tags
- `reminder_rule`: per-user reminder policy configuration
- `reminder_delivery`: concrete reminder jobs created from rules and todos

### 4. Chat And Retrieval Data
- `chat_session`: conversation container for a user, optionally scoped to a course and Canvas page
- `chat_message`: individual chat messages within a session
- `course_document`: course content stored for retrieval or summarization
- `document_chunk`: chunked document records for later embedding or search workflows

### 5. Synchronization Metadata
- `sync_checkpoint`: per-course, per-resource sync state used to track refresh progress

## Entity Mapping Status
The backend currently includes JPA entities for the following schema-backed tables:
- `app_user`
- `assignment`
- `chat_message`
- `chat_session`
- `course`
- `extension_preference`
- `reminder_delivery`
- `reminder_rule`
- `todo_item`

The SQL schema also defines several tables that are part of the database foundation but are not yet represented by JPA entities in `backend/src/main/java/com/chatbot/entity`:
- `enrollment`
- `tag`
- `todo_item_tag`
- `course_document`
- `document_chunk`
- `sync_checkpoint`

## Shared Columns And Constraints
- Most tables use `id BIGINT AUTO_INCREMENT PRIMARY KEY`.
- Most mutable tables include `created_at` and `updated_at` timestamps.
- Foreign keys use `ON DELETE CASCADE` when child records should disappear with their parent.
- Optional references such as `todo_item.course_id` and `todo_item.assignment_id` use `ON DELETE SET NULL`.
- Unique constraints prevent duplicate Canvas-backed records, such as:
  - one `course` per `canvas_course_id`
  - one `assignment` per `(course_id, canvas_assignment_id)`
  - one `sync_checkpoint` per `(course_id, resource_type)`

## Indexes
The schema adds targeted indexes for the main read paths:
- `course(last_synced)`
- `assignment(due_at)`
- `todo_item(due_at, status)`
- `todo_item(user_id, status)`
- `reminder_delivery(scheduled_for, status)`
- `chat_session(user_id, created_at)`
- `course_document(course_id, source_type)`

## Practical Notes
- Default local database name is `chatbot_db`.
- Default local credentials are `chatbot_user` / `chatbot_pass`.
- The backend connects through `SPRING_DATASOURCE_*` environment variables.
- Because the backend validates instead of auto-creating tables, schema changes should be made in `init-db/01-schema.sql` first and then reflected in entity classes.
