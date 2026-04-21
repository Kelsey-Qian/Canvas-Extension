# Canvas Extension — Team 19

A Chrome extension that enhances the Canvas LMS UI with a redesigned to-do sidebar, in-page reminder banners, and an embedded AI chat assistant. The extension is backed by a Spring Boot API, a MySQL database, and a FastAPI LLM service, all orchestrated with Docker Compose.

## Project Abstract

Canvas can feel cluttered and hard to navigate for students managing assignments across multiple courses. Our project is a Chrome extension that injects an alternative UI on top of Canvas pages: a cleaner to-do list, configurable due-date reminders, persisted per-user preferences, and an AI chat assistant that can read the current page and answer questions about course content. A Spring Boot backend persists user data in MySQL and proxies Canvas API calls, while a FastAPI + LangChain service handles chat-oriented LLM workflows.

## Customer

College students (initially UW-Madison undergraduates) who find the stock Canvas interface cluttered. Our CS 506 TA, Nick Boddy, is the specific customer for this semester.

## Tech Stack

```mermaid
flowchart LR
    subgraph Browser
        EXT[Chrome Extension<br/>MV3 content scripts]
        CHAT[Chat UI iframe<br/>React + TypeScript + Vite]
    end

    subgraph Services
        BE[Spring Boot Backend<br/>Java 17]
        LLM[LLM Service<br/>FastAPI + LangChain]
    end

    subgraph Data
        DB[(MySQL 8)]
        CANVAS[Canvas REST API]
    end

    EXT -->|REST| BE
    EXT -->|Bearer token| CANVAS
    CHAT -->|REST| BE
    BE --> DB
    BE --> LLM
    BE -->|proxy| CANVAS
    LLM --> DB
```

| Layer | Technology |
|-------|-----------|
| Extension | Chrome MV3, vanilla JS content scripts, `chrome.storage` for token |
| Chat UI (iframe) | React 18, TypeScript, Vite |
| Backend | Java 17, Spring Boot 3, Spring Data JPA, Hibernate validate mode |
| LLM service | Python, FastAPI, LangChain, LangGraph |
| Database | MySQL 8 |
| Orchestration | Docker Compose |

## Database Schema

See [DATABASE.md](DATABASE.md) for the full schema description, initialization flow, and index list. The entities currently mapped in JPA are shown below.

```mermaid
erDiagram
    AppUser ||--o| ExtensionPreference : "configures"
    AppUser ||--o{ TodoItem : "owns"
    AppUser ||--o{ ReminderRule : "owns"
    AppUser ||--o{ ChatSession : "owns"
    Course ||--o{ Assignment : "contains"
    TodoItem }o--|| ReminderDelivery : "triggers"
    ReminderRule ||--o{ ReminderDelivery : "generates"
    ChatSession ||--o{ ChatMessage : "contains"

    AppUser {
        BIGINT id PK
        BIGINT canvas_id UK
        VARCHAR full_name
        VARCHAR email UK
        VARCHAR api_token
        DATETIME last_login
    }

    ExtensionPreference {
        BIGINT id PK
        BIGINT user_id FK
        VARCHAR theme
        BOOLEAN sidebar_collapsed
        BOOLEAN chat_expanded
        BOOLEAN reminders_enabled
        BOOLEAN popup_reminders_enabled
    }

    Course {
        BIGINT id PK
        BIGINT canvas_course_id UK
        VARCHAR course_name
        VARCHAR course_code
        DATETIME last_synced
    }

    Assignment {
        BIGINT id PK
        BIGINT course_id FK
        BIGINT canvas_assignment_id
        VARCHAR title
        DATETIME due_at
        DECIMAL points_possible
    }

    TodoItem {
        BIGINT id PK
        BIGINT user_id FK
        BIGINT course_id FK
        BIGINT assignment_id FK
        VARCHAR title
        DATETIME due_at
        VARCHAR status
        BOOLEAN reminder_enabled
    }

    ReminderRule {
        BIGINT id PK
        BIGINT user_id FK
        INT offset_minutes
        BOOLEAN enabled
    }

    ReminderDelivery {
        BIGINT id PK
        BIGINT todo_item_id FK
        BIGINT rule_id FK
        DATETIME scheduled_for
        DATETIME sent_at
        VARCHAR status
    }

    ChatSession {
        BIGINT id PK
        BIGINT user_id FK
        BIGINT course_id FK
    }

    ChatMessage {
        BIGINT id PK
        BIGINT session_id FK
        VARCHAR role
        TEXT content
    }
```

## REST API

All endpoints are served by the Spring Boot backend at `http://localhost:8080` and respond with JSON. In the current single-user dev configuration the backend resolves the active user from `APP_DEFAULT_USER_EMAIL` (default `demo-user@example.com`).

### Health
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/health` | Liveness probe. |

### Courses
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/courses` | Return cached courses for the current user, ordered for UI display. |
| POST | `/api/courses/sync` | Refresh the local course cache from Canvas and return the updated list. |

### Todos
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/todos` | Return todos for the current user. |
| POST | `/api/todos` | Create a new todo item from the request payload. |
| PATCH | `/api/todos/{todoId}/complete` | Mark the given todo as completed. |

### Extension Preferences
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/preferences` | Return the current user's preferences (theme, sidebar state, chat expansion, reminder toggles). Auto-seeds defaults on first call. |
| PATCH | `/api/preferences` | Update all preference fields for the current user. |

### Reminders
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/reminders/active` | Return popup reminders currently due. Optional `X-Canvas-Token` header used server-side for Canvas lookups. |
| PATCH | `/api/reminders/{deliveryId}/dismiss` | Mark a popup reminder as dismissed. |
| GET | `/api/reminders/rules` | Return the current user's popup reminder rule (seeds a default 30-minute rule if none exists). |
| PATCH | `/api/reminders/rules/{id}` | Update the offset or enabled flag of a reminder rule. |

### Chat
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/chat/sessions` | List chat sessions for the current user. |
| POST | `/api/chat/messages` | Send a user message to the AI assistant and receive the response. |

### Course Policies
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/policies/course/{canvasCourseId}` | Return stored course policy / syllabus content for a Canvas course. |
| POST | `/api/policies/course/{canvasCourseId}/sync` | Re-sync the policy content from Canvas. |

A Postman collection lives at [CanvasExtension.postman_collection.json](CanvasExtension.postman_collection.json) and can be imported as a starting point for manual API testing.

## Repository Layout

```
Project_19/
├── backend/                 Spring Boot service (Java 17, Maven)
├── chrome-extension/        MV3 extension: content scripts + popup + chat iframe host
│   ├── manifest.json
│   ├── background.js
│   ├── scripts/             Feature folders: todo/, reminder/, preferences/, dashboard/, calendar/
│   ├── chat/                Built React chat iframe (copied from ../frontend/build)
│   └── popup/
├── frontend/                React + TypeScript chat UI (built and loaded via iframe)
├── llm-service/             FastAPI + LangChain service
├── init-db/                 MySQL schema bootstrap (01-schema.sql)
├── scripts/                 bootstrap-db.sh and other operational scripts
├── docker-compose.yml       Production-style compose stack
├── docker-compose.dev.yml   Dev overrides (hot reload, bind mounts)
├── DATABASE.md              Detailed DB documentation
├── STYLE.md                 Coding conventions and style guide
└── README.md                This file
```

## Setup

### Prerequisites

- Docker Desktop (>= 4.x) with Docker Compose v2
- Google Chrome (for loading the extension)
- (Optional) Node.js 18+ if you want to run the frontend or extension jest tests outside Docker
- A Canvas access token — generate one at `https://canvas.wisc.edu/profile/settings` → **Approved Integrations** → **New Access Token**

### 1. Start the backend stack

From the repository root:

```bash
# Copy .env.example to .env and set ENCRYPTION_SECRET_KEY before first startup.
# Example key generation:
#   openssl rand -base64 32
#   powershell -Command "$b=New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)"
# Optional: create ./llm-service/.env with your OPENAI_API_KEY
docker compose up -d
```

This builds and runs four containers:

| Container | Port | Purpose |
|-----------|------|---------|
| `chatbot-mysql` | 3306 | MySQL 8 |
| `chatbot-backend` | 8080 | Spring Boot API |
| `chatbot-llm-service` | 8001 | FastAPI chat service |
| `chatbot-frontend` | 3000 | Built React chat UI (served by nginx) |

The `db-bootstrap` one-shot container applies `init-db/01-schema.sql` on first startup. Verify the backend is up:

```bash
curl http://localhost:8080/api/health
```

### 2. Seed a default user

The backend expects at least one row in `app_user`. On a fresh database, insert the demo user:

```bash
docker exec chatbot-mysql mysql -uchatbot_user -pchatbot_pass chatbot_db \
  -e "INSERT IGNORE INTO app_user (canvas_id, full_name, email) VALUES (1, 'Demo User', 'demo-user@example.com');"
```

This email matches `APP_DEFAULT_USER_EMAIL` in `docker-compose.yml`.

### 3. Load the Chrome extension

1. Open `chrome://extensions` in Chrome.
2. Toggle **Developer mode** on (top right).
3. Click **Load unpacked** and select the [chrome-extension/](chrome-extension/) directory.
4. Pin the extension icon to the toolbar.
5. Click the extension icon and paste your Canvas access token into the token field, then click **Save Token**.
6. Open `https://canvas.wisc.edu` — the redesigned to-do sidebar, reminder banner, and chat launcher should appear.

After any code change to the extension, click the 🔄 icon on the extension card in `chrome://extensions` and reload the Canvas page.

### 4. (Optional) Run the React chat UI in dev mode

```bash
cd frontend
npm install
npm run dev      # Vite dev server on :5173
```

For production builds used by the extension iframe:

```bash
cd frontend
npm run build    # outputs to frontend/build, copy into chrome-extension/chat/ as needed
```

### 5. Dev overrides (hot reload)

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d
```

This mounts local source into the backend, llm-service, and frontend containers for live reload.

## Running Tests

### Backend (JUnit + Spring Boot Test)
```bash
cd backend
./mvnw test             # or: docker compose run --rm backend mvn test
```

### Chrome extension (Jest)
```bash
cd chrome-extension
npm install
npm test
```

### Frontend (placeholder)
```bash
cd frontend
npm run lint
```

## Environment Variables

Declared in `docker-compose.yml`; override via a `.env` file at the repo root or service-level env files.

| Variable | Default | Purpose |
|----------|---------|---------|
| `MYSQL_DATABASE` | `chatbot_db` | Local DB name |
| `MYSQL_USER` / `MYSQL_PASSWORD` | `chatbot_user` / `chatbot_pass` | DB credentials |
| `MYSQL_ROOT_PASSWORD` | `rootpassword` | MySQL root password |
| `APP_DEFAULT_USER_EMAIL` | `demo-user@example.com` | Email resolved by `CurrentUserService` |
| `CANVAS_API_BASE_URL` | `https://canvas.wisc.edu/api/v1` | Canvas API root |
| `CANVAS_API_TOKEN` | `ASKTAFORTOKEN` | Fallback Canvas token for server-side calls |
| `APP_REMINDERS_POLL_MS` | `60000` | How often reminder deliveries are generated |
| `LLM_SERVICE_URL` | `http://llm-service:8001` | Used by backend to reach the chat service |

## Further Reading

- [DATABASE.md](DATABASE.md) — schema, initialization flow, index list
- [STYLE.md](STYLE.md) — coding conventions
- [ROLES.md](ROLES.md) — team roles and ownership
- [SKELETON.md](SKELETON.md) — skeleton / stub plan
- [RESEARCH/](RESEARCH/) — background research notes
