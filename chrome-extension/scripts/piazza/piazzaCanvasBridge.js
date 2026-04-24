(function () {
  "use strict";

  const PENDING_PIAZZA_DRAFT_KEY = "pendingPiazzaDraft";
  const FORWARDED_FLAG_PREFIX = "canvasAiPiazzaForwarded:";
  const UNAVAILABLE_FLAG_PREFIX = "canvasAiPiazzaUnavailable:";
  const PIAZZA_HOST_PATTERN = /(^|\.)piazza\.com$/i;
  const SCAN_ATTEMPTS_MS = [0, 750, 2000, 4000];
  const LOG_PREFIX = "[Canvas AI Piazza Canvas]";
  const CANDIDATE_PARAM_NAMES = [
    "url",
    "target",
    "target_url",
    "redirect_uri",
    "redirect_url",
    "launch_url",
    "return_to",
    "destination",
    "next",
  ];

  function isCanvasHost() {
    const hostname = window.location.hostname.toLowerCase();
    return hostname.includes("instructure.com") || hostname.includes("canvas");
  }

  if (!isCanvasHost()) {
    return;
  }

  function normalizeText(value) {
    return (value || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function logDebug(message, details) {
    if (typeof details === "undefined") {
      console.log(LOG_PREFIX, message);
      return;
    }

    console.log(LOG_PREFIX, message, details);
  }

  function parseCurrentCanvasCourseId() {
    const match = window.location.pathname.match(/\/courses\/(\d+)/i);
    if (!match) {
      return null;
    }

    const parsedCourseId = Number(match[1]);
    return Number.isFinite(parsedCourseId) ? parsedCourseId : null;
  }

  function isPiazzaHostname(hostname) {
    return PIAZZA_HOST_PATTERN.test((hostname || "").toLowerCase());
  }

  function toAbsoluteUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") {
      return null;
    }

    try {
      return new URL(rawUrl, window.location.href).href;
    } catch (error) {
      return null;
    }
  }

  function decodeValueRecursively(value) {
    let decoded = value;

    for (let index = 0; index < 3; index += 1) {
      try {
        const nextValue = decodeURIComponent(decoded);
        if (nextValue === decoded) {
          break;
        }
        decoded = nextValue;
      } catch (error) {
        break;
      }
    }

    return decoded;
  }

  function extractPiazzaUrlFromValue(value) {
    const decodedValue = decodeValueRecursively((value || "").trim());
    if (!decodedValue) {
      return null;
    }

    const directUrl = toAbsoluteUrl(decodedValue);
    if (directUrl) {
      try {
        const parsedUrl = new URL(directUrl);
        if (isPiazzaHostname(parsedUrl.hostname)) {
          return parsedUrl.href;
        }
      } catch (error) {
        return null;
      }
    }

    const matchedUrl = decodedValue.match(/https?:\/\/[^\s"'<>]*piazza\.com[^\s"'<>]*/i);
    return matchedUrl ? matchedUrl[0] : null;
  }

  function collectCandidateAttributeValues(element) {
    if (!(element instanceof Element)) {
      return [];
    }

    const candidateValues = [];
    const attributeNames = [
      "href",
      "src",
      "action",
      "value",
      "data-url",
      "data-target",
      "data-launch-url",
      "data-redirect-url",
      "data-tool-url",
    ];

    attributeNames.forEach((attributeName) => {
      const value = element.getAttribute(attributeName);
      if (value) {
        candidateValues.push(value);
      }
    });

    CANDIDATE_PARAM_NAMES.forEach((paramName) => {
      const directValue = element.getAttribute(paramName);
      if (directValue) {
        candidateValues.push(directValue);
      }

      const dataValue = element.getAttribute(`data-${paramName.replace(/_/g, "-")}`);
      if (dataValue) {
        candidateValues.push(dataValue);
      }
    });

    return candidateValues;
  }

  function extractDirectPiazzaUrl(rawUrl) {
    const absoluteUrl = toAbsoluteUrl(rawUrl);
    if (!absoluteUrl) {
      return null;
    }

    try {
      const parsedUrl = new URL(absoluteUrl);
      if (isPiazzaHostname(parsedUrl.hostname)) {
        return parsedUrl.href;
      }

      const candidateValues = [absoluteUrl, parsedUrl.hash];
      CANDIDATE_PARAM_NAMES.forEach((paramName) => {
        parsedUrl.searchParams.getAll(paramName).forEach((value) => candidateValues.push(value));
      });

      for (const candidateValue of candidateValues) {
        const piazzaUrl = extractPiazzaUrlFromValue(candidateValue);
        if (piazzaUrl) {
          return piazzaUrl;
        }
      }
    } catch (error) {
      return null;
    }

    return null;
  }

  function isVisible(element) {
    if (!(element instanceof HTMLElement)) {
      return false;
    }

    if (element.hidden || element.getAttribute("aria-hidden") === "true") {
      return false;
    }

    const computedStyle = window.getComputedStyle(element);
    return computedStyle.display !== "none" && computedStyle.visibility !== "hidden";
  }

  function describeAnchor(anchor) {
    const pieces = [
      anchor.textContent,
      anchor.getAttribute("aria-label"),
      anchor.getAttribute("title"),
    ]
      .map((value) => (value || "").trim())
      .filter(Boolean);

    return pieces[0] || anchor.href || "";
  }

  function describeElement(element) {
    if (!(element instanceof Element)) {
      return null;
    }

    return {
      tag: element.tagName.toLowerCase(),
      id: element.getAttribute("id"),
      className: element.getAttribute("class"),
      text: normalizeText(element.textContent || ""),
      href: element.getAttribute("href"),
      src: element.getAttribute("src"),
      action: element.getAttribute("action"),
      title: element.getAttribute("title"),
      ariaLabel: element.getAttribute("aria-label"),
    };
  }

  function scoreAnchor(anchor) {
    const rawHref = anchor.getAttribute("href");
    const launchUrl = toAbsoluteUrl(rawHref);
    if (!launchUrl) {
      return null;
    }

    const directPiazzaUrl = extractDirectPiazzaUrl(launchUrl);
    const text = normalizeText(
      [
        anchor.textContent,
        anchor.getAttribute("aria-label"),
        anchor.getAttribute("title"),
        anchor.className,
        anchor.id,
      ]
        .filter(Boolean)
        .join(" ")
    );

    let score = 0;
    if (directPiazzaUrl) {
      score += 300;
    }
    if (launchUrl.toLowerCase().includes("piazza")) {
      score += 200;
    }
    if (text.includes("piazza")) {
      score += 180;
    }
    if (anchor.closest("#section-tabs, .course-navigation, #context_modules, #content, #right-side")) {
      score += 30;
    }
    if (anchor.closest(".ic-app-course-menu, .context_module, .item-group-container")) {
      score += 20;
    }
    if (!isVisible(anchor)) {
      score -= 50;
    }

    if (score <= 0) {
      return null;
    }

    return {
      found: true,
      launchUrl,
      directPiazzaUrl,
      resolutionSource: directPiazzaUrl ? "canvas-anchor-direct" : "canvas-anchor",
      score,
      label: describeAnchor(anchor),
    };
  }

  function findBestAnchorCandidate() {
    const anchors = Array.from(document.querySelectorAll("a[href]"));
    let bestCandidate = null;

    for (const anchor of anchors) {
      const candidate = scoreAnchor(anchor);
      if (!candidate) {
        continue;
      }

      if (!bestCandidate || candidate.score > bestCandidate.score) {
        bestCandidate = candidate;
      }
    }

    return bestCandidate;
  }

  function findIframeCandidate() {
    const frames = Array.from(document.querySelectorAll("iframe[src], frame[src]"));

    for (const frame of frames) {
      const rawUrl = frame.getAttribute("src");
      const launchUrl = toAbsoluteUrl(rawUrl);
      const directPiazzaUrl = extractDirectPiazzaUrl(launchUrl);
      if (!directPiazzaUrl) {
        continue;
      }

      return {
        found: true,
        launchUrl,
        directPiazzaUrl,
        resolutionSource: "canvas-iframe",
        score: 500,
        label: frame.getAttribute("title") || frame.getAttribute("name") || "Piazza frame",
      };
    }

    return null;
  }

  function findFormCandidate() {
    const forms = Array.from(document.querySelectorAll("form"));

    for (const form of forms) {
      const candidateValues = [
        ...collectCandidateAttributeValues(form),
        ...Array.from(form.querySelectorAll("input, button"))
          .flatMap((element) => collectCandidateAttributeValues(element)),
      ];

      for (const candidateValue of candidateValues) {
        const directPiazzaUrl = extractPiazzaUrlFromValue(candidateValue);
        if (!directPiazzaUrl) {
          continue;
        }

        return {
          found: true,
          launchUrl: toAbsoluteUrl(candidateValue) || window.location.href,
          directPiazzaUrl,
          resolutionSource: "canvas-form",
          score: 460,
          label: describeElement(form),
        };
      }
    }

    return null;
  }

  function findLaunchForm() {
    const forms = Array.from(document.querySelectorAll("form"));

    for (const form of forms) {
      const action = form.getAttribute("action");
      const actionUrl = toAbsoluteUrl(action);
      if (!actionUrl) {
        continue;
      }

      try {
        const parsedActionUrl = new URL(actionUrl);
        if (!isPiazzaHostname(parsedActionUrl.hostname)) {
          continue;
        }
      } catch (error) {
        continue;
      }

      const hiddenInputs = Array.from(
        form.querySelectorAll("input[type='hidden'][name], input[type='hidden'][value]")
      );
      if (hiddenInputs.length === 0) {
        continue;
      }

      return {
        form,
        actionUrl,
        hiddenFieldCount: hiddenInputs.length,
        method: (form.getAttribute("method") || "get").toLowerCase(),
      };
    }

    return null;
  }

  function submitLaunchForm(launchForm) {
    if (!launchForm?.form) {
      return false;
    }

    const submitKey = `${FORWARDED_FLAG_PREFIX}form:${launchForm.actionUrl}`;
    if (window.sessionStorage.getItem(submitKey)) {
      return false;
    }

    window.sessionStorage.setItem(submitKey, "1");
    logDebug("Submitting Canvas LTI launch form to Piazza.", {
      actionUrl: launchForm.actionUrl,
      method: launchForm.method,
      hiddenFieldCount: launchForm.hiddenFieldCount,
    });

    try {
      if (typeof launchForm.form.requestSubmit === "function") {
        launchForm.form.requestSubmit();
      } else {
        launchForm.form.submit();
      }
      return true;
    } catch (error) {
      logDebug("Failed to submit Canvas LTI launch form.", String(error));
      return false;
    }
  }

  function findEmbeddedDocumentCandidate() {
    const candidates = [];

    Array.from(document.querySelectorAll("*")).forEach((element) => {
      candidates.push(...collectCandidateAttributeValues(element));
    });

    Array.from(document.querySelectorAll("script"))
      .map((script) => script.textContent || "")
      .forEach((scriptContent) => candidates.push(scriptContent));

    const htmlSnippet = document.documentElement?.outerHTML || "";
    if (htmlSnippet) {
      candidates.push(htmlSnippet);
    }

    for (const candidateValue of candidates) {
      const directPiazzaUrl = extractPiazzaUrlFromValue(candidateValue);
      if (!directPiazzaUrl) {
        continue;
      }

      return {
        found: true,
        launchUrl: window.location.href,
        directPiazzaUrl,
        resolutionSource: "canvas-embedded",
        score: 420,
        label: "embedded-document-match",
      };
    }

    return null;
  }

  function findPiazzaLaunchTarget() {
    const iframeCandidate = findIframeCandidate();
    if (iframeCandidate) {
      return iframeCandidate;
    }

    const formCandidate = findFormCandidate();
    if (formCandidate) {
      return formCandidate;
    }

    const anchorCandidate = findBestAnchorCandidate();
    if (anchorCandidate) {
      return anchorCandidate;
    }

    const embeddedCandidate = findEmbeddedDocumentCandidate();
    if (embeddedCandidate) {
      return embeddedCandidate;
    }

    return {
      found: false,
      error: "Could not find a Piazza link on this Canvas page.",
    };
  }

  function isLikelyPiazzaWrapperPage() {
    if (document.querySelector('iframe[src*="piazza"], frame[src*="piazza"]')) {
      return true;
    }

    const path = window.location.pathname.toLowerCase();
    if (path.includes("/external_tools/") || path.includes("/tool_redirect")) {
      return true;
    }

    const title = normalizeText(document.title);
    return title.includes("piazza");
  }

  function getPendingDraft(callback) {
    chrome.storage.local.get([PENDING_PIAZZA_DRAFT_KEY], (result) => {
      callback(result[PENDING_PIAZZA_DRAFT_KEY] || null);
    });
  }

  function maybeForwardPendingPiazzaDraft() {
    if (!isLikelyPiazzaWrapperPage()) {
      return;
    }

    getPendingDraft((draft) => {
      if (!draft) {
        logDebug("Wrapper page loaded but no pending Piazza draft was found.");
        return;
      }

      const launchForm = findLaunchForm();
      if (launchForm) {
        submitLaunchForm(launchForm);
        return;
      }

      const resolvedTarget = findPiazzaLaunchTarget();
      logDebug("Scanned Canvas wrapper for Piazza launch target.", {
        pageUrl: window.location.href,
        title: document.title,
        resolvedTarget,
      });
      if (!resolvedTarget.found || !resolvedTarget.directPiazzaUrl) {
        return;
      }

      const forwardedFlag = `${FORWARDED_FLAG_PREFIX}${resolvedTarget.directPiazzaUrl}`;
      if (window.sessionStorage.getItem(forwardedFlag)) {
        return;
      }

      window.sessionStorage.setItem(forwardedFlag, "1");
      logDebug("Forwarding Canvas wrapper to Piazza.", resolvedTarget);
      chrome.runtime.sendMessage({
        type: "piazzaCanvasResolved",
        directPiazzaUrl: resolvedTarget.directPiazzaUrl,
        resolutionSource: resolvedTarget.resolutionSource,
      });
    });
  }

  function maybeReportUnavailablePiazzaCourse() {
    if (isLikelyPiazzaWrapperPage()) {
      return;
    }

    getPendingDraft((draft) => {
      if (!draft?.canvasCourseId) {
        return;
      }

      const currentCourseId = parseCurrentCanvasCourseId();
      if (currentCourseId !== draft.canvasCourseId) {
        return;
      }

      const resolvedTarget = findPiazzaLaunchTarget();
      logDebug("Scanned Canvas course page for Piazza availability.", {
        pageUrl: window.location.href,
        title: document.title,
        resolvedTarget,
      });
      if (resolvedTarget.found) {
        return;
      }

      const unavailableFlag = `${UNAVAILABLE_FLAG_PREFIX}${draft.id || draft.canvasCourseId}`;
      if (window.sessionStorage.getItem(unavailableFlag)) {
        return;
      }

      window.sessionStorage.setItem(unavailableFlag, "1");
      chrome.runtime.sendMessage({
        type: "piazzaCanvasUnavailable",
        canvasCourseId: draft.canvasCourseId,
        error: resolvedTarget.error || "Could not find a Piazza link on this Canvas course page.",
      });
    });
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "findPiazzaLaunchTarget") {
      logDebug("Received explicit findPiazzaLaunchTarget request.");
      sendResponse(findPiazzaLaunchTarget());
    }
  });

  SCAN_ATTEMPTS_MS.forEach((delayMs) => {
    window.setTimeout(maybeForwardPendingPiazzaDraft, delayMs);
  });
  window.setTimeout(
    maybeReportUnavailablePiazzaCourse,
    SCAN_ATTEMPTS_MS[SCAN_ATTEMPTS_MS.length - 1] + 2500
  );
})();
