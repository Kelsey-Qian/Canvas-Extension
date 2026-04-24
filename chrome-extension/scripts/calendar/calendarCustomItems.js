/* global fetchUserTasks */

const createTaskElement = (task) => {
    const isCompleted = task.status === 'completed';

    // ensuring the date string is always treated as utc before converting to local display
    const dueDate = task.due_date ? new Date(task.due_date.endsWith('Z') ? task.due_date : task.due_date + 'Z') : null;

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
            const period = hours >= 12 ? 'p' : 'a';
            const twelveHour = hours % 12 || 12;
            const timeStr = `${twelveHour}:${String(minutes).padStart(2, '0')}${period}`;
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

        // ensuring the date string is always treated as utc before converting to local display
        const d = new Date(task.due_date.endsWith('Z') ? task.due_date : task.due_date + 'Z');
        const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

        // looking for the specific date cell in the calendar grid
        const dayTop = document.querySelector(`.fc-day-top[data-date="${dateStr}"]`);
        if (!dayTop) return;

        const colIndex = dayTop.cellIndex;
        const table = dayTop.closest('table');
        if (!table) return;

        const tbody = table.querySelector('tbody');
        if (!tbody) return;

        // building a grid map storing actual cell references to handle both colspan and rowspan
        const cellMap = {};
        for (let rowIdx = 0; rowIdx < tbody.rows.length; rowIdx++) {
            if (!cellMap[rowIdx]) cellMap[rowIdx] = {};

            let visualCol = 0;
            for (const cell of tbody.rows[rowIdx].cells) {
                // skipping columns already claimed by a rowspan from a previous row
                while (cellMap[rowIdx][visualCol]) visualCol++;

                const colSpan = cell.colSpan || 1;
                const rowSpan = cell.rowSpan || 1;

                // storing the actual cell reference for every slot it occupies
                for (let r = rowIdx; r < rowIdx + rowSpan; r++) {
                    if (!cellMap[r]) cellMap[r] = {};
                    for (let c = visualCol; c < visualCol + colSpan; c++) {
                        cellMap[r][c] = cell;
                    }
                }

                visualCol += colSpan;
            }
        }

        // first priority — find the last existing fc-event-container at this column
        let targetTd = null;
        for (let rowIdx = 0; rowIdx < tbody.rows.length; rowIdx++) {
            const cell = cellMap[rowIdx] && cellMap[rowIdx][colIndex];
            if (cell && cell.classList.contains('fc-event-container')) {
                targetTd = cell;
            }
        }

        // second priority — reuse any existing td at this column (e.g. an empty rowspan td)
        if (!targetTd) {
            for (let rowIdx = 0; rowIdx < tbody.rows.length; rowIdx++) {
                const cell = cellMap[rowIdx] && cellMap[rowIdx][colIndex];
                if (cell) {
                    targetTd = cell;
                    break;
                }
            }
        }

        // last resort — every slot at this column is truly missing, so create a new row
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

// only auto-start in the browser, not during test runs
if (typeof module === 'undefined') {
    init();
}

// exporting functions for testing
if (typeof module !== 'undefined') {
    module.exports = { createTaskElement, injectElementToCalendar, observeCalendar, init };
}