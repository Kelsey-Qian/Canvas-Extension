package com.chatbot.service;

import com.chatbot.entity.AppUser;
import com.chatbot.repository.AppUserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;

/**
 * Resolves the current working user for local development workflows.
 */
@Service
public class CurrentUserService {

    private final AppUserRepository appUserRepository;
    private final String defaultUserEmail;

    public CurrentUserService(
            AppUserRepository appUserRepository,
            @Value("${app.default-user-email:default-user@example.com}") String defaultUserEmail
    ) {
        this.appUserRepository = appUserRepository;
        this.defaultUserEmail = defaultUserEmail;
    }

    /**
     * Returns the configured default user or falls back to the first user in
     * the database when the configured email is absent.
     *
     * @return application user used for local backend flows
     */
    public AppUser getDefaultUser() {
        return appUserRepository.findByEmail(defaultUserEmail)
                .orElseGet(() -> appUserRepository.findAll().stream().findFirst()
                        .orElseGet(this::createDefaultUser));
    }

    /**
     * Creates a local development user when the database is empty.
     */
    private AppUser createDefaultUser() {
        AppUser user = new AppUser();
        user.setEmail(defaultUserEmail);
        user.setFullName("Local Demo User");
        user.setCanvasId(buildCanvasId(defaultUserEmail));
        user.setLastLogin(LocalDateTime.now());
        return appUserRepository.save(user);
    }

    private long buildCanvasId(String email) {
        long hash = Math.abs(email.toLowerCase().hashCode());
        return hash == 0 ? 1 : hash;
    }
}
