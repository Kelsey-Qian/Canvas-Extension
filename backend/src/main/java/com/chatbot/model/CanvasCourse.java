package com.chatbot.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

// Filtering through the mass of text in the JSON field to find our course information
@JsonIgnoreProperties(ignoreUnknown = true)
public record CanvasCourse(
	Long id,
	String name,

	@JsonProperty("course_code")
	String courseCode
) {}
