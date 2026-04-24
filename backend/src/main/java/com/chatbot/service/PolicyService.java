package com.chatbot.service;

import com.chatbot.dto.PolicyResponse;
import com.chatbot.entity.Course;
import com.chatbot.entity.CourseDocument;
import com.chatbot.model.CanvasModule;
import com.chatbot.model.CanvasModuleItem;
import com.chatbot.model.CanvasPage;
import com.chatbot.model.CanvasPageSummary;
import com.chatbot.model.CanvasSyllabus;
import com.chatbot.model.CanvasTeacher;
import com.chatbot.repository.CourseDocumentRepository;
import com.chatbot.repository.CourseRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.HtmlUtils;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Manages course policy documents including syllabus and module information.
 * Handles fetching from Canvas API and caching in local database.
 */
@Service
public class PolicyService {
    private static final Logger log = LoggerFactory.getLogger(PolicyService.class);
    private static final String MULTI_CONTACT_SEPARATOR = "\n";
    private static final String MISSING_CONTACT_VALUE = "__NULL_CONTACT__";

    private static final Pattern EMAIL_PATTERN = Pattern.compile(
            "\\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}\\b",
            Pattern.CASE_INSENSITIVE
    );

    private static final Pattern CANVAS_PAGE_LINK_PATTERN = Pattern.compile(
            "(?i)<a[^>]+href=\"[^\"]*/courses/\\d+/pages/([^\"?#]+)[^\"]*\"[^>]*>(.*?)</a>"
    );

    private static final List<String> CONTACT_TITLE_KEYWORDS = Arrays.asList(
            "contact", "communication", "staff", "teaching team", "instructor",
            "course staff", "office hours", "faq", "about this course", "syllabus"
    );

    private static final List<String> CONTACT_PAGE_SLUG_KEYWORDS = Arrays.asList(
            "syllabus", "contact", "communication", "staff", "teaching-team",
            "teaching_team", "instructor", "office-hours", "office_hours"
    );

    private static final List<String> CONTACT_CONTENT_PHRASES = Arrays.asList(
            "contact the instructor",
            "contact the teaching team",
            "email the instructor",
            "email me",
            "email us",
            "office hours",
            "post questions on piazza",
            "ask questions on piazza",
            "contact us on piazza",
            "general questions on piazza",
            "post questions on ed",
            "ask questions on ed",
            "general questions on ed",
            "ed discussion",
            "edstem",
            "teaching team",
            "course staff",
            "instructor:",
            "professor:",
            "ta:",
            "teaching assistant:"
    );

    private static final List<String> EXPLICIT_PIAZZA_CONTACT_PHRASES = Arrays.asList(
            "post questions on piazza",
            "ask questions on piazza",
            "general questions on piazza",
            "contact us on piazza",
            "use piazza"
    );

    private static final List<String> EXPLICIT_ED_CONTACT_PHRASES = Arrays.asList(
            "post questions on ed",
            "ask questions on ed",
            "general questions on ed",
            "ed discussion",
            "use ed"
    );

    private static final List<String> EXPLICIT_EMAIL_CONTACT_PHRASES = Arrays.asList(
            "please email",
            "email the instructor",
            "email the teaching team",
            "email me",
            "email us",
            "contact us by email",
            "contact the instructor by email",
            "questions by email",
            "private matters by email",
            "send email to"
    );

    private static final List<String> EXPLICIT_OFFICE_HOURS_CONTACT_PHRASES = Arrays.asList(
            "come to office hours",
            "attend office hours",
            "visit office hours",
            "use office hours",
            "bring questions to office hours",
            "ask during office hours",
            "questions should be asked during office hours",
            "contact us during office hours"
    );

    private final CourseDocumentRepository courseDocumentRepository;
    private final CourseRepository courseRepository;
    private final CanvasService canvasService;
    private final CourseContactInfoExtractor courseContactInfoExtractor;
    private final CourseContactLlmExtractionService courseContactLlmExtractionService;

