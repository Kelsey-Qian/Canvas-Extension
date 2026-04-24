package com.chatbot.entity;

import com.chatbot.converter.EncryptedStringConverter;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.LocalDateTime;

/**
 * Stores cached Canvas course metadata used by the extension.
 */
@Entity
@Table(name = "course")
public class Course extends BaseTimeEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "canvas_course_id", nullable = false, unique = true)
    private Long canvasCourseId;

    @Column(name = "course_name", nullable = false)
    private String courseName;

    @Column(name = "course_code")
    private String courseCode;

    @Column(name = "term_name")
    private String termName;

    @Column(name = "instructor_name")
    private String instructorName;

    @Convert(converter = EncryptedStringConverter.class)
    @Column(name = "instructor_email", length = 512)
    private String instructorEmail;

    @Column(name = "ta_name")
    private String taName;

    @Convert(converter = EncryptedStringConverter.class)
    @Column(name = "ta_email", length = 512)
    private String taEmail;

    @Column(name = "preferred_contact_method")
    private String preferredContactMethod;

    @Column(name = "preferred_contact_notes", length = 2000)
    private String preferredContactNotes;

    @Column(name = "piazza_enabled")
    private Boolean piazzaEnabled;

    @Column(name = "piazza_canvas_url", length = 1024)
    private String piazzaCanvasUrl;

    @Column(name = "piazza_last_synced")
    private LocalDateTime piazzaLastSynced;

    @Column(name = "last_synced")
    private LocalDateTime lastSynced;

    public Long getId() {
        return id;
    }

    public Long getCanvasCourseId() {
        return canvasCourseId;
    }

    public void setCanvasCourseId(Long canvasCourseId) {
        this.canvasCourseId = canvasCourseId;
    }

    public String getCourseName() {
        return courseName;
    }

    public void setCourseName(String courseName) {
        this.courseName = courseName;
    }

    public String getCourseCode() {
        return courseCode;
    }

    public void setCourseCode(String courseCode) {
        this.courseCode = courseCode;
    }

    public String getTermName() {
        return termName;
    }

    public void setTermName(String termName) {
        this.termName = termName;
    }

    public String getInstructorName() {
        return instructorName;
    }

    public void setInstructorName(String instructorName) {
        this.instructorName = instructorName;
    }

    public String getInstructorEmail() {
        return instructorEmail;
    }

    public void setInstructorEmail(String instructorEmail) {
        this.instructorEmail = instructorEmail;
    }

    public String getTaName() {
        return taName;
    }

    public void setTaName(String taName) {
        this.taName = taName;
    }

    public String getTaEmail() {
        return taEmail;
    }

    public void setTaEmail(String taEmail) {
        this.taEmail = taEmail;
    }

    public String getPreferredContactMethod() {
        return preferredContactMethod;
    }

    public void setPreferredContactMethod(String preferredContactMethod) {
        this.preferredContactMethod = preferredContactMethod;
    }

    public String getPreferredContactNotes() {
        return preferredContactNotes;
    }

    public void setPreferredContactNotes(String preferredContactNotes) {
        this.preferredContactNotes = preferredContactNotes;
    }

    public Boolean getPiazzaEnabled() {
        return piazzaEnabled;
    }

    public void setPiazzaEnabled(Boolean piazzaEnabled) {
        this.piazzaEnabled = piazzaEnabled;
    }

    public String getPiazzaCanvasUrl() {
        return piazzaCanvasUrl;
    }

    public void setPiazzaCanvasUrl(String piazzaCanvasUrl) {
        this.piazzaCanvasUrl = piazzaCanvasUrl;
    }

    public LocalDateTime getPiazzaLastSynced() {
        return piazzaLastSynced;
    }

    public void setPiazzaLastSynced(LocalDateTime piazzaLastSynced) {
        this.piazzaLastSynced = piazzaLastSynced;
    }

    public LocalDateTime getLastSynced() {
        return lastSynced;
    }

    public void setLastSynced(LocalDateTime lastSynced) {
        this.lastSynced = lastSynced;
    }
}
