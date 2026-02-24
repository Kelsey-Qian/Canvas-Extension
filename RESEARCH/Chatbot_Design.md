# Research Report  
## API-Based Chatbot Architecture Design for Canvas Integration

---

### Summary of Work

This research investigates and designs a high-level system architecture for implementing an API-based Course Q&A chatbot integrated with Canvas LMS. The study focuses on defining the backend and frontend architecture, identifying core technology components (Spring Boot, FastAPI, LangChain, MySQL, React), and evaluating deployment models such as Chrome Extension and LTI integration. The objective is to create a scalable, secure, and maintainable system architecture that enables AI-powered question answering based on Canvas course data.

---

### Motivation

After surveying Canvas REST API capabilities, it became necessary to design a structured architecture that can:

- Retrieve and synchronize Canvas course data
- Store and index content for AI-based retrieval
- Support role-aware access control
- Generate grounded responses using LLM-based retrieval methods
- Integrate seamlessly into the Canvas user experience

Rather than implementing ad-hoc API calls, a clear system architecture is required to ensure scalability, maintainability, and compatibility with Canvas authentication and permission constraints. This research formalizes the architectural design before implementation begins.

---

### Time Spent

- Reviewing Canvas API integration requirements: 40 minutes  
- Designing backend system responsibilities: 20 minutes  
- Defining LLM service architecture (FastAPI + LangChain): 30 minutes  
- Evaluating deployment models (Chrome Extension vs LTI): 20 minutes  
- Writing documentation and organizing architecture notes: 50 minutes  

**Total Time Spent: 2 hours 40 minutes**

---

### Results

## 1. Overall System Architecture

The proposed architecture consists of four primary layers:

1. **Frontend (React)**
2. **Backend API Gateway (Spring Boot)**
3. **AI Service (FastAPI + LangChain)**
4. **Database Layer (MySQL)**

### High-Level Flow

User Interface → Spring Boot → Canvas API  
User Question → Spring Boot → FastAPI (LLM Service) → Response  
Data Storage → MySQL  

Spring Boot acts as the central gateway that manages authentication, Canvas API communication, and coordination with the AI service.

---

## 2. Technology Stack Design

### Frontend: React

Responsibilities:
- Chat interface
- Course selection
- Display of responses with citations
- Session history visualization

React communicates only with Spring Boot APIs, not directly with Canvas or the LLM service.

---

### Backend: Spring Boot (API Gateway / BFF)

Responsibilities:
- OAuth or LTI authentication handling
- Canvas API communication
- Role-based access enforcement
- Data synchronization and caching
- Chat request orchestration
- Communication with FastAPI service
- Logging and observability

Spring Boot ensures that all Canvas API interactions are centralized and secured.

---

### AI Service: FastAPI + LangChain

Responsibilities:
- Retrieval-Augmented Generation (RAG)
- Document chunk retrieval
- Prompt construction
- LLM invocation
- Citation formatting

FastAPI is separated from Spring Boot to isolate AI logic and allow independent scaling.

LangChain is used to:
- Build retrieval pipelines
- Manage embedding and retriever components
- Standardize prompt chains

---

### Database: MySQL

Core data tables include:

- Users
- Courses
- Enrollments
- Content Documents (modules, assignments, announcements)
- Document Chunks
- Chat Sessions
- Chat Messages

The database stores structured Canvas data and indexed content for retrieval.

---

## 3. Data Flow Design

### A. Content Synchronization Flow

1. User selects a course.
2. Spring Boot calls Canvas REST API endpoints.
3. Retrieved data (modules, assignments, announcements, files) is stored in MySQL.
4. Documents are prepared for indexing in the AI service.

### B. Chat Interaction Flow

1. User submits a question through the frontend.
2. Spring Boot validates course context and user permissions.
3. Spring Boot forwards the request to FastAPI.
4. FastAPI retrieves relevant indexed content.
5. LLM generates an answer with citations.
6. Spring Boot returns the response to the frontend.

---

## 4. Deployment Models

Two integration approaches were evaluated:

### A. Chrome Extension Model

- Injects UI directly into Canvas pages.
- Communicates with Spring Boot backend.
- Lightweight deployment.
- Requires secure token handling strategy.

### B. LTI Tool Integration

- Fully embedded within Canvas.
- Supports Single Sign-On and role-based access.
- Official Canvas integration pathway.
- Requires LTI configuration and institutional setup.

Both models are technically compatible with the proposed architecture. The backend remains identical; only the authentication and entry point differ.

---

## 5. Security and Role Awareness

The architecture enforces:

- OAuth2 token validation
- Role-based permission checks
- Server-side Canvas API access (no direct client calls)
- Secure storage of access tokens
- Separation of AI logic from API gateway

This ensures compliance with Canvas access constraints and reduces exposure of sensitive tokens.

---

## 6. Architectural Conclusion

The proposed architecture supports:

- Scalable AI-based course Q&A
- Secure Canvas API integration
- Role-aware access control
- Flexible deployment (Extension or LTI)
- Clear separation of concerns between API gateway and AI engine

This design provides a stable foundation for future feature expansion, including assignment scheduling, grade planning, monitoring dashboards, and automation tools.

---

### Sources

- Canvas Developer Documentation Overview[^1]
- Canvas OAuth2 Documentation[^2]
- Canvas REST API Resources[^3]
- LangChain Documentation[^4]

[^1]: https://developerdocs.instructure.com/services/canvas  
[^2]: https://developerdocs.instructure.com/services/canvas/oauth2/file.oauth  
[^3]: https://developerdocs.instructure.com/services/canvas/resources  
[^4]: https://python.langchain.com/