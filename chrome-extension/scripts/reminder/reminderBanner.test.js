import '@testing-library/jest-dom';
import { waitFor } from '@testing-library/dom';

describe('Reminder Banner pop up and logic', () => {

  // run before each test to wipe the DOM clean (for pop up testing)
  beforeEach(() => {
    document.body.innerHTML = '';
    jest.resetModules(); 
  });

  // !!! testing the helper function logic
  describe('helper function logic', () => {
    
    test('formatDateTime handles empty or invalid values', () => {
      const { formatDateTime } = require('./reminderBanner.js'); 
      
      // takes unformatted dates, applies helper function, checks against formatted date
      expect(formatDateTime(null)).toBe("No due date");
      // takes value that is not a time, makes sure nothing bad happens
      expect(formatDateTime("garbage-data")).toBe("garbage-data");
    });

    test('selectReminder picks task correctly', () => {
      const { selectReminder } = require('./reminderBanner.js');
      
      // creating three mock tasks with different due dates (and one that has no due date) to test the selectReminder function
      const mockData = [
        { todoTitle: "Task Due Next Year", dueAt: "2027-01-01T12:00:00" },
        { todoTitle: "Task Due Tomorrow", dueAt: "2026-03-25T12:00:00" },
        { todoTitle: "Task No Due Date", dueAt: null }
      ];

      // making sure that the most urgent task is the second, which is correctly selected
      const urgentTask = selectReminder(mockData);
      expect(urgentTask.todoTitle).toBe("Task Due Tomorrow");
    });
  });

  // !!! testing to make sure the pop up shows on a given screen correctly
  describe('pop up shows on screen correctly', () => {
    
    test('automatically injects the reminder banner into the page', async () => {
      require('./reminderBanner.js');

      // render the DOM
      await waitFor(() => {
        const banner = document.getElementById('ylim76-reminder-banner');
        expect(banner).toBeInTheDocument();
        
        // verify mock data is visible to user !!! change this after full implementation !!!
        expect(banner.textContent).toContain('Reminder');
        expect(banner.textContent).toContain('Finish reminder banner demo');
        expect(banner.textContent).toContain('CS506');
      });
    });

    test('clicking dismiss correctly removes banner', async () => {
      require('./reminderBanner.js');

      await waitFor(() => {
        const banner = document.getElementById('ylim76-reminder-banner');
        expect(banner).toBeInTheDocument();
        
        // locate the dismiss button
        const dismissBtn = banner.querySelector('.ylim76-reminder-dismiss');
        
        dismissBtn.click();
        
        // checking that reminder banner is not located on the screen after dismissal
        expect(document.getElementById('ylim76-reminder-banner')).not.toBeInTheDocument();
      });
    });
  });

});