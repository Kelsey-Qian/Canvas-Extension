package com.chatbot.repository;

import com.chatbot.entity.AppUser;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

/**
 * Repository for resolving local extension users.
 */
public interface AppUserRepository extends JpaRepository<AppUser, Long> {
    /**
     * Finds a user by Canvas id.
     *
     * @param canvasId Canvas user id
     * @return matching user when present
     */
    Optional<AppUser> findByCanvasId(Long canvasId);

    /**
     * Finds a user by email address.
     *
     * @param email email to look up
     * @return matching user when present
     */
    Optional<AppUser> findByEmail(String email);
}