    public PolicyService(
        CourseDocumentRepository courseDocumentRepository,
        CourseRepository courseRepository,
        CanvasService canvasService,
        CourseContactInfoExtractor courseContactInfoExtractor,
        CourseContactLlmExtractionService courseContactLlmExtractionService
    ) {
        this.courseDocumentRepository = courseDocumentRepository;
        this.courseRepository = courseRepository;
        this.canvasService = canvasService;
        this.courseContactInfoExtractor = courseContactInfoExtractor;
        this.courseContactLlmExtractionService = courseContactLlmExtractionService;
    }

    /**
     * Returns all cached policy documents for a specific course.
     *
     * @param courseId The local course ID
     * @return List of policy response payloads
     */
    @Transactional(readOnly = true)
    public List<PolicyResponse> getCoursePolicies(Long courseId) {
        Course course = courseRepository.findById(courseId)
            .orElseThrow(() -> new IllegalArgumentException("Course not found: " + courseId));

        return courseDocumentRepository.findByCourse(course)
            .stream()
            .map(this::toResponse)
            .toList();
    }

    /**
     * Returns all cached policy documents for a specific course by Canvas course ID.
     * Automatically syncs from Canvas if data is older than 2 weeks or if no data exists.
     *
     * @param canvasCourseId The Canvas course ID
     * @return List of policy response payloads
     */
    @Transactional
    public List<PolicyResponse> getCoursePoliciesByCanvasId(Long canvasCourseId) {
        Course course = courseRepository.findByCanvasCourseId(canvasCourseId)
            .orElseThrow(() -> new IllegalArgumentException("Course not found: " + canvasCourseId));

        List<CourseDocument> documents = courseDocumentRepository.findByCourse(course);

        // Auto-sync if no data exists or if data is older than 2 weeks
        if (shouldAutoSync(documents)) {
            System.out.println("Auto-syncing policies for course " + canvasCourseId + " (data is stale or missing)");
            return syncPoliciesFromCanvas(canvasCourseId);
        }

        return documents.stream()
            .map(this::toResponse)
            .toList();
    }

    /**
     * Checks if policy documents should be auto-synced.
     * Returns true if no documents exist or if any document is older than 2 weeks.
     */
    private boolean shouldAutoSync(List<CourseDocument> documents) {
        if (documents == null || documents.isEmpty()) {
            return true;
        }

        LocalDateTime twoWeeksAgo = LocalDateTime.now().minusWeeks(2);

        // Check if any document has lastSynced older than 2 weeks
        return documents.stream()
            .anyMatch(doc -> doc.getLastSynced() == null || doc.getLastSynced().isBefore(twoWeeksAgo));
    }

    /**
     * Fetches policy information (syllabus and modules) from Canvas API
     * and stores/updates it in the local database.
     *
     * @param canvasCourseId The Canvas course ID
     * @return List of updated policy documents
     */
    @Transactional
    public List<PolicyResponse> syncPoliciesFromCanvas(Long canvasCourseId) {
        Course course = courseRepository.findByCanvasCourseId(canvasCourseId)
            .orElseThrow(() -> new IllegalArgumentException("Course not found: " + canvasCourseId));

        // Sync syllabus
        syncSyllabus(course, canvasCourseId);

        // Sync course home/front page because contact details often live there.
        syncFrontPage(course, canvasCourseId);

        // Sync directly from the Canvas page index so we do not depend solely on
        // front-page links to discover syllabus/contact pages.
        syncRelevantCoursePagesFromIndex(course, canvasCourseId);

        // Sync modules
        syncModules(course, canvasCourseId);

        // Follow one more level of contact-related links (for example
        // front page -> course syllabus -> contacts page).
        syncLinkedPagesFromStoredDocuments(course, canvasCourseId);

        // Prefer authoritative teacher roster names over document inference.
        syncInstructorRoster(course, canvasCourseId);

        // Extract contact metadata from the refreshed policy documents.
        refreshCourseContactInfo(course);

        return getCoursePolicies(course.getId());
    }

    /**
     * Recomputes stored course contact details from cached policy documents.
     */
    @Transactional
    public void refreshCourseContactInfo(Course course) {
        List<CourseDocument> documents = courseDocumentRepository.findByCourse(course);
        List<CourseDocument> contactRelevantDocuments = selectContactRelevantDocuments(documents);

        CourseContactExtractionResult llmExtracted = courseContactLlmExtractionService.extract(
                course,
                contactRelevantDocuments
        );
        CourseContactExtractionResult heuristicExtracted = courseContactInfoExtractor.extract(contactRelevantDocuments);
        CourseContactExtractionResult extracted = mergeExtractionResults(llmExtracted, heuristicExtracted);
        PreferredContactPolicy preferredContactPolicy = sanitizePreferredContactPolicy(
                normalize(extracted.preferredContactMethod()),
                normalize(extracted.preferredContactNotes())
        );

        List<CourseContactPerson> extractedInstructors = normalizeContacts(extracted.instructors());
        List<CourseContactPerson> instructorContacts = extractedInstructors.isEmpty()
                ? fallbackRosterContacts(course.getCanvasCourseId())
                : extractedInstructors;

        course.setInstructorName(joinContactValues(instructorContacts, true));
        course.setInstructorEmail(joinContactValues(instructorContacts, false));
        course.setTaName(joinContactValues(normalizeContacts(extracted.tas()), true));
        course.setTaEmail(joinContactValues(normalizeContacts(extracted.tas()), false));
        course.setPreferredContactMethod(preferredContactPolicy.method());
        course.setPreferredContactNotes(preferredContactPolicy.note());

        courseRepository.save(course);
    }

    /**
     * Fetches and stores syllabus information from Canvas.
     */
    private void syncSyllabus(Course course, Long canvasCourseId) {
        CanvasSyllabus syllabus = canvasService.getCourseSyllabus(canvasCourseId);
        if (syllabus == null || syllabus.syllabusBody() == null || syllabus.syllabusBody().isEmpty()) {
            log.debug("No syllabus found for course: {}", canvasCourseId);
            return;
        }

        CourseDocument document = courseDocumentRepository
            .findByCourseAndSourceTypeAndSourceIdentifier(course, "syllabus", canvasCourseId.toString())
            .orElseGet(CourseDocument::new);

        document.setCourse(course);
        document.setSourceType("syllabus");
        document.setSourceIdentifier(canvasCourseId.toString());
        document.setTitle(course.getCourseName() + " - Syllabus");
        document.setContentText(syllabus.syllabusBody());
        document.setSourceUrl(null);
        document.setLastSynced(LocalDateTime.now());

        courseDocumentRepository.save(document);
    }

    /**
     * Fetches and stores the course front/home page when available.
     */
    private void syncFrontPage(Course course, Long canvasCourseId) {
        CanvasPage page = canvasService.getCourseFrontPage(canvasCourseId);
        if (page == null || page.body() == null || page.body().isEmpty()) {
            log.debug("No front page found for course: {}", canvasCourseId);
            return;
        }

        CourseDocument document = courseDocumentRepository
                .findByCourseAndSourceTypeAndSourceIdentifier(course, "front_page", "front_page")
                .orElseGet(CourseDocument::new);

        document.setCourse(course);
        document.setSourceType("front_page");
        document.setSourceIdentifier("front_page");
        document.setTitle(page.title() != null && !page.title().isBlank()
                ? page.title()
                : course.getCourseName() + " - Course Home");
        document.setContentText(page.body());
        document.setSourceUrl(page.htmlUrl());
        document.setLastSynced(LocalDateTime.now());

        courseDocumentRepository.save(document);
        log.debug("Synced front page: {}", document.getTitle());

        syncLinkedRelevantPages(course, canvasCourseId, page.body());
    }

    /**
     * Keywords to identify policy-related content in module items.
     */
    private static final List<String> POLICY_KEYWORDS = Arrays.asList(
        "policy", "policies", "syllabus", "grading", "attendance",
        "late work", "plagiarism", "academic honesty", "academic integrity",
        "cheating", "collaboration", "deadline", "extension", "submission",
        "late submission", "makeup", "regrade", "contact", "communication",
        "staff", "teaching team", "instructor", "course staff", "course info",
        "office hours", "faq", "about this course"
    );

