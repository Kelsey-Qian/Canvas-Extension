const doCalendarCleanup = () => {
    // our hitlist for the cleanup, we are targeting the id's of the calendar buttons and unneccessary sidebar items
    const globalIDs = ['#month_view_button', '#week_view_button', '#agenda_view_button', '#scheduler_view_button'];
    const sidebarClasses = [
        '.rs-section', '.fc-header-toolbar', '.fc-view-container', 
        '.fc-month-view', '.minical', '.mini_month', '.calendar_links', 
        '.context_list_context', '.coming_up', '#undated-events-section'
    ];

    // removing the week, month, agenda, and scheduler button
    globalIDs.forEach(id => document.querySelector(id)?.remove());

    // targeting the sidebar
    const sidebar = document.querySelector('#right-side');
    if (sidebar) {
        // removing our targeted and cluttering generic sidebar elements
        sidebarClasses.forEach(cls => {
            sidebar.querySelectorAll(cls).forEach(el => el.remove());
        });
        sidebar.querySelectorAll('table, h2, h3').forEach(el => el.remove());
    }

    // now we are removing the remaining text
    document.querySelectorAll('button, a, span').forEach(el => {
        const txt = el.textContent.toLowerCase().trim();
        
        // removing the text remaining from the calendar buttons
        if (['month', 'week', 'agenda'].includes(txt)) {
            el.closest('button')?.remove() || el.remove();
        }
        
        // removing the link for calendar feed at the bottom !!! might add this back later but will be easy change
        if (txt.includes('calendar feed')) {
            el.closest('a')?.remove() || el.remove();
        }
    });
};

// running our calendar cleanup on load and on any DOM changes with a debounce to prevent excessive calls
if (typeof document !== 'undefined') {
    let debounceTimer;
    const observer = new MutationObserver(() => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(doCalendarCleanup, 100);
    });

    observer.observe(document.body, { childList: true, subtree: true });
    doCalendarCleanup();
}

// export for jest testing
if (typeof module !== 'undefined') {
    module.exports = { doCalendarCleanup };
}


// TODO - add custom item support on calendar, tweak cleanup functionality