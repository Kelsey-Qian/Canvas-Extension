package com.chatbot.service;

import com.chatbot.model.CanvasCourse;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CanvasServiceTest {

    @Mock
    private RestTemplateBuilder restTemplateBuilder;

    @Mock
    private RestTemplate restTemplate;

    private CanvasService canvasService;

    @BeforeEach
    void setUp() {
        when(restTemplateBuilder.build()).thenReturn(restTemplate);
        canvasService = new CanvasService(restTemplateBuilder);
        ReflectionTestUtils.setField(canvasService, "baseUrl", "https://canvas.wisc.edu/api/v1");
        ReflectionTestUtils.setField(canvasService, "token", "configured-token");
    }

    @AfterEach
    void tearDown() {
        RequestContextHolder.resetRequestAttributes();
    }

    @Test
    void getActiveCoursesPrefersRequestHeaderToken() {
        bindRequestToken("request-token");
        mockCoursesResponse();

        canvasService.getActiveCourses();

        assertAuthorizationHeaderEquals("Bearer request-token");
    }

    @Test
    void getActiveCoursesFallsBackToConfiguredTokenWithoutRequestHeader() {
        mockCoursesResponse();

        canvasService.getActiveCourses();

        assertAuthorizationHeaderEquals("Bearer configured-token");
    }

    private void bindRequestToken(String token) {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("X-Canvas-Token", token);
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
    }

    private void mockCoursesResponse() {
        ResponseEntity<List<CanvasCourse>> response = new ResponseEntity<>(
                List.of(new CanvasCourse(1001L, "Software Engineering", "COMP SCI 506")),
                new HttpHeaders(),
                HttpStatus.OK
        );

        when(restTemplate.exchange(
                eq("https://canvas.wisc.edu/api/v1/courses?enrollment_state=active"),
                eq(HttpMethod.GET),
                any(HttpEntity.class),
                any(ParameterizedTypeReference.class)
        )).thenReturn(response);
    }

    private void assertAuthorizationHeaderEquals(String expectedHeader) {
        ArgumentCaptor<HttpEntity> entityCaptor = ArgumentCaptor.forClass(HttpEntity.class);
        verify(restTemplate).exchange(
                eq("https://canvas.wisc.edu/api/v1/courses?enrollment_state=active"),
                eq(HttpMethod.GET),
                entityCaptor.capture(),
                any(ParameterizedTypeReference.class)
        );
        assertEquals(expectedHeader, entityCaptor.getValue().getHeaders().getFirst(HttpHeaders.AUTHORIZATION));
    }
}