    /**
     * Fetches and stores policy-related pages from module items.
     * Only processes Page-type items with policy-related keywords in their titles.
     */
    private void syncModules(Course course, Long canvasCourseId) {
        List<CanvasModule> modules = canvasService.getCourseModules(canvasCourseId);

        for (CanvasModule module : modules) {
            if (module.items() == null || module.items().isEmpty()) {
                continue;
            }

            // Filter module items for policy-related pages
            for (CanvasModuleItem item : module.items()) {
                if (isPolicyRelatedPage(item)) {
                    syncPolicyPage(course, canvasCourseId, item);
                }
            }
        }
    }

    /**
     * Checks if a module item is a policy-related page based on title keywords.
     */
    private boolean isPolicyRelatedPage(CanvasModuleItem item) {
        // Only process Page type items
        if (!"Page".equalsIgnoreCase(item.type())) {
            return false;
        }

        // Check if title contains any policy-related keywords
        String title = item.title();
        if (title == null) {
            return false;
        }

        String lowerTitle = title.toLowerCase(Locale.ROOT);
        return POLICY_KEYWORDS.stream()
            .anyMatch(lowerTitle::contains);
    }

    /**
     * Fetches page content from Canvas and stores it as a policy document.
     */
    private void syncPolicyPage(Course course, Long canvasCourseId, CanvasModuleItem item) {
        if (item.pageUrl() == null) {
            log.debug("No page URL for item: {}", item.title());
            return;
        }

        syncNamedPage(course, canvasCourseId, item.pageUrl(), "policy_page");
    }

    private void syncNamedPage(Course course, Long canvasCourseId, String pageUrl, String sourceType) {
        if (pageUrl == null || pageUrl.isBlank()) {
            return;
        }

        CanvasPage page = canvasService.getCoursePage(canvasCourseId, pageUrl);
        if (page == null || page.body() == null || page.body().isEmpty()) {
            log.debug("No content found for page: {}", pageUrl);
            return;
        }

        String identifier = "page_" + (page.pageId() != null ? page.pageId() : pageUrl);
        CourseDocument document = courseDocumentRepository
            .findByCourseAndSourceTypeAndSourceIdentifier(course, sourceType, identifier)
            .orElseGet(CourseDocument::new);

        document.setCourse(course);
        document.setSourceType(sourceType);
        document.setSourceIdentifier(identifier);
        document.setTitle(page.title());
        document.setContentText(page.body());
        document.setSourceUrl(page.htmlUrl());
        document.setLastSynced(LocalDateTime.now());

        courseDocumentRepository.save(document);
        log.debug("Synced {}: {}", sourceType, page.title());
    }

    private void syncInstructorRoster(Course course, Long canvasCourseId) {
        List<CourseContactPerson> rosterContacts = fallbackRosterContacts(canvasCourseId);
        if (rosterContacts.isEmpty()) {
            return;
        }
        course.setInstructorName(joinContactValues(rosterContacts, true));
        course.setInstructorEmail(joinContactValues(rosterContacts, false));
        courseRepository.save(course);
    }

    private List<CourseContactPerson> fallbackRosterContacts(Long canvasCourseId) {
        if (canvasCourseId == null) {
            return List.of();
        }

        List<CanvasTeacher> teachers = canvasService.getCourseTeachers(canvasCourseId);
        if (teachers == null || teachers.isEmpty()) {
            return List.of();
        }

        return teachers.stream()
                .map(CanvasTeacher::name)
                .map(this::normalize)
                .filter(name -> name != null && !name.isBlank())
                .distinct()
                .map(name -> new CourseContactPerson(name, null))
                .toList();
    }

    private List<CourseDocument> selectContactRelevantDocuments(List<CourseDocument> documents) {
        return documents.stream()
                .filter(this::isContactRelevantDocument)
                .toList();
    }

