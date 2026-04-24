package com.chatbot.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.chatbot.dto.ChatAssistantCourse;
import com.chatbot.dto.ChatAssistantPayload;
import com.chatbot.dto.ChatAssistantRecipient;

import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Parses structured draft markers from assistant text responses.
 */
final class ChatAssistantPayloadParser {
    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();
    private static final Pattern EMAIL_DRAFT_PATTERN = Pattern.compile(
            "EMAIL_DRAFT\\s*Subject:\\s*(.+?)\\s*Body:\\s*([\\s\\S]*?)\\s*END_EMAIL_DRAFT",
            Pattern.CASE_INSENSITIVE | Pattern.DOTALL
    );
    private static final Pattern EMAIL_RECIPIENT_PATTERN = Pattern.compile(
            "EMAIL_RECIPIENT\\s*Name:\\s*(.*?)\\s*Email:\\s*(.*?)\\s*Role:\\s*(.*?)\\s*END_EMAIL_RECIPIENT",
            Pattern.CASE_INSENSITIVE | Pattern.DOTALL
    );
    private static final Pattern PIAZZA_DRAFT_PATTERN = Pattern.compile(
            "PIAZZA_DRAFT\\s*Title:\\s*(.+?)\\s*Body:\\s*([\\s\\S]*?)\\s*END_PIAZZA_DRAFT",
            Pattern.CASE_INSENSITIVE | Pattern.DOTALL
    );
    private static final Pattern PIAZZA_COURSE_PATTERN = Pattern.compile(
            "PIAZZA_COURSE\\s*CanvasCourseId:\\s*(\\d+)\\s*CourseName:\\s*(.*?)\\s*PiazzaCanvasUrl:\\s*(.*?)\\s*END_PIAZZA_COURSE",
            Pattern.CASE_INSENSITIVE | Pattern.DOTALL
    );

    ParsedAssistantMessage parseMessage(String content) {
        String rawContent = content == null ? "" : content.trim();
        ParsedAssistantMessage parsedJsonMessage = parseJsonMessage(rawContent);
        if (parsedJsonMessage != null) {
            return parsedJsonMessage;
        }

        ChatAssistantPayload assistantPayload = parsePayload(rawContent);
        if (assistantPayload == null) {
            return new ParsedAssistantMessage(rawContent, null);
        }

        return new ParsedAssistantMessage(buildDisplayContent(assistantPayload), assistantPayload);
    }

    ChatAssistantPayload parsePayload(String content) {
        String rawContent = content == null ? "" : content.trim();
        if (rawContent.isBlank()) {
            return null;
        }

        ParsedAssistantMessage parsedJsonMessage = parseJsonMessage(rawContent);
        if (parsedJsonMessage != null) {
            return parsedJsonMessage.assistantPayload();
        }

        Matcher emailDraftMatch = EMAIL_DRAFT_PATTERN.matcher(rawContent);
        if (emailDraftMatch.find()) {
            String subject = normalizeNullable(emailDraftMatch.group(1));
            String body = normalizeNullable(emailDraftMatch.group(2));
            if (subject == null || body == null) {
                return null;
            }

            Matcher emailRecipientMatch = EMAIL_RECIPIENT_PATTERN.matcher(rawContent);
            ChatAssistantRecipient recipient = null;
            if (emailRecipientMatch.find()) {
                String email = normalizeNullable(emailRecipientMatch.group(2));
                if (email != null) {
                    recipient = new ChatAssistantRecipient(
                            normalizeNullable(emailRecipientMatch.group(1)),
                            email,
                            normalizeNullable(emailRecipientMatch.group(3))
                    );
                }
            }

            return new ChatAssistantPayload(
                    "email_draft",
                    subject,
                    null,
                    body,
                    recipient,
                    null
            );
        }

        Matcher piazzaDraftMatch = PIAZZA_DRAFT_PATTERN.matcher(rawContent);
        if (piazzaDraftMatch.find()) {
            String title = normalizeNullable(piazzaDraftMatch.group(1));
            String body = normalizeNullable(piazzaDraftMatch.group(2));
            if (title == null || body == null) {
                return null;
            }

            Matcher piazzaCourseMatch = PIAZZA_COURSE_PATTERN.matcher(rawContent);
            ChatAssistantCourse course = null;
            if (piazzaCourseMatch.find()) {
                Long canvasCourseId = parseLongOrNull(normalizeNullable(piazzaCourseMatch.group(1)));
                String courseName = normalizeNullable(piazzaCourseMatch.group(2));
                String piazzaCanvasUrl = normalizeNullable(piazzaCourseMatch.group(3));
                if (canvasCourseId != null || courseName != null || piazzaCanvasUrl != null) {
                    course = new ChatAssistantCourse(canvasCourseId, courseName, piazzaCanvasUrl);
                }
            }

            return new ChatAssistantPayload(
                    "piazza_draft",
                    null,
                    title,
                    body,
                    null,
                    course
            );
        }

        return null;
    }

