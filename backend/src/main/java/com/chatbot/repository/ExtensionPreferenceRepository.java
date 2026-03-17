package com.chatbot.repository;

import com.chatbot.entity.AppUser;
import com.chatbot.entity.ExtensionPreference;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

/**
 * Repository for per-user extension preferences.
 */
public interface ExtensionPreferenceRepository extends JpaRepository<ExtensionPreference, Long> {
    /**
     * Returns the preference record for a specific user.
     *
     * @param user owning user entity
     * @return matching preferences when present
     */
    Optional<ExtensionPreference> findByUser(AppUser user);
}