    private boolean isContactRelevantDocument(CourseDocument document) {
        if (document == null) {
            return false;
        }

        String sourceType = normalize(document.getSourceType());
        if ("syllabus".equalsIgnoreCase(sourceType)
                || "front_page".equalsIgnoreCase(sourceType)
                || "linked_page".equalsIgnoreCase(sourceType)) {
            return true;
        }

        String title = normalize(document.getTitle());
        String lowerTitle = title == null ? "" : title.toLowerCase(Locale.ROOT);
        if (CONTACT_TITLE_KEYWORDS.stream().anyMatch(lowerTitle::contains)) {
            return true;
        }

        String plainText = toPlainText(document.getContentText()).toLowerCase(Locale.ROOT);
        if (plainText.isBlank()) {
            return false;
        }

        if (EMAIL_PATTERN.matcher(plainText).find()) {
            return true;
        }

        return CONTACT_CONTENT_PHRASES.stream().anyMatch(plainText::contains);
    }

    private void syncLinkedRelevantPages(Course course, Long canvasCourseId, String htmlContent) {
        if (htmlContent == null || htmlContent.isBlank()) {
            return;
        }

        Matcher matcher = CANVAS_PAGE_LINK_PATTERN.matcher(htmlContent);
        Set<String> pageUrls = new LinkedHashSet<>();

        while (matcher.find()) {
            String pageUrl = normalize(HtmlUtils.htmlUnescape(matcher.group(1)));
            String linkText = normalize(toPlainText(matcher.group(2)));
            if (pageUrl == null) {
                continue;
            }
            if (isRelevantLinkedPage(pageUrl, linkText)) {
                pageUrls.add(pageUrl);
            }
        }

        for (String pageUrl : pageUrls) {
            syncNamedPage(course, canvasCourseId, pageUrl, "linked_page");
        }
    }

    private void syncLinkedPagesFromStoredDocuments(Course course, Long canvasCourseId) {
        List<CourseDocument> documents = courseDocumentRepository.findByCourse(course);
        for (CourseDocument document : documents) {
            String sourceType = normalize(document.getSourceType());
            if (!"front_page".equalsIgnoreCase(sourceType)
                    && !"linked_page".equalsIgnoreCase(sourceType)
                    && !"syllabus".equalsIgnoreCase(sourceType)) {
                continue;
            }
            syncLinkedRelevantPages(course, canvasCourseId, document.getContentText());
        }
    }

    private void syncRelevantCoursePagesFromIndex(Course course, Long canvasCourseId) {
        List<CanvasPageSummary> pages = canvasService.getCoursePages(canvasCourseId);
        if (pages == null || pages.isEmpty()) {
            return;
        }

        for (CanvasPageSummary page : pages) {
            if (page == null || Boolean.FALSE.equals(page.published())) {
                continue;
            }

            String pageUrl = normalize(page.url());
            String title = normalize(page.title());
            if (!isRelevantLinkedPage(pageUrl, title)) {
                continue;
            }

            syncNamedPage(course, canvasCourseId, pageUrl, "linked_page");
        }
    }