    private ParsedAssistantMessage parseJsonMessage(String rawContent) {
        if (rawContent == null || rawContent.isBlank()) {
            return null;
        }

        Map<String, Object> parsed;
        try {
            parsed = OBJECT_MAPPER.readValue(
                    rawContent,
                    new TypeReference<Map<String, Object>>() {
                    }
            );
        } catch (Exception exception) {
            return null;
        }

        ChatAssistantPayload assistantPayload = null;
        Object rawAssistantPayload = parsed.get("assistantPayload");
        if (rawAssistantPayload instanceof Map<?, ?> assistantPayloadMap) {
            assistantPayload = toAssistantPayload(assistantPayloadMap);
        } else {
            assistantPayload = toAssistantPayload(parsed);
        }

        String display = normalizeNullable(parsed.get("display") == null ? null : String.valueOf(parsed.get("display")));
        if (assistantPayload == null) {
            return display == null ? null : new ParsedAssistantMessage(display, null);
        }

        return new ParsedAssistantMessage(
                display == null ? buildDisplayContent(assistantPayload) : display,
                assistantPayload
        );
    }

    private ChatAssistantPayload toAssistantPayload(Map<?, ?> rawPayload) {
        String type = normalizeNullable(rawPayload.get("type") == null ? null : String.valueOf(rawPayload.get("type")));
        String body = normalizeNullable(rawPayload.get("body") == null ? null : String.valueOf(rawPayload.get("body")));
        if (type == null || body == null) {
            return null;
        }

        ChatAssistantRecipient recipient = null;
        Object rawRecipient = rawPayload.get("recipient");
        if (rawRecipient instanceof Map<?, ?> rawRecipientMap) {
            String email = normalizeNullable(rawRecipientMap.get("email") == null ? null : String.valueOf(rawRecipientMap.get("email")));
            if (email != null) {
                recipient = new ChatAssistantRecipient(
                        normalizeNullable(rawRecipientMap.get("name") == null ? null : String.valueOf(rawRecipientMap.get("name"))),
                        email,
                        normalizeNullable(rawRecipientMap.get("role") == null ? null : String.valueOf(rawRecipientMap.get("role")))
                );
            }
        }

        ChatAssistantCourse course = null;
        Object rawCourse = rawPayload.get("course");
        if (rawCourse instanceof Map<?, ?> rawCourseMap) {
            Long canvasCourseId = parseLongOrNull(
                    normalizeNullable(rawCourseMap.get("canvasCourseId") == null ? null : String.valueOf(rawCourseMap.get("canvasCourseId")))
            );
            String courseName = normalizeNullable(rawCourseMap.get("courseName") == null ? null : String.valueOf(rawCourseMap.get("courseName")));
            String piazzaCanvasUrl = normalizeNullable(
                    rawCourseMap.get("piazzaCanvasUrl") == null ? null : String.valueOf(rawCourseMap.get("piazzaCanvasUrl"))
            );
            if (canvasCourseId != null || courseName != null || piazzaCanvasUrl != null) {
                course = new ChatAssistantCourse(canvasCourseId, courseName, piazzaCanvasUrl);
            }
        }

        if ("email_draft".equals(type)) {
            String subject = normalizeNullable(rawPayload.get("subject") == null ? null : String.valueOf(rawPayload.get("subject")));
            if (subject == null) {
                return null;
            }
            return new ChatAssistantPayload(type, subject, null, body, recipient, null);
        }

        if ("piazza_draft".equals(type)) {
            String title = normalizeNullable(rawPayload.get("title") == null ? null : String.valueOf(rawPayload.get("title")));
            if (title == null) {
                return null;
            }
            return new ChatAssistantPayload(type, null, title, body, null, course);
        }

        return null;
    }

    private String buildDisplayContent(ChatAssistantPayload assistantPayload) {
        if ("email_draft".equals(assistantPayload.type())) {
            ChatAssistantRecipient recipient = assistantPayload.recipient();
            String target = recipient == null
                    ? null
                    : firstNonBlank(recipient.name(), recipient.email());
            if (target != null) {
                return "I've prepared an email draft for " + target
                        + ". Review it below before opening your mail composer.";
            }

            return "I've prepared an email draft. Review it below before opening your mail composer.";
        }

        if ("piazza_draft".equals(assistantPayload.type())) {
            ChatAssistantCourse course = assistantPayload.course();
            String courseName = course == null ? null : normalizeNullable(course.courseName());
            if (courseName != null) {
                return "I've prepared a Piazza draft for " + courseName
                        + ". Review it below before opening Piazza.";
            }

            return "I've prepared a Piazza draft. Review it below before opening Piazza.";
        }

        return "";
    }

    private String firstNonBlank(String... values) {
        for (String value : values) {
            String normalized = normalizeNullable(value);
            if (normalized != null) {
                return normalized;
            }
        }

        return null;
    }

    private Long parseLongOrNull(String value) {
        if (value == null) {
            return null;
        }

        try {
            return Long.parseLong(value);
        } catch (NumberFormatException exception) {
            return null;
        }
    }

    private String normalizeNullable(String value) {
        if (value == null) {
            return null;
        }

        String normalized = value.trim();
        return normalized.isBlank() ? null : normalized;
    }

    record ParsedAssistantMessage(String content, ChatAssistantPayload assistantPayload) {
    }
}
