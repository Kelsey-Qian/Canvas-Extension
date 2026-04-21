const { doCalendarCleanup } = require('./calendar');

describe('Calendar Cleanup', () => {
    beforeEach(() => {
        // set up a mock DOM structure with all of the components we are removing
        document.body.innerHTML = `
            <div id="calendar-ui">
                <button id="month_view_button">Month View</button>
                <button id="week_view_button">Week View</button>
                <div id="right-side">
                    <div class="rs-section">Sidebar Item</div>
                    <h2>Sidebar Title</h2>
                    <table><tr><td>Data</td></tr></table>
                    <div id="undated-events-section">Undated</div>
                </div>
                <footer>
                    <a href="#">Calendar Feed</a>
                    <span>month</span>
                </footer>
            </div>
        `;
    });

    // making sure our cleanup function removes the targeted elements by id
    test('should remove specific buttons by ID', () => {
        doCalendarCleanup();
        expect(document.querySelector('#month_view_button')).toBeNull();
        expect(document.querySelector('#week_view_button')).toBeNull();
    });

    // making sure sidebar items are properly removed
    test('should clean up the sidebar elements', () => {
        doCalendarCleanup();
        const sidebar = document.querySelector('#right-side');
        expect(sidebar.querySelector('.rs-section')).toBeNull();
        expect(sidebar.querySelector('h2')).toBeNull();
        expect(sidebar.querySelector('table')).toBeNull();
        expect(sidebar.querySelector('#undated-events-section')).toBeNull();
    });

    // making sure no exceptions are thrown in the process of cleanup
    test('should not crash if sidebar is missing', () => {
        document.body.innerHTML = '<div id="not-a-sidebar"></div>';
        expect(() => doCalendarCleanup()).not.toThrow();
    });
});