package com.chatbot;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * Spring Boot entry point for the backend service.
 */
@SpringBootApplication
@EnableScheduling
public class ChatbotApplication {

    /**
     * Starts the backend application context.
     *
     * @param args command-line arguments supplied at startup
     */
    public static void main(String[] args) {
        SpringApplication.run(ChatbotApplication.class, args);
    }
}
