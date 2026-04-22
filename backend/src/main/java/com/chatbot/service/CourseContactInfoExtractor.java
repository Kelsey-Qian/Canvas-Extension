package com.chatbot.service;

import com.chatbot.entity.CourseDocument;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Extracts instructor and TA contact information from cached Canvas policy
 * documents such as syllabi and policy pages.
 */
@Component
public class CourseContactInfoExtractor {
    private static final String EMAIL_REGEX =
            "\\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}\\b";
    private static final String NAME_TOKEN_REGEX = "[A-Z][A-Za-z'\\-]+";
    private static final String PERSON_NAME_REGEX =
            NAME_TOKEN_REGEX + "(?:\\s+" + NAME_TOKEN_REGEX + "){1,4}";

    private static final Pattern EMAIL_PATTERN = Pattern.compile(
            EMAIL_REGEX,
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern NAME_AFTER_LABEL_PATTERN = Pattern.compile(
            "(?i)(?:^|\\b)"
                    + "(professor(?:s)?|instructor(?:s)?|lecturer(?:s)?|"
                    + "faculty(?: members?)?|teaching assistant(?:s)?|"
                    + "course assistant(?:s)?|tas?|ta)"
                    + "\\s*(?:[:\\-]|is|are)\\s*("
                    + PERSON_NAME_REGEX
                    + ")"
    );

    private static final Pattern LABELLED_CONTACT_SEGMENT_PATTERN = Pattern.compile(
            "(?i)(?:^|\\b)"
                    + "(professor(?:s)?|instructor(?:s)?|lecturer(?:s)?|"
                    + "faculty(?: members?)?|teaching assistant(?:s)?|"
                    + "course assistant(?:s)?|tas?|ta)"
                    + "\\s*(?:[:\\-]|is|are)\\s*(.+)$"
    );

    private static final Pattern PERSON_NAME_PATTERN = Pattern.compile(
            "\\b(" + PERSON_NAME_REGEX + ")\\b"
    );

    private static final Pattern NAME_WITH_PARENTHESES_EMAIL_PATTERN = Pattern.compile(
            "(" + PERSON_NAME_REGEX + ")\\s*\\((" + EMAIL_REGEX + ")\\)",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern NAME_WITH_ANGLE_EMAIL_PATTERN = Pattern.compile(
            "(" + PERSON_NAME_REGEX + ")\\s*<(" + EMAIL_REGEX + ")>",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern NAME_WITH_SEPARATOR_EMAIL_PATTERN = Pattern.compile(
            "(" + PERSON_NAME_REGEX + ")\\s*[-,:]\\s*(" + EMAIL_REGEX + ")",
            Pattern.CASE_INSENSITIVE
    );

    private static final List<String> INVALID_NAME_FRAGMENTS = Arrays.asList(
            "scrum master",
            "product owner",
            "attendance records",
            "final demos",
            "weekly report",
            "blue books",
            "team meeting",
            "reports",
            "deliverables",
            "topics"
    );

    private static final List<String> EMAIL_CONTACT_PHRASES = Arrays.asList(
            "email the instructor",
            "email the teaching team",
            "email me",
            "email us",
            "contact us by email",
            "contact the instructor by email",
            "questions by email"
    );

    private static final List<String> PIAZZA_CONTACT_PHRASES = Arrays.asList(
            "post questions on piazza",
            "ask questions on piazza",
            "general questions on piazza",
            "contact us on piazza"
    );

    private static final List<String> ED_CONTACT_PHRASES = Arrays.asList(
            "post questions on ed",
            "ask questions on ed",
            "general questions on ed",
            "ed discussion"
    );

    private static final List<String> OFFICE_HOURS_CONTACT_PHRASES = Arrays.asList(
            "come to office hours",
            "attend office hours",
            "visit office hours",
            "use office hours",
            "bring questions to office hours",
            "ask during office hours",
            "questions should be asked during office hours",
            "contact us during office hours"
    );

    /**
     * Parses a set of stored course documents and returns the best-effort
     * contact details detected in the text.
     */
    public CourseContactExtractionResult extract(List<CourseDocument> documents) {
        if (documents == null || documents.isEmpty()) {
            return new CourseContactExtractionResult(List.of(), List.of(), null, null);
        }

        List<String> lines = new ArrayList<>();
        for (CourseDocument document : documents) {
            String plainText = toPlainText(document.getContentText());
            if (plainText.isBlank()) {
                continue;
            }

            for (String rawLine : plainText.split("\\R")) {
                String line = rawLine.trim();
                if (!line.isBlank()) {
                    lines.add(line);
                }
            }
        }

        if (lines.isEmpty()) {
            return new CourseContactExtractionResult(List.of(), List.of(), null, null);
        }

        List<CourseContactPerson> instructors = new ArrayList<>();
        List<CourseContactPerson> tas = new ArrayList<>();

        for (String line : lines) {
            String loweredLine = line.toLowerCase(Locale.ROOT);
            if (looksLikeTaContext(loweredLine)) {
                mergeContacts(tas, extractContacts(line));
            } else if (looksLikeInstructorContext(loweredLine)) {
                mergeContacts(instructors, extractContacts(line));
            }
        }

        PreferredContactPolicy preferredContactPolicy = detectPreferredContactPolicy(lines);

        return new CourseContactExtractionResult(
                normalizeContacts(instructors),
                normalizeContacts(tas),
                normalize(preferredContactPolicy.method()),
                normalize(preferredContactPolicy.note())
        );
    }

    private String toPlainText(String htmlContent) {
        if (htmlContent == null || htmlContent.isBlank()) {
            return "";
        }

        String lineBreakToken = "__CONTACT_LINE_BREAK__";
        String withBreaks = htmlContent
                .replaceAll("(?i)<br\\s*/?>", lineBreakToken)
                .replaceAll("(?i)</p>", lineBreakToken)
                .replaceAll("(?i)</div>", lineBreakToken)
                .replaceAll("(?i)</li>", lineBreakToken);

        String withoutTags = withBreaks.replaceAll("<[^>]+>", " ");
        return HtmlUtils.htmlUnescape(withoutTags)
                .replace('\u00A0', ' ')
                .replaceAll("\\R+", " ")
                .replace(lineBreakToken, "\n")
                .replaceAll("[ \\t]+", " ")
                .replaceAll(" *\\n *", "\n")
                .replaceAll("\\n{3,}", "\n\n")
                .trim();
    }

    private boolean looksLikeInstructorContext(String text) {
        return text.contains("professor")
                || text.contains("instructor")
                || text.contains("lecturer")
                || text.contains("faculty");
    }

    private boolean looksLikeTaContext(String text) {
        if (containsAny(
                text,
                "team meeting",
                "meetings w/ ta",
                "meeting w/ ta",
                "with ta",
                "w/ ta",
                "final demos",
                "deliverables"
        )) {
            return false;
        }

        return text.contains("teaching assistant")
                || text.contains(" ta ")
                || text.contains("ta:")
                || text.contains("ta -")
                || text.startsWith("ta ")
                || text.contains("course assistant");
    }

    private String extractName(String text) {
        Matcher matcher = NAME_AFTER_LABEL_PATTERN.matcher(text);
        if (!matcher.find()) {
            return null;
        }

        String candidate = cleanDetectedName(matcher.group(2));
        return isLikelyPersonName(candidate) ? candidate : null;
    }

    private PreferredContactPolicy detectPreferredContactPolicy(List<String> lines) {
        for (String line : lines) {
            String lowerLine = line.toLowerCase(Locale.ROOT);
            if (isExplicitDiscussionBoardPreference(lowerLine, "piazza", PIAZZA_CONTACT_PHRASES)
                    || containsAny(lowerLine, "use piazza", "via piazza")) {
                return new PreferredContactPolicy("piazza", line);
            }

            if (isExplicitDiscussionBoardPreference(lowerLine, "ed", ED_CONTACT_PHRASES)
                    || containsAny(lowerLine, "edstem", "ed stem", "ed forum", "use ed")) {
                return new PreferredContactPolicy("ed_discussion", line);
            }

            if (containsAny(lowerLine, EMAIL_CONTACT_PHRASES.toArray(String[]::new))
                    || containsAny(
                    lowerLine,
                    "please email",
                    "email your instructor",
                    "email the professor",
                    "email the teaching staff",
                    "send email to"
            )) {
                return new PreferredContactPolicy("email", line);
            }

            if (containsAny(lowerLine, OFFICE_HOURS_CONTACT_PHRASES.toArray(String[]::new))) {
                return new PreferredContactPolicy("office_hours", line);
            }
        }

        return new PreferredContactPolicy(null, null);
    }

    private List<CourseContactPerson> extractContacts(String text) {
        List<CourseContactPerson> contacts = new ArrayList<>(extractContactsWithAttachedEmails(text));
        if (!contacts.isEmpty()) {
            return normalizeContacts(contacts);
        }

        List<String> names = extractNamesAfterLabel(text);
        List<String> emails = extractEmails(text);
        if (!names.isEmpty() || !emails.isEmpty()) {
            int maxSize = Math.max(names.size(), emails.size());
            for (int index = 0; index < maxSize; index++) {
                String name = index < names.size() ? names.get(index) : null;
                String email = index < emails.size() ? emails.get(index) : null;
                contacts.add(new CourseContactPerson(name, email));
            }
            return normalizeContacts(contacts);
        }

        String extractedName = extractName(text);
        if (extractedName != null) {
            return List.of(new CourseContactPerson(extractedName, null));
        }

        return List.of();
    }

    private List<CourseContactPerson> extractContactsWithAttachedEmails(String text) {
        List<CourseContactPerson> contacts = new ArrayList<>();
        collectAttachedEmailContacts(text, NAME_WITH_PARENTHESES_EMAIL_PATTERN, contacts);
        collectAttachedEmailContacts(text, NAME_WITH_ANGLE_EMAIL_PATTERN, contacts);
        collectAttachedEmailContacts(text, NAME_WITH_SEPARATOR_EMAIL_PATTERN, contacts);
        return contacts;
    }

    private void collectAttachedEmailContacts(
            String text,
            Pattern pattern,
            List<CourseContactPerson> contacts
    ) {
        Matcher matcher = pattern.matcher(text);
        while (matcher.find()) {
            String name = cleanDetectedName(matcher.group(1));
            String email = normalize(matcher.group(2));
            if (!isLikelyPersonName(name)) {
                continue;
            }
            contacts.add(new CourseContactPerson(name, email));
        }
    }

    private List<String> extractNamesAfterLabel(String text) {
        Matcher matcher = LABELLED_CONTACT_SEGMENT_PATTERN.matcher(text);
        if (!matcher.find()) {
            return List.of();
        }

        List<String> names = new ArrayList<>();
        Matcher nameMatcher = PERSON_NAME_PATTERN.matcher(matcher.group(2));
        while (nameMatcher.find()) {
            String candidate = cleanDetectedName(nameMatcher.group(1));
            if (isLikelyPersonName(candidate)) {
                names.add(candidate);
            }
        }
        return names;
    }

    private List<String> extractEmails(String text) {
        List<String> emails = new ArrayList<>();
        Matcher matcher = EMAIL_PATTERN.matcher(text);
        while (matcher.find()) {
            emails.add(normalize(matcher.group()));
        }
        return emails;
    }

    private void mergeContacts(List<CourseContactPerson> currentContacts, List<CourseContactPerson> newContacts) {
        if (newContacts == null || newContacts.isEmpty()) {
            return;
        }
        currentContacts.addAll(newContacts);
    }

    private List<CourseContactPerson> normalizeContacts(List<CourseContactPerson> contacts) {
        List<CourseContactPerson> normalized = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (CourseContactPerson contact : contacts) {
            if (contact == null) {
                continue;
            }

            String name = cleanDetectedName(contact.name());
            String email = normalize(contact.email());
            if (name == null && email == null) {
                continue;
            }

            String dedupeKey = (name == null ? "" : name.toLowerCase(Locale.ROOT))
                    + "|"
                    + (email == null ? "" : email.toLowerCase(Locale.ROOT));
            if (!seen.add(dedupeKey)) {
                continue;
            }
            normalized.add(new CourseContactPerson(name, email));
        }
        return normalized;
    }

    private boolean isExplicitDiscussionBoardPreference(
            String lowerLine,
            String platformKeyword,
            List<String> directPhrases
    ) {
        if (containsAny(lowerLine, directPhrases.toArray(String[]::new))) {
            return true;
        }

        if (!lowerLine.contains(platformKeyword)) {
            return false;
        }

        boolean directsQuestionsToPlatform = containsAny(
                lowerLine,
                "post",
                "ask",
                "use",
                "via " + platformKeyword,
                "on " + platformKeyword
        );
        boolean describesQuestionFlow = containsAny(
                lowerLine,
                "question",
                "questions",
                "before emailing",
                "instead of emailing",
                "rather than emailing"
        );
        return directsQuestionsToPlatform && describesQuestionFlow;
    }

    private boolean containsAny(String text, String... terms) {
        for (String term : terms) {
            if (text.contains(term)) {
                return true;
            }
        }
        return false;
    }

    private String normalize(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String cleanDetectedName(String value) {
        String normalized = normalize(value);
        if (normalized == null) {
            return null;
        }

        String cleaned = normalized.replaceFirst("(?i)^(and|or)\\s+", "");
        cleaned = cleaned.replaceAll("^[-,:\\s]+", "");
        return normalize(cleaned);
    }

    private boolean isLikelyPersonName(String candidate) {
        if (candidate == null) {
            return false;
        }
        String loweredCandidate = candidate.toLowerCase(Locale.ROOT);
        for (String invalidFragment : INVALID_NAME_FRAGMENTS) {
            if (loweredCandidate.contains(invalidFragment)) {
                return false;
            }
        }
        return true;
    }

    private record PreferredContactPolicy(String method, String note) {
    }
}
