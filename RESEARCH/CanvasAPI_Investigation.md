# Research Report  
## Canvas REST API Capability Survey for Feature Planning

---

### Summary of Work

This research reviews the official Canvas LMS REST API documentation to understand the scope of available endpoints and platform constraints. The purpose of this investigation is not to focus solely on chatbot development, but to perform a broader capability survey of the Canvas API. The goal is to determine what types of features can realistically be implemented using the API and to identify technical limitations that may impact future UX design decisions.

All findings are based on the official Canvas Developer Documentation.

---

### Motivation

Before defining product features, we must understand what data and operations are actually supported by the Canvas REST API. Canvas provides a large number of resource endpoints across different domains (courses, modules, assignments, files, enrollments, etc.), and feature planning should be grounded in documented API capabilities rather than assumptions.

This research enables:

- Identification of accessible data categories
- Understanding of authentication and permission constraints
- Awareness of pagination and rate considerations
- Informed feature planning for future development sprints

---

### Time Spent

- Reviewing Canvas Developer Documentation structure: 50 minutes  
- Surveying major resource categories and endpoints: 75 minutes  
- Mapping endpoints to potential feature capabilities: 45 minutes  
- Writing structured documentation for internal reference: 40 minutes  

**Total Time Spent: 3 hours 10 minutes**

---

## Results

---

## 1. General API Structure

Canvas REST API base format:
https://<canvas-instance>/api/v1/

Example:
https://canvas.instructure.com/api/v1/courses

Canvas uses OAuth2 authentication. Requests must include an access token in the `Authorization` header:
Authorization: Bearer <ACCESS_TOKEN>

Source: Canvas OAuth2 Documentation[^1]

---

### Pagination

Many list endpoints implement pagination. Responses include a `Link` header containing URLs for `next`, `prev`, `first`, and `last` pages. The `per_page` query parameter can adjust page size.

Example:
GET /api/v1/courses?per_page=50


Source: Pagination Documentation[^2]

Implication:
- Any full-course data sync must handle paginated responses.
- Bulk content ingestion requires iterative requests.

---

## 2. Major Resource Categories and Documented Endpoints

The following sections summarize confirmed endpoints and their documented purposes.

---

## A. Courses

**Documented Endpoints**
GET /api/v1/courses
GET /api/v1/courses/:course_id


Source: Courses API[^3]

**Capabilities**

- Retrieve list of courses the user is enrolled in
- Retrieve course metadata (name, term, workflow state)

**Feature Implications**

- Course dashboard
- Course selection filtering
- Course-based data scoping

---

## B. Modules

**Documented Endpoints**
GET /api/v1/courses/:course_id/modules
GET /api/v1/courses/:course_id/modules/:module_id/items


Source: Modules API[^4]

**Capabilities**

- Retrieve module structure
- Retrieve module items (files, pages, assignments, etc.)
- Identify item type and content references

**Feature Implications**

- Course content navigation
- Learning progression view
- Content indexing for search systems
- Structural context for chatbot knowledge grounding

---

## C. Assignments

**Documented Endpoints**
GET /api/v1/courses/:course_id/assignments
GET /api/v1/courses/:course_id/assignments/:assignment_id


Source: Assignments API[^5]

**Capabilities**

- Retrieve assignment metadata
- Access due dates, points possible, submission types
- Retrieve assignment descriptions

**Feature Implications**

- Upcoming assignments dashboard
- Deadline prioritization features
- Reminder systems
- Assignment analytics display

---

## D. Submissions

**Documented Endpoints**
GET /api/v1/courses/:course_id/assignments/:assignment_id/submissions
GET /api/v1/courses/:course_id/students/submissions

Source: Submissions API[^6]

**Capabilities**

- Retrieve submission status
- Access grading information (role dependent)
- View submission timestamps

**Constraints**

- Data visibility depends on user role
- Student vs instructor access differs

**Feature Implications**

- Progress tracking
- Missing submission alerts
- Grade overview (permission dependent)

---

## E. Announcements

**Documented Endpoint**
GET /api/v1/announcements?context_codes[]=course_<course_id>


Source: Announcements API[^7]

**Capabilities**

- Retrieve course announcements
- Access announcement body content (HTML)

**Feature Implications**

- Announcement feed
- Update notifications
- Content summarization
- Search over announcements

---

## F. Calendar Events

**Documented Endpoint**
GET /api/v1/calendar_events

Source: Calendar Events API[^8]

**Capabilities**

- Retrieve user calendar events
- Access event timing and context

**Feature Implications**

- Unified calendar dashboard
- Schedule aggregation
- Timeline-based UX improvements

---

## G. Enrollments

**Documented Endpoint**
GET /api/v1/courses/:course_id/enrollments

Source: Enrollments API[^9]

**Capabilities**

- Retrieve enrollment records
- Identify role (student, teacher, TA, etc.)
- Determine enrollment state

**Feature Implications**

- Role-based feature gating
- Permission-aware UI behavior
- Instructor-specific dashboards

---

## H. Files

**Documented Endpoints**
GET /api/v1/courses/:course_id/files
GET /api/v1/files/:id


Source: Files API[^10]

**Capabilities**

- Retrieve file metadata
- Access file download URLs

**Constraints**

- File content extraction is external to Canvas API
- Parsing PDF/DOC content requires additional tools

**Feature Implications**

- File indexing
- Document-based search systems
- Content ingestion pipelines

---

## 3. Documented Constraints & Considerations

Based on official documentation:

1. OAuth2 authentication required for protected endpoints[^1]
2. Pagination is implemented via `Link` headers[^2]
3. Role-based permissions restrict data visibility
4. Many endpoints return HTML content that may require sanitization
5. Large data ingestion requires iterative paginated fetching

These constraints must be incorporated into backend architecture design.

---

## 4. Capability Classification for Feature Planning

From the documented endpoints, Canvas API supports:

### Content Retrieval
- Courses
- Modules
- Assignments
- Announcements
- Files

### Scheduling Data
- Calendar Events
- Assignment Due Dates

### Progress Data
- Submissions
- Enrollment Records

This allows us to design features in the following categories:

1. Content Navigation Systems
2. Deadline & Reminder Tools
3. Progress & Submission Tracking
4. Role-Aware UX Adjustments
5. Document Indexing Systems

Feature planning should reference these confirmed API capabilities.

---

## Sources

- Canvas API Overview[^1]
- Pagination Documentation[^2]
- Courses API[^3]
- Modules API[^4]
- Assignments API[^5]
- Submissions API[^6]
- Announcements API[^7]
- Calendar Events API[^8]
- Enrollments API[^9]
- Files API[^10]

[^1]: https://developerdocs.instructure.com/services/canvas  
[^2]: https://developerdocs.instructure.com/services/canvas/basics/file.pagination  
[^3]: https://developerdocs.instructure.com/services/canvas/resources/courses  
[^4]: https://developerdocs.instructure.com/services/canvas/resources/modules  
[^5]: https://developerdocs.instructure.com/services/canvas/resources/assignments  
[^6]: https://developerdocs.instructure.com/services/canvas/resources/submissions  
[^7]: https://developerdocs.instructure.com/services/canvas/resources/announcements  
[^8]: https://developerdocs.instructure.com/services/canvas/resources/calendar_events  
[^9]: https://developerdocs.instructure.com/services/canvas/resources/enrollments  
[^10]: https://developerdocs.instructure.com/services/canvas/resources/files  