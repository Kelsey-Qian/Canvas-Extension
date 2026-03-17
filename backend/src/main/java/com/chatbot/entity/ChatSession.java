package com.chatbot.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

/**
 * Groups chat interactions for a user, optionally within a course context.
 */
@Entity
@Table(name = "chat_session")
public class ChatSession extends BaseTimeEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private AppUser user;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "course_id")
    private Course course;

    @Column(nullable = false)
    private String title;

    @Column(name = "canvas_page_url")
    private String canvasPageUrl;

    @Column(name = "canvas_context_type")
    private String canvasContextType;

    public Long getId() {
        return id;
    }

    public AppUser getUser() {
        return user;
    }

    public void setUser(AppUser user) {
        this.user = user;
    }

    public Course getCourse() {
        return course;
    }

    public void setCourse(Course course) {
        this.course = course;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getCanvasPageUrl() {
        return canvasPageUrl;
    }

    public void setCanvasPageUrl(String canvasPageUrl) {
        this.canvasPageUrl = canvasPageUrl;
    }

    public String getCanvasContextType() {
        return canvasContextType;
    }

    public void setCanvasContextType(String canvasContextType) {
        this.canvasContextType = canvasContextType;
    }
}
