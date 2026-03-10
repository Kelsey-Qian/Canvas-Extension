package com.chatbot.repository;

import com.chatbot.entity.Course;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CourseRepository extends JpaRepository<Course, Long> {
    Optional<Course> findByCanvasCourseId(Long canvasCourseId);
    List<Course> findAllByOrderByCourseNameAsc();
}
