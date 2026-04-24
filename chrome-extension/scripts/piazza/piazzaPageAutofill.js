(function () {
  "use strict";

  const PENDING_PIAZZA_DRAFT_KEY = "pendingPiazzaDraft";
  const FILLED_FLAG_PREFIX = "canvasAiPiazzaFilled:";
  const PENDING_DRAFT_TTL_MS = 15 * 60 * 1000;
  const AUTOFILL_TIMEOUT_MS = 30_000;
  const RETRY_DELAYS_MS = [0, 500, 1500, 3000, 6000, 9000];
  const RETRY_INTERVAL_MS = 2_500;
  const ACTION_COOLDOWN_MS = 1_500;
  const PIAZZA_HOST_PATTERN = /(^|\.)piazza\.com$/i;
  const LOG_PREFIX = "[Canvas AI Piazza]";
  const COMPOSER_ROOT_SELECTOR =
    "form, [role='dialog'], .modal, .new_post, .compose, .question, .post_region, .post-form, .post_content";
  let draftBanner = null;
  let autofillCompleted = false;
  let autofillAttemptInFlight = false;
  let submitDetectionInstalled = false;
  let postSubmissionNotified = false;
  let folderRecommendationCacheKey = null;
  let folderRecommendationPromise = null;
  let folderRecommendationResult = null;
  const recentActionTimestamps = new Map();

  if (!PIAZZA_HOST_PATTERN.test(window.location.hostname)) {
    return;
  }

  function normalizeText(value) {
    return (value || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function normalizeChoiceText(value) {
    return normalizeText(String(value || "").replace(/[_/-]+/g, " "));
  }

  function logDebug(message, details) {
    if (typeof details === "undefined") {
      console.log(LOG_PREFIX, message);
      return;
    }

    console.log(LOG_PREFIX, message, details);
  }

  logDebug("Initialized Piazza autofill context.", {
    href: window.location.href,
    host: window.location.host,
    inIframe: window.self !== window.top,
  });

  function getOwnerWindow(node) {
    return node?.ownerDocument?.defaultView || window;
  }

  function isElementOfType(element, constructorName) {
    const ownerWindow = getOwnerWindow(element);
    const ctor = ownerWindow?.[constructorName];
    return typeof ctor === "function" && element instanceof ctor;
  }

  function isHtmlElement(element) {
    const ownerWindow = getOwnerWindow(element);
    const nodeCtor = ownerWindow?.Node || Node;
    return Boolean(element && element.nodeType === nodeCtor.ELEMENT_NODE);
  }

  function isDocumentNode(node) {
    const ownerWindow = getOwnerWindow(node);
    const nodeCtor = ownerWindow?.Node || Node;
    return Boolean(node && node.nodeType === nodeCtor.DOCUMENT_NODE);
  }

  function isInputElement(element) {
    return isElementOfType(element, "HTMLInputElement");
  }

  function isTextAreaElement(element) {
    return isElementOfType(element, "HTMLTextAreaElement");
  }

  function isTinyMceBodyElement(element) {
    if (!isHtmlElement(element)) {
      return false;
    }

    const id = normalizeText(element.getAttribute("id"));
    const dataId = normalizeChoiceText(element.getAttribute("data-id"));
    const className = normalizeChoiceText(element.getAttribute("class"));
    const ariaLabel = normalizeText(element.getAttribute("aria-label"));

    return (
      id === "tinymce" ||
      dataId.includes("create post edit") ||
      className.includes("mce content body") ||
      (ariaLabel.includes("text editor") && element.getAttribute("contenteditable") === "true")
    );
  }

  function isSummaryInputElement(element) {
    if (!isInputElement(element)) {
      return false;
    }

    const descriptor = normalizeText(
      [
        element.id,
        element.getAttribute("name"),
        element.getAttribute("placeholder"),
        element.getAttribute("aria-label"),
      ]
        .filter(Boolean)
        .join(" ")
    );

    return descriptor.includes("summary") || descriptor.includes("one line summary");
  }

  function storageLocalGet(keys) {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(keys, (result) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }

        resolve(result);
      });
    });
  }

  function storageSyncGet(keys) {
    return new Promise((resolve, reject) => {
      chrome.storage.sync.get(keys, (result) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }

        resolve(result);
      });
    });
  }

  function runtimeSendMessage(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }

        resolve(response);
      });
    });
  }

  function buildDraftFingerprint(draft) {
    return draft?.id || `${draft?.title || ""}:${draft?.body || ""}`;
  }

  function buildFolderRecommendationCacheKey(draft, folderOptions) {
    return JSON.stringify({
      draftFingerprint: buildDraftFingerprint(draft),
      courseName: draft?.courseName || null,
      folderOptions,
    });
  }

  function delay(ms) {
    return new Promise((resolve) => {
      window.setTimeout(resolve, ms);
    });
  }

  function isDraftExpired(draft) {
    if (!draft?.createdAt) {
      return false;
    }

    const createdAt = new Date(draft.createdAt).getTime();
    return Number.isFinite(createdAt) && Date.now() - createdAt > PENDING_DRAFT_TTL_MS;
  }

  function isVisible(element) {
    if (!isHtmlElement(element)) {
      return false;
    }

    let currentElement = element;
    while (currentElement && isHtmlElement(currentElement)) {
      if (currentElement.hidden || currentElement.getAttribute("aria-hidden") === "true") {
        return false;
      }

      const currentWindow = currentElement.ownerDocument?.defaultView || window;
      const currentStyle = currentWindow.getComputedStyle(currentElement);
      if (
        currentStyle.display === "none" ||
        currentStyle.visibility === "hidden" ||
        currentStyle.visibility === "collapse" ||
        currentStyle.opacity === "0"
      ) {
        return false;
      }

      currentElement = currentElement.parentElement;
    }

    if (element.tagName === "BODY" || element.tagName === "HTML") {
      const frameElement = element.ownerDocument?.defaultView?.frameElement || null;
      if (frameElement) {
        return isVisible(frameElement);
      }

      const ownerWindow = element.ownerDocument?.defaultView || window;
      return ownerWindow.innerWidth > 0 && ownerWindow.innerHeight > 0;
    }

    const rect = element.getBoundingClientRect();
    return (
      element.getClientRects().length > 0 &&
      rect.width > 0 &&
      rect.height > 0
    );
  }

  function normalizeElementText(element) {
    return normalizeText(
      [
        element?.textContent,
        element?.getAttribute?.("aria-label"),
        element?.getAttribute?.("title"),
        element?.getAttribute?.("data-testid"),
        element?.getAttribute?.("data-test"),
        element?.getAttribute?.("name"),
        element?.getAttribute?.("placeholder"),
      ]
        .filter(Boolean)
        .join(" ")
    );
  }

  function isTextboxRoleElement(element) {
    return (
      isHtmlElement(element) &&
      normalizeText(element.getAttribute("role")) === "textbox"
    );
  }

  function isEditableElement(element) {
    return (
      isInputElement(element) ||
      isTextAreaElement(element) ||
      (isHtmlElement(element) && element.isContentEditable) ||
      isTextboxRoleElement(element)
    );
  }

  function resolveWritableElement(element) {
    if (!element) {
      return null;
    }

    if (isEditableElement(element)) {
      return element;
    }

    if (!isHtmlElement(element)) {
      return null;
    }

    return (
      element.querySelector("input, textarea, [contenteditable='true'], [role='textbox']") ||
      element
    );
  }

  function getAssociatedLabelText(element) {
    const labels = [];
    const ownerDocument = element.ownerDocument || document;

    if (element.id) {
      ownerDocument
        .querySelectorAll(`label[for="${CSS.escape(element.id)}"]`)
        .forEach((label) => labels.push(label.textContent || ""));
    }

    if (typeof element.closest === "function") {
      const wrappingLabel = element.closest("label");
      if (wrappingLabel) {
        labels.push(wrappingLabel.textContent || "");
      }
    }

    return normalizeText(labels.join(" "));
  }

  function getSearchRoots() {
    const roots = [document];
    const frames = Array.from(document.querySelectorAll("iframe, frame"));

    for (const frame of frames) {
      try {
        if (isVisible(frame) && frame.contentDocument?.documentElement) {
          roots.push(frame.contentDocument);
        }
      } catch (error) {
        // Ignore cross-origin or not-yet-ready frames.
      }
    }

    return roots;
  }

  function queryAllAcrossRoots(selector) {
    const results = [];

    getSearchRoots().forEach((root) => {
      results.push(...Array.from(root.querySelectorAll(selector)));
    });

    return results;
  }

  function chooseBestVisibleElement(elements) {
    return elements
      .filter((element) => isVisible(element) && isEditableElement(element))
      .sort((left, right) => {
        const leftRect = left.getBoundingClientRect();
        const rightRect = right.getBoundingClientRect();
        return rightRect.width * rightRect.height - leftRect.width * leftRect.height;
      })[0] || null;
  }

  function chooseNearestVisibleElement(elements, referenceElement) {
    if (!isHtmlElement(referenceElement)) {
      return chooseBestVisibleElement(elements);
    }

    const referenceRect = referenceElement.getBoundingClientRect();
    const referenceCenter = {
      x: referenceRect.left + referenceRect.width / 2,
      y: referenceRect.top + referenceRect.height / 2,
    };

    return elements
      .filter((element) => isVisible(element) && isEditableElement(element))
      .sort((left, right) => {
        const leftRect = left.getBoundingClientRect();
        const rightRect = right.getBoundingClientRect();
        const leftCenter = {
          x: leftRect.left + leftRect.width / 2,
          y: leftRect.top + leftRect.height / 2,
        };
        const rightCenter = {
          x: rightRect.left + rightRect.width / 2,
          y: rightRect.top + rightRect.height / 2,
        };
        const leftDistance = Math.hypot(leftCenter.x - referenceCenter.x, leftCenter.y - referenceCenter.y);
        const rightDistance = Math.hypot(rightCenter.x - referenceCenter.x, rightCenter.y - referenceCenter.y);
        return leftDistance - rightDistance;
      })[0] || null;
  }

  function describeElement(element) {
    if (!isHtmlElement(element)) {
      return null;
    }

    const rect = element.getBoundingClientRect();
    return {
      tag: element.tagName.toLowerCase(),
      id: element.id || null,
      className: element.className || null,
      text: normalizeElementText(element),
      ariaLabel: element.getAttribute("aria-label"),
      title: element.getAttribute("title"),
      dataTestId: element.getAttribute("data-testid"),
      dataTest: element.getAttribute("data-test"),
      rect: {
        left: Math.round(rect.left),
        top: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      },
    };
  }

  function isElementDisabled(element) {
    if (!(element instanceof HTMLElement)) {
      return false;
    }

    if (element.hasAttribute("disabled")) {
      return true;
    }

    if ("disabled" in element && element.disabled) {
      return true;
    }

    const ariaDisabled = normalizeText(element.getAttribute("aria-disabled"));
    return ariaDisabled === "true";
  }

  function isLikelyFeedEntry(element) {
    if (!(element instanceof HTMLElement)) {
      return false;
    }

    const descriptor = normalizeText(
      [
        element.id,
        String(element.className || ""),
        element.getAttribute("data-testid"),
        element.getAttribute("data-test"),
        element.getAttribute("role"),
        element.closest("[id], [class]")?.id,
        String(element.closest("[id], [class]")?.className || ""),
      ]
        .filter(Boolean)
        .join(" ")
    );

    if (/feed[_-]?item|post[_-]?item|question[_-]?item|thread/.test(descriptor)) {
      return true;
    }

    const text = normalizeElementText(element);
    return (
      text.length > 120 ||
      /\bunread\b/.test(text) ||
      /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/.test(text)
    );
  }

  function isPiazzaBrandLink(element) {
    if (!(element instanceof HTMLElement)) {
      return false;
    }

    const normalizedText = normalizeElementText(element);
    const normalizedHref = normalizeText(
      element.getAttribute("href") || element.getAttribute("src") || ""
    );
    const normalizedId = normalizeText(element.id);
    const normalizedClassName = normalizeText(String(element.className || ""));

    return (
      normalizedId === "piazzalogoid" ||
      normalizedText.includes("piazza main q a page") ||
      normalizedText.includes("piazza - main q&a page") ||
      normalizedText === "piazza" ||
      normalizedClassName.includes("logo") ||
      normalizedHref === "/" ||
      normalizedHref.endsWith("/home")
    );
  }

  function scoreComposeTriggerCandidate(element) {
    if (!(element instanceof HTMLElement) || !isVisible(element)) {
      return -Infinity;
    }

    if (isPiazzaBrandLink(element)) {
      return -Infinity;
    }

    const text = normalizeElementText(element);
    const classAndIdText = normalizeText(
      [element.id, String(element.className || "")]
        .filter(Boolean)
        .join(" ")
    );
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return -Infinity;
    }

    let score = 0;
    if (text === "+") {
      score += 260;
    }
    if (/new post|new question|ask a question|create post|create question/.test(text)) {
      score += 240;
    }
    if (/ask|question|post|compose|create/.test(text)) {
      score += 140;
    }
    if (/new_post|newpost|compose|create|plus|fab|floating/.test(classAndIdText)) {
      score += 110;
    }
    if (rect.right >= window.innerWidth - 220 && rect.bottom >= window.innerHeight - 220) {
      score += 80;
    }
    if (rect.width <= 120 && rect.height <= 120) {
      score += 40;
    }

    return score > 0 ? score : -Infinity;
  }

  function getPotentialComposeCandidates(limit = 6) {
    return queryAllAcrossRoots(
      "button, a, [role='button'], [tabindex='0'], label, [class*='button' i], [class*='fab' i]"
    )
      .filter((element, index, array) => array.indexOf(element) === index)
      .map((element) => ({
        element,
        score: scoreComposeTriggerCandidate(element),
      }))
      .filter((candidate) => candidate.score > 0)
      .sort((left, right) => right.score - left.score)
      .slice(0, limit)
      .map((candidate) => ({
        score: candidate.score,
        ...describeElement(candidate.element),
      }));
  }

  function getElementContextText(element) {
    if (!(element instanceof HTMLElement)) {
      return "";
    }

    return normalizeText(
      [
        normalizeElementText(element),
        getAssociatedLabelText(element),
        element.getAttribute("id"),
        element.getAttribute("name"),
        element.closest(COMPOSER_ROOT_SELECTOR)?.textContent,
      ]
        .filter(Boolean)
        .join(" ")
    );
  }

  function matchesAnyPattern(value, patterns) {
    return patterns.some((pattern) => pattern.test(value));
  }

  function isPlaceholderChoice(text) {
    return /^(select|choose|pick)\b/.test(text) || /folder|topic|category/.test(text);
  }

  function getComposerRoot(...elements) {
    for (const element of elements) {
      if (!isHtmlElement(element)) {
        continue;
      }

      const root = element.closest(COMPOSER_ROOT_SELECTOR);
      if (root) {
        return root;
      }

      const frameElement = element.ownerDocument?.defaultView?.frameElement || null;
      if (isHtmlElement(frameElement)) {
        const frameRoot = frameElement.closest(COMPOSER_ROOT_SELECTOR);
        if (frameRoot) {
          return frameRoot;
        }
      }
    }

    return document.body;
  }

  function queryComposerElements(root, selector) {
    if (isHtmlElement(root) || isDocumentNode(root)) {
      return Array.from(root.querySelectorAll(selector));
    }

    return queryAllAcrossRoots(selector);
  }

  function findNewPostButton() {
    const directButton = queryAllAcrossRoots("#new_post_button").find(isVisible);
    if (directButton) {
      return directButton;
    }

    const selectorCandidates = queryAllAcrossRoots(
      [
        "[aria-label*='new post' i]",
        "[title*='new post' i]",
        "[data-testid*='new-post' i]",
        "[data-test*='new-post' i]",
        "button",
        "a",
        "[role='button']",
      ].join(", ")
    ).filter(isVisible);

    let bestCandidate = null;
    for (const element of selectorCandidates) {
      if (isPiazzaBrandLink(element) || isElementDisabled(element)) {
        continue;
      }

      const text = getElementContextText(element);
      if (!/^new post$/i.test(text) && !text.includes("new post")) {
        continue;
      }

      const score = element.id === "new_post_button" ? 500 : 250;
      if (!bestCandidate || score > bestCandidate.score) {
        bestCandidate = { element, score };
      }
    }

    return bestCandidate?.element || null;
  }

  function dispatchMouseLikeEvent(element, eventType, eventInit) {
    const EventConstructor =
      eventType.startsWith("pointer") && typeof PointerEvent === "function"
        ? PointerEvent
        : MouseEvent;
    const event = new EventConstructor(eventType, eventInit);
    element.dispatchEvent(event);
  }

  function dispatchKeyboardActivation(element, key, code) {
    const keyCode = key === "Enter" ? 13 : 32;
    const keyboardEventInit = {
      bubbles: true,
      cancelable: true,
      composed: true,
      key,
      code,
      keyCode,
      which: keyCode,
    };

    element.dispatchEvent(new KeyboardEvent("keydown", keyboardEventInit));
    element.dispatchEvent(new KeyboardEvent("keypress", keyboardEventInit));
    element.dispatchEvent(new KeyboardEvent("keyup", keyboardEventInit));
  }

  function isChoiceLikeElement(element) {
    if (!(element instanceof HTMLElement)) {
      return false;
    }

    return (
      element.matches(
        "button.folder_button, [role='gridcell'], [role='radio'], [role='option'], [aria-pressed], input[type='radio'], input[type='checkbox']"
      ) ||
      Boolean(element.closest("#folder_select, .folder_selector"))
    );
  }

  function isElementActivated(element) {
    if (!(element instanceof HTMLElement)) {
      return false;
    }

    if (
      element.matches("button.folder_button, [id^='folder_'], #folder_select button") ||
      Boolean(element.closest("#folder_select, .folder_selector"))
    ) {
      return isFolderChoiceSelected(element);
    }

    return isChoiceSelected(element);
  }

  function dispatchClickSequence(element) {
    if (!(element instanceof HTMLElement)) {
      return false;
    }

    const rect = element.getBoundingClientRect();
    const centerX = rect.left + Math.max(1, rect.width) / 2;
    const centerY = rect.top + Math.max(1, rect.height) / 2;
    const baseEventInit = {
      bubbles: true,
      cancelable: true,
      composed: true,
      view: element.ownerDocument?.defaultView || window,
      detail: 1,
      button: 0,
      buttons: 1,
      clientX: centerX,
      clientY: centerY,
      screenX: centerX,
      screenY: centerY,
      pointerId: 1,
      pointerType: "mouse",
      isPrimary: true,
    };

    try {
      element.focus({ preventScroll: true });
    } catch (error) {
      element.focus();
    }

    for (const eventType of ["pointerover", "pointerenter", "mouseover", "mouseenter", "mousemove"]) {
      dispatchMouseLikeEvent(element, eventType, {
        ...baseEventInit,
        buttons: 0,
      });
    }

    for (const eventType of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      dispatchMouseLikeEvent(element, eventType, baseEventInit);
    }

    if (typeof element.click === "function") {
      element.click();
    }

    if (isChoiceLikeElement(element) && !isElementActivated(element)) {
      dispatchKeyboardActivation(element, "Enter", "Enter");
    }

    if (isChoiceLikeElement(element) && !isElementActivated(element)) {
      dispatchKeyboardActivation(element, " ", "Space");
    }

    return true;
  }

  function clickWithCooldown(actionKey, element) {
    const now = Date.now();
    const lastRunAt = recentActionTimestamps.get(actionKey) || 0;
    if (now - lastRunAt < ACTION_COOLDOWN_MS) {
      return false;
    }

    recentActionTimestamps.set(actionKey, now);
    const clicked = dispatchClickSequence(element);
    if (clicked) {
      logDebug(`Clicked ${actionKey}`, describeElement(element));
    }
    return clicked;
  }

  function setNativeSelectValue(selectElement, optionElement, actionKey) {
    if (
      !(selectElement instanceof HTMLSelectElement) ||
      !(optionElement instanceof HTMLOptionElement)
    ) {
      return false;
    }

    if (selectElement.value === optionElement.value) {
      return true;
    }

    selectElement.value = optionElement.value;
    dispatchInputEvents(selectElement);
    logDebug(`Selected ${actionKey}`, {
      control: describeElement(selectElement),
      option: normalizeText(optionElement.textContent || optionElement.label || ""),
    });
    return true;
  }

  function getAssociatedControl(element) {
    if (!(element instanceof HTMLElement)) {
      return null;
    }

    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLSelectElement ||
      element instanceof HTMLTextAreaElement
    ) {
      return element;
    }

    if (element.tagName.toLowerCase() === "label") {
      const htmlFor = element.getAttribute("for");
      if (htmlFor) {
        const ownerDocument = element.ownerDocument || document;
        const associatedElement = ownerDocument.getElementById(htmlFor);
        if (associatedElement instanceof HTMLElement) {
          return associatedElement;
        }
      }

      const nestedControl = element.querySelector("input, select, textarea, [role='radio'], [role='option']");
      if (nestedControl instanceof HTMLElement) {
        return nestedControl;
      }
    }

    const nestedControl = element.querySelector("input, select, textarea, [role='radio'], [role='option']");
    if (nestedControl instanceof HTMLElement) {
      return nestedControl;
    }

    return null;
  }

  function isChoiceSelected(element) {
    if (!(element instanceof HTMLElement)) {
      return false;
    }

    const control = getAssociatedControl(element);
    if (control instanceof HTMLInputElement) {
      return Boolean(control.checked);
    }

    if (control instanceof HTMLOptionElement) {
      return Boolean(control.selected);
    }

    const ariaChecked = normalizeText(
      element.getAttribute("aria-checked") || control?.getAttribute?.("aria-checked") || ""
    );
    if (ariaChecked === "true") {
      return true;
    }

    const ariaSelected = normalizeText(
      element.getAttribute("aria-selected") || control?.getAttribute?.("aria-selected") || ""
    );
    if (ariaSelected === "true") {
      return true;
    }

    const classText = normalizeText(
      [
        element.getAttribute("class"),
        control?.getAttribute?.("class"),
        element.closest(".active, .selected, .checked")?.getAttribute("class"),
      ]
        .filter(Boolean)
        .join(" ")
    );

    return /\b(active|selected|checked|current)\b/.test(classText);
  }

  function findBestLabeledSelect(root, labelPatterns) {
    const selects = queryComposerElements(root, "select").filter(
      (element) => element instanceof HTMLSelectElement && isVisible(element)
    );

    let bestCandidate = null;
    for (const selectElement of selects) {
      const contextText = getElementContextText(selectElement);
      if (!matchesAnyPattern(contextText, labelPatterns)) {
        continue;
      }

      const score = contextText.length;
      if (!bestCandidate || score > bestCandidate.score) {
        bestCandidate = { element: selectElement, score };
      }
    }

    return bestCandidate?.element || null;
  }

  function findVisibleChoiceCandidateByPatterns(root, patterns, scoreBoost = () => 0) {
    const candidates = queryComposerElements(
      root,
      "button, a, label, [role='option'], [role='radio'], [role='menuitemradio'], [role='gridcell']"
    ).filter((element) => element instanceof HTMLElement && isVisible(element));

    let bestCandidate = null;
    for (const element of candidates) {
      if (isPiazzaBrandLink(element) || isElementDisabled(element) || isLikelyFeedEntry(element)) {
        continue;
      }

      const text = getElementContextText(element);
      if (!text || !matchesAnyPattern(text, patterns)) {
        continue;
      }

      let score = 0;
      if (/entire class|whole class|everyone|instructors? only|instructors?/.test(text)) {
        score += 200;
      }
      if (element.getAttribute("role") === "option" || element.getAttribute("role") === "radio") {
        score += 40;
      }
      if (element.tagName.toLowerCase() === "label") {
        score += 20;
      }
      if (isChoiceSelected(element)) {
        score += 60;
      }
      score += scoreBoost(element, text);

      if (!bestCandidate || score > bestCandidate.score) {
        bestCandidate = {
          element,
          score,
          text,
          selected: isChoiceSelected(element),
        };
      }
    }

    return bestCandidate;
  }

  function findVisibleChoiceByPatterns(root, patterns, scoreBoost = () => 0) {
    return findVisibleChoiceCandidateByPatterns(root, patterns, scoreBoost)?.element || null;
  }

  function inferAudiencePreference(draft) {
    const combinedText = normalizeText(`${draft?.title || ""} ${draft?.body || ""}`);
    const privateAudiencePatterns = [
      /\bprivate\b/,
      /\bprivately\b/,
      /\binstructors?\s+only\b/,
      /\bstaff\s+only\b/,
      /\bprofessors?\s+only\b/,
      /\btas?\s+only\b/,
      /\bfor the instructors?\b/,
      /교수/,
      /조교/,
      /강사/,
      /비공개/,
      /개인/,
    ];

    return privateAudiencePatterns.some((pattern) => pattern.test(combinedText))
      ? "instructors"
      : "entire-class";
  }

  function resolvePiazzaDraftFields() {
    const bodyField = findKnownPiazzaBodyField() || findBestField(scoreBodyField);
    const composerRoot = getComposerRoot(bodyField);
    const titleField =
      findTitleFieldNearBodyField(bodyField) ||
      findKnownPiazzaTitleField(composerRoot) ||
      findKnownPiazzaTitleField() ||
      findBestField(scoreTitleField, bodyField);

    return {
      titleField,
      bodyField,
      composerRoot,
    };
  }

  function ensureAudienceSelection(root, draft) {
    const preference = inferAudiencePreference(draft);
    const labelPatterns = [/visible to/i, /audience/i, /post to/i, /send to/i];
    const preferredOptionPatterns =
      preference === "instructors"
        ? [/\binstructors?\b/i, /\binstructor only\b/i, /\bstaff\b/i]
        : [/\bentire class\b/i, /\bwhole class\b/i, /\beveryone\b/i, /\bclass\b/i];

    const nativeSelect = findBestLabeledSelect(root, labelPatterns);
    if (nativeSelect) {
      const options = Array.from(nativeSelect.options).filter(
        (option) => option instanceof HTMLOptionElement && !option.disabled
      );
      const selectedOption = options.find((option) => option.selected) || null;
      const selectedText = normalizeText(
        selectedOption?.textContent || selectedOption?.label || ""
      );

      if (selectedText && matchesAnyPattern(selectedText, preferredOptionPatterns)) {
        return true;
      }

      const preferredOption =
        options.find((option) =>
          matchesAnyPattern(
            normalizeText(option.textContent || option.label || ""),
            preferredOptionPatterns
          )
        ) || null;

      if (preferredOption) {
        setNativeSelectValue(nativeSelect, preferredOption, "audience");
        return true;
      }
    }

    const visibleChoiceCandidate = findVisibleChoiceCandidateByPatterns(
      root,
      preferredOptionPatterns
    );
    if (visibleChoiceCandidate?.selected) {
      return true;
    }

    if (visibleChoiceCandidate?.element) {
      clickWithCooldown(
        `audience:${normalizeElementText(visibleChoiceCandidate.element)}`,
        visibleChoiceCandidate.element
      );
      return true;
    }

    return true;
  }

  function getDraftTopicText(draft) {
    return normalizeText(`${draft?.title || ""} ${draft?.body || ""}`);
  }

  function tokenizeDraftTopic(text) {
    const stopWords = new Set([
      "a",
      "an",
      "and",
      "are",
      "about",
      "can",
      "class",
      "course",
      "for",
      "from",
      "help",
      "hello",
      "hi",
      "i",
      "in",
      "is",
      "it",
      "my",
      "of",
      "on",
      "or",
      "please",
      "post",
      "question",
      "regarding",
      "the",
      "this",
      "to",
      "we",
      "with",
      "write",
    ]);

    return text
      .split(/\s+/)
      .map((token) => token.trim())
      .filter((token) => token.length >= 3 && !stopWords.has(token));
  }

  function scoreFolderOptionForDraft(optionText, draft) {
    const normalizedOptionText = normalizeChoiceText(optionText);
    if (!normalizedOptionText || isPlaceholderChoice(normalizedOptionText)) {
      return -Infinity;
    }

    const draftTopicText = getDraftTopicText(draft);
    const draftTokens = tokenizeDraftTopic(draftTopicText);
    let score = 0;

    if (draftTopicText) {
      for (const token of draftTokens) {
        if (normalizedOptionText.includes(token)) {
          score += token.length >= 6 ? 80 : 45;
        }
      }
    }

    const topicalSignals = [
      {
        patterns: [
          /\bproject\b/,
          /\bdemo\b/,
          /\bmilestone\b/,
          /\bprototype\b/,
          /\bpresentation\b/,
          /\bfinal\b/,
        ],
        optionPatterns: [/\bproject\b/, /\bdemo\b/, /\bfinal\b/, /\bpresentation\b/],
        weight: 140,
      },
      {
        patterns: [/\bassignment\b/, /\bhomework\b/, /\bhw\b/, /\bsubmission\b/, /\bsubmit\b/],
        optionPatterns: [/\bassignment\b/, /\bhomework\b/, /\bhw\b/, /\bsubmission\b/],
        weight: 130,
      },
      {
        patterns: [/\bexam\b/, /\bquiz\b/, /\bmidterm\b/],
        optionPatterns: [/\bexam\b/, /\bquiz\b/, /\bmidterm\b/],
        weight: 130,
      },
      {
        patterns: [/\bgrade\b/, /\bgrading\b/, /\brubric\b/, /\bpoints\b/, /\bscore\b/],
        optionPatterns: [/\bgrade\b/, /\bgrading\b/, /\brubric\b/, /\bpoints\b/],
        weight: 125,
      },
      {
        patterns: [/\blecture\b/, /\bslides\b/, /\breading\b/, /\bnotes\b/, /\bmaterial\b/],
        optionPatterns: [/\blecture\b/, /\bslides\b/, /\breading\b/, /\bnotes\b/, /\bcontent\b/],
        weight: 120,
      },
      {
        patterns: [/\blogistics\b/, /\bdue\b/, /\bdeadline\b/, /\bschedule\b/, /\bwhen\b/, /\btime\b/],
        optionPatterns: [/\blogistics\b/, /\bschedule\b/, /\bdeadline\b/, /\bdates?\b/],
        weight: 115,
      },
      {
        patterns: [/\bpolicy\b/, /\battendance\b/, /\bsyllabus\b/, /\brule\b/],
        optionPatterns: [/\bpolicy\b/, /\bpolicies\b/, /\bsyllabus\b/, /\badmin\b/],
        weight: 110,
      },
      {
        patterns: [/\bbug\b/, /\berror\b/, /\bsetup\b/, /\binstall\b/, /\bbuild\b/, /\bcode\b/],
        optionPatterns: [/\btechnical\b/, /\bsetup\b/, /\btool\b/, /\bdebug\b/, /\bcode\b/, /\bdevtech\b/],
        weight: 105,
      },
      {
        patterns: [/\bdevtech\b/, /\bdevelopment\b/, /\btoolchain\b/, /\benvironment\b/],
        optionPatterns: [/\bdevtech\b/, /\btechnical\b/, /\bsetup\b/, /\btool\b/],
        weight: 115,
      },
    ];

    topicalSignals.forEach((signal) => {
      if (
        matchesAnyPattern(draftTopicText, signal.patterns) &&
        matchesAnyPattern(normalizedOptionText, signal.optionPatterns)
      ) {
        score += signal.weight;
      }
    });

    if (/\bgeneral\b|\bother\b|\bmisc\b|\bquestions\b|\bq&a\b/.test(normalizedOptionText)) {
      score += 20;
    }

    if (draftTopicText && normalizedOptionText.includes("announcement")) {
      score -= 20;
    }

    return score;
  }

  function chooseBestFolderOption(options, draft) {
    const scoredOptions = options
      .map((option) => {
        const text = normalizeChoiceText(option.textContent || option.label || "");
        return {
          option,
          text,
          score: scoreFolderOptionForDraft(text, draft),
        };
      })
      .filter((candidate) => candidate.score > -Infinity)
      .sort((left, right) => right.score - left.score);

    if (scoredOptions.length === 0) {
      return { preferredOption: null, scoredOptions: [] };
    }

    const positiveMatch =
      scoredOptions.find((candidate) => candidate.score >= 80) || null;
    const fallbackOption =
      scoredOptions.find((candidate) => !isPlaceholderChoice(candidate.text)) || null;

    return {
      preferredOption: (positiveMatch || fallbackOption || null)?.option || null,
      scoredOptions: scoredOptions.slice(0, 5).map((candidate) => ({
        text: candidate.text,
        score: candidate.score,
      })),
    };
  }

  function getFolderChoiceText(element) {
    if (!(element instanceof HTMLElement)) {
      return "";
    }

    const ariaLabel = element.getAttribute("aria-label") || "";
    const ariaLabelText = ariaLabel.split(",")[0] || ariaLabel;
    return normalizeChoiceText(element.textContent || ariaLabelText);
  }

  function isFolderChoiceSelected(element) {
    if (!(element instanceof HTMLElement)) {
      return false;
    }

    const ariaLabel = normalizeText(element.getAttribute("aria-label") || "");
    if (/\bunselected\b/.test(ariaLabel)) {
      return false;
    }
    if (/\bselected\b/.test(ariaLabel)) {
      return true;
    }

    const ariaPressed = normalizeText(element.getAttribute("aria-pressed") || "");
    if (ariaPressed === "true") {
      return true;
    }

    return isChoiceSelected(element);
  }

  function findFolderSelectionContainers(root) {
    const directContainers = queryComposerElements(
      root,
      [
        "#folder_select",
        "[aria-label='Folders Container']",
        "[aria-label*='folder' i][role='grid']",
        "[aria-label*='folder' i][role='listbox']",
        ".folder_selector",
        "[class*='folder_selector']",
        "[id*='folder'][role='grid']",
        "[id*='folder'][role='listbox']",
      ].join(", ")
    ).filter((element) => element instanceof HTMLElement && isVisible(element));

    if (directContainers.length > 0) {
      return directContainers;
    }

    return queryComposerElements(root, "div, section, fieldset").filter((element) => {
      if (!(element instanceof HTMLElement) || !isVisible(element)) {
        return false;
      }

      const contextText = getElementContextText(element);
      if (!matchesAnyPattern(contextText, [/\bfolder\b/i, /\btopic\b/i, /\bcategory\b/i])) {
        return false;
      }

      const optionCount = element.querySelectorAll(
        "button, [role='gridcell'], [role='option'], [role='radio']"
      ).length;
      return optionCount >= 2;
    });
  }

  function getVisibleFolderChoiceElements(root) {
    const folderContainers = findFolderSelectionContainers(root);
    const candidates = [];
    const seen = new Set();

    folderContainers.forEach((container) => {
      container
        .querySelectorAll(
          "button.folder_button, #folder_select button, [role='gridcell'], [role='option'], [role='radio']"
        )
        .forEach((element) => {
          if (!(element instanceof HTMLElement) || !isVisible(element)) {
            return;
          }

          if (isElementDisabled(element) || isPiazzaBrandLink(element) || isLikelyFeedEntry(element)) {
            return;
          }

          const choiceText = getFolderChoiceText(element);
          if (!choiceText || choiceText.length > 60) {
            return;
          }

          if (seen.has(element)) {
            return;
          }

          seen.add(element);
          candidates.push(element);
        });
    });

    return candidates;
  }

  function collectNativeFolderChoices(root) {
    const folderLabelPatterns = [/\bfolder\b/i, /\btopic\b/i, /\bcategory\b/i];
    const nativeSelect = findBestLabeledSelect(root, folderLabelPatterns);
    if (!nativeSelect) {
      return null;
    }

    const choices = Array.from(nativeSelect.options)
      .filter(
        (option) =>
          option instanceof HTMLOptionElement &&
          !option.disabled &&
          normalizeText(option.value || option.textContent || option.label || "") !== ""
      )
      .map((option) => ({
        text: normalizeChoiceText(option.textContent || option.label || ""),
        selected: Boolean(option.selected),
        option,
      }));

    return choices.length > 0
      ? {
          nativeSelect,
          choices,
        }
      : null;
  }

  function collectVisibleFolderChoices(root) {
    const choices = getVisibleFolderChoiceElements(root).map((element) => ({
      text: getFolderChoiceText(element),
      selected: isFolderChoiceSelected(element),
      element,
    }));

    return choices.length > 0 ? choices : null;
  }

  async function waitForChoiceSelection(element, isSelected) {
    if (isSelected(element)) {
      return true;
    }

    const retryDelays = [80, 150, 250];
    for (const retryDelay of retryDelays) {
      await delay(retryDelay);
      if (isSelected(element)) {
        return true;
      }
    }

    return false;
  }

  async function ensureFolderSelection(root, draft) {
    const nativeFolderChoices = collectNativeFolderChoices(root);
    if (nativeFolderChoices) {
      const recommendation = await getPiazzaFolderRecommendation(
        draft,
        nativeFolderChoices.choices.map((choice) => choice.text)
      );

      logDebug("LLM evaluated Piazza folder choices.", {
        selectedIndex: recommendation.selectedIndex,
        usedFallback: recommendation.usedFallback,
        reason: recommendation.reason,
        choices: nativeFolderChoices.choices.map((choice, index) => ({
          index: index + 1,
          text: choice.text,
          selected: choice.selected,
        })),
      });

      if (recommendation.selectedIndex == null) {
        return true;
      }

      const selectedChoice =
        nativeFolderChoices.choices[recommendation.selectedIndex - 1] || null;
      if (!selectedChoice) {
        return true;
      }

      if (selectedChoice.selected) {
        return true;
      }

      setNativeSelectValue(nativeFolderChoices.nativeSelect, selectedChoice.option, "folder");
      return selectedChoice.option.selected;
    }

    const visibleFolderChoices = collectVisibleFolderChoices(root);
    if (!visibleFolderChoices) {
      return true;
    }

    const recommendation = await getPiazzaFolderRecommendation(
      draft,
      visibleFolderChoices.map((choice) => choice.text)
    );

    logDebug("LLM evaluated Piazza folder choices.", {
      selectedIndex: recommendation.selectedIndex,
      usedFallback: recommendation.usedFallback,
      reason: recommendation.reason,
      choices: visibleFolderChoices.map((choice, index) => ({
        index: index + 1,
        text: choice.text,
        selected: choice.selected,
        element: describeElement(choice.element),
      })),
    });

    if (recommendation.selectedIndex == null) {
      return true;
    }

    const selectedChoice =
      visibleFolderChoices[recommendation.selectedIndex - 1] || null;
    if (!selectedChoice) {
      return true;
    }

    if (selectedChoice.selected) {
      return true;
    }

    clickWithCooldown(
      `folder:${normalizeElementText(selectedChoice.element)}`,
      selectedChoice.element
    );
    return await waitForChoiceSelection(selectedChoice.element, isFolderChoiceSelected);
  }

  async function configureComposer(root, draft) {
    if (!ensureAudienceSelection(root, draft)) {
      return false;
    }

    return true;
  }

  function showBanner(message, tone) {
    if (!draftBanner) {
      draftBanner = document.createElement("div");
      draftBanner.style.position = "fixed";
      draftBanner.style.top = "16px";
      draftBanner.style.right = "16px";
      draftBanner.style.zIndex = "2147483647";
      draftBanner.style.maxWidth = "320px";
      draftBanner.style.padding = "12px 14px";
      draftBanner.style.borderRadius = "12px";
      draftBanner.style.boxShadow = "0 14px 32px rgba(0, 0, 0, 0.18)";
      draftBanner.style.fontFamily = "Arial, sans-serif";
      draftBanner.style.fontSize = "14px";
      draftBanner.style.lineHeight = "1.45";
      draftBanner.style.color = "#1f2937";
      draftBanner.style.background = "#f8fafc";
      draftBanner.style.border = "1px solid #cbd5e1";
      document.body.appendChild(draftBanner);
    }

    if (tone === "success") {
      draftBanner.style.background = "#ecfdf5";
      draftBanner.style.borderColor = "#86efac";
      draftBanner.style.color = "#166534";
    } else if (tone === "warning") {
      draftBanner.style.background = "#fff7ed";
      draftBanner.style.borderColor = "#fdba74";
      draftBanner.style.color = "#9a3412";
    } else {
      draftBanner.style.background = "#eff6ff";
      draftBanner.style.borderColor = "#93c5fd";
      draftBanner.style.color = "#1d4ed8";
    }

    draftBanner.textContent = message;
  }

  function dispatchInputEvents(element) {
    const ownerWindow = getOwnerWindow(element);
    const EventCtor = ownerWindow?.Event || Event;
    const InputEventCtor = ownerWindow?.InputEvent || Event;

    element.dispatchEvent(new InputEventCtor("beforeinput", { bubbles: true, cancelable: true }));
    element.dispatchEvent(new EventCtor("input", { bubbles: true }));
    element.dispatchEvent(new EventCtor("change", { bubbles: true }));
    element.dispatchEvent(new EventCtor("blur", { bubbles: true }));
  }

  function dispatchTextEntryEvents(element, value) {
    const ownerWindow = getOwnerWindow(element);
    const KeyboardEventCtor = ownerWindow?.KeyboardEvent || KeyboardEvent;
    const InputEventCtor = ownerWindow?.InputEvent || Event;
    const lastCharacter = String(value || "").slice(-1) || "a";
    const keyCode = lastCharacter.length === 1 ? lastCharacter.toUpperCase().charCodeAt(0) : 65;
    const keyboardEventInit = {
      bubbles: true,
      cancelable: true,
      composed: true,
      key: lastCharacter,
      code: `Key${lastCharacter.toUpperCase()}`,
      keyCode,
      which: keyCode,
    };

    element.dispatchEvent(new KeyboardEventCtor("keydown", keyboardEventInit));
    element.dispatchEvent(new KeyboardEventCtor("keypress", keyboardEventInit));
    element.dispatchEvent(
      new InputEventCtor("input", {
        bubbles: true,
        cancelable: true,
        data: lastCharacter,
        inputType: "insertText",
      })
    );
    element.dispatchEvent(new KeyboardEventCtor("keyup", keyboardEventInit));
  }

  function dispatchSyntheticTextInput(element, data, inputType) {
    const ownerWindow = getOwnerWindow(element);
    const InputEventCtor = ownerWindow?.InputEvent || Event;
    const KeyboardEventCtor = ownerWindow?.KeyboardEvent || KeyboardEvent;
    const character = data || "";
    const keyCode =
      inputType === "deleteContentBackward"
        ? 8
        : (character.slice(-1).toUpperCase().charCodeAt(0) || 65);
    const keyboardEventInit = {
      bubbles: true,
      cancelable: true,
      composed: true,
      key: inputType === "deleteContentBackward" ? "Backspace" : character,
      code: inputType === "deleteContentBackward" ? "Backspace" : `Key${character.slice(-1).toUpperCase()}`,
      keyCode,
      which: keyCode,
    };

    element.dispatchEvent(
      new InputEventCtor("beforeinput", {
        bubbles: true,
        cancelable: true,
        data: data || null,
        inputType,
      })
    );
    element.dispatchEvent(new KeyboardEventCtor("keydown", keyboardEventInit));
    element.dispatchEvent(
      new InputEventCtor("input", {
        bubbles: true,
        cancelable: true,
        data: data || null,
        inputType,
      })
    );
    element.dispatchEvent(new KeyboardEventCtor("keyup", keyboardEventInit));
  }

  function syncReactValueTracker(element, previousValue) {
    const tracker = element?._valueTracker;
    if (tracker && typeof tracker.setValue === "function") {
      tracker.setValue(previousValue);
    }
  }

  function typeIntoSummaryInput(element, value, setter) {
    const targetValue = String(value || "");
    const currentValue = String(element.value || "");

    element.click?.();
    element.focus();

    if (currentValue) {
      syncReactValueTracker(element, currentValue);
      setter.call(element, "");
      dispatchSyntheticTextInput(element, "", "deleteContentBackward");
    }

    let accumulatedValue = "";
    for (const character of targetValue) {
      const previousValue = accumulatedValue;
      accumulatedValue += character;
      syncReactValueTracker(element, previousValue);
      setter.call(element, accumulatedValue);
      dispatchSyntheticTextInput(element, character, "insertText");
    }

    element.defaultValue = targetValue;
    element.setAttribute("value", targetValue);
    dispatchInputEvents(element);

    // Force React to commit the change by triggering blur
    element.blur();
    element.focus();

    return normalizeText(element.value || "") === normalizeText(targetValue);
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function buildEditorHtml(value) {
    const lines = String(value || "").split(/\r?\n/);
    const contentLines = lines.length > 0 ? lines : [""];

    return contentLines
      .map((line) =>
        line ? `<p>${escapeHtml(line)}</p>` : '<p><br data-mce-bogus="1"></p>'
      )
      .join("");
  }

  function getTinyMceEditorsForElement(element) {
    const ownerWindow = getOwnerWindow(element);
    const tinyMce =
      ownerWindow?.tinymce ||
      ownerWindow?.tinyMCE ||
      ownerWindow?.parent?.tinymce ||
      ownerWindow?.parent?.tinyMCE ||
      null;
    const editorIds = [
      element.getAttribute("data-id"),
      element.id,
      "create_post_edit",
    ].filter(Boolean);

    const editors = [];
    if (tinyMce?.activeEditor) {
      editors.push(tinyMce.activeEditor);
    }

    editorIds.forEach((editorId) => {
      const editor = typeof tinyMce?.get === "function" ? tinyMce.get(editorId) : null;
      if (editor && !editors.includes(editor)) {
        editors.push(editor);
      }
    });

    return editors;
  }

  function isTinyMceReady(element) {
    if (!isTinyMceBodyElement(element)) {
      return true;
    }

    const editors = getTinyMceEditorsForElement(element);
    if (editors.length === 0) {
      return isVisible(element) && element.isContentEditable;
    }

    return editors.some((editor) => {
      const body = editor?.getBody?.() || null;
      return Boolean(body && editor?.initialized !== false);
    }) || (isVisible(element) && element.isContentEditable);
  }

  function setTinyMceValue(element, value) {
    if (!isTinyMceBodyElement(element)) {
      return false;
    }

    const editorHtml = buildEditorHtml(value);
    const editors = getTinyMceEditorsForElement(element);

    for (const editor of editors) {
      if (!editor || typeof editor.setContent !== "function") {
        continue;
      }

      try {
        editor.focus?.();
        editor.setContent(editorHtml, { format: "html" });
        editor.save?.();
        editor.setDirty?.(true);

        const body = editor.getBody?.() || element;
        if (body) {
          dispatchInputEvents(body);
        }

        if (normalizeText(body?.textContent || "") === normalizeText(value)) {
          return true;
        }
      } catch (error) {
        // Fall back to direct DOM writes below.
      }
    }

    return false;
  }

  async function waitForExpectedFieldValue(element, value) {
    if (hasExpectedFieldValue(element, value)) {
      return true;
    }

    const retryDelays = [120, 300, 700, 1200];
    for (const retryDelay of retryDelays) {
      await delay(retryDelay);
      if (hasExpectedFieldValue(element, value)) {
        return true;
      }
    }

    return false;
  }

  function setInputValue(element, value) {
    const ownerWindow = getOwnerWindow(element);
    const prototype = isTextAreaElement(element)
      ? ownerWindow.HTMLTextAreaElement.prototype
      : ownerWindow.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
    const previousValue = element.value || "";

    if (isSummaryInputElement(element) && setter) {
      const succeeded = typeIntoSummaryInput(element, value, setter);
      if (succeeded) {
        return;
      }
      // If typeIntoSummaryInput failed, fall through to normal input handling
    }

    if (setter) {
      setter.call(element, value);
    } else {
      element.value = value;
    }

    if (typeof element.setSelectionRange === "function") {
      const end = String(value || "").length;
      element.setSelectionRange(end, end);
    }

    if (isSummaryInputElement(element)) {
      syncReactValueTracker(element, previousValue);
      element.click?.();
      element.defaultValue = value;
      element.setAttribute("value", value);
      dispatchTextEntryEvents(element, value);
    }

    dispatchInputEvents(element);
  }

  function setContentEditableValue(element, value) {
    const ownerDocument = element.ownerDocument || document;
    const lines = value.split(/\r?\n/);
    const blockTagName = isTinyMceBodyElement(element) ? "p" : "div";
    const contentLines = lines.length > 0 ? lines : [""];
    element.innerHTML = "";

    contentLines.forEach((line) => {
      const block = ownerDocument.createElement(blockTagName);
      if (line) {
        block.textContent = line;
      } else {
        const br = ownerDocument.createElement("br");
        if (isTinyMceBodyElement(element)) {
          br.setAttribute("data-mce-bogus", "1");
        }
        block.appendChild(br);
      }
      element.appendChild(block);
    });

    dispatchInputEvents(element);
  }

  function readFieldValue(element) {
    const writableElement = resolveWritableElement(element);
    if (!writableElement) {
      return "";
    }

    if (isInputElement(writableElement) || isTextAreaElement(writableElement)) {
      return writableElement.value || "";
    }

    return writableElement.innerText || writableElement.textContent || "";
  }

  function hasExpectedFieldValue(element, value) {
    return normalizeText(readFieldValue(element)) === normalizeText(value);
  }

  function writeFieldValue(element, value) {
    const writableElement = resolveWritableElement(element);
    if (!writableElement) {
      return false;
    }

    const ownerWindow = getOwnerWindow(writableElement);
    ownerWindow.focus?.();
    writableElement.focus();

    if (isInputElement(writableElement) || isTextAreaElement(writableElement)) {
      setInputValue(writableElement, value);
      writableElement.setAttribute("value", value);
      return hasExpectedFieldValue(writableElement, value);
    }

    if (isHtmlElement(writableElement) && writableElement.isContentEditable) {
      const ownerDocument = writableElement.ownerDocument || document;
      const selection = ownerDocument.getSelection?.() || null;
      if (selection) {
        const range = ownerDocument.createRange();
        range.selectNodeContents(writableElement);
        selection.removeAllRanges();
        selection.addRange(range);
      }

      if (setTinyMceValue(writableElement, value)) {
        return hasExpectedFieldValue(writableElement, value);
      }

      setContentEditableValue(writableElement, value);
      if (!hasExpectedFieldValue(writableElement, value)) {
        if (isTinyMceBodyElement(writableElement)) {
          writableElement.innerHTML = buildEditorHtml(value);
        } else {
          writableElement.textContent = value;
        }
        dispatchInputEvents(writableElement);
      }
      return hasExpectedFieldValue(writableElement, value);
    }

    if (isHtmlElement(writableElement)) {
      writableElement.textContent = value;
      dispatchInputEvents(writableElement);
      return hasExpectedFieldValue(writableElement, value);
    }

    return false;
  }

  function collectFieldMetadata(element) {
    const label = normalizeText(
      [
        getAssociatedLabelText(element),
        element.getAttribute("aria-label"),
        element.getAttribute("placeholder"),
        element.getAttribute("name"),
        element.getAttribute("id"),
        element.getAttribute("data-placeholder"),
        element.getAttribute("data-testid"),
        element.getAttribute("data-test"),
        element.getAttribute("title"),
      ]
        .filter(Boolean)
        .join(" ")
    );

    const context = normalizeText(
      element.closest("form, [role='dialog'], .modal, .new_post, .compose, .question")?.textContent || ""
    );

    return { label, context };
  }

  function isSearchLike(element, metadata) {
    if (element instanceof HTMLInputElement) {
      const inputType = normalizeText(element.type);
      if (inputType === "search") {
        return true;
      }
    }

    const combinedText = `${metadata.label} ${metadata.context}`;
    return combinedText.includes("search");
  }

  function scoreTitleField(element) {
    if (!isVisible(element)) {
      return -Infinity;
    }

    const writableElement = resolveWritableElement(element);
    if (!writableElement || !isEditableElement(writableElement)) {
      return -Infinity;
    }

    const metadata = collectFieldMetadata(writableElement);
    if (isSearchLike(writableElement, metadata)) {
      return -Infinity;
    }

    let score = 0;
    const combinedText = `${metadata.label} ${metadata.context}`;
    if (combinedText.includes("title")) {
      score += 140;
    }
    if (combinedText.includes("subject")) {
      score += 120;
    }
    if (combinedText.includes("summary")) {
      score += 180;
    }
    if (isSummaryInputElement(writableElement)) {
      score += 320;
    }
    if (isInputElement(writableElement)) {
      score += 40;
    }
    if (isTextAreaElement(writableElement)) {
      score += 10;
    }
    if (isHtmlElement(writableElement) && writableElement.isContentEditable) {
      score += 20;
    }
    if (isTextboxRoleElement(writableElement)) {
      score += 20;
    }
    if (writableElement.closest("header, nav")) {
      score -= 120;
    }

    return score;
  }

  function scoreBodyField(element) {
    if (!isVisible(element)) {
      return -Infinity;
    }

    const writableElement = resolveWritableElement(element);
    if (!writableElement || !isEditableElement(writableElement)) {
      return -Infinity;
    }

    const metadata = collectFieldMetadata(writableElement);
    if (isSearchLike(writableElement, metadata)) {
      return -Infinity;
    }

    // Exclude summary/title inputs from being considered as body fields
    if (isSummaryInputElement(writableElement)) {
      return -Infinity;
    }

    let score = 0;
    const combinedText = `${metadata.label} ${metadata.context}`;
    if (combinedText.includes("details")) {
      score += 140;
    }
    if (combinedText.includes("question")) {
      score += 120;
    }
    if (combinedText.includes("body")) {
      score += 100;
    }
    if (combinedText.includes("content")) {
      score += 90;
    }
    if (combinedText.includes("post")) {
      score += 70;
    }
    if (isTinyMceBodyElement(writableElement)) {
      score += 400;
    }
    if (isTextAreaElement(writableElement)) {
      score += 50;
    }
    if (isHtmlElement(writableElement) && writableElement.isContentEditable) {
      score += 80;
    }
    if (isTextboxRoleElement(writableElement)) {
      score += 60;
    }
    if (normalizeText(writableElement.getAttribute?.("aria-label") || "").includes("text editor")) {
      score += 180;
    }
    if (writableElement.closest("header, nav")) {
      score -= 120;
    }

    return score;
  }

  function findBestField(scoreField, excludedElement = null) {
    const candidates = queryAllAcrossRoots(
      "input, textarea, [contenteditable='true'], [role='textbox'], iframe"
    )
      .map((element) => ({
        element,
        score: scoreField(element),
      }))
      .filter((candidate) => candidate.element !== excludedElement)
      .filter((candidate) => candidate.score > 0)
      .sort((left, right) => right.score - left.score);

    return candidates[0]?.element || null;
  }

  function findKnownPiazzaTitleField(root = null) {
    const selector = [
      "#postSummaryId",
      "input[name*='summary' i]",
      "input[id*='summary' i]",
      "input[name*='title' i]",
      "input[id*='title' i]",
      "input[placeholder*='title' i]",
      "input[aria-label*='title' i]",
      "input[name*='subject' i]",
      "input[placeholder*='one line summary' i]",
    ].join(", ");

    const candidates = root
      ? queryComposerElements(root, selector)
      : queryAllAcrossRoots(selector);

    const exactSummaryField = candidates.find(
      (element) => isVisible(element) && isSummaryInputElement(element) && normalizeText(element.id) === "postsummaryid"
    );
    if (exactSummaryField) {
      return exactSummaryField;
    }

    return chooseBestVisibleElement(candidates);
  }

  function findTitleFieldNearBodyField(bodyField) {
    if (!isHtmlElement(bodyField)) {
      return null;
    }

    const frameElement = bodyField.ownerDocument?.defaultView?.frameElement || null;
    if (!isHtmlElement(frameElement)) {
      return null;
    }

    const selector = [
      "#postSummaryId",
      "input[name*='summary' i]",
      "input[id*='summary' i]",
      "input[placeholder*='one line summary' i]",
      "input[name*='title' i]",
      "input[id*='title' i]",
      "input[name*='subject' i]",
    ].join(", ");

    const ownerDocument = frameElement.ownerDocument || document;
    const candidates = Array.from(ownerDocument.querySelectorAll(selector));
    const summaryCandidates = candidates.filter((element) => isSummaryInputElement(element));

    return (
      chooseNearestVisibleElement(summaryCandidates, frameElement) ||
      chooseNearestVisibleElement(candidates, frameElement)
    );
  }

  function findKnownPiazzaBodyField() {
    return chooseBestVisibleElement(
      queryAllAcrossRoots(
        [
          "body#tinymce",
          "body.mce-content-body",
          "[data-id='create_post_edit'][contenteditable='true']",
          "[aria-label='Text editor'][contenteditable='true']",
          ".mce-content-body[contenteditable='true']",
          "textarea[name*='content' i]",
          "textarea[aria-label*='body' i]",
        ].join(", ")
      )
    );
  }

  function findComposeTrigger() {
    const explicitNewPostButton = findNewPostButton();
    if (explicitNewPostButton && !isElementDisabled(explicitNewPostButton)) {
      return explicitNewPostButton;
    }

    const selectorCandidates = queryAllAcrossRoots(
      [
        "[data-testid*='new-post' i]",
        "[data-testid*='new_post' i]",
        "[data-testid*='create-post' i]",
        "[data-testid*='compose' i]",
        "[data-testid*='ask' i]",
        "[data-test*='new-post' i]",
        "[data-test*='create-post' i]",
        "[data-test*='compose' i]",
        "[class*='new_post' i]",
        "[class*='newPost' i]",
        "[class*='compose' i]",
        "[class*='create_post' i]",
        "[class*='floating' i]",
        "[id*='new_post' i]",
        "[id*='compose' i]",
        "[aria-label*='new post' i]",
        "[aria-label*='new question' i]",
        "[aria-label*='ask a question' i]",
        "[aria-label*='create post' i]",
        "[aria-label*='compose' i]",
        "[title*='new post' i]",
        "[title*='new question' i]",
        "[title*='ask a question' i]",
      ].join(", ")
    )
      .filter(isVisible)
      .filter((element) => !isPiazzaBrandLink(element));

    if (selectorCandidates.length > 0) {
      return selectorCandidates[0];
    }

    const triggerPatterns = [
      /^new post$/i,
      /^new question$/i,
      /^ask$/i,
      /^\+$/i,
      /ask.*question/i,
      /post.*question/i,
      /create.*post/i,
      /create.*question/i,
      /add.*post/i,
      /add.*question/i,
      /new.*discussion/i,
      /start.*post/i,
      /start.*question/i,
      /^post$/i,
    ];

    const clickableElements = queryAllAcrossRoots(
      "button, a, [role='button'], [tabindex='0']"
    ).filter(isVisible);

    let bestCandidate = null;
    for (const element of clickableElements) {
      if (isPiazzaBrandLink(element)) {
        continue;
      }

      const text = normalizeElementText(element);
      if (!text) {
        continue;
      }

      const matchedPattern = triggerPatterns.find((pattern) => pattern.test(text));
      if (!matchedPattern) {
        continue;
      }

      const score = text.includes("new") ? 200 : 120;
      if (!bestCandidate || score > bestCandidate.score) {
        bestCandidate = { element, score };
      }
    }

    return bestCandidate?.element || null;
  }

  function findQuestionsTabTrigger() {
    const selectorCandidates = queryAllAcrossRoots(
      [
        "[data-testid*='questions' i]",
        "[data-testid*='q-and-a' i]",
        "[data-test*='questions' i]",
        "[aria-label*='questions' i]",
        "[aria-label*='q&a' i]",
        "[title*='questions' i]",
      ].join(", ")
    )
      .filter(isVisible)
      .filter((element) => !isPiazzaBrandLink(element));

    if (selectorCandidates.length > 0) {
      return selectorCandidates[0];
    }

    const triggerPatterns = [
      /^questions$/i,
      /^q&a$/i,
      /^posts$/i,
      /class questions/i,
      /all posts/i,
      /feed/i,
    ];
    const clickableElements = queryAllAcrossRoots(
      "button, a, [role='button'], [tabindex='0']"
    ).filter(isVisible);

    for (const element of clickableElements) {
      if (isPiazzaBrandLink(element)) {
        continue;
      }

      const text = normalizeElementText(element);
      if (triggerPatterns.some((pattern) => pattern.test(text))) {
        return element;
      }
    }

    return null;
  }

  function findQuestionTypeTrigger() {
    const triggerPatterns = [
      /^question$/i,
      /^q&a$/i,
      /^class question$/i,
      /ask.*question/i,
      /post.*question/i,
      /student question/i,
    ];

    const clickableElements = queryAllAcrossRoots(
      "button, a, [role='button'], [tabindex='0'], label"
    ).filter(isVisible);

    for (const element of clickableElements) {
      if (isPiazzaBrandLink(element)) {
        continue;
      }

      const text = normalizeElementText(element);
      if (triggerPatterns.some((pattern) => pattern.test(text))) {
        return element;
      }
    }

    return null;
  }

  function findFloatingComposeTrigger() {
    const clickableElements = queryAllAcrossRoots(
      "button, a, [role='button'], [tabindex='0'], [class*='button' i], [class*='fab' i]"
    ).filter(isVisible);

    let bestCandidate = null;
    for (const element of clickableElements) {
      if (!(element instanceof HTMLElement)) {
        continue;
      }

      if (isPiazzaBrandLink(element)) {
        continue;
      }

      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) {
        continue;
      }

      const text = normalizeElementText(element);
      const isSmallActionButton = rect.width <= 96 && rect.height <= 96;
      const nearRightEdge = rect.right >= window.innerWidth - 180;
      const nearBottomEdge = rect.bottom >= window.innerHeight - 180;
      const looksLikePlus =
        text === "+" ||
        text.includes("new") ||
        text.includes("ask") ||
        text.includes("post") ||
        text.includes("question") ||
        text.includes("compose");

      if (!isSmallActionButton || !nearRightEdge || !nearBottomEdge || !looksLikePlus) {
        continue;
      }

      const score = (text === "+" ? 180 : 140) + Math.round(rect.width + rect.height);
      if (!bestCandidate || score > bestCandidate.score) {
        bestCandidate = { element, score };
      }
    }

    return bestCandidate?.element || null;
  }

  async function getPendingDraft() {
    const result = await storageLocalGet([PENDING_PIAZZA_DRAFT_KEY]);
    return result[PENDING_PIAZZA_DRAFT_KEY] || null;
  }

  async function fetchPiazzaFolderRecommendation(draft, folderOptions) {
    const payload = await runtimeSendMessage({
      type: "selectPiazzaFolder",
      payload: {
        courseName: draft?.courseName || null,
        draftTitle: draft?.title || "",
        draftBody: draft?.body || "",
        folderOptions,
      },
    });

    if (!payload?.success) {
      throw new Error(
        typeof payload?.error === "string" && payload.error
          ? payload.error
          : "Failed to select a Piazza folder."
      );
    }

    const selectedIndex = Number.isInteger(payload.selectedIndex)
      ? payload.selectedIndex
      : null;

    return {
      selectedIndex:
        selectedIndex && selectedIndex >= 1 && selectedIndex <= folderOptions.length
          ? selectedIndex
          : null,
      reason: typeof payload.reason === "string" ? payload.reason.trim() || null : null,
      usedFallback: Boolean(payload.usedFallback),
    };
  }

  async function getPiazzaFolderRecommendation(draft, folderOptions) {
    const cacheKey = buildFolderRecommendationCacheKey(draft, folderOptions);
    if (folderRecommendationCacheKey === cacheKey && folderRecommendationResult) {
      return folderRecommendationResult;
    }

    if (folderRecommendationCacheKey === cacheKey && folderRecommendationPromise) {
      return folderRecommendationPromise;
    }

    folderRecommendationCacheKey = cacheKey;
    folderRecommendationPromise = fetchPiazzaFolderRecommendation(draft, folderOptions)
      .catch((error) => {
        logDebug("Failed to get Piazza folder recommendation from the LLM service.", {
          error: error instanceof Error ? error.message : String(error),
          folderOptions,
        });
        return {
          selectedIndex: null,
          reason: null,
          usedFallback: false,
        };
      })
      .then((result) => {
        if (folderRecommendationCacheKey === cacheKey) {
          folderRecommendationResult = result;
        }
        return result;
      })
      .finally(() => {
        if (folderRecommendationCacheKey === cacheKey) {
          folderRecommendationPromise = null;
        }
      });

    return folderRecommendationPromise;
  }

  async function notifyFilled() {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: "piazzaDraftFilled", filledUrl: window.location.href }, () => {
        resolve();
      });
    });
  }

  async function notifyPosted(triggerSource, actionLabel) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(
        {
          type: "piazzaDraftPosted",
          postedUrl: window.location.href,
          triggerSource,
          actionLabel,
        },
        () => {
          resolve();
        }
      );
    });
  }

  function isFieldMeaningfullyFilled(element) {
    return normalizeText(readFieldValue(element)).length > 0;
  }

  function isLikelySubmitAction(element) {
    if (!(element instanceof HTMLElement) || isElementDisabled(element)) {
      return false;
    }

    const combinedText = normalizeText(
      [
        element.textContent,
        element.getAttribute("aria-label"),
        element.getAttribute("title"),
        element.getAttribute("value"),
        element.getAttribute("name"),
        element.getAttribute("id"),
        String(element.className || ""),
      ]
        .filter(Boolean)
        .join(" ")
    );

    if (!combinedText) {
      return element instanceof HTMLInputElement && element.type === "submit";
    }

    const excludePatterns = [
      /\bnew post\b/,
      /\bnew question\b/,
      /\bask a question\b/,
      /\bcreate post\b/,
      /\bcreate question\b/,
      /\bpost to\b/,
      /\bvisible to\b/,
      /\baudience\b/,
    ];
    if (excludePatterns.some((pattern) => pattern.test(combinedText))) {
      return false;
    }

    const submitPatterns = [
      /^post$/,
      /^submit$/,
      /^publish$/,
      /^send$/,
      /\bpost my question\b/,
      /\bpost question\b/,
      /\bsubmit question\b/,
      /\bpublish post\b/,
      /\bpost anonymously\b/,
    ];
    return (
      submitPatterns.some((pattern) => pattern.test(combinedText)) ||
      (element instanceof HTMLInputElement && element.type === "submit")
    );
  }

  async function maybeNotifyPosted(triggerSource, element) {
    if (postSubmissionNotified) {
      return;
    }

    const draft = await getPendingDraft();
    if (!draft) {
      return;
    }

    const filledFlag = `${FILLED_FLAG_PREFIX}${buildDraftFingerprint(draft)}`;
    if (!window.sessionStorage.getItem(filledFlag)) {
      return;
    }

    postSubmissionNotified = true;
    await notifyPosted(triggerSource, normalizeElementText(element));
  }

  function installSubmitDetection() {
    if (submitDetectionInstalled) {
      return;
    }

    submitDetectionInstalled = true;

    document.addEventListener(
      "submit",
      (event) => {
        void maybeNotifyPosted("form-submit", event.target);
      },
      true
    );

    document.addEventListener(
      "click",
      (event) => {
        const target = event.target;
        if (!(target instanceof Element)) {
          return;
        }

        const actionElement = target.closest(
          "button, input[type='submit'], input[type='button'], a, [role='button']"
        );
        if (!isLikelySubmitAction(actionElement)) {
          return;
        }

        void maybeNotifyPosted("click", actionElement);
      },
      true
    );
  }

  async function tryAutofillDraft() {
    if (autofillAttemptInFlight) {
      return false;
    }

    autofillAttemptInFlight = true;
    try {
      const draft = await getPendingDraft();
      if (!draft) {
        return false;
      }

      if (isDraftExpired(draft)) {
        showBanner("The Canvas AI Piazza draft expired before it could be inserted.", "warning");
        return false;
      }

      const filledFlag = `${FILLED_FLAG_PREFIX}${buildDraftFingerprint(draft)}`;
      const wasPreviouslyFilled = window.sessionStorage.getItem(filledFlag) === "1";

      let { bodyField, titleField } = resolvePiazzaDraftFields();

      if (!titleField || !bodyField || titleField === bodyField) {
        const newPostButton = findNewPostButton();
        if (newPostButton) {
          if (isElementDisabled(newPostButton)) {
            logDebug("New Post button is visible but currently disabled.", describeElement(newPostButton));
          } else {
            clickWithCooldown(
              `compose:${normalizeElementText(newPostButton) || "new-post-button"}`,
              newPostButton
            );
          }
          return false;
        }

        const composeTrigger = findComposeTrigger();
        if (composeTrigger) {
          clickWithCooldown(
            `compose:${normalizeElementText(composeTrigger)}`,
            composeTrigger
          );
          return false;
        }

        const floatingComposeTrigger = findFloatingComposeTrigger();
        if (floatingComposeTrigger) {
          clickWithCooldown(
            `floating-compose:${normalizeElementText(floatingComposeTrigger) || "floating-action"}`,
            floatingComposeTrigger
          );
          return false;
        }

        const questionTypeTrigger = findQuestionTypeTrigger();
        if (questionTypeTrigger) {
          clickWithCooldown(
            `question-type:${normalizeElementText(questionTypeTrigger)}`,
            questionTypeTrigger
          );
          return false;
        }

        const questionsTabTrigger = findQuestionsTabTrigger();
        if (questionsTabTrigger) {
          clickWithCooldown(
            `questions-tab:${normalizeElementText(questionsTabTrigger)}`,
            questionsTabTrigger
          );
          return false;
        }

        logDebug("Could not find a visible Piazza compose trigger on this pass.", {
          potentialComposeCandidates: getPotentialComposeCandidates(),
        });
        logDebug("Could not find a visible Piazza compose trigger on this pass.");
        return false;
      }

      const activeComposerRoot = getComposerRoot(titleField, bodyField);
      if (!(await configureComposer(activeComposerRoot, draft))) {
        return false;
      }

      // Audience selection can re-render the compose form and replace the TinyMCE
      // iframe/body node, so resolve the editable fields again before writing.
      ({ bodyField, titleField } = resolvePiazzaDraftFields());
      if (!titleField || !bodyField || titleField === bodyField) {
        logDebug("Piazza composer fields changed after configuration; waiting for fresh fields.");
        return false;
      }

      logDebug("Found Piazza draft fields.", {
        titleField: describeElement(titleField),
        bodyField: describeElement(bodyField),
      });

      if (isTinyMceBodyElement(bodyField) && !isTinyMceReady(bodyField)) {
        logDebug("Piazza body editor is present but not ready yet.", {
          bodyField: describeElement(bodyField),
        });
        return false;
      }

      const titleMatches = hasExpectedFieldValue(titleField, draft.title);
      const bodyMatches = hasExpectedFieldValue(bodyField, draft.body);
      if (titleMatches && bodyMatches) {
        autofillCompleted = true;
        return true;
      }

      if (
        wasPreviouslyFilled &&
        isFieldMeaningfullyFilled(titleField) &&
        isFieldMeaningfullyFilled(bodyField)
      ) {
        // After the first successful fill, leave user edits alone unless a later
        // DOM re-render clears one of the fields completely.
        return true;
      }

      logDebug("Attempting to write draft fields", {
        draftTitle: draft.title,
        draftBody: draft.body.substring(0, 100),
      });

      const titleWriteSucceeded = writeFieldValue(titleField, draft.title);
      const bodyWriteSucceeded = writeFieldValue(bodyField, draft.body);

      logDebug("Write attempt completed", {
        titleWriteSucceeded,
        bodyWriteSucceeded,
        observedTitleValue: readFieldValue(titleField),
        observedBodyValue: readFieldValue(bodyField)?.substring(0, 100),
      });

      if (!titleWriteSucceeded || !bodyWriteSucceeded) {
        logDebug("Piazza draft field write did not stick.", {
          titleWriteSucceeded,
          bodyWriteSucceeded,
          observedTitleValue: readFieldValue(titleField),
          observedBodyValue: readFieldValue(bodyField),
          titleField: describeElement(titleField),
          bodyField: describeElement(bodyField),
        });
        return false;
      }

      logDebug("Waiting for field values to persist...");

      const titlePersisted = await waitForExpectedFieldValue(titleField, draft.title);
      const bodyPersisted = await waitForExpectedFieldValue(bodyField, draft.body);

      logDebug("Persistence check completed", {
        titlePersisted,
        bodyPersisted,
      });

      if (!titlePersisted || !bodyPersisted) {
        logDebug("Piazza draft field values did not persist.", {
          titlePersisted,
          bodyPersisted,
          observedTitleValue: readFieldValue(titleField),
          observedBodyValue: readFieldValue(bodyField),
          titleField: describeElement(titleField),
          bodyField: describeElement(bodyField),
        });
        return false;
      }

      window.sessionStorage.setItem(filledFlag, "1");
      autofillCompleted = true;
      if (!wasPreviouslyFilled) {
        showBanner("Canvas AI inserted your Piazza draft. Please review it before posting.", "success");
        await notifyFilled();
      }
      return true;
    } finally {
      autofillAttemptInFlight = false;
    }
  }

  async function bootAutofill() {
    const draft = await getPendingDraft();
    if (!draft) {
      return;
    }

    installSubmitDetection();
    showBanner("Opening your Canvas AI Piazza draft...", "info");
    RETRY_DELAYS_MS.forEach((delayMs) => {
      window.setTimeout(() => {
        void tryAutofillDraft();
      }, delayMs);
    });
    window.setInterval(() => {
      void tryAutofillDraft();
    }, RETRY_INTERVAL_MS);

    const observer = new MutationObserver(() => {
      void tryAutofillDraft();
    });

    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });

    window.setTimeout(() => {
      if (!autofillCompleted) {
        showBanner(
          "Canvas AI could not find the Piazza composer automatically yet. Open a new post and this page will keep trying while the draft is still pending.",
          "warning"
        );
      }
    }, AUTOFILL_TIMEOUT_MS);
  }

  void bootAutofill();
})();
