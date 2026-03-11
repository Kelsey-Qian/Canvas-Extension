package com.chatbot.repository;

import com.chatbot.entity.AppUser;
import com.chatbot.entity.ExtensionPreference;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface ExtensionPreferenceRepository extends JpaRepository<ExtensionPreference, Long> {
    Optional<ExtensionPreference> findByUser(AppUser user);
}
