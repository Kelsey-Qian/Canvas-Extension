import { useEffect, useState } from "react";

type Course = {
  id: number;
  course_code: string;
  name: string;
};

export default function App() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("http://localhost:8080/api/courses");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: Course[] = await res.json();
        setCourses(data);
      } catch (e: any) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  if (loading) return <div>Loading...</div>;
  if (error) return <div>Error: {error}</div>;
  if (courses.length === 0) return <div>No courses</div>;

  return (
    <div className="app">
      <div className="container">
        <h1>Course List</h1>
        <ul className="course-list">
          {courses.map((c) => (
            <li key={c.id} className="course-card">
              <div className="course-code">{c.course_code}</div>
              <div className="course-name">{c.name}</div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}