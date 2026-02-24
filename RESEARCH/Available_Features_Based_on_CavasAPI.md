# Research Report  
## Canvas API-Based Feature Feasibility Study for AI & UX Enhancements

---

### Summary of Work

This research evaluates the feasibility of implementing advanced UX and AI-driven features using the official Canvas LMS REST API. The objective is to determine whether proposed features — including Course Monitoring Dashboards, Calendar & Notification Integration, Course Operations Automation, AI-powered Q&A, Grade Planning, and AI Quiz Generation — can be supported using documented Canvas API endpoints. All conclusions are grounded in the official Canvas Developer Documentation and verified resource endpoints.

---

### Motivation

Before committing to feature implementation, we must ensure that Canvas API endpoints support the required data access and modification operations. Since Canvas enforces authentication, pagination, and role-based access control, it is critical to evaluate:

- Which endpoints provide required data
- Whether write operations are supported
- Which features require instructor/admin permissions
- Which features are limited to read-only access
- Which features depend on Classic vs New Quizzes

This research ensures that proposed AI and UX enhancements are technically feasible within Canvas API constraints.

---

### Time Spent

- Reviewing resource documentation and endpoint specifications: 90 minutes  
- Mapping endpoints to proposed features: 60 minutes  
- Verifying write vs read capabilities: 40 minutes  
- Documenting structured findings: 40 minutes  

**Total Time Spent: 3 hours 50 minutes**

---

## Results

---

# 1. Course Monitoring Dashboard (TA / Instructor Tools)

### Relevant Endpoints

Submissions:
GET /api/v1/courses/:course_id/students/submissions  
GET /api/v1/courses/:course_id/assignments/:assignment_id/submissions[^1]

Assignments:
GET /api/v1/courses/:course_id/assignments[^2]

Conversations (Messaging):
POST /api/v1/conversations[^3]

Gradebook History:
GET /api/v1/courses/:course_id/gradebook_history/feed[^4]

### Feasibility

- Missing / late submission tracking: Supported via Submissions API.
- Course health metrics: Derived from assignment and submission data.
- Automated reminders: Possible via Conversations API.
- Grade tracking history: Supported via Gradebook History API.

### Constraints

- Submission and grade visibility depend on role permissions.
- Instructor-level access required for full course analytics.

---

# 2. Calendar and Notification Integration

### Relevant Endpoints

Calendar Events:
GET /api/v1/calendar_events[^5]

Assignments (for due dates):
GET /api/v1/courses/:course_id/assignments[^2]

Notification Preferences:
GET /api/v1/users/self/communication_channels  
GET /api/v1/users/self/notification_preferences[^6]

### Feasibility

- Unified course calendar: Supported via Calendar Events API.
- Due date change detection: Possible via periodic assignment sync.
- Notification system: Canvas supports communication channels and preferences.

### Constraints

- No guaranteed real-time push unless polling or webhook mechanisms are implemented externally.

---

# 3. Course Operations Automation

### Relevant Endpoints

Content Migrations (Course Copy):
POST /api/v1/courses/:course_id/content_migrations[^7]

Blueprint Courses:
GET /api/v1/courses/:course_id/blueprint_templates[^8]

Assignments Bulk Update:
PUT /api/v1/courses/:course_id/assignments/bulk_update[^2]

Modules:
GET /api/v1/courses/:course_id/modules  
PUT /api/v1/courses/:course_id/modules/:id[^9]

### Feasibility

- Template-based course setup: Supported via Content Migrations API.
- Due date shifting: Supported via bulk assignment updates.
- Section-based overrides: Supported via assignment overrides (permission dependent).
- Conditional module release: Canvas Modules support prerequisites and requirements.

### Constraints

- Instructor or admin permissions required.
- Some automation requires careful role-based validation.

---

# 4. Course Q&A Chatbot

### Relevant Endpoints

Modules:
GET /api/v1/courses/:course_id/modules  
GET /api/v1/courses/:course_id/modules/:module_id/items[^9]

Announcements:
GET /api/v1/announcements?context_codes[]=course_<course_id>[^10]

Assignments:
GET /api/v1/courses/:course_id/assignments[^2]

Files:
GET /api/v1/courses/:course_id/files  
GET /api/v1/files/:id[^11]

### Feasibility

- Retrieval-Augmented Generation (RAG) is supported by extracting:
  - Module content structure
  - Assignment descriptions
  - Announcement body HTML
  - File metadata and downloads

### Constraints

- File content parsing must be handled externally.
- HTML sanitization required.
- Piazza integration is outside Canvas API scope.

---

# 5. Goal-Oriented Grade Planner

### Relevant Endpoints

