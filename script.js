/* ==========================================================================
   SYNTH-LAB // Interactive Workbench, Pipeline Inspector & Quick-Jump
   Progressive-enhancement vanilla JS with zero external dependencies.
   ========================================================================== */

(function () {
  "use strict";

  document.documentElement.classList.add("js-enabled");

  const EMAIL_ADDRESS = "arunkrishnan453@gmail.com";
  const THEME_STORAGE_KEY = "synth_lab_theme";

  const state = {
    theme: "light",
    activeFilter: "all",
    activeModuleId: "veas",
    activeStageIndex: 0,
    isQuickJumpOpen: false,
    copyStatus: "idle"
  };

  const announcer = document.getElementById("live-announcer");
  const themeToggle = document.getElementById("theme-toggle");
  const themeLabel = document.getElementById("theme-label");
  const navToggle = document.getElementById("nav-toggle");
  const primaryNav = document.getElementById("primary-nav");

  const filterButtons = Array.from(document.querySelectorAll(".filter-btn"));
  const railItems = Array.from(document.querySelectorAll(".rail-item"));
  const specSheets = Array.from(document.querySelectorAll(".spec-sheet"));
  const copyButtons = Array.from(document.querySelectorAll("[data-copy-email]"));

  const quickJumpTrigger = document.getElementById("quick-jump-trigger");
  const quickJumpDialog = document.getElementById("quick-jump-dialog");
  const quickJumpInput = document.getElementById("quick-jump-input");
  const quickJumpList = document.getElementById("quick-jump-list");
  const quickJumpEmpty = document.getElementById("quick-jump-empty");
  const quickJumpClose = document.getElementById("quick-jump-close");

  let lastFocusedBeforeDialog = null;
  let quickJumpActiveIndex = 0;
  let filteredQuickJumpItems = [];
  let copyResetTimer = null;

  /** Force screen-reader re-announcement by clearing the live region before updating. */
  function announce(message) {
    if (!announcer) return;
    announcer.textContent = "";
    window.setTimeout(function () {
      announcer.textContent = message;
    }, 20);
  }

  /* ------------------------------------------------------------------------
     Theme Management (Daylight Lab / Darkroom)
     ------------------------------------------------------------------------ */
  function resolveInitialTheme() {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch (_err) {
      // Ignore storage errors in restricted contexts
    }
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
    return "light";
  }

  function applyTheme(theme, shouldPersist) {
    state.theme = theme;
    const isDark = theme === "dark";
    document.documentElement.setAttribute("data-theme", theme);

    if (themeToggle) {
      themeToggle.setAttribute("aria-pressed", String(isDark));
      themeToggle.setAttribute(
        "aria-label",
        isDark ? "Switch to Daylight Lab theme" : "Switch to Darkroom theme"
      );
    }
    if (themeLabel) {
      themeLabel.textContent = isDark ? "Darkroom" : "Daylight";
    }

    if (shouldPersist) {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      } catch (_err) {
        // Ignore storage errors
      }
    }
  }

  function handleThemeToggle() {
    const nextTheme = state.theme === "dark" ? "light" : "dark";
    applyTheme(nextTheme, true);
    announce("Theme switched to " + (nextTheme === "dark" ? "Darkroom" : "Daylight Lab"));
  }

  /* ------------------------------------------------------------------------
     Mobile Navigation
     ------------------------------------------------------------------------ */
  function setNavOpen(isOpen) {
    if (!navToggle || !primaryNav) return;
    navToggle.setAttribute("aria-expanded", String(isOpen));
    primaryNav.classList.toggle("is-open", isOpen);
  }

  if (navToggle && primaryNav) {
    navToggle.addEventListener("click", function () {
      const isExpanded = navToggle.getAttribute("aria-expanded") === "true";
      setNavOpen(!isExpanded);
    });

    primaryNav.addEventListener("click", function (event) {
      if (event.target.closest("a")) {
        setNavOpen(false);
      }
    });

    document.addEventListener("click", function (event) {
      if (navToggle.getAttribute("aria-expanded") !== "true") return;
      if (!primaryNav.contains(event.target) && !navToggle.contains(event.target)) {
        setNavOpen(false);
      }
    });
  }

  /* ------------------------------------------------------------------------
     Systems Workbench: Domain Filter, Module Selection & Stage Inspector
     ------------------------------------------------------------------------ */
  function setActiveStage(sheet, stageIndex, shouldAnnounce) {
    if (!sheet) return;
    const nodes = Array.from(sheet.querySelectorAll(".stage-node"));
    const readout = sheet.querySelector("[data-stage-readout]");
    if (!nodes.length || !readout) return;

    const boundedIndex = Math.max(0, Math.min(stageIndex, nodes.length - 1));
    state.activeStageIndex = boundedIndex;

    nodes.forEach(function (node, idx) {
      node.setAttribute("aria-pressed", String(idx === boundedIndex));
    });

    const activeNode = nodes[boundedIndex];
    const detail = activeNode.getAttribute("data-stage-detail") || "";
    const prefixEl = readout.querySelector(".readout-prefix");
    const textEl = readout.querySelector(".readout-text");
    const stepNumber = String(boundedIndex + 1).padStart(2, "0");

    if (prefixEl) prefixEl.textContent = "STAGE " + stepNumber + " NOTE:";
    if (textEl) textEl.textContent = detail;

    if (shouldAnnounce && detail) {
      announce("Stage " + stepNumber + ": " + detail);
    }
  }

  /**
   * Activate a module tab/sheet and optionally scroll, focus, or announce it.
   * @param {string} moduleId
   * @param {{scrollIntoView?: boolean, scrollSheetOnMobile?: boolean, focusSheet?: boolean, announceSelection?: boolean}} [options]
   */
  function selectModule(moduleId, options) {
    const opts = options || {};
    const isSameModule = moduleId === state.activeModuleId;
    state.activeModuleId = moduleId;

    railItems.forEach(function (item) {
      const isMatch = item.getAttribute("data-module-target") === moduleId;
      item.setAttribute("aria-selected", String(isMatch));
      item.setAttribute("tabindex", isMatch ? "0" : "-1");
    });

    let activeSheet = null;
    specSheets.forEach(function (sheet) {
      const isMatch = sheet.getAttribute("data-module-id") === moduleId;
      sheet.setAttribute("data-active", String(isMatch));
      if (isMatch) {
        activeSheet = sheet;
        const details = sheet.querySelector(".spec-details");
        if (details) details.open = true;
      }
    });

    setActiveStage(activeSheet, isSameModule ? state.activeStageIndex : 0);

    if (opts.scrollIntoView && activeSheet) {
      const systemsSection = document.getElementById("systems");
      if (systemsSection) {
        systemsSection.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    } else if (opts.scrollSheetOnMobile && activeSheet) {
      activeSheet.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    if (opts.focusSheet && activeSheet) {
      if (!activeSheet.hasAttribute("tabindex")) {
        activeSheet.setAttribute("tabindex", "-1");
      }
      activeSheet.focus({ preventScroll: true });
    }

    if (opts.announceSelection && activeSheet) {
      const titleEl = activeSheet.querySelector(".spec-title");
      if (titleEl) {
        announce("Inspecting " + titleEl.textContent);
      }
    }
  }

  function applyFilter(category) {
    state.activeFilter = category;

    filterButtons.forEach(function (btn) {
      const isMatch = btn.getAttribute("data-filter") === category;
      btn.setAttribute("aria-pressed", String(isMatch));
    });

    let visibleCount = 0;
    let firstVisibleId = null;
    let isCurrentActiveVisible = false;

    railItems.forEach(function (item) {
      const itemCategory = item.getAttribute("data-category");
      const shouldShow = category === "all" || itemCategory === category;
      item.hidden = !shouldShow;

      if (shouldShow) {
        visibleCount += 1;
        const targetId = item.getAttribute("data-module-target");
        if (!firstVisibleId) firstVisibleId = targetId;
        if (targetId === state.activeModuleId) isCurrentActiveVisible = true;
      }
    });

    if (!isCurrentActiveVisible && firstVisibleId) {
      selectModule(firstVisibleId, { announceSelection: false });
    }

    const label = category === "all" ? "all domains" : category;
    announce("Showing " + visibleCount + " modules for " + label);
  }

  filterButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      applyFilter(btn.getAttribute("data-filter") || "all");
    });
  });

  railItems.forEach(function (item) {
    item.addEventListener("click", function () {
      const targetId = item.getAttribute("data-module-target");
      if (targetId) {
        selectModule(targetId, {
          announceSelection: true,
          scrollSheetOnMobile: Boolean(window.matchMedia && window.matchMedia("(max-width: 959px)").matches)
        });
      }
    });

    item.addEventListener("keydown", function (event) {
      const visibleItems = railItems.filter(function (el) { return !el.hidden; });
      const currentIndex = visibleItems.indexOf(item);
      if (currentIndex === -1) return;

      let nextIndex = null;
      if (event.key === "ArrowDown" || event.key === "ArrowRight") {
        nextIndex = (currentIndex + 1) % visibleItems.length;
      } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
        nextIndex = (currentIndex - 1 + visibleItems.length) % visibleItems.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = visibleItems.length - 1;
      }

      if (nextIndex !== null) {
        event.preventDefault();
        const nextItem = visibleItems[nextIndex];
        nextItem.focus();
        const targetId = nextItem.getAttribute("data-module-target");
        if (targetId) selectModule(targetId, { announceSelection: true });
      }
    });
  });

  specSheets.forEach(function (sheet) {
    const moduleId = sheet.getAttribute("data-module-id");
    sheet.setAttribute("role", "tabpanel");
    if (moduleId) {
      sheet.setAttribute("aria-labelledby", "tab-" + moduleId);
    }

    const nodes = Array.from(sheet.querySelectorAll(".stage-node"));
    nodes.forEach(function (node) {
      node.addEventListener("click", function () {
        const idx = parseInt(node.getAttribute("data-stage-index") || "0", 10);
        setActiveStage(sheet, idx, true);
      });
    });
  });

  /* ------------------------------------------------------------------------
     Copy Email with Clipboard + Fallback
     ------------------------------------------------------------------------ */
  function fallbackCopyText(text) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    let succeeded = false;
    try {
      succeeded = document.execCommand("copy");
    } catch (_err) {
      succeeded = false;
    }
    document.body.removeChild(textarea);
    return succeeded;
  }

  function updateCopyButtons(statusText) {
    copyButtons.forEach(function (btn) {
      const label = btn.querySelector(".copy-label");
      if (label) label.textContent = statusText;
    });
  }

  function handleCopyEmail() {
    const resetDelay = 2500;
    const onSuccess = function () {
      state.copyStatus = "copied";
      updateCopyButtons("Copied!");
      announce("Copied " + EMAIL_ADDRESS + " to clipboard");
      window.clearTimeout(copyResetTimer);
      copyResetTimer = window.setTimeout(function () {
        state.copyStatus = "idle";
        updateCopyButtons("Copy Email");
      }, resetDelay);
    };

    const onFallback = function () {
      const copied = fallbackCopyText(EMAIL_ADDRESS);
      if (copied) {
        onSuccess();
        return;
      }
      state.copyStatus = "fallback";
      updateCopyButtons(EMAIL_ADDRESS);
      announce("Email address: " + EMAIL_ADDRESS);
      window.clearTimeout(copyResetTimer);
      copyResetTimer = window.setTimeout(function () {
        state.copyStatus = "idle";
        updateCopyButtons("Copy Email");
      }, 4000);
    };

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(EMAIL_ADDRESS).then(onSuccess, onFallback);
    } else {
      onFallback();
    }
  }

  copyButtons.forEach(function (btn) {
    btn.addEventListener("click", handleCopyEmail);
  });

  /* ------------------------------------------------------------------------
     Quick Jump Palette (Ctrl+K or /)
     ------------------------------------------------------------------------ */
  function focusSectionTarget(sectionId) {
    const section = document.getElementById(sectionId);
    if (!section) return;
    section.scrollIntoView({ behavior: "smooth" });
    const heading = section.querySelector("h1, h2");
    if (heading) {
      if (!heading.hasAttribute("tabindex")) {
        heading.setAttribute("tabindex", "-1");
      }
      // preventScroll avoids interrupting the smooth scroll started above.
      heading.focus({ preventScroll: true });
    }
  }

  const quickJumpCatalog = [
    { label: "MOD-01: Video Editor Agent System (VEAS)", kind: "OSS MODULE", keywords: "veas ffmpeg whisper pyscenedetect ai video", restoreFocus: false, action: function () { applyFilter("all"); selectModule("veas", { scrollIntoView: true, announceSelection: true, focusSheet: true }); } },
    { label: "MOD-02: MAS Cursor Framework", kind: "OSS MODULE", keywords: "mas cursor multi-agent sdlc handoffs lite", restoreFocus: false, action: function () { applyFilter("all"); selectModule("mas", { scrollIntoView: true, announceSelection: true, focusSheet: true }); } },
    { label: "MOD-03: Modular Mobile Video Editor SDK", kind: "MEDIA MODULE", keywords: "sdk api design java kotlin opengl lut mediacodec multi-lens trim consulting", restoreFocus: false, action: function () { applyFilter("all"); selectModule("video-sdk", { scrollIntoView: true, announceSelection: true, focusSheet: true }); } },
    { label: "MOD-04: High-Scale Consumer Video & Streaming Platform", kind: "MEDIA MODULE", keywords: "streaming cold start oauth oidc ccavenue billing gitlab jenkins copilot cursor", restoreFocus: false, action: function () { applyFilter("all"); selectModule("streaming", { scrollIntoView: true, announceSelection: true, focusSheet: true }); } },
    { label: "MOD-05: Enterprise Mobility & Device Security", kind: "SECURITY MODULE", keywords: "mdm dpm java kotlin kiosk wifi samsung zebra kyocera mvvm", restoreFocus: false, action: function () { applyFilter("all"); selectModule("enterprise-mdm", { scrollIntoView: true, announceSelection: true, focusSheet: true }); } },
    { label: "MOD-06: Role-Based Parental & Device Control", kind: "SECURITY MODULE", keywords: "parental child core kotlin clean modular architecture rest apis", restoreFocus: false, action: function () { applyFilter("all"); selectModule("parental-ctrl", { scrollIntoView: true, announceSelection: true, focusSheet: true }); } },
    { label: "Section 00: Spec Masthead & Summary", kind: "SECTION", keywords: "about hero summary bca education", restoreFocus: false, action: function () { focusSectionTarget("about"); } },
    { label: "Section 02: Experience & Leadership Timeline", kind: "SECTION", keywords: "experience timeline 50+ interview intern mentorship consulting firebase rest bca education copilot cursor ccavenue", restoreFocus: false, action: function () { focusSectionTarget("experience"); } },
    { label: "Section 03: Capabilities Pinout Matrix", kind: "SECTION", keywords: "skills stack matrix pinout dsa rxjava espresso gradle git copilot cursor clean modular", restoreFocus: false, action: function () { focusSectionTarget("capabilities"); } },
    { label: "Section 04: Contact & Direct I/O", kind: "SECTION", keywords: "contact email phone 8086204028 9074042046 github linkedin", restoreFocus: false, action: function () { focusSectionTarget("contact"); } },
    { label: "Action: Toggle Daylight Lab / Darkroom Theme", kind: "ACTION", keywords: "theme dark light mode", restoreFocus: true, action: function () { handleThemeToggle(); } },
    { label: "Action: Copy Email (arunkrishnan453@gmail.com)", kind: "ACTION", keywords: "copy email mailto", restoreFocus: true, action: function () { handleCopyEmail(); } }
  ];

  function renderQuickJumpList(query) {
    if (!quickJumpList) return;
    const normalized = (query || "").trim().toLowerCase();
    filteredQuickJumpItems = quickJumpCatalog.filter(function (entry) {
      if (!normalized) return true;
      return entry.label.toLowerCase().includes(normalized) ||
        entry.kind.toLowerCase().includes(normalized) ||
        entry.keywords.toLowerCase().includes(normalized);
    });

    quickJumpActiveIndex = 0;
    quickJumpList.textContent = "";

    if (!filteredQuickJumpItems.length) {
      quickJumpList.hidden = true;
      if (quickJumpEmpty) quickJumpEmpty.hidden = false;
      if (quickJumpInput) quickJumpInput.removeAttribute("aria-activedescendant");
      return;
    }

    quickJumpList.hidden = false;
    if (quickJumpEmpty) quickJumpEmpty.hidden = true;

    filteredQuickJumpItems.forEach(function (entry, index) {
      const li = document.createElement("li");
      li.setAttribute("role", "presentation");

      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = "qj-option-" + index;
      btn.className = "qj-item";
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", String(index === 0));

      const labelSpan = document.createElement("span");
      labelSpan.textContent = entry.label;

      const kindSpan = document.createElement("span");
      kindSpan.className = "qj-item-kind";
      kindSpan.textContent = entry.kind;

      btn.appendChild(labelSpan);
      btn.appendChild(kindSpan);

      btn.addEventListener("click", function () {
        closeQuickJump(entry.restoreFocus !== false);
        entry.action();
      });

      li.appendChild(btn);
      quickJumpList.appendChild(li);
    });

    if (quickJumpInput) {
      quickJumpInput.setAttribute("aria-activedescendant", "qj-option-0");
    }
  }

  function updateQuickJumpSelection() {
    if (!quickJumpList) return;
    const options = Array.from(quickJumpList.querySelectorAll('[role="option"]'));
    let activeId = "";
    options.forEach(function (opt, idx) {
      const isSelected = idx === quickJumpActiveIndex;
      opt.setAttribute("aria-selected", String(isSelected));
      if (isSelected) {
        activeId = opt.id;
        opt.scrollIntoView({ block: "nearest" });
      }
    });
    if (quickJumpInput) {
      if (activeId) {
        quickJumpInput.setAttribute("aria-activedescendant", activeId);
      } else {
        quickJumpInput.removeAttribute("aria-activedescendant");
      }
    }
  }

  function openQuickJump() {
    if (!quickJumpDialog || typeof quickJumpDialog.showModal !== "function") return;
    if (quickJumpDialog.open) return;

    setNavOpen(false);
    lastFocusedBeforeDialog = document.activeElement;
    state.isQuickJumpOpen = true;
    renderQuickJumpList("");
    quickJumpDialog.showModal();
    if (quickJumpInput) {
      quickJumpInput.setAttribute("aria-expanded", "true");
      quickJumpInput.value = "";
      quickJumpInput.focus();
    }
  }

  /** Close the Quick Jump dialog; pass restoreFocus=false when navigating away. */
  function closeQuickJump(restoreFocus) {
    if (!quickJumpDialog || !quickJumpDialog.open) return;
    const shouldRestoreFocus = restoreFocus !== false;
    state.isQuickJumpOpen = false;
    if (quickJumpInput) {
      quickJumpInput.setAttribute("aria-expanded", "false");
      quickJumpInput.removeAttribute("aria-activedescendant");
    }
    quickJumpDialog.close();
    if (shouldRestoreFocus && lastFocusedBeforeDialog && typeof lastFocusedBeforeDialog.focus === "function") {
      lastFocusedBeforeDialog.focus();
    }
  }

  if (quickJumpTrigger) {
    quickJumpTrigger.addEventListener("click", openQuickJump);
  }

  if (quickJumpClose) {
    quickJumpClose.addEventListener("click", function () {
      closeQuickJump(true);
    });
  }

  if (quickJumpDialog) {
    quickJumpDialog.addEventListener("close", function () {
      state.isQuickJumpOpen = false;
      if (quickJumpInput) {
        quickJumpInput.setAttribute("aria-expanded", "false");
        quickJumpInput.removeAttribute("aria-activedescendant");
      }
    });

    quickJumpDialog.addEventListener("click", function (event) {
      if (event.target === quickJumpDialog) {
        closeQuickJump(true);
      }
    });
  }

  if (quickJumpInput) {
    quickJumpInput.addEventListener("input", function () {
      renderQuickJumpList(quickJumpInput.value);
    });

    quickJumpInput.addEventListener("keydown", function (event) {
      if (!filteredQuickJumpItems.length) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        quickJumpActiveIndex = (quickJumpActiveIndex + 1) % filteredQuickJumpItems.length;
        updateQuickJumpSelection();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        quickJumpActiveIndex = (quickJumpActiveIndex - 1 + filteredQuickJumpItems.length) % filteredQuickJumpItems.length;
        updateQuickJumpSelection();
      } else if (event.key === "Enter") {
        event.preventDefault();
        const chosen = filteredQuickJumpItems[quickJumpActiveIndex];
        if (chosen) {
          closeQuickJump(chosen.restoreFocus !== false);
          chosen.action();
        }
      }
    });
  }

  document.addEventListener("keydown", function (event) {
    const isCtrlK = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k";
    const isSlash = event.key === "/" &&
      !event.ctrlKey && !event.metaKey && !event.altKey &&
      document.activeElement &&
      !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);

    if (isCtrlK || isSlash) {
      event.preventDefault();
      if (state.isQuickJumpOpen) {
        closeQuickJump();
      } else {
        openQuickJump();
      }
    } else if (event.key === "Escape") {
      if (navToggle && navToggle.getAttribute("aria-expanded") === "true") {
        setNavOpen(false);
        navToggle.focus();
      }
    }
  });

  if (themeToggle) {
    themeToggle.addEventListener("click", handleThemeToggle);
  }

  /* ------------------------------------------------------------------------
     Aurx.ai Static Vector RAG Client & Floating Chat Widget
     Clean-room implementation of AurxApiClient.streamChat() SSE contract
     over public-only github-page/aurx-kb.json (zero external API keys).
     ------------------------------------------------------------------------ */
  const AURX_KB_URL = "aurx-kb.json";
  const AURX_EMBED_DIM = 256;
  const AURX_FNV_OFFSET = 2166136261;
  const AURX_FNV_PRIME = 16777619;
  const AURX_MIN_SCORE = 0.25;
  const AURX_RRF_K = 60;
  const AURX_MAX_QUERY_LEN = 500;

  const AURX_STOPWORDS = new Set([
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "do", "does",
    "for", "from", "has", "have", "he", "her", "him", "his", "how", "i",
    "in", "is", "it", "me", "my", "of", "on", "or", "our", "she", "tell",
    "that", "the", "their", "them", "they", "this", "to", "us", "was",
    "we", "what", "when", "where", "which", "who", "why", "with", "you", "your"
  ]);

  const AURX_DOMAIN_IDS = [
    "log-01", "log-02", "log-03", "pin-01", "pin-02", "pin-03", "pin-04",
    "pin-05", "pin-06", "edu-01", "ak-08", "veas", "mas", "dpm", "mediacodec",
    "glsl", "opengl", "lut", "ffmpeg", "bca", "oauth", "oidc", "mvvm",
    "kotlin", "java", "python", "samsung", "zebra", "kyocera", "ccavenue",
    "firebase", "cursor", "copilot", "rxjava", "espresso", "junit", "mockito"
  ];

  function aurxSanitizeQuery(raw) {
    if (typeof raw !== "string") return "";
    return raw
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, AURX_MAX_QUERY_LEN);
  }

  function aurxTokenize(text) {
    return (text || "").toLowerCase().match(/[a-z0-9]+/g) || [];
  }

  function aurxMeaningfulTokens(tokens) {
    const filtered = tokens.filter(function (t) { return !AURX_STOPWORDS.has(t); });
    return filtered.length ? filtered : tokens;
  }

  function aurxFnv1a32(str) {
    let h = AURX_FNV_OFFSET;
    for (let i = 0; i < str.length; i += 1) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, AURX_FNV_PRIME) >>> 0;
    }
    return h >>> 0;
  }

  function aurxEmbedText(text) {
    const vec = new Float32Array(AURX_EMBED_DIM);
    const tokens = aurxTokenize(text);

    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      const hTok = aurxFnv1a32(tok);
      const idx = hTok % AURX_EMBED_DIM;
      const sign = (hTok & 0x80000000) ? -1.0 : 1.0;
      vec[idx] += 1.0 * sign;

      const padded = "^" + tok + "$";
      for (let j = 0; j <= padded.length - 3; j += 1) {
        const gram = padded.slice(j, j + 3);
        const hGram = aurxFnv1a32(gram);
        const gIdx = hGram % AURX_EMBED_DIM;
        const gSign = (hGram & 0x80000000) ? -1.0 : 1.0;
        vec[gIdx] += 0.5 * gSign;
      }
    }

    let sumSq = 0;
    for (let i = 0; i < AURX_EMBED_DIM; i += 1) {
      sumSq += vec[i] * vec[i];
    }
    const norm = Math.sqrt(sumSq);
    if (norm > 0) {
      for (let i = 0; i < AURX_EMBED_DIM; i += 1) {
        vec[i] /= norm;
      }
    }
    return vec;
  }

  function aurxDot(a, b) {
    let sum = 0;
    const len = Math.min(a.length, b.length);
    for (let i = 0; i < len; i += 1) {
      sum += a[i] * b[i];
    }
    return sum;
  }

  function StaticAurxClient(options) {
    const opts = options || {};
    this.kbUrl = opts.kbUrl || AURX_KB_URL;
    this.endpoint = opts.endpoint || "";
    this.kb = null;
    this.index = null;
    this.loadPromise = null;
  }

  StaticAurxClient.prototype.ensureLoaded = function () {
    const self = this;
    if (self.kb && self.index) {
      return Promise.resolve(self.kb);
    }
    if (self.loadPromise) {
      return self.loadPromise;
    }
    self.loadPromise = fetch(self.kbUrl, { credentials: "same-origin" })
      .then(function (res) {
        if (!res.ok) {
          throw new Error("Failed to load " + self.kbUrl + " (" + res.status + ")");
        }
        return res.json();
      })
      .then(function (payload) {
        self.kb = payload;
        self.index = self._buildBm25Index(payload);
        return payload;
      })
      .catch(function (err) {
        self.loadPromise = null;
        throw err;
      });
    return self.loadPromise;
  };

  StaticAurxClient.prototype._buildBm25Index = function (payload) {
    const rawChunks = Array.isArray(payload && payload.chunks) ? payload.chunks : [];
    const publicChunks = rawChunks.filter(function (c) {
      return c && c.visibility === "public" &&
        Array.isArray(c.allowedRoles) &&
        c.allowedRoles.indexOf("public") !== -1;
    });

    const docFreq = Object.create(null);
    const docs = publicChunks.map(function (chunk) {
      const fullText = (chunk.title || "") + " " + (chunk.location || "") + " " + (chunk.content || "");
      const tokens = aurxTokenize(fullText);
      const tf = Object.create(null);
      const seen = Object.create(null);
      for (let i = 0; i < tokens.length; i += 1) {
        const t = tokens[i];
        tf[t] = (tf[t] || 0) + 1;
        if (!seen[t]) {
          seen[t] = true;
          docFreq[t] = (docFreq[t] || 0) + 1;
        }
      }
      return {
        chunk: chunk,
        lowerText: fullText.toLowerCase(),
        tokens: tokens,
        tf: tf,
        len: tokens.length
      };
    });

    const totalLen = docs.reduce(function (acc, d) { return acc + d.len; }, 0);
    const avgLen = docs.length ? totalLen / docs.length : 1;
    const idf = Object.create(null);
    const N = docs.length;
    Object.keys(docFreq).forEach(function (term) {
      const df = docFreq[term];
      idf[term] = Math.log(1 + (N - df + 0.5) / (df + 0.5));
    });

    return { docs: docs, avgLen: avgLen, idf: idf };
  };

  StaticAurxClient.prototype.hybridRetrieve = function (query) {
    const idx = this.index;
    if (!idx || !idx.docs.length) return [];

    const queryVec = aurxEmbedText(query);
    const qTokensAll = aurxTokenize(query);
    const qTokens = aurxMeaningfulTokens(qTokensAll);
    const queryLower = query.toLowerCase();

    const matchedDomainIds = AURX_DOMAIN_IDS.filter(function (id) {
      return queryLower.indexOf(id) !== -1;
    });

    const k1 = 1.2;
    const b = 0.75;

    const scored = idx.docs.map(function (doc) {
      const cosine = Array.isArray(doc.chunk.embedding)
        ? aurxDot(queryVec, doc.chunk.embedding)
        : 0;

      let bm25 = 0;
      for (let i = 0; i < qTokens.length; i += 1) {
        const term = qTokens[i];
        const freq = doc.tf[term] || 0;
        if (freq > 0) {
          const termIdf = idx.idf[term] || 0;
          const denom = freq + k1 * (1 - b + b * (doc.len / idx.avgLen));
          bm25 += termIdf * ((freq * (k1 + 1)) / denom);
        }
      }

      let idMatches = 0;
      for (let i = 0; i < matchedDomainIds.length; i += 1) {
        if (doc.lowerText.indexOf(matchedDomainIds[i]) !== -1) {
          idMatches += 1;
        }
      }

      let overlapCount = 0;
      for (let i = 0; i < qTokens.length; i += 1) {
        const qt = qTokens[i];
        if (doc.tf[qt]) {
          overlapCount += 1;
        } else if (qt.length >= 4 && doc.lowerText.indexOf(qt) !== -1) {
          overlapCount += 0.7;
        }
      }
      const tokenOverlap = qTokens.length ? Math.min(1, overlapCount / qTokens.length) : 0;
      const bm25Norm = bm25 > 0 ? bm25 / (bm25 + 2.5) : 0;

      let relevance = Math.min(
        1,
        0.45 * Math.max(0, cosine) +
        0.45 * bm25Norm +
        0.25 * Math.min(1, idMatches) +
        0.15 * tokenOverlap
      );
      if (overlapCount === 0 && idMatches === 0) {
        relevance = Math.min(relevance, 0.20);
      }

      return {
        chunk: doc.chunk,
        cosine: cosine,
        bm25: bm25,
        idMatches: idMatches,
        relevance: relevance,
        rrf: 0
      };
    });

    const byCos = scored.slice().sort(function (a, bItem) { return bItem.cosine - a.cosine; });
    const byBm25 = scored.slice().sort(function (a, bItem) { return bItem.bm25 - a.bm25; });
    const byId = scored.slice().sort(function (a, bItem) { return bItem.idMatches - a.idMatches; });

    byCos.forEach(function (item, r) { item.rrf += 1 / (AURX_RRF_K + r + 1); });
    byBm25.forEach(function (item, r) {
      if (item.bm25 > 0) item.rrf += 1 / (AURX_RRF_K + r + 1);
    });
    byId.forEach(function (item, r) {
      if (item.idMatches > 0) item.rrf += 1 / (AURX_RRF_K + r + 1);
    });

    scored.sort(function (a, bItem) {
      if (Math.abs(bItem.rrf - a.rrf) > 1e-6) return bItem.rrf - a.rrf;
      return bItem.relevance - a.relevance;
    });

    return scored;
  };

  StaticAurxClient.prototype.synthesizeGrounded = function (query, ranked) {
    const topScore = ranked.length ? ranked[0].relevance : 0;
    if (!ranked.length || topScore < AURX_MIN_SCORE) {
      return null;
    }

    const threshold = Math.max(AURX_MIN_SCORE, topScore * 0.55);
    const selected = ranked.filter(function (r) {
      return r.relevance >= threshold;
    }).slice(0, 3);

    const qTokens = aurxMeaningfulTokens(aurxTokenize(query));
    const segments = [];
    const citations = [];

    selected.forEach(function (item, idx) {
      const citeIndex = idx + 1;
      const content = item.chunk.content || "";
      const sentences = content.split(/(?<=[.!?])\s+/).filter(Boolean);

      const rankedSentences = sentences.map(function (sent, sIdx) {
        const sLower = sent.toLowerCase();
        let hits = 0;
        for (let i = 0; i < qTokens.length; i += 1) {
          if (sLower.indexOf(qTokens[i]) !== -1) hits += 1;
        }
        return {
          text: sent,
          score: hits + (sIdx === 0 ? 0.4 : 0),
          order: sIdx
        };
      });

      rankedSentences.sort(function (a, bItem) {
        if (bItem.score !== a.score) return bItem.score - a.score;
        return a.order - bItem.order;
      });

      const chosen = rankedSentences.slice(0, selected.length === 1 ? 3 : 2)
        .sort(function (a, bItem) { return a.order - bItem.order; })
        .map(function (s) { return s.text; });

      const excerpt = chosen.join(" ");
      segments.push(excerpt + " [" + citeIndex + "]");

      citations.push({
        index: citeIndex,
        chunkId: item.chunk.id,
        title: item.chunk.title,
        location: item.chunk.location,
        excerpt: excerpt.slice(0, 180),
        score: Number(item.relevance.toFixed(3))
      });
    });

    return {
      text: segments.join("\n\n"),
      citations: citations
    };
  };

  StaticAurxClient.prototype.streamChat = function (rawQuery, onEvent) {
    const self = this;
    const startedAt = performance.now();
    const query = aurxSanitizeQuery(rawQuery);

    if (!query) {
      onEvent({ type: "retrieval_empty", data: { reason: "empty_query" } });
      onEvent({ type: "done", data: { latencyMs: 0, chunkCount: 0 } });
      return Promise.resolve();
    }

    onEvent({
      type: "step",
      data: { stage: "retrieving", label: "Searching public portfolio..." }
    });

    return self.ensureLoaded().then(function () {
      const ranked = self.hybridRetrieve(query);
      const result = self.synthesizeGrounded(query, ranked);

      if (!result) {
        const emptyLatency = Math.round(performance.now() - startedAt);
        onEvent({ type: "retrieval_empty", data: { reason: "below_min_score" } });
        onEvent({ type: "done", data: { latencyMs: emptyLatency, chunkCount: 0 } });
        return;
      }

      onEvent({
        type: "step",
        data: { stage: "synthesizing", label: "Synthesizing grounded answer..." }
      });

      const tokens = result.text.split(/(\s+)/);
      return new Promise(function (resolve) {
        let cursor = 0;
        const stepSize = 6;

        function pump() {
          if (cursor >= tokens.length) {
            const latencyMs = Math.round(performance.now() - startedAt);
            onEvent({ type: "citations", data: { citations: result.citations } });
            onEvent({ type: "done", data: { latencyMs: latencyMs, chunkCount: result.citations.length } });
            resolve();
            return;
          }
          const slice = tokens.slice(cursor, cursor + stepSize).join("");
          cursor += stepSize;
          onEvent({ type: "token", data: { text: slice } });
          window.setTimeout(pump, 14);
        }

        pump();
      });
    });
  };

  /* ------------------------------------------------------------------------
     FloatingChatWidget UI Controller (WCAG 2.2 AA & XSS-Safe DOM)
     ------------------------------------------------------------------------ */
  const aurxWidget = document.getElementById("aurx-widget");
  const aurxFab = document.getElementById("aurx-fab");
  const aurxPanel = document.getElementById("aurx-panel");
  const aurxClose = document.getElementById("aurx-close");
  const aurxMessages = document.getElementById("aurx-messages");
  const aurxStatus = document.getElementById("aurx-status");
  const aurxForm = document.getElementById("aurx-form");
  const aurxInput = document.getElementById("aurx-input");
  const aurxSend = document.getElementById("aurx-send");
  const aurxChips = Array.from(document.querySelectorAll("[data-aurx-prompt]"));

  if (aurxWidget && aurxFab && aurxPanel && aurxMessages && aurxForm && aurxInput) {
    const aurxClient = new StaticAurxClient({
      kbUrl: AURX_KB_URL,
      endpoint: aurxWidget.getAttribute("data-endpoint") || ""
    });

    let lastFocusedBeforeAurx = null;
    let aurxBusy = false;
    let aurxInitialized = false;

    function navigateToCitation(location) {
      if (!location || location.charAt(0) !== "#") return;
      if (location.indexOf("#mod-") === 0) {
        const modId = location.slice(5);
        applyFilter("all");
        selectModule(modId, {
          scrollIntoView: true,
          announceSelection: true,
          focusSheet: true
        });
      } else {
        focusSectionTarget(location.slice(1));
      }
      if (window.matchMedia && window.matchMedia("(max-width: 767px)").matches) {
        closeAurxPanel(false);
      }
    }

    function renderTextWithCitations(container, text, citations) {
      container.textContent = "";
      const citationMap = Object.create(null);
      (citations || []).forEach(function (c) {
        citationMap[String(c.index)] = c;
      });

      const parts = text.split(/(\[\d+\])/g);
      parts.forEach(function (part) {
        const match = part.match(/^\[(\d+)\]$/);
        if (match && citationMap[match[1]]) {
          const cite = citationMap[match[1]];
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "aurx-inline-cite";
          btn.textContent = part;
          btn.setAttribute("aria-label", "Jump to source " + part + ": " + cite.title);
          btn.addEventListener("click", function () {
            navigateToCitation(cite.location);
          });
          container.appendChild(btn);
        } else {
          container.appendChild(document.createTextNode(part));
        }
      });
    }

    function appendMessage(role, initialText) {
      const bubble = document.createElement("div");
      bubble.className = "aurx-msg " + (role === "user" ? "aurx-msg-user" : "aurx-msg-assistant");

      const p = document.createElement("p");
      p.className = "aurx-msg-text";
      p.textContent = initialText || "";
      bubble.appendChild(p);

      aurxMessages.appendChild(bubble);
      aurxMessages.scrollTop = aurxMessages.scrollHeight;
      return { bubble: bubble, textEl: p };
    }

    function appendCitationPills(bubble, citations) {
      if (!citations || !citations.length) return;
      const row = document.createElement("div");
      row.className = "aurx-citations";

      citations.forEach(function (cite) {
        const pill = document.createElement("button");
        pill.type = "button";
        pill.className = "aurx-cite-pill";
        pill.textContent = "[" + cite.index + "] " + cite.title + " (" + cite.location + ")";
        pill.addEventListener("click", function () {
          navigateToCitation(cite.location);
        });
        row.appendChild(pill);
      });

      bubble.appendChild(row);
      aurxMessages.scrollTop = aurxMessages.scrollHeight;
    }

    function setAurxStatus(label) {
      if (!aurxStatus) return;
      if (!label) {
        aurxStatus.hidden = true;
        aurxStatus.textContent = "";
      } else {
        aurxStatus.hidden = false;
        aurxStatus.textContent = label;
      }
    }

    function setAurxBusy(busy) {
      aurxBusy = busy;
      if (aurxSend) aurxSend.disabled = busy;
      aurxChips.forEach(function (chip) { chip.disabled = busy; });
    }

    function submitAurxQuery(rawText) {
      if (aurxBusy) return;
      const clean = aurxSanitizeQuery(rawText);
      if (!clean) return;

      appendMessage("user", clean);
      aurxInput.value = "";
      setAurxBusy(true);

      const assistantMsg = appendMessage("assistant", "");
      let streamedText = "";

      aurxClient.streamChat(clean, function (evt) {
        if (evt.type === "step") {
          setAurxStatus(evt.data.label);
        } else if (evt.type === "token") {
          streamedText += evt.data.text;
          assistantMsg.textEl.textContent = streamedText;
          aurxMessages.scrollTop = aurxMessages.scrollHeight;
        } else if (evt.type === "citations") {
          renderTextWithCitations(assistantMsg.textEl, streamedText, evt.data.citations);
          appendCitationPills(assistantMsg.bubble, evt.data.citations);
        } else if (evt.type === "retrieval_empty") {
          assistantMsg.textEl.textContent =
            "That topic is outside Arun Krishnan's public portfolio scope. " +
            "Try asking about #systems (VEAS, MAS, Video SDK, MDM), #experience (LOG-01..03, BCA), #capabilities, or #contact.";
          appendCitationPills(assistantMsg.bubble, [
            { index: 1, title: "01.Systems Workbench", location: "#systems" },
            { index: 2, title: "02.Experience & Education", location: "#experience" },
            { index: 3, title: "04.Contact & I/O", location: "#contact" }
          ]);
        } else if (evt.type === "done") {
          setAurxStatus("");
          setAurxBusy(false);
          aurxInput.focus();
        }
      }).catch(function () {
        assistantMsg.textEl.textContent =
          "Unable to load public portfolio knowledge base (aurx-kb.json). Please browse #systems, #experience, or #contact directly.";
        setAurxStatus("");
        setAurxBusy(false);
      });
    }

    function openAurxPanel() {
      if (!aurxPanel.hidden) return;
      lastFocusedBeforeAurx = document.activeElement;
      aurxPanel.hidden = false;
      aurxFab.setAttribute("aria-expanded", "true");

      if (!aurxInitialized) {
        aurxInitialized = true;
        appendMessage(
          "assistant",
          "Ask me about Arun Krishnan's public portfolio — VEAS, MAS, MediaCodec Video SDK, Enterprise MDM/DPM, experience, BCA degree, or contact channels."
        );
      }

      aurxClient.ensureLoaded().catch(function () {
        // Handled gracefully on query submission
      });

      aurxInput.focus();
      announce("Aurx.ai portfolio assistant opened");
    }

    function closeAurxPanel(restoreFocus) {
      if (aurxPanel.hidden) return;
      aurxPanel.hidden = true;
      aurxFab.setAttribute("aria-expanded", "false");
      if (restoreFocus !== false && lastFocusedBeforeAurx && typeof lastFocusedBeforeAurx.focus === "function") {
        lastFocusedBeforeAurx.focus();
      } else if (restoreFocus !== false) {
        aurxFab.focus();
      }
      announce("Aurx.ai portfolio assistant closed");
    }

    aurxFab.addEventListener("click", function () {
      if (aurxPanel.hidden) {
        openAurxPanel();
      } else {
        closeAurxPanel(true);
      }
    });

    if (aurxClose) {
      aurxClose.addEventListener("click", function () {
        closeAurxPanel(true);
      });
    }

    aurxForm.addEventListener("submit", function (event) {
      event.preventDefault();
      submitAurxQuery(aurxInput.value);
    });

    aurxChips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        const promptText = chip.getAttribute("data-aurx-prompt") || "";
        submitAurxQuery(promptText);
      });
    });

    aurxPanel.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeAurxPanel(true);
        return;
      }

      if (event.key === "Tab") {
        const focusables = Array.from(
          aurxPanel.querySelectorAll('button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])')
        ).filter(function (el) {
          return !el.hidden && el.offsetParent !== null;
        });
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });
  }

  applyTheme(resolveInitialTheme(), false);
  selectModule("veas", { announceSelection: false });
})();
