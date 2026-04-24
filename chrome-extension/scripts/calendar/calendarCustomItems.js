/* global fetchUserTasks */

const createTaskElement = (task) => {
    const isCompleted = task.status === 'completed';
    const dueDate = task.due_date ? new Date(task.due_date) : null;

    // creating the main anchor for our custom task event
    const anchor = document.createElement('a');
    anchor.className = 'fc-day-grid-event fc-h-event fc-event fc-start fc-end custom-task';
    anchor.title = task.title;
    anchor.dataset.taskId = task.id;
    anchor.href = task.url || '#';

    const content = document.createElement('div');
    content.className = 'fc-content';

    const icon = document.createElement('i');
    icon.className = 'icon-assignment';

    // accessibility support for screen readers
    const srLabel = document.createElement('span');
    srLabel.className = 'screenreader-only';
    srLabel.textContent = `Custom Task${task.course ? `: ${task.course}` : ''}`;

    const timeSpan = document.createElement('span');
    timeSpan.className = 'fc-time';
    
    // formatting the time string if a due date exists
    if (dueDate) {
        const hours = dueDate.getHours();
        const minutes = dueDate.getMinutes();
        if (hours !== 0 || minutes !== 0) {
            const timeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
            timeSpan.dataset.start = timeStr;
            timeSpan.textContent = timeStr;
        }
    }

    const titleSpan = document.createElement('span');
    titleSpan.className = `fc-title${isCompleted ? ' calendar__event--completed' : ''}`;

    const srTitleLabel = document.createElement('span');
    srTitleLabel.className = 'screenreader-only';
    srTitleLabel.textContent = 'Task Title: ';

    // assembling the element hierarchy
    titleSpan.appendChild(srTitleLabel);
    titleSpan.appendChild(document.createTextNode(task.title));

    content.appendChild(icon);
    content.appendChild(srLabel);
    content.appendChild(timeSpan);
    content.appendChild(document.createTextNode(' '));
    content.appendChild(titleSpan);
    anchor.appendChild(content);

    // adding our custom purple gradient styling
    anchor.style.background = 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)';
    anchor.style.borderColor = '#764ba2';

    anchor.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
    });

    return anchor;
};

// single observer instance to prevent memory leaks and redundant calls (helped fix blinking issue)
let calendarObserver = null;

const injectElementToCalendar = async () => {
    // temporarily disconnect so our own injections don't trigger an infinite loop
    if (calendarObserver) calendarObserver.disconnect();

    // cleaning up existing custom tasks before re-injecting
    document.querySelectorAll('.custom-task').forEach(el => el.remove());

    const tasks = await fetchUserTasks();

    tasks.forEach(task => {
        if (!task.due_date) return;

        const dateStr = new Date(task.due_date).toISOString().split('T')[0];

        // looking for the specific date cell in the calendar grid
        const dayTop = document.querySelector(`.fc-day-top[data-date="${dateStr}"]`);
        if (!dayTop) return;

        const colIndex = dayTop.cellIndex;
        const table = dayTop.closest('table');
        if (!table) return;

        const tbody = table.querySelector('tbody');
        if (!tbody) return;

        // traversing rows to find the correct visual column for placement
        let targetTd = null;
        for (const row of tbody.rows) {
            let visualCol = 0;
            for (const cell of row.cells) {
                if (visualCol === colIndex) {
                    targetTd = cell;
                    break;
                }
                visualCol += (cell.colSpan || 1);
            }
            if (targetTd) break;
        }

        // if no cell exists at this column, we create a new row to house it
        if (!targetTd) {
            const newRow = document.createElement('tr');
            newRow.style.minHeight = '18px';
            for (let i = 0; i < colIndex; i++) {
                newRow.appendChild(document.createElement('td'));
            }
            targetTd = document.createElement('td');
            newRow.appendChild(targetTd);
            tbody.appendChild(newRow);
        }

        // applying event container classes and appending the task
        targetTd.classList.add('fc-event-container');
        targetTd.appendChild(createTaskElement(task));
    });

    // reconnecting the observer to the main calendar container
    const calendarRoot = document.querySelector('#calendar-app, .calendar-app');
    if (calendarObserver && calendarRoot) {
        calendarObserver.observe(calendarRoot, { childList: true, subtree: true });
    }
};

// initializing the mutation observer for the calendar app
const observeCalendar = () => {
    const calendarRoot = document.querySelector('#calendar-app, .calendar-app');
    if (!calendarRoot) return;

    let debounceTimer;
    calendarObserver = new MutationObserver(() => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => injectElementToCalendar(), 150);
    });

    calendarObserver.observe(calendarRoot, { childList: true, subtree: true });
};

// polling for the calendar element to ensure it's loaded before we start
const init = () => {
    const poller = setInterval(() => {
        if (document.querySelector('.fc-view-container, .fc-view')) {
            clearInterval(poller);
            injectElementToCalendar();
            observeCalendar();
        }
    }, 300);
};

// starting up!
if (typeof module === 'undefined') {
    init();
}

// exports for testing
if (typeof module !== 'undefined') {
    module.exports = { createTaskElement, injectElementToCalendar, observeCalendar, init };
}