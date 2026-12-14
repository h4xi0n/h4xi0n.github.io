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
    { label: "MOD-03: Modular Mobile Video Editor SDK", kind: "MEDIA MODULE", keywords: "sdk opengl lut mediacodec multi-lens trim", restoreFocus: false, action: function () { applyFilter("all"); selectModule("video-sdk", { scrollIntoView: true, announceSelection: true, focusSheet: true }); } },
    { label: "MOD-04: High-Scale Consumer Video & Streaming Platform", kind: "MEDIA MODULE", keywords: "streaming cold start oauth oidc billing gitlab jenkins", restoreFocus: false, action: function () { applyFilter("all"); selectModule("streaming", { scrollIntoView: true, announceSelection: true, focusSheet: true }); } },
    { label: "MOD-05: Enterprise Mobility & Device Security", kind: "SECURITY MODULE", keywords: "mdm dpm kiosk wifi samsung zebra kyocera mvvm", restoreFocus: false, action: function () { applyFilter("all"); selectModule("enterprise-mdm", { scrollIntoView: true, announceSelection: true, focusSheet: true }); } },
    { label: "MOD-06: Role-Based Parental & Device Control", kind: "SECURITY MODULE", keywords: "parental child core kotlin multi-module", restoreFocus: false, action: function () { applyFilter("all"); selectModule("parental-ctrl", { scrollIntoView: true, announceSelection: true, focusSheet: true }); } },
    { label: "Section 00: Spec Masthead & Summary", kind: "SECTION", keywords: "about hero summary experience", restoreFocus: false, action: function () { focusSectionTarget("about"); } },
    { label: "Section 02: Capabilities Pinout Matrix", kind: "SECTION", keywords: "skills stack matrix pinout", restoreFocus: false, action: function () { focusSectionTarget("capabilities"); } },
    { label: "Section 03: Contact & Direct I/O", kind: "SECTION", keywords: "contact email github linkedin", restoreFocus: false, action: function () { focusSectionTarget("contact"); } },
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

  applyTheme(resolveInitialTheme(), false);
  selectModule("veas", { announceSelection: false });
})();
