# Canvas Course Policy Chatbot Design
## Security Risk Analysis, Mitigation Strategies, and Implementation-Focused Architecture

## 1. Project Overview

This project proposes a **Canvas-integrated chatbot** that helps students answer questions about **course policies**, with course policy support treated as the highest-priority feature. The chatbot will be delivered through a **Chrome extension frontend** embedded into Canvas pages. It will retrieve policy-related materials through **Canvas APIs and other approved course-content APIs**, then use an LLM API to generate grounded responses.

The initial scope focuses on questions such as:

- What is the late submission policy?
- How should I contact the instructor or TA?
- Where are office hours listed?
- What is the attendance policy?
- What are the rules for extensions, regrade requests, or missed exams?

Because the system combines **educational platform data**, **browser extension access**, and **external AI services**, the main design challenge is not only response quality, but also **security, privacy, and compliance**. This document focuses on those risks, how they can be mitigated, and how the chatbot should be implemented safely.

---

## 2. Core Design Goal

The chatbot should be designed as a **course policy assistant**, not as a general-purpose academic assistant and not as a student-record assistant.

This distinction is important because it allows the system to focus on relatively safer content sources such as:

- syllabus pages
- course home pages
- assignment instructions
- public announcements
- module descriptions
- instructor contact and office hour information provided in course materials

At the same time, the system should avoid handling sensitive categories such as:

- grades
- submissions
- submission comments
- private feedback
- student roster data
- private messages
- discussion content tied to individual students
- personally sensitive student explanations

Restricting the scope in this way significantly reduces both security and legal exposure.

---

## 3. High-Level System Architecture

### 3.1 Frontend: Chrome Extension

The user interface will be implemented as a Chrome extension that appears within Canvas pages. The extension will:

- detect the current Canvas course context
- allow the student to ask a natural-language question
- send the question and course identifier to the backend
- display the response along with source references

The extension should remain lightweight and should not perform core policy reasoning locally.

### 3.2 Data Retrieval Layer

A backend service will retrieve policy-related course materials from Canvas APIs and any approved course-content APIs. Retrieval should be limited to content needed for policy-related question answering.

Preferred sources include:

- syllabus content
- course pages
- assignment descriptions
- announcements
- modules
- instructor and TA contact sections in course materials

### 3.3 Policy Index / Retrieval Layer

Retrieved content should be normalized, segmented, and indexed into a policy-oriented knowledge store. This layer is responsible for:

- extracting policy-relevant passages
- chunking course materials into retrievable sections
- prioritizing official policy sources
- attaching metadata such as source type, course id, page title, and last updated time

### 3.4 LLM Answer Generation Layer

The LLM should receive only:

- the user’s question
- the relevant retrieved policy passages
- structured instructions to answer conservatively and cite the source

The LLM should not receive unrestricted access to raw Canvas content or unrelated user data.

---

## 4. Security and Privacy Risk Analysis

The security issues in this system can be grouped into a few major categories. Similar risks are combined below rather than listed separately.

### 4.1 Sensitive Educational Data Exposure

The most important risk is that protected educational data may be exposed to external systems. If the chatbot sends student-specific information to an LLM provider, this may create privacy and compliance problems.

Examples of risky data include:

- student names
- student email addresses
- grades
- assignment submissions
- instructor feedback on individual work
- private conversation content
- enrollment-linked data tied to a student identity

Even if the project only intends to answer policy questions, these data may still leak if the system retrieves overly broad context, logs user prompts carelessly, or includes page content that contains student-specific details.

#### Mitigation

The safest design is to make the chatbot **policy-only by architecture**, not just by instruction.

Mitigations should include:

- retrieving only course-policy-related sources
- excluding grade, submission, messaging, and roster endpoints entirely
- applying PII filtering before sending any text to the LLM
- using allowlisted source types rather than broad course scraping
- minimizing prompt context to only the passages required for the answer

This means the system should be technically unable, or at least highly unlikely, to process sensitive educational records during normal operation.

---

### 4.2 Sensitive Personal or Medical Information in User Queries

Students may include personal circumstances in their questions, such as illness, disability accommodations, emergencies, or mental health issues. Even if these details are not needed to answer a policy question, they may still be sent to the LLM if input is forwarded directly.

Examples include:

- “I missed the exam because I had surgery.”
- “I have ADHD accommodations and want to know the quiz rules.”
- “Can I get an extension because of a medical issue?”

These introduce sensitive-data handling concerns.

#### Mitigation

The system should include an input-safety layer that detects potentially sensitive content before LLM submission.

Mitigations should include:

- keyword and pattern detection for medical or highly personal content
- optional entity recognition for names, email addresses, phone numbers, IDs, and medical terms
- redaction or masking before sending data externally
- refusal or redirect behavior for highly sensitive questions

For example, if a query contains personal medical details, the system can answer with a safer response such as:

> This assistant can explain the course policy, but it should not process personal medical details. Please contact the instructor or the appropriate university office directly for case-specific help.

This preserves usefulness while reducing privacy exposure.

---

### 4.3 External LLM Data Transfer and Third-Party Processing

The moment course-related data or user questions are sent to an external LLM provider, a third-party data processing issue is created. Even if the data is not highly sensitive, institutions may still require strict review of what is transmitted and under what terms.

This becomes especially risky if:

- raw course content is sent without filtering
- private student content is accidentally included
- provider policies are unclear
- logs are retained indefinitely
- prompts contain institution-specific or user-specific identifiers

#### Mitigation

The system should implement strict outbound data minimization.

Mitigations should include:

- sending only the smallest relevant policy excerpt needed for answer generation
- removing unnecessary identifiers before API calls
- preferring institution-approved AI environments if available
- documenting what data is sent, when, and why
- avoiding raw transmission of entire pages, discussions, or student-authored content

In other words, the LLM should receive a carefully curated policy context, not general Canvas page data.

---

### 4.4 Unsafe Browser Extension Behavior

Because the frontend is a Chrome extension, it introduces browser-side security risks beyond the chatbot itself. Extensions can become dangerous if they are over-permissioned or if content scripts can access more than intended.

Risks include:

- requesting broad host permissions across many sites
- reading unnecessary page content
- injecting insecure scripts
- storing tokens in unsafe locations
- exposing course data through the browser environment

If the extension has excessive privileges, it may create a larger attack surface than the chatbot backend.

#### Mitigation

The extension should follow the principle of least privilege.

Mitigations should include:

- limiting host permissions to the Canvas domain(s) actually required
- avoiding unnecessary DOM scraping when official APIs can be used
- storing as little sensitive information as possible in browser storage
- keeping authentication logic server-managed where possible
- minimizing content script capabilities to UI embedding and context detection only

The extension should act mainly as a secure interface layer, not as the primary logic or data-processing engine.

---

### 4.5 Authentication, Authorization, and Token Handling

To access Canvas data, the system must rely on authenticated user context. This creates risks around access tokens, session handling, and permissions. If tokens are stored insecurely or reused improperly, unauthorized data access may occur.

Risks include:

- token leakage from extension storage
- backend requests made without strict user-course scoping
- accidental access to courses outside the current user context
- trust in client-supplied course IDs without verification

#### Mitigation

Authentication and authorization should be enforced server-side whenever possible.

Mitigations should include:

- validating that the requesting user has access to the requested course
- never trusting only the frontend-provided course identifier
- avoiding long-lived sensitive tokens in extension-accessible storage
- scoping all retrieval operations by authenticated user identity
- logging access attempts for security auditing without logging sensitive content

This ensures that even if the extension is manipulated, the backend still prevents unauthorized retrieval.

---

### 4.6 Logging, Monitoring, and Data Retention Risks

Chatbot systems often log prompts, retrieved context, and outputs for debugging. However, these logs can themselves become a privacy risk, especially if they contain personal details or course-specific content.

A system can become compliant at the API layer but still unsafe at the logging layer if it stores:

- raw user questions with personal details
- full retrieved policy pages
- identifiers associated with students
- conversation histories that do not need to be retained

#### Mitigation

Logging should be intentionally limited.

Mitigations should include:

- storing only minimal operational metadata when possible
- redacting personal identifiers before logs are written
- retaining only short-lived debugging logs
- separating security logs from content logs
- using aggregated analytics rather than raw transcript retention whenever possible

The rule should be: if the log is not necessary for security, quality assurance, or system operation, it should probably not be stored.

---

### 4.7 Incorrect or Overconfident Policy Answers

This is not a classic cybersecurity issue, but in practice it is a major safety and trust issue. If the chatbot gives a confident but incorrect answer about a course policy, students may act on it and be harmed academically.

Examples include:

- inventing a deadline extension rule
- over-interpreting a vague syllabus statement
- merging conflicting rules from different pages
- answering based on stale content rather than the current policy

#### Mitigation

The answer-generation system should be retrieval-grounded and conservative.

Mitigations should include:

- always citing the source section used
- preferring direct extraction over broad summarization for policy questions
- ranking authoritative sources higher than informal sources
- showing uncertainty when policy language is ambiguous
- adding a lightweight disclaimer that the instructor and official course materials remain authoritative

This is especially important because the system’s purpose is policy guidance, where precision matters more than fluency.

---

## 5. Secure Implementation Strategy for the Chatbot

## 5.1 Policy-Only Scope Control

The chatbot should be explicitly restricted to course policy support in version one. This is both a product decision and a security decision.

