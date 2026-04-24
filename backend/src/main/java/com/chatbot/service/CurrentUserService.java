package com.chatbot.service;

import com.chatbot.entity.AppUser;
import com.chatbot.model.CanvasCurrentUserProfile;
import com.chatbot.repository.AppUserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.time.LocalDateTime;
import java.util.Optional;

/**
 * Resolves the active Canvas user for the current API request.
 */
@Service
public class CurrentUserService {

    private static final String CANVAS_TOKEN_HEADER = "X-Canvas-Token";

    private final AppUserRepository appUserRepository;
    private final RestTemplate restTemplate;
    private final String canvasBaseUrl;

    public CurrentUserService(
            AppUserRepository appUserRepository,
            RestTemplateBuilder restTemplateBuilder,
            @Value("${canvas.api.base-url}") String canvasBaseUrl
    ) {
        this.appUserRepository = appUserRepository;
        this.restTemplate = restTemplateBuilder.build();
        this.canvasBaseUrl = canvasBaseUrl;
    }

    /**
     * Resolves the request's Canvas user and creates a local profile if needed.
     *
     * @return application user tied to the current Canvas identity
     */
    public AppUser getDefaultUser() {
        String canvasToken = resolveCanvasTokenFromRequest();
        if (canvasToken == null || canvasToken.isBlank()) {
            throw new IllegalArgumentException(
                    "Canvas token is required. Include X-Canvas-Token in the request headers."
            );
        }

        CanvasCurrentUserProfile profile = fetchCanvasCurrentUserProfile(canvasToken);
        if (profile == null || profile.id() == null) {
            throw new IllegalStateException("Could not resolve Canvas user profile from token.");
        }

        return findOrCreateUser(profile, canvasToken);
    }

    private AppUser findOrCreateUser(CanvasCurrentUserProfile profile, String canvasToken) {
        Optional<AppUser> existingByCanvasId = appUserRepository.findByCanvasId(profile.id());
        if (existingByCanvasId.isPresent()) {
            return updateUser(existingByCanvasId.get(), profile, canvasToken);
        }

        String resolvedEmail = resolveEmail(profile);
        Optional<AppUser> existingByEmail = appUserRepository.findByEmail(resolvedEmail);
        if (existingByEmail.isPresent()) {
            AppUser user = existingByEmail.get();
            user.setCanvasId(profile.id());
            return updateUser(user, profile, canvasToken);
        }

        AppUser user = new AppUser();
        user.setCanvasId(profile.id());
        user.setEmail(resolvedEmail);
        user.setFullName(resolveName(profile));
        user.setApiToken(canvasToken);
        user.setLastLogin(LocalDateTime.now());
        return appUserRepository.save(user);
    }

    private AppUser updateUser(AppUser user, CanvasCurrentUserProfile profile, String canvasToken) {
        user.setCanvasId(profile.id());
        user.setFullName(resolveName(profile));
        user.setEmail(resolveEmail(profile));
        user.setApiToken(canvasToken);
        user.setLastLogin(LocalDateTime.now());
        return appUserRepository.save(user);
    }

    private CanvasCurrentUserProfile fetchCanvasCurrentUserProfile(String canvasToken) {
        String url = canvasBaseUrl + "/users/self/profile";
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(canvasToken);

        ResponseEntity<CanvasCurrentUserProfile> response = restTemplate.exchange(
                url,
                HttpMethod.GET,
                new HttpEntity<>(headers),
                CanvasCurrentUserProfile.class
        );
        return response.getBody();
    }

    private String resolveCanvasTokenFromRequest() {
        ServletRequestAttributes attributes =
                (ServletRequestAttributes) RequestContextHolder.getRequestAttributes();
        if (attributes == null) {
            return null;
        }
        return attributes.getRequest().getHeader(CANVAS_TOKEN_HEADER);
    }

    private String resolveName(CanvasCurrentUserProfile profile) {
        if (profile.name() != null && !profile.name().isBlank()) {
            return profile.name();
        }
        if (profile.shortName() != null && !profile.shortName().isBlank()) {
            return profile.shortName();
        }
        if (profile.sortableName() != null && !profile.sortableName().isBlank()) {
            return profile.sortableName();
        }
        return "Canvas User " + profile.id();
    }

    private String resolveEmail(CanvasCurrentUserProfile profile) {
        if (profile.primaryEmail() != null && !profile.primaryEmail().isBlank()) {
            return profile.primaryEmail().trim().toLowerCase();
        }
        if (profile.loginId() != null && profile.loginId().contains("@")) {
            return profile.loginId().trim().toLowerCase();
        }
        // Canvas can omit email depending on institution privacy settings.
        return "canvas-user-" + profile.id() + "@canvas.local";
    }
}