Assignments:
GET /api/v1/courses/:course_id/assignments[^2]

Submissions:
GET /api/v1/courses/:course_id/students/submissions[^1]

Enrollments:
GET /api/v1/courses/:course_id/enrollments[^12]

### Feasibility

- Current grade calculation possible via submissions and assignment weights.
- What-if simulation can be implemented on backend.
- Weighted models depend on course grading schema.

### Constraints

- Full gradebook visibility depends on role.
- Some grading schemes may require additional validation.

---

# 6. Instructor Copilot – AI Quiz Generator

### Relevant Endpoints (Classic Quizzes)

Quizzes:
POST /api/v1/courses/:course_id/quizzes[^13]

Quiz Questions:
POST /api/v1/courses/:course_id/quizzes/:quiz_id/questions[^14]

### Relevant Endpoints (New Quizzes)

New Quizzes:
GET /api/quiz/v1/courses/:course_id/quizzes[^15]

New Quiz Items:
POST /api/quiz/v1/courses/:course_id/quizzes/:assignment_id/items[^16]

### Feasibility

- Quiz creation supported.
- Quiz question creation supported.
- AI-generated content can be programmatically inserted.

### Constraints

- Classic and New Quizzes use different APIs.
- Item Bank limitations may apply.
- Instructor-level permissions required.

---

# 7. Canvas Content Creation via Chatbot (Adding Content)

### Relevant Endpoints

Create Assignment:
POST /api/v1/courses/:course_id/assignments[^2]

Create Module:
POST /api/v1/courses/:course_id/modules[^9]

Create Module Item:
POST /api/v1/courses/:course_id/modules/:module_id/items[^9]

Upload File:
POST /api/v1/courses/:course_id/files[^11]

Send Announcement (Discussion Topic):
POST /api/v1/courses/:course_id/discussion_topics[^17]

### Feasibility

- Chatbot can generate structured content (assignment/module/announcement).
- Backend can post generated content to Canvas via documented endpoints.

### Constraints

- Requires instructor permissions.
- Must validate input before posting.
- Rate limits and pagination apply.

---

## Conclusion

Based strictly on documented Canvas API resources:

- Course Monitoring Dashboard: Feasible
- Calendar & Notifications: Feasible
- Course Automation: Feasible with instructor permissions
- Course Q&A Chatbot: Fully feasible (read-only)
- Grade Planner: Feasible with submission access
- AI Quiz Generator: Feasible (Classic & New with API differences)
- Content Creation via AI: Feasible via POST endpoints

Most proposed features are technically implementable using official Canvas API endpoints. The primary limitations involve role-based permissions and Classic vs New Quiz API differences.

---

## Sources

- Canvas API Overview[^1]
- Submissions API[^1]
- Assignments API[^2]
- Conversations API[^3]
- Gradebook History API[^4]
- Calendar Events API[^5]
- Notification Preferences API[^6]
- Content Migrations API[^7]
- Blueprint Courses API[^8]
- Modules API[^9]
- Announcements API[^10]
- Files API[^11]
- Enrollments API[^12]
- Quizzes API (Classic)[^13]
- Quiz Questions API[^14]
- New Quizzes API[^15]
- New Quiz Items API[^16]
- Discussion Topics API[^17]

[^1]: https://developerdocs.instructure.com/services/canvas/resources/submissions  
[^2]: https://developerdocs.instructure.com/services/canvas/resources/assignments  
[^3]: https://developerdocs.instructure.com/services/canvas/resources/conversations  
[^4]: https://developerdocs.instructure.com/services/canvas/resources/gradebook_history  
[^5]: https://developerdocs.instructure.com/services/canvas/resources/calendar_events  
[^6]: https://developerdocs.instructure.com/services/canvas/resources/notification_preferences  
[^7]: https://developerdocs.instructure.com/services/canvas/resources/content_migrations  
[^8]: https://developerdocs.instructure.com/services/canvas/resources/blueprint_courses  
[^9]: https://developerdocs.instructure.com/services/canvas/resources/modules  
[^10]: https://developerdocs.instructure.com/services/canvas/resources/announcements  
[^11]: https://developerdocs.instructure.com/services/canvas/resources/files  
[^12]: https://developerdocs.instructure.com/services/canvas/resources/enrollments  
[^13]: https://developerdocs.instructure.com/services/canvas/resources/quizzes  
[^14]: https://developerdocs.instructure.com/services/canvas/resources/quiz_questions  
[^15]: https://developerdocs.instructure.com/services/canvas/resources/new_quizzes  
[^16]: https://developerdocs.instructure.com/services/canvas/resources/new_quiz_items  
[^17]: https://developerdocs.instructure.com/services/canvas/resources/discussion_topics  