# Research Report: Pivot from Canvas Extension to API Website + Chatbot, with LTI Follow-Up

Author: Yeongseok Lim (`ylim76`)  
Date: 2026-02-24  
Related issues: `#25`, `#31`, `#38`

## Why this research was needed

Our initial idea was to improve Canvas by building a browser extension that modifies the Canvas interface.  
During planning, we aligned with the class-required project stack (`React + Spring Boot + MySQL`) and checked whether that stack fits an extension-first architecture.

This research was done to answer:

1. Can a Canvas browser extension be our primary implementation while still fitting the required stack?
2. If not, what architecture should we use?
3. How does LTI fit after that decision?

## Time spent

- Extension architecture research: 0.8 hours
- Canvas API and LTI research: 0.9 hours
- Writing and organizing report: 0.6 hours
- Total: 2.3 hours

## Sources used

1. Canvas API Overview  
   https://developerdocs.instructure.com/services/canvas
2. Canvas OAuth2 Overview  
   https://developerdocs.instructure.com/services/canvas/oauth2/file.oauth
3. Canvas Developer Keys  
   https://developerdocs.instructure.com/services/canvas/oauth2/file.developer_keys
4. Canvas External Tools Introduction  
   https://developerdocs.instructure.com/services/canvas/external-tools/lti/file.tools_intro
5. Canvas LTI Grading (AGS context)  
   https://developerdocs.instructure.com/services/canvas/external-tools/lti/file.assignment_tools
6. Canvas Deep Linking  
   https://developerdocs.instructure.com/services/canvas/external-tools/lti/file.content_item
7. 1EdTech LTI 1.3 Core Specification  
   https://www.imsglobal.org/spec/lti/v1p3/
8. 1EdTech Security Framework  
   https://www.imsglobal.org/spec/security/v1p0/
9. 1EdTech LTI Assignment and Grade Services (AGS)  
   https://www.imsglobal.org/spec/lti-ags/v2p0/
10. 1EdTech LTI Names and Role Provisioning Services (NRPS)  
    https://www.imsglobal.org/spec/lti-nrps/v2p0/
11. Chrome Extensions permissions model (MV3)  
    https://developer.chrome.com/docs/extensions/develop/concepts/declare-permissions

## Findings: why extension-first is a poor fit for our required stack

Initial direction:

- Build a Canvas browser extension to clean up UI and add productivity features.

Stack-fit issue discovered:

- Browser extensions run mainly in browser-side JavaScript contexts (content scripts, service worker, extension pages).
- `Spring Boot + MySQL` are backend/server technologies and cannot run inside the extension runtime.
- To use Spring Boot/MySQL, we would still need a separate hosted backend and treat the extension as a thin client.

Result:

- Extension-first architecture conflicts with the required stack as the main implementation path.
- It increases complexity without giving us strong benefits for core project goals.

## Findings: better architecture for Team 19

Recommended primary architecture:

- Build a standalone web application with:
  - React frontend,
  - Spring Boot backend,
  - MySQL data layer,
  - Canvas REST API via OAuth2.

Why this works better:

- Directly matches class-required technologies.
- Cleaner ownership of data flow, authentication, and feature development.
- Easier to integrate additional services such as an AI chatbot in backend workflows.

## Chatbot direction and why LTI came up

After deciding to use a web app + Canvas API approach, we evaluated how a chatbot feature could be integrated:

- Chatbot logic can be implemented in our backend and surfaced in our own dashboard UI.
- If we later want that chatbot/tool to launch inside Canvas pages, LTI is the standards-based path.

So, LTI emerged as a follow-up integration layer, not as the initial architecture:

- API website + chatbot is phase 1.
- LTI launch/integration is phase 2 for in-Canvas embedding and interoperability.

## LTI protocol essentials (issue #38)

From Canvas + 1EdTech specifications:

- LTI 1.3 uses OIDC login and signed JWT launches between Canvas (platform) and external tools.
- LTI Advantage services include:
  - AGS for grade and line-item workflows.
  - NRPS for names/roles provisioning (with granted scopes).
  - Deep Linking for inserting tool content into Canvas contexts.

These capabilities are useful once we want stronger in-Canvas integration for our dashboard/chatbot features.

## Final decision

1. Do not use browser extension as the core implementation architecture.
2. Build the product as a standalone website using Canvas API with `React + Spring Boot + MySQL`.
3. Integrate chatbot features in this web app architecture.
4. Plan LTI 1.3 as the next integration step for Canvas-embedded experience.

## Concrete next steps

1. Implement OAuth2 token flow in Spring Boot for Canvas API access.
2. Build core API endpoints for courses, assignments, and calendar aggregation.
3. Add chatbot service interface in backend and connect to React UI.
4. Run a focused LTI spike:
   - register tool with Developer Key,
   - validate launch flow,
   - document AGS/NRPS scope requirements.
5. Document security and permission boundaries for API, chatbot, and future LTI integration.

## Summary

We started by researching Canvas extension stacks, but found they are not a good primary fit for the required class stack (`Spring Boot + MySQL`).  
Because of this, we pivoted to a standalone Canvas API website architecture and included chatbot integration in that plan.  
LTI protocol research became necessary as the standards-based next step for embedding our tool experience back into Canvas.
