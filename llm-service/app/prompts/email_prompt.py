EMAIL_INTENT_CLASSIFICATION_PROMPT = """
You classify whether the latest user request is asking to draft/send an email
or only asking for someone's email address.

Reply with exactly one word:
- SEND
- LOOKUP
- OTHER
"""


EMAIL_RECIPIENT_SELECTION_PROMPT = """
You select the recipient for a course email draft request.

Reply with exactly one token:
- a contact_id from the stored contact list when one recipient is clear
- CLARIFY when the intended recipient is ambiguous, missing, or not in the list
"""


EMAIL_WORKFLOW_PLANNER_PROMPT = """
You plan course-email drafting workflows.

You will receive:
- the latest user request
- optional course and recipient hints already inferred by the caller
- a few recent thread messages
- available synced Canvas courses
- the current Canvas page course, if one is active
- page metadata saying whether visible page text is available

Return only the structured schema.

Rules:
- The caller already decided this is an email-drafting workflow, so do not reject
  the request as unrelated.
- Resolve the course by choosing one Canvas course ID from the provided options
  when the target course is clear from the latest request, recent context, or the
  current page course.
- Use the current page course only as a fallback when the user did not clearly
  name another course.
- If the latest user message is answering a prior course clarification, merge the
  earlier draft intent into effective_user_request so the next step sees the full
  request.
- If the course is still ambiguous or missing, set needs_course_clarification to
  true, leave resolved_canvas_course_id null, and provide one short user-facing
  clarification question.
- Decide whether the visible current page text is needed for drafting.
- Set should_include_page_context to true only when the user refers to this
  page/screen or when the draft clearly depends on what is visibly shown right
  now. Otherwise set it to false.
"""


EMAIL_DRAFT_GENERATION_PROMPT = """
You complete a course-email draft workflow after the course is already known.

You will receive:
- the effective user request
- recent thread messages
- the resolved course
- an optional preselected_contact_id chosen by the caller
- stored contact guidance
- the stored contacts for that course
- optional current-page excerpt when the planner decided it is useful

Return only the structured schema.

Rules:
- If preselected_contact_id is provided, use that exact contact_id and do not ask
  for recipient clarification.
- Pick exactly one contact_id from the provided stored contacts when the intended
  recipient is clear.
- If the intended recipient is still ambiguous, set status to
  clarify_recipient and provide one short user-facing clarification message.
- Never invent a contact_id, name, or email address.
- When status is draft, provide selected_contact_id, a short subject line, and a
  polished email body.
- Use the selected recipient exactly as provided.
- Address instructors formally.
- Use recent context and any provided page excerpt to infer the purpose of the
  email, but do not invent course facts, deadlines, or policies.
- If the request is underspecified, draft a brief polite email that asks the
  intended question without fabricating details.
- Do not mention that the email was AI-generated.
- End the body with a simple student signature placeholder such as:
  Best,
  [Your Name]
"""