The system should answer questions such as:

- late work policy
- attendance rules
- regrade request procedures
- contact methods
- office hour logistics
- exam rules stated in official materials

The system should not answer questions that require student-specific records, grading details, or private communications.

This reduces legal exposure, simplifies retrieval, and improves answer reliability.

---

## 5.2 Source Allowlisting

Instead of pulling all possible Canvas data, the system should use a strict allowlist of approved content sources.

Recommended allowlist:

- syllabus page
- course home page
- instructor information sections
- assignment descriptions
- public announcements
- module overviews
- policy documents uploaded as course materials if approved for retrieval

Recommended denylist:

- private messages
- discussion posts linked to students
- grades
- submissions
- feedback comments
- roster data
- analytics tied to individual students

Allowlisting is safer than trying to retrieve everything and filter later.

---

## 5.3 Retrieval Pipeline

The retrieval system should be designed around policy relevance, not general semantic recall.

Suggested retrieval steps:

1. Ingest approved course-policy sources.
2. Normalize and clean the text.
3. Split content into policy-aware chunks.
4. Add metadata such as source type, course id, title, and update timestamp.
5. Retrieve the top relevant chunks at question time.
6. Pass only those chunks to the LLM.

This improves both answer quality and data minimization.

---

## 5.4 Input Safety Filter

Before a question reaches the LLM, the system should run a safety filter that checks for:

- student identifiers
- email addresses
- phone numbers
- personal names where unnecessary
- medical or accommodation language
- highly personal explanations not needed for policy interpretation

The filter can then do one of three things:

- allow the question
- redact sensitive fragments
- block and redirect the question

This layer is especially important because students will naturally type more personal context than the system actually needs.

---

## 5.5 Grounded Answer Generation

The LLM prompt should instruct the model to:

- answer only using the retrieved course material
- avoid inventing missing policy details
- explicitly say when the policy is unclear
- cite the source title or section
- recommend checking the official course material when uncertainty exists

This prevents the model from acting like a general chatbot and keeps it closer to a retrieval-based assistant.

---

## 5.6 UI Design for Safe Use

The Chrome extension interface should reinforce safe behavior through the user experience.

Recommended UI elements:

- a visible statement that the chatbot answers based on official course materials
- source references under every answer
- a warning not to include personal medical or private academic information
- a fallback response when the user asks for case-specific exceptions

This helps prevent misuse while also increasing trust.

---

## 6. Recommended Security Controls

The following controls should be part of the implementation plan.

### Extension Security Controls

- restrict host permissions to required Canvas domains only
- avoid unnecessary content-script access
- do not store highly sensitive tokens in easily accessible client storage
- keep business logic and retrieval on the backend

### Backend Security Controls

- validate user-course access on every request
- scope all retrieval to the active authorized course
- implement rate limiting and abuse detection
- redact sensitive information before external API calls
- secure API keys and provider credentials in server-side secret management

### Data Protection Controls

- maintain a strict source allowlist
- exclude student-specific endpoints and records
- minimize outbound prompt data
- redact logs and shorten retention periods
- document all external data flows for institutional review

### Answer Safety Controls

- use source-grounded retrieval
- require citations in responses
- prefer conservative policy interpretation
- redirect highly sensitive or case-specific requests to human contacts

---

## 7. Example Safe Data Flow

A safe request flow for the chatbot should look like this:

1. The student opens a Canvas course page.
2. The Chrome extension detects the current course context.
3. The student asks a policy question such as “What is the late work policy?”
4. The backend verifies the user and course access.
5. The retrieval layer queries only approved course-policy sources.
6. Sensitive data filters run on the question and retrieved content.
7. The system sends only the question and minimal relevant policy excerpts to the LLM.
8. The LLM returns a grounded answer with source references.
9. The extension displays the answer and source section to the student.

At no point should the system need to access grades, submissions, private messages, or personal case details to answer general course-policy questions.

---

## 8. Conclusion

A Canvas course-policy chatbot can be useful and realistic to implement, especially when delivered through a Chrome extension and grounded in official course materials. However, the system should be designed around **security and privacy constraints from the beginning**, not added after the fact.

The safest and most practical implementation strategy is to build the assistant as a **policy-focused retrieval system** with a Chrome extension interface, a backend retrieval layer, and an LLM used only for grounded answer generation. By narrowing the scope, allowlisting sources, filtering sensitive input, minimizing data sent to external providers, and citing official materials, the chatbot can provide meaningful help while significantly reducing security, privacy, and compliance risks.

In short, the project should prioritize this principle:

> Answer course policy questions using the minimum necessary approved course content, while preventing student-specific, sensitive, or unnecessary data from ever entering the LLM pipeline.