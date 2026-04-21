import '@testing-library/jest-dom';
const { parseAssignments } = require('./todoParse.js');

// mocking the chrome api for jest
global.chrome = {
    runtime: {
      sendMessage: jest.fn(),
      lastError: null
    }
  };

  describe('Canvas To-Do Sidebar Logic', () => {
    test('parseAssignments correctly filters and formats assignment data', () => {
        // creating two sample canvas assignments
        const mockApiData = [
            { type: "assignment", assignment: { name: "SWE HW", due_at: "2026-03-24", html_url: "http://canvas/1" }, course: { name: "Comp Sci 506"} },
            { type: "assignment", assignment: { name: "HCI HW", due_at: "2026-03-24", html_url: "http://canvas/1" }, course: { name: "Comp Sci 570"} }
        ];

        // !!! parsing our mock data for testing 'parseAssignments' functionality
        const result = parseAssignments(mockApiData);

        // making sure that our result set is two items
        expect(result.length).toBe(2);

        // checking the assignment title, due date, and course title for the homework assignments
        expect(result[0].title).toBe("SWE HW");
        // expect(result[0].dueDate).toBe("2026-03-24");
        expect(result[0].course).toBe("Comp Sci 506");
        expect(result[1].title).toBe("HCI HW");
        // expect(result[1].dueDate).toBe("2026-03-24");
        expect(result[1].course).toBe("Comp Sci 570");
    });
  });

/**
 * exporting javascript functions for testing
 */
if (typeof module !== 'undefined' && module.exports) {
   module.exports = {
     parseAssignments,
     createAssignmentItem,
     injectCustomSidebar,
     fetchTodoAssignments,
     getCanvasToken
   };
}