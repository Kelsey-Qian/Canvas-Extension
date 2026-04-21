package com.chatbot.service;

import com.chatbot.entity.CourseDocument;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Extracts instructor and TA contact information from cached Canvas policy
 * documents such as syllabi and policy pages.
 */
@Component
public class CourseContactInfoExtractor {

    private static final Pattern EMAIL_PATTERN = Pattern.compile(
            "\\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern NAME_AFTER_LABEL_PATTERN = Pattern.compile(
            "(?i)(?:^|\\b)(professor|instructor|lecturer|faculty|teaching assistant|course assistant|ta)\\s*(?:[:\\-]|is)\\s*([A-Z][a-z]+(?:\\s+[A-Z][a-z]+){0,3})"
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
        StringBuilder combinedTextBuilder = new StringBuilder();

        for (CourseDocument document : documents) {
            String plainText = toPlainText(document.getContentText());
            if (plainText.isBlank()) {
                continue;
            }

            combinedTextBuilder.append(plainText).append('\n');
            for (String rawLine : plainText.split("\\R")) {
                String line = rawLine.trim();
                if (!line.isBlank()) {
                    lines.add(line);
                }
            }
        }

        String combinedText = combinedTextBuilder.toString();
        if (combinedText.isBlank()) {
            return new CourseContactExtractionResult(List.of(), List.of(), null, null);
        }

        String instructorEmail = null;
        String taEmail = null;
        String instructorName = null;
        String taName = null;

        for (String line : lines) {
            String loweredLine = line.toLowerCase(Locale.ROOT);
            Matcher emailMatcher = EMAIL_PATTERN.matcher(line);
            while (emailMatcher.find()) {
                String email = emailMatcher.group();

                if (taEmail == null && looksLikeTaContext(loweredLine)) {
                    taEmail = email;
                    taName = firstNonBlank(taName, extractName(line));
                    continue;
                }

                if (instructorEmail == null && looksLikeInstructorContext(loweredLine)) {
                    instructorEmail = email;
                    instructorName = firstNonBlank(instructorName, extractName(line));
                    continue;
                }
            }

            if (instructorName == null && looksLikeInstructorContext(loweredLine)) {
                instructorName = extractName(line);
            }
            if (taName == null && looksLikeTaContext(loweredLine)) {
                taName = extractName(line);
            }
        }

        PreferredContactPolicy preferredContactPolicy = detectPreferredContactPolicy(lines);

        return new CourseContactExtractionResult(
                buildContactList(normalize(instructorName), normalize(instructorEmail)),
                buildContactList(normalize(taName), normalize(taEmail)),
                normalize(preferredContactPolicy.method()),
                normalize(preferredContactPolicy.note())
        );
    }

    private String toPlainText(String htmlContent) {
        if (htmlContent == null || htmlContent.isBlank()) {
            return "";
        }

        String withBreaks = htmlContent
                .replaceAll("(?i)<br\\s*/?>", "\n")
                .replaceAll("(?i)</p>", "\n")
                .replaceAll("(?i)</div>", "\n")
                .replaceAll("(?i)</li>", "\n");

        String withoutTags = withBreaks.replaceAll("<[^>]+>", " ");
        return HtmlUtils.htmlUnescape(withoutTags)
                .replace('\u00A0', ' ')
                .replaceAll("[ \\t]+", " ")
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
        if (matcher.find()) {
            String candidate = matcher.group(2).trim();
            return isLikelyPersonName(candidate) ? candidate : null;
        }
        return null;
    }

    private PreferredContactPolicy detectPreferredContactPolicy(List<String> lines) {
        for (String line : lines) {
            String lowerLine = line.toLowerCase(Locale.ROOT);
            if (containsAny(lowerLine, PIAZZA_CONTACT_PHRASES.toArray(String[]::new))
                    || containsAny(lowerLine, "use piazza", "via piazza")) {
                return new PreferredContactPolicy("piazza", line);
            }

            if (containsAny(lowerLine, ED_CONTACT_PHRASES.toArray(String[]::new))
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

    private boolean containsAny(String text, String... terms) {
        for (String term : terms) {
            if (text.contains(term)) {
                return true;
            }
        }
        return false;
    }

    private String firstNonBlank(String currentValue, String newValue) {
        return currentValue != null && !currentValue.isBlank() ? currentValue : newValue;
    }

    private String normalize(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private boolean isLikelyPersonName(String candidate) {
        String loweredCandidate = candidate.toLowerCase(Locale.ROOT);
        for (String invalidFragment : INVALID_NAME_FRAGMENTS) {
            if (loweredCandidate.contains(invalidFragment)) {
                return false;
            }
        }
        return true;
    }

    private List<CourseContactPerson> buildContactList(String name, String email) {
        if (name == null && email == null) {
            return List.of();
        }
        return List.of(new CourseContactPerson(name, email));
    }

    private record PreferredContactPolicy(String method, String note) {
    }
}
