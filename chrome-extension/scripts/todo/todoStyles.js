/**
 * todoStyles.js
 * Injects CSS for the modal and any new UI elements (+ button, delete button,
 * user-task badge) that are not covered by the existing todoPanel.css stylesheet.
 *
 * Call injectModalStyles() once at startup. Safe to call multiple times.
 * Must be loaded after: nothing (no dependencies)
 */

function injectModalStyles() {
  if (document.getElementById("canvas-exten-modal-styles")) return;

  const style = document.createElement("style");
  style.id = "canvas-exten-modal-styles";
  style.textContent = `
    /* ── Banner: force title left, button right ── */
    #custom-canvas-todo .canvas-exten-todo-banner {
      display: flex !important;
      flex-direction: row !important;
      align-items: center !important;
      justify-content: space-between !important;
      width: 100% !important;
      box-sizing: border-box !important;
    }

    /* ── Plus button ── */
    .canvas-exten-todo-add-btn {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 1px solid rgba(0, 0, 0, 0.2);
      background: #fff;
      color: #333;
      font-size: 16px;
      line-height: 1;
      display: flex !important;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      margin-left: auto;
      transition: background 0.15s, color 0.15s;
      padding: 0;
    }
    .canvas-exten-todo-add-btn:hover {
      background: #e1f5ee;
      color: #0f6e56;
      border-color: #0f6e56;
    }

    /* ── User task badge ── */
    .canvas-exten-todo-item-course--user {
      background: #eeedfe !important;
      color: #3c3489 !important;
    }

    /* ── User task actions ── */
    .canvas-exten-todo-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 6px;
    }
    .canvas-exten-todo-edit-btn {
      background: none;
      border: none;
      color: #2463eb;
      cursor: pointer;
      font-size: 12px;
      padding: 0;
      line-height: 1;
    }
    .canvas-exten-todo-edit-btn:hover {
      text-decoration: underline;
    }

    /* ── Delete button ── */
    .canvas-exten-todo-delete-btn {
      background: none;
      border: none;
      color: #aaa;
      font-size: 12px;
      cursor: pointer;
      padding: 0 2px;
      line-height: 1;
      flex-shrink: 0;
      transition: color 0.15s;
    }
    .canvas-exten-todo-delete-btn:hover { color: #c0392b; }

    /* ── Inline modal — slides in below the banner inside the sidebar ── */
    .canvas-exten-modal-inline {
      display: none;
      border-top: 1px solid rgba(0, 0, 0, 0.08);
      background: #fff;
    }
    .canvas-exten-modal-inline.is-open {
      display: block;
    }

    /* ── Modal header ── */
    .canvas-exten-modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px;
      background: #f7f7f5;
      border-bottom: 1px solid rgba(0, 0, 0, 0.08);
    }
    .canvas-exten-modal-title {
      font-size: 13px;
      font-weight: 600;
      color: #111;
    }
    .canvas-exten-modal-close-btn {
      width: 22px;
      height: 22px;
      border-radius: 50%;
      border: 1px solid rgba(0, 0, 0, 0.15);
      background: none;
      color: #666;
      font-size: 15px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      line-height: 1;
      padding: 0;
      transition: background 0.15s, color 0.15s;
    }
    .canvas-exten-modal-close-btn:hover { background: #fdecea; color: #c0392b; }

    /* ── Modal body ── */
    .canvas-exten-modal-body {
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    /* ── Form fields ── */
    .canvas-exten-modal-field {
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .canvas-exten-modal-field-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }
    .canvas-exten-modal-label {
      font-size: 11px;
      font-weight: 600;
      color: #555;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }
    .canvas-exten-modal-optional {
      font-weight: 400;
      color: #999;
      text-transform: none;
      letter-spacing: 0;
    }

    .canvas-exten-modal-input,
    .canvas-exten-modal-select,
    .canvas-exten-modal-textarea {
      font-size: 13px;
      padding: 6px 9px;
      border: 1px solid rgba(0, 0, 0, 0.18);
      border-radius: 5px;
      background: #fff;
      color: #111;
      font-family: inherit;
      width: 100%;
      box-sizing: border-box;
      transition: border-color 0.15s, box-shadow 0.15s;
    }
    .canvas-exten-modal-textarea {
      resize: vertical;
      min-height: 56px;
      line-height: 1.5;
    }
    .canvas-exten-modal-input:focus,
    .canvas-exten-modal-select:focus,
    .canvas-exten-modal-textarea:focus {
      outline: none;
      border-color: #1d9e75;
      box-shadow: 0 0 0 2px rgba(29, 158, 117, 0.15);
    }

    /* ── Error message ── */
    .canvas-exten-modal-error {
      font-size: 12px;
      color: #c0392b;
      padding: 5px 9px;
      background: #fdecea;
      border-radius: 5px;
      border: 1px solid rgba(192, 57, 43, 0.2);
    }

    /* ── Modal footer ── */
    .canvas-exten-modal-footer {
      padding: 10px 14px;
      border-top: 1px solid rgba(0, 0, 0, 0.08);
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .canvas-exten-modal-btn {
      padding: 6px 14px;
      border-radius: 5px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      border: 1px solid rgba(0, 0, 0, 0.18);
      background: none;
      color: #333;
      font-family: inherit;
      transition: background 0.15s;
    }
    .canvas-exten-modal-btn:hover { background: #f0f0ee; }
    .canvas-exten-modal-btn--primary {
      background: #1d9e75;
      color: #fff;
      border-color: #1d9e75;
    }
    .canvas-exten-modal-btn--primary:hover { background: #0f6e56; border-color: #0f6e56; }
    .canvas-exten-modal-btn--primary:disabled {
      background: #9acfbe;
      border-color: #9acfbe;
      cursor: not-allowed;
    }
  `;

  document.head.appendChild(style);
}

