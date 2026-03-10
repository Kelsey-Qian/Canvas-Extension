# Canvas Enhancement Platform
## Feature Roadmap & Deployment Architecture Strategy

---

# I. Core Problems Identified

Based on user research, the major issues include:

- Poor calendar usability  
- Low visibility of to-do items  
- Lack of built-in reminders  
- Weak personalization/customization  
- Difficulty navigating course information  
- Limited workflow support for instructors  

From API feasibility analysis:

- Read operations (calendar, assignments, modules, submissions) are widely supported
- Write operations (quiz creation, course automation) require instructor permissions
- Role-based access and OAuth authentication are critical constraints

---

# II. Proposed Feature Additions

Features are divided into **Student-Focused** and **Instructor-Focused** categories.

---

# A. Student-Focused Features

---

## 1. Smart Calendar Redesign

### Problem
Users report insufficient visibility and poor workflow planning in the current calendar.

### Feature

- Fully redesigned calendar interface
- Unified assignment + calendar events view
- Priority-based visualization
- “Upcoming 48 hours” risk alerts
- Advanced filtering (course, type, urgency)
- Visual workload estimation

---

### Deployment Options

#### Option 1 – Chrome Extension (UI Replacement Model)

**Integration Model**

- Inject React-based calendar UI into Canvas calendar page
- Hide native Canvas calendar DOM
- Fetch events via Canvas API
- Render custom interface client-side

**Advantages**

- Maximum UI flexibility
- Immediate UX transformation
- No institutional approval required

**Limitations**

- Desktop-only
- Sensitive to DOM structure changes

---

#### Option 2 – LTI Tool (Parallel Calendar App)

**Integration Model**

- Add “Smart Planner” item to course navigation
- Use OAuth to retrieve calendar data
- Render enhanced calendar within an LTI iframe

**Advantages**

- Institutionally supported
- Works across devices

**Limitations**

- Cannot replace native calendar globally
- Requires user to open the tool page

---

#### Option 3 – SaaS Web App

**Integration Model**

- User connects Canvas via OAuth
- External dashboard aggregates all course events
- Independent UI outside Canvas

**Advantages**

- LMS-agnostic future expansion
- Independent UI control

**Limitations**

- Requires context switching
- Less seamless integration

---

### Recommended Primary Deployment

**Chrome Extension** for UX transformation  
+ optional **SaaS expansion**

---

## 2. Centralized Smart To-Do Board

### Feature

- Dashboard-centered task board
- Weekly planning mode
- Custom task input
- Automatic due-date clustering
- Risk scoring

### Deployment

**Best Fit: Chrome Extension**

**Service Coupling**

- Reads assignments via Canvas API
- Stores custom tasks locally or in backend
- Injects task board into dashboard

Alternative: **LTI version for institution-supported deployment**

---

## 3. AI Course Q&A Companion (Read-Only)

### Problem
Students struggle to quickly find contextual information.

### Feature

- Context-aware chatbot
- RAG over modules, announcements, assignments
- Automatic page context injection

---

### Deployment Options

#### Chrome Extension (Side Panel AI Companion)

**Integration**

- Side panel UI
- Content script extracts page context
- Backend performs RAG & LLM inference

**Benefits**

- Seamless in-page interaction
- High usability
- Lightweight deployment

---

#### LTI AI Assistant

**Integration**

- Course navigation item
- OAuth-based backend API calls
- Full server-side processing

**Benefits**

- Institutional adoption
- Official integration

---

#### SaaS AI Study Assistant

**Integration**

- OAuth token-based data synchronization
- External dashboard UI

**Benefits**

- Expandable beyond Canvas

---

### Recommended

**Extension-first** for usability  
**LTI later** for institutional scaling

---

## 4. Goal-Based Grade Planner

### Feature

- What-if grade simulations
- Weighted score modeling
- Performance projections

### Deployment

**Extension**

- Pull submissions + assignments
- Run simulation logic locally

**LTI**

- Official grade analysis tool
- Institutionally sanctioned

**Recommended:** Hybrid approach

---

# B. Instructor-Focused Features

---

## 5. Instructor Copilot – AI Quiz Generator

### Feature

- Generate quiz questions from course content
- Create Classic or New quizzes via API
- Automated item insertion

### Deployment

**Primary: LTI**

**Integration Model**

- Instructor launches the tool
- OAuth-based write access
- Backend handles generation and API POST operations

Extension version may support **draft generation**, but **write operations are safer through LTI**.

---

## 6. Course Automation Tools

### Feature

- Bulk due-date shifting
- Template copying
- Module restructuring

### Deployment

**LTI Required**

**Reason**

- Requires instructor/admin permissions
- Requires validated OAuth flow
- Write operations must be securely handled server-side

---

## 7. AI Content Creation (Assignments, Announcements)

### Feature

- Generate assignment descriptions
- Create modules and announcements

### Deployment

**LTI (secure write operations)**

---

# III. Complete Deployment Methods Overview

---

## 1. Chrome Extension

### Integration Model

- Inject UI via content scripts
- Fetch data via Canvas API
- Render custom components
- Optional backend AI services

### Best For

- UI redesign
- Student AI tools
- Calendar and task enhancements

### Architectural Role

Client-layer augmentation of the Canvas UI.

---

## 2. LTI (Learning Tools Interoperability)

### Integration Model

- OAuth authentication
- Embedded iframe tool
- Server-side API interactions

### Best For

- Instructor automation
- Quiz generation
- Official institutional tools

### Architectural Role

Server-integrated official Canvas extension.

---

## 3. SaaS Platform (External Web App)

### Integration Model

- OAuth connection
- Data synchronization
- Independent dashboard

### Best For

- Cross-LMS expansion
- Long-term scalability

### Architectural Role

Platform-level AI productivity layer.