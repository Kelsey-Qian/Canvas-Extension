# Specification Document


### Team Name

Team 19

<!--The name of your team.-->

### Project Abstract

Our project will redesign the Canvas UI in order to make Canvas easier to interact with and more useful for students. We are utizilizing the Canvas API and building a custom frontend to clean up clutter and prioritize useful features such as the calendar in order to become a functional hub for task management as well as finding assignments.

<!--A one paragraph summary of what the software will do.-->

### Customer

The general customer for this product is a college student, whether at UW-Madison or elsewhere, who dislikes or struggles with the standard Canvas interface. Our design will better prioritze the most important features that students use such as the calendar and to-do list, and will serve as a much better hub for managing the student's workflow. Our specific customer for this product is our TA, Nick Boddy. This product will serve him by improving staff workflow tools, and providing a cleaner interface to publish materials and grade assignments.

<!--A brief description of the customer for this software, both in general (the population who might eventually use such a system) and specifically for this document (the customer(s) who informed this document). Every project will have a customer from the CS506 instructional staff. Requirements should not be derived simply from discussion among team members. Ideally your customer should not only talk to you about requirements but also be excited later in the semester to use the system.-->

## Specification

<!--A detailed specification of the system. UML, or other diagrams, such as finite automata, or other appropriate specification formalisms, are encouraged over natural language.-->

<!--Include sections, for example, illustrating the database architecture (with, for example, an ERD).-->

<!--Included below are some sample diagrams, including some example tech stack diagrams.-->

#### Reminder Backend Flow

The backend includes a reminder delivery flow for extension to-do items. Reminder rules are stored per user, reminder deliveries are generated from due dates, and the extension can retrieve or dismiss popup reminders through the API.

Reminder API endpoints:

- `GET /api/reminders/active`
  Returns popup reminders for the default user when `scheduledFor <= now` and the reminder has not been handled yet.
- `PATCH /api/reminders/{deliveryId}/dismiss`
  Marks a popup reminder as dismissed, stores the handled timestamp in `sentAt`, and returns the updated reminder payload.

Reminder delivery behavior:

- `scheduleReminderDeliveries()` creates missing `reminder_delivery` rows for todos with a due date and `reminderEnabled=true`.
- `dispatchEmailReminders()` sends or simulates email reminders that are due now, then updates reminder status and `sentAt`.
- Popup reminders stay active while `sentAt` is `null`; dismissing a popup changes status to `dismissed`.

Relevant backend files:

- `backend/src/main/java/com/chatbot/service/ReminderService.java`
- `backend/src/main/java/com/chatbot/controller/ReminderController.java`
- `backend/src/main/java/com/chatbot/repository/ReminderDeliveryRepository.java`

Reminder tests:

- `backend/src/test/java/com/chatbot/service/ReminderServiceTest.java`
- `backend/src/test/java/com/chatbot/controller/ReminderControllerTest.java`

Reminder-related environment variables:

- `APP_REMINDERS_POLL_MS` controls how often reminder deliveries are generated.
- `APP_REMINDERS_DISPATCH_MS` controls how often due email reminders are dispatched.
- `APP_MAIL_ENABLED` toggles real email sending; when disabled, email reminders are marked as simulated for development.

#### Technology Stack

```mermaid
flowchart RL
subgraph Front End
    A(Typescript, React)
end
    
subgraph Back End
    B(Java, SpringBoot)
end
    
subgraph Database
    C[(MySQL)]
end

A <-->|REST API| B
B <--> C
```

#### Database

```mermaid
erDiagram
    User ||--o{ UserPreference : "configures"
    User ||--o{ Course : "has access to"
    Course ||--o{ Assignment : "contains"
    Course ||--o{ CustomTag : "labeled with"

    User {
        int user_id PK
        int canvas_id "External Canvas ID"
        string full_name
        string api_token "Encrypted"
        datetime last_login
    }

    UserPreference {
        int pref_id PK
        int user_id FK
        string theme "Dark/Light"
        string dashboard_layout "Grid/List"
        boolean notifications_enabled
    }

    Course {
        int local_course_id PK
        int canvas_course_id "External ID"
        string course_name
        string course_code
        datetime last_synced "For API Refresh"
    }

    Assignment {
        int local_assign_id PK
        int local_course_id FK
        string title
        datetime due_date
        float points_possible
        string status "Submitted/Missing"
    }
```

#### Class Diagram

```mermaid
classDiagram
    class CanvasService {
        +String apiUrl
        +String apiToken
        +getCourses()
        +getAssignments(courseId)
    }

    class CourseController {
        -CanvasService canvasService
        +getAllCourses()
        +getCourseDetails(id)
    }

    class Course {
        -int id
        -String name
        -String term
        -List~Assignment~ assignments
    }

    CourseController --> CanvasService : uses
    CanvasService ..> Course : returns
```

#### Flowchart

```mermaid
graph TD;
    Start([Start]) --> Auth{Has Valid Token?};
    
    %% Authentication Phase
    Auth -- No --> Login[/Prompt for Login/API Key/];
    Login --> Validate[Validate with Canvas API];
    Validate -- Invalid --> Error_Msg[/Show Error Message/];
    Error_Msg --> Login;
    
    %% Data Fetching Phase
    Auth -- Yes --> Fetch_Data[Spring Boot Requests Data];
    Validate -- Valid --> Fetch_Data;
    
    Fetch_Data --> Parallel_Load{Load Data Sources};
    
    %% Parallel Processing
    Parallel_Load -->|External| Canvas_API[Fetch Courses from Canvas];
    Parallel_Load -->|Local| DB[Fetch Custom Settings from MySQL];
    
    %% Data Merging & UI
    Canvas_API --> Merge_Data[Merge Data & Apply Filters];
    DB --> Merge_Data;
    
    Merge_Data --> Render_UI[/Render React Dashboard/];
    
    %% User Interaction
    Render_UI --> Interaction{User Action};
    Interaction -- View Course --> Fetch_Course[Load Course Details];
    Interaction -- Logout --> End([End Session]);
    
    Fetch_Course --> Render_UI;
```

#### Behavior

```mermaid
---
title: State Diagram for Student Access
---
stateDiagram
    [*] --> LoggedOut
    
    LoggedOut --> Authenticating : Click Login
    Authenticating --> Dashboard : Valid Credentials
    Authenticating --> LoggedOut : Invalid Credentials
    
    state Dashboard {
        [*] --> ViewCourses
        ViewCourses --> ViewAssignment : Select Course
        ViewAssignment --> ViewCourses : Back
    }
    
    Dashboard --> LoggedOut : Click Logout
```

#### Sequence Diagram

```mermaid
sequenceDiagram
    participant UI as React Frontend
    participant App as Spring Boot Backend
    participant DB as MySQL (Local)
    participant Canvas as External Canvas API

    Note over UI, App: User requests "Dashboard"
    UI->>App: GET /api/courses
    
    activate App
    App->>DB: Check for User Token/Preferences
    DB-->>App: Return Token
    
    App->>Canvas: GET https://canvas.instructure.com/api/v1/courses
    activate Canvas
    Canvas-->>App: Return JSON (Courses)
    deactivate Canvas
    
    App-->>UI: Return Formatted Course List
    deactivate App
```

## Standards & Conventions

<!--This is a link to a seperate coding conventions document / style guide-->
[Style Guide & Conventions](STYLE.md)