    private boolean isRelevantLinkedPage(String pageUrl, String linkText) {
        String lowerUrl = pageUrl.toLowerCase(Locale.ROOT);
        String lowerText = linkText == null ? "" : linkText.toLowerCase(Locale.ROOT);

        return CONTACT_PAGE_SLUG_KEYWORDS.stream().anyMatch(lowerUrl::contains)
                || CONTACT_TITLE_KEYWORDS.stream().anyMatch(lowerText::contains);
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

    /**
     * Converts a CourseDocument entity to a PolicyResponse DTO.
     */
    private PolicyResponse toResponse(CourseDocument document) {
        return new PolicyResponse(
            document.getId(),
            document.getCourse().getId(),
            document.getSourceType(),
            document.getSourceIdentifier(),
            document.getTitle(),
            document.getContentText(),
            document.getSourceUrl(),
            document.getLastSynced()
        );
    }

    private String firstNonBlank(String primary, String fallback) {
        return primary != null && !primary.isBlank() ? primary : fallback;
    }

    private String normalize(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private PreferredContactPolicy sanitizePreferredContactPolicy(String method, String note) {
        if (method == null || note == null) {
            return new PreferredContactPolicy(null, null);
        }

        String lowerNote = note.toLowerCase(Locale.ROOT);
        boolean isExplicit;
        switch (method.toLowerCase(Locale.ROOT)) {
            case "piazza" ->
                    isExplicit = mentionsExplicitDiscussionBoardPreference(
                            lowerNote,
                            "piazza",
                            EXPLICIT_PIAZZA_CONTACT_PHRASES
                    );
            case "ed_discussion" ->
                    isExplicit = mentionsExplicitDiscussionBoardPreference(
                            lowerNote,
                            "ed",
                            EXPLICIT_ED_CONTACT_PHRASES
                    )
                            || lowerNote.contains("edstem")
                            || lowerNote.contains("ed stem")
                            || lowerNote.contains("ed forum");
            case "email" ->
                    isExplicit = EXPLICIT_EMAIL_CONTACT_PHRASES.stream().anyMatch(lowerNote::contains);
            case "office_hours" ->
                    isExplicit = EXPLICIT_OFFICE_HOURS_CONTACT_PHRASES.stream().anyMatch(lowerNote::contains);
            default -> isExplicit = false;
        }

        return isExplicit ? new PreferredContactPolicy(method, note) : new PreferredContactPolicy(null, null);
    }

    private boolean mentionsExplicitDiscussionBoardPreference(
            String lowerText,
            String platformKeyword,
            List<String> directPhrases
    ) {
        if (directPhrases.stream().anyMatch(lowerText::contains)) {
            return true;
        }

        if (!lowerText.contains(platformKeyword)) {
            return false;
        }

        boolean directsQuestionsToPlatform = containsAny(
                lowerText,
                "post",
                "ask",
                "use",
                "via " + platformKeyword,
                "on " + platformKeyword
        );
        boolean describesQuestionFlow = containsAny(
                lowerText,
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

    private List<CourseContactPerson> normalizeContacts(List<CourseContactPerson> contacts) {
        if (contacts == null || contacts.isEmpty()) {
            return List.of();
        }

        List<CourseContactPerson> normalized = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (CourseContactPerson contact : contacts) {
            if (contact == null) {
                continue;
            }
            String name = normalize(contact.name());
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

    private String joinContactValues(List<CourseContactPerson> contacts, boolean useName) {
        if (contacts == null || contacts.isEmpty()) {
            return null;
        }

        List<String> values = new ArrayList<>();
        boolean hasAnyConcreteValue = false;
        for (CourseContactPerson contact : contacts) {
            String value = normalize(useName ? contact.name() : contact.email());
            if (value == null) {
                values.add(MISSING_CONTACT_VALUE);
                continue;
            }

            hasAnyConcreteValue = true;
            values.add(value);
        }

        return hasAnyConcreteValue ? String.join(MULTI_CONTACT_SEPARATOR, values) : null;
    }

    private CourseContactExtractionResult mergeExtractionResults(
            CourseContactExtractionResult primary,
            CourseContactExtractionResult fallback
    ) {
        String preferredContactMethod = firstNonBlank(
                primary.preferredContactMethod(),
                fallback.preferredContactMethod()
        );
        String preferredContactNotes = null;

        if (preferredContactMethod != null) {
            if (preferredContactMethod.equals(primary.preferredContactMethod())) {
                preferredContactNotes = firstNonBlank(
                        primary.preferredContactNotes(),
                        preferredContactMethod.equals(fallback.preferredContactMethod())
                                ? fallback.preferredContactNotes()
                                : null
                );
            } else {
                preferredContactNotes = fallback.preferredContactNotes();
            }
        }

        return new CourseContactExtractionResult(
                primary.instructors() != null && !primary.instructors().isEmpty()
                        ? primary.instructors()
                        : fallback.instructors(),
                primary.tas() != null && !primary.tas().isEmpty()
                        ? primary.tas()
                        : fallback.tas(),
                preferredContactMethod,
                preferredContactNotes
        );
    }

    private record PreferredContactPolicy(String method, String note) {
    }
}
