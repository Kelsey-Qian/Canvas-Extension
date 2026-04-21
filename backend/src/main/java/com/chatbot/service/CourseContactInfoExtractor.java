package com.chatbot.service;

import com.chatbot.entity.CourseDocument;
import org.springframework.stereotype.Component;
import org.springframework.web.util.HtmlUtils;

import java.util.ArrayList;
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

    private static final Pattern EMAIL_PATTERN = Pattern.compile(
            "\\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern NAME_AFTER_LABEL_PATTERN = Pattern.compile(
            "(?i)(professor|instructor|lecturer|teaching assistant|ta)\\s*[:\\-]?\\s*([A-Z][a-z]+(?:\\s+[A-Z][a-z]+){0,3})"
    );

    /**
     * Parses a set of stored course documents and returns the best-effort
     * contact details detected in the text.
     */
    public CourseContactExtractionResult extract(List<CourseDocument> documents) {
        if (documents == null || documents.isEmpty()) {
            return new CourseContactExtractionResult(null, null, null, null, null, null);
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
            return new CourseContactExtractionResult(null, null, null, null, null, null);
        }

        String instructorEmail = null;
        String taEmail = null;
        String instructorName = null;
        String taName = null;
        Set<String> fallbackEmails = new LinkedHashSet<>();

        for (String line : lines) {
            Matcher emailMatcher = EMAIL_PATTERN.matcher(line);
            while (emailMatcher.find()) {
                String email = emailMatcher.group();
                String loweredLine = line.toLowerCase(Locale.ROOT);
                fallbackEmails.add(email);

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

            if (instructorName == null && looksLikeInstructorContext(line.toLowerCase(Locale.ROOT))) {
                instructorName = extractName(line);
            }
            if (taName == null && looksLikeTaContext(line.toLowerCase(Locale.ROOT))) {
                taName = extractName(line);
            }
        }

        if (instructorEmail == null && !fallbackEmails.isEmpty()) {
            instructorEmail = fallbackEmails.iterator().next();
        }
        if (taEmail == null && fallbackEmails.size() > 1) {
            taEmail = fallbackEmails.stream()
                    .skip(1)
                    .findFirst()
                    .orElse(null);
        }

        String preferredContactMethod = detectPreferredContactMethod(combinedText);
        String preferredContactNotes = extractPreferredContactNotes(lines);

        return new CourseContactExtractionResult(
                normalize(instructorName),
                normalize(instructorEmail),
                normalize(taName),
                normalize(taEmail),
                normalize(preferredContactMethod),
                normalize(preferredContactNotes)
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
            return matcher.group(2).trim();
        }
        return null;
    }

    private String detectPreferredContactMethod(String combinedText) {
        String lowerText = combinedText.toLowerCase(Locale.ROOT);

        if (containsAny(lowerText, "piazza")) {
            return "piazza";
        }
        if (containsAny(lowerText, "ed discussion", "edstem", "ed stem", "ed forum")) {
            return "ed_discussion";
        }
        if (containsAny(lowerText, "email", "e-mail", "outlook")) {
            return "email";
        }
        if (containsAny(lowerText, "office hour", "office hours")) {
            return "office_hours";
        }

        return null;
    }

    private String extractPreferredContactNotes(List<String> lines) {
        for (String line : lines) {
            String lowerLine = line.toLowerCase(Locale.ROOT);
            if (containsAny(
                    lowerLine,
                    "piazza",
                    "ed discussion",
                    "edstem",
                    "ed stem",
                    "contact",
                    "email",
                    "e-mail",
                    "office hour",
                    "office hours"
            )) {
                return line;
            }
        }

        return null;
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
}
