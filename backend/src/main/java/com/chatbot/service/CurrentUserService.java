package com.chatbot.service;

import com.chatbot.entity.AppUser;
import com.chatbot.repository.AppUserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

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

    public AppUser getDefaultUser() {
        return appUserRepository.findByEmail(defaultUserEmail)
                .orElseGet(() -> appUserRepository.findAll().stream().findFirst()
                        .orElseThrow(() -> new IllegalStateException("No application users found")));
    }
}
