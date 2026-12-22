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
    isQuickJumpOpen: false,
    copyStatus: "idle"
  };

  const announcer = document.getElementById("live-announcer");
  const themeToggle = document.getElementById("theme-toggle");
  const themeLabel = document.getElementById("theme-label");
  const navToggle = document.getElementById("nav-toggle");
  const primaryNav = document.getElementById("primary-nav");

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

    const aurxChatEl = document.querySelector("#aurx-mount-slot aurx-chat");
    if (aurxChatEl) {
      aurxChatEl.setAttribute("theme", theme);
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
     Scoped per .workbench-section so #systems and #experiments isolate state.
     ------------------------------------------------------------------------ */
  function initWorkbench(sectionEl, defaultModuleId) {
    if (!sectionEl) return null;

    const filterButtons = Array.from(sectionEl.querySelectorAll(".filter-btn"));
    const railItems = Array.from(sectionEl.querySelectorAll(".rail-item"));
    const specSheets = Array.from(sectionEl.querySelectorAll(".spec-sheet"));

    const wbState = {
      activeFilter: "all",
      activeModuleId: defaultModuleId,
      activeStageIndex: 0
    };

    function setActiveStage(sheet, stageIndex, shouldAnnounce) {
      if (!sheet) return;
      const nodes = Array.from(sheet.querySelectorAll(".stage-node"));
      const readout = sheet.querySelector("[data-stage-readout]");
      if (!nodes.length || !readout) return;

      const boundedIndex = Math.max(0, Math.min(stageIndex, nodes.length - 1));
      wbState.activeStageIndex = boundedIndex;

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
      const isSameModule = moduleId === wbState.activeModuleId;
      wbState.activeModuleId = moduleId;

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

      setActiveStage(activeSheet, isSameModule ? wbState.activeStageIndex : 0);

      if (opts.scrollIntoView && activeSheet) {
        sectionEl.scrollIntoView({ behavior: "smooth", block: "start" });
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
      wbState.activeFilter = category;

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
          if (targetId === wbState.activeModuleId) isCurrentActiveVisible = true;
        }
      });

      if (!isCurrentActiveVisible && firstVisibleId) {
        selectModule(firstVisibleId, { announceSelection: false });
      }

      const activeFilterBtn = filterButtons.find(function (btn) {
        return btn.getAttribute("data-filter") === category;
      });
      const label = category === "all"
        ? "all domains"
        : (activeFilterBtn ? activeFilterBtn.textContent.trim() : category);
      const unit = visibleCount === 1 ? "module" : "modules";
      announce("Showing " + visibleCount + " " + unit + " for " + label);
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

    return {
      sectionEl: sectionEl,
      selectModule: selectModule,
      applyFilter: applyFilter
    };
  }

  const systemsWorkbench = initWorkbench(document.getElementById("systems"), "video-sdk");
  const experimentsWorkbench = initWorkbench(document.getElementById("experiments"), "veas");

  function jumpToModule(workbench, moduleId) {
    if (!workbench) return;
    workbench.applyFilter("all");
    workbench.selectModule(moduleId, {
      scrollIntoView: true,
      announceSelection: true,
      focusSheet: true
    });
  }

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
    { label: "PROD-01: Modular Mobile Video Editor SDK", kind: "MEDIA MODULE", keywords: "sdk api design java kotlin opengl lut mediacodec multi-lens trim consulting production", restoreFocus: false, action: function () { jumpToModule(systemsWorkbench, "video-sdk"); } },
    { label: "PROD-02: High-Scale Consumer Video & Streaming Platform", kind: "MEDIA MODULE", keywords: "streaming cold start oauth oidc ccavenue billing gitlab jenkins copilot cursor production", restoreFocus: false, action: function () { jumpToModule(systemsWorkbench, "streaming"); } },
    { label: "PROD-03: Enterprise Mobility & Device Security", kind: "SECURITY MODULE", keywords: "mdm dpm java kotlin kiosk wifi samsung zebra kyocera mvvm production", restoreFocus: false, action: function () { jumpToModule(systemsWorkbench, "enterprise-mdm"); } },
    { label: "PROD-04: Role-Based Parental & Device Control", kind: "SECURITY MODULE", keywords: "parental child core kotlin clean modular architecture rest apis production", restoreFocus: false, action: function () { jumpToModule(systemsWorkbench, "parental-ctrl"); } },
    { label: "EXP-01: Video Editor Agent System (VEAS)", kind: "OSS MODULE", keywords: "veas ffmpeg whisper pyscenedetect ai video labs experiments", restoreFocus: false, action: function () { jumpToModule(experimentsWorkbench, "veas"); } },
    { label: "EXP-02: MAS Cursor Framework", kind: "OSS MODULE", keywords: "mas cursor multi-agent sdlc handoffs lite 31 agents 35 skills 6-tier adaptive review a11y i18n compliance android ios react native labs", restoreFocus: false, action: function () { jumpToModule(experimentsWorkbench, "mas"); } },
    { label: "EXP-03: AURX.AI (AURX.CHAT) — Grounded Engineering Intelligence & Embeddable RAG", kind: "OSS MODULE", keywords: "aurx aurx.chat rag nvidia nim gemini openai anthropic ollama hono sse sqlite fts5 bm25 cosine rrf ast-aware rbac acl redaction xss pwa react web component shadow dom arun krishnan labs", restoreFocus: false, action: function () { jumpToModule(experimentsWorkbench, "aurx"); } },
    { label: "EXP-04: SPLIT SECOND — Playable Survival Engine", kind: "OSS MODULE", keywords: "split second game phaser 3 react typescript zustand web audio survival arcade labs experiments", restoreFocus: false, action: function () { jumpToModule(experimentsWorkbench, "split-second"); } },
    { label: "Section 00: Spec Masthead & Summary", kind: "SECTION", keywords: "about hero summary bca education rag llm multi-agent code review leadership h4xi0n.github.io", restoreFocus: false, action: function () { focusSectionTarget("about"); } },
    { label: "Section 01: Production & Client Engineering", kind: "SECTION", keywords: "systems production client enterprise media security video sdk streaming mdm parental", restoreFocus: false, action: function () { focusSectionTarget("systems"); } },
    { label: "Section 02: Open-Source Labs & Experiments", kind: "SECTION", keywords: "experiments labs github oss veas mas aurx split second", restoreFocus: false, action: function () { focusSectionTarget("experiments"); } },
    { label: "Section 03: Experience & Leadership Timeline", kind: "SECTION", keywords: "experience timeline 50+ interview intern mentorship consulting firebase rest bca education copilot cursor ccavenue", restoreFocus: false, action: function () { focusSectionTarget("experience"); } },
    { label: "Section 04: Capabilities Pinout Matrix", kind: "SECTION", keywords: "skills stack matrix pinout dsa rxjava espresso vitest playwright gradle git github actions docker react vite hono sqlite fts5 compose camerax media3 typescript python", restoreFocus: false, action: function () { focusSectionTarget("capabilities"); } },
    { label: "Section 05: Contact & Direct I/O", kind: "SECTION", keywords: "contact email phone 8086204028 9074042046 github linkedin", restoreFocus: false, action: function () { focusSectionTarget("contact"); } },
    { label: "Section 06: Interactive Arcade — SPLIT SECOND", kind: "ARCADE", keywords: "split second game phaser arcade play survival", restoreFocus: false, action: function () { focusSectionTarget("arcade"); } },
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
    "pin-05", "pin-06", "edu-01", "ak-08", "veas", "mas", "aurx", "split-second",
    "phaser", "zustand", "dpm", "mediacodec", "glsl", "opengl", "lut", "ffmpeg",
    "bca", "oauth", "oidc", "mvvm", "kotlin", "java", "python", "samsung",
    "zebra", "kyocera", "ccavenue", "firebase", "cursor", "copilot", "rxjava",
    "espresso", "junit", "mockito"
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
    this.projectId = opts.projectId || "";
    this.modelProvider = opts.modelProvider || "";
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
        documentId: item.chunk.id,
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

  StaticAurxClient.prototype.health = function (signal) {
    const self = this;
    if (self.endpoint) {
      const baseUrl = self.endpoint.replace(/\/+$/, "");
      return fetch(baseUrl + "/health", { method: "GET", signal: signal })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP_" + res.status);
          return res.json();
        })
        .catch(function () {
          return self.ensureLoaded().then(function (kb) {
            return {
              ok: true,
              provider: "mock",
              indexedDocs: (kb.documents || []).length,
              indexedChunks: (kb.chunks || []).length
            };
          });
        });
    }
    return self.ensureLoaded().then(function (kb) {
      return {
        ok: true,
        provider: "mock",
        indexedDocs: (kb.documents || []).length,
        indexedChunks: (kb.chunks || []).length
      };
    });
  };

  StaticAurxClient.prototype.listDocuments = function (signal) {
    const self = this;
    if (self.endpoint) {
      const baseUrl = self.endpoint.replace(/\/+$/, "");
      return fetch(baseUrl + "/documents", { method: "GET", signal: signal })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP_" + res.status);
          return res.json();
        })
        .catch(function () {
          return self.ensureLoaded().then(function (kb) {
            return { documents: kb.documents || [] };
          });
        });
    }
    return self.ensureLoaded().then(function (kb) {
      return { documents: kb.documents || [] };
    });
  };

  StaticAurxClient.prototype._getPortfolioDocIds = function () {
    const ids = new Set();
    const docs = this.kb && Array.isArray(this.kb.documents) ? this.kb.documents : [];
    for (let i = 0; i < docs.length; i += 1) {
      if (docs[i] && docs[i].id) {
        ids.add(String(docs[i].id));
      }
    }
    return ids;
  };

  StaticAurxClient.prototype._isPortfolioCitation = function (citation, knownIds) {
    if (!citation || typeof citation !== "object") return false;
    const docId = String(citation.documentId || "").trim();
    const filePath = String(citation.filePath || "").trim();
    const title = String(citation.title || "").trim();
    if (/^aurx-/i.test(docId) || /^aurx-/i.test(filePath) || /^aurx-/i.test(title)) {
      return false;
    }
    if (this.projectId === "arun-portfolio") {
      if (knownIds && knownIds.has(docId)) return true;
      return /^(doc[-_]|github-repo-)/i.test(filePath) ||
        /^(doc[-_]|github-repo-)/i.test(title) ||
        /^(doc[-_]|github-repo-)/i.test(docId);
    }
    return true;
  };

  StaticAurxClient.prototype.streamLive = function (request, onEvent, signal) {
    const self = this;
    const baseUrl = this.endpoint.replace(/\/+$/, "");
    const payload = Object.assign({}, request);
    if (this.projectId && !payload.projectId) {
      payload.projectId = this.projectId;
    }
    if (this.modelProvider && !payload.provider) {
      payload.provider = this.modelProvider;
    }

    return self.ensureLoaded()
      .catch(function () { return null; })
      .then(function () {
        const knownIds = self._getPortfolioDocIds();
        if (!Array.isArray(payload.sourceIds) || !payload.sourceIds.length) {
          const sourceList = Array.from(knownIds);
          if (sourceList.length) {
            payload.sourceIds = sourceList;
          }
        }

        return fetch(baseUrl + "/chat/stream", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "text/event-stream"
          },
          body: JSON.stringify(payload),
          signal: signal
        }).then(function (res) {
          if (!res.ok || !res.body || res.status === 429 || res.status >= 500) {
            const err = new Error("AURX_LIVE_FALLBACK_" + res.status);
            err.status = res.status;
            throw err;
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let currentEvent = "message";
          let dataLines = [];
          let bufferedEvents = [];
          let hasToken = false;
          let hasFlushed = false;

          function cancelReaderQuietly() {
            try {
              reader.cancel().catch(function () {});
            } catch (_err) {
              // Ignore cancel errors
            }
          }

          function flushBuffered() {
            if (hasFlushed) return;
            hasFlushed = true;
            for (let i = 0; i < bufferedEvents.length; i += 1) {
              onEvent(bufferedEvents[i]);
            }
            bufferedEvents = [];
          }

          function dispatchFrame() {
            if (!dataLines.length) {
              currentEvent = "message";
              return;
            }
            const rawData = dataLines.join("\n");
            dataLines = [];
            let parsed = null;
            try {
              parsed = JSON.parse(rawData);
            } catch (_err) {
              currentEvent = "message";
              return;
            }

            const evtName = currentEvent;
            currentEvent = "message";

            if (evtName === "retrieval_empty") {
              cancelReaderQuietly();
              const emptyErr = new Error("AURX_LIVE_RETRIEVAL_EMPTY");
              emptyErr.code = "RETRIEVAL_EMPTY";
              throw emptyErr;
            }
            if (evtName === "error") {
              cancelReaderQuietly();
              const streamErr = new Error((parsed && parsed.message) || "AURX_LIVE_ERROR");
              streamErr.code = (parsed && parsed.code) || "LIVE_ERROR";
              throw streamErr;
            }
            if (evtName === "citations") {
              const list = Array.isArray(parsed && parsed.citations) ? parsed.citations : [];
              for (let i = 0; i < list.length; i += 1) {
                if (!self._isPortfolioCitation(list[i], knownIds)) {
                  cancelReaderQuietly();
                  const foreignErr = new Error("AURX_LIVE_FOREIGN_CITATION");
                  foreignErr.code = "FOREIGN_CITATION";
                  throw foreignErr;
                }
              }
              bufferedEvents.push({ event: evtName, data: parsed });
              return;
            }
            if (evtName === "token") {
              hasToken = true;
              bufferedEvents.push({ event: evtName, data: parsed });
              return;
            }
            if (evtName === "done") {
              if (!hasToken) {
                const emptyDoneErr = new Error("AURX_LIVE_EMPTY_STREAM");
                emptyDoneErr.code = "EMPTY_STREAM";
                throw emptyDoneErr;
              }
              flushBuffered();
              onEvent({ event: evtName, data: parsed });
              return;
            }

            if (hasFlushed) {
              onEvent({ event: evtName, data: parsed });
            } else {
              bufferedEvents.push({ event: evtName, data: parsed });
            }
          }

          function readLoop() {
            return reader.read().then(function (result) {
              if (result.done) {
                dispatchFrame();
                if (!hasToken) {
                  const noContentErr = new Error("AURX_LIVE_EMPTY_STREAM");
                  noContentErr.code = "EMPTY_STREAM";
                  throw noContentErr;
                }
                if (!hasFlushed) {
                  flushBuffered();
                }
                return;
              }
              buffer += decoder.decode(result.value, { stream: true });
              const lines = buffer.split(/\r?\n/);
              buffer = lines.pop() || "";
              for (let i = 0; i < lines.length; i += 1) {
                const line = lines[i];
                if (line === "") {
                  dispatchFrame();
                } else if (line.indexOf("event:") === 0) {
                  currentEvent = line.slice(6).trim();
                } else if (line.indexOf("data:") === 0) {
                  dataLines.push(line.slice(5).trimStart());
                }
              }
              return readLoop();
            });
          }

          return readLoop();
        });
      });
  };

  StaticAurxClient.prototype.streamStatic = function (rawQuery, minScore, onEvent, signal) {
    const self = this;
    const query = aurxSanitizeQuery(rawQuery);
    const threshold = typeof minScore === "number" ? minScore : AURX_MIN_SCORE;

    if (!query) {
      onEvent({
        event: "retrieval_empty",
        data: {
          message: "Please enter a question about Arun Krishnan's public portfolio.",
          threshold: threshold
        }
      });
      onEvent({ event: "done", data: { finishReason: "empty" } });
      return Promise.resolve();
    }

    onEvent({
      event: "step",
      data: {
        stepId: "step-retrieve",
        type: "retrieval",
        label: "Searching public portfolio...",
        status: "running"
      }
    });

    return self.ensureLoaded().then(function () {
      if (signal && signal.aborted) {
        onEvent({ event: "done", data: { finishReason: "aborted" } });
        return;
      }

      const ranked = self.hybridRetrieve(query);
      const result = self.synthesizeGrounded(query, ranked);

      onEvent({
        event: "step",
        data: {
          stepId: "step-retrieve",
          type: "retrieval",
          label: "Searching public portfolio...",
          status: "done"
        }
      });

      if (!result) {
        onEvent({
          event: "retrieval_empty",
          data: {
            message:
              "That topic is outside Arun Krishnan's public portfolio scope. " +
              "Try asking about #systems (VEAS, MAS, Video SDK, MDM), #experience (LOG-01..03, BCA), #capabilities, or #contact.",
            threshold: threshold
          }
        });
        onEvent({ event: "done", data: { finishReason: "empty" } });
        return;
      }

      onEvent({
        event: "step",
        data: {
          stepId: "step-synth",
          type: "synthesis",
          label: "Synthesizing grounded answer...",
          status: "running"
        }
      });

      const tokens = result.text.split(/(\s+)/);
      return new Promise(function (resolve) {
        let cursor = 0;
        const stepSize = 6;

        function pump() {
          if (signal && signal.aborted) {
            onEvent({ event: "done", data: { finishReason: "aborted" } });
            resolve();
            return;
          }
          if (cursor >= tokens.length) {
            onEvent({ event: "citations", data: { citations: result.citations } });
            onEvent({
              event: "step",
              data: {
                stepId: "step-synth",
                type: "synthesis",
                label: "Synthesizing grounded answer...",
                status: "done"
              }
            });
            onEvent({ event: "done", data: { finishReason: "stop" } });
            resolve();
            return;
          }
          const slice = tokens.slice(cursor, cursor + stepSize).join("");
          cursor += stepSize;
          onEvent({ event: "token", data: { delta: slice } });
          window.setTimeout(pump, 14);
        }

        pump();
      });
    });
  };

  StaticAurxClient.prototype.streamChat = function (request, options) {
    const self = this;
    const isStringReq = typeof request === "string";
    const rawQuery = isStringReq ? request : (request && request.message) || "";
    const minScore = !isStringReq && request && typeof request.minScore === "number"
      ? request.minScore
      : AURX_MIN_SCORE;
    const onEvent = typeof options === "function"
      ? options
      : (options && options.onEvent) || function () {};
    const signal = options && options.signal;

    if (self.endpoint && !isStringReq) {
      let receivedAny = false;
      return self.streamLive(
        request,
        function (evt) {
          receivedAny = true;
          onEvent(evt);
        },
        signal
      ).catch(function (err) {
        if (signal && signal.aborted) {
          onEvent({ event: "done", data: { finishReason: "aborted" } });
          return;
        }
        if (receivedAny) {
          onEvent({
            event: "error",
            data: {
              code: "STREAM_INTERRUPTED",
              message: err && err.message ? err.message : "Live stream interrupted.",
              retryable: true
            }
          });
          onEvent({ event: "done", data: { finishReason: "error" } });
          return;
        }
        return self.streamStatic(rawQuery, minScore, onEvent, signal);
      });
    }

    return self.streamStatic(rawQuery, minScore, onEvent, signal);
  };

  /* ------------------------------------------------------------------------
     @aurx/embed Lazy-Loader & Host Controller (WCAG 2.2 AA & Theme Sync)
     ------------------------------------------------------------------------ */
  const aurxWidget = document.getElementById("aurx-widget");
  const aurxFab = document.getElementById("aurx-fab");
  const aurxChatHost = document.getElementById("aurx-chat-host");
  const aurxClose = document.getElementById("aurx-close");
  const aurxHostStatus = document.getElementById("aurx-host-status");
  const aurxMountSlot = document.getElementById("aurx-mount-slot");

  if (aurxWidget && aurxFab && aurxChatHost && aurxMountSlot) {
    const metaEndpointEl = document.querySelector('meta[name="aurx-endpoint"]');
    const aurxEndpoint = (
      (metaEndpointEl && metaEndpointEl.getAttribute("content")) ||
      aurxWidget.getAttribute("data-endpoint") ||
      ""
    ).trim();

    const metaProjectIdEl = document.querySelector('meta[name="aurx-project-id"]');
    const aurxProjectId = (
      (metaProjectIdEl && metaProjectIdEl.getAttribute("content")) ||
      aurxWidget.getAttribute("data-project-id") ||
      "arun-portfolio"
    ).trim();

    const aurxModelProvider = aurxEndpoint ? "nvidia-nim" : "mock";

    const aurxClient = new StaticAurxClient({
      kbUrl: AURX_KB_URL,
      endpoint: aurxEndpoint,
      projectId: aurxProjectId,
      modelProvider: aurxModelProvider
    });

    let lastFocusedBeforeAurx = null;
    let aurxLoadPromise = null;
    let aurxInstance = null;

    function setHostStatus(text) {
      if (!aurxHostStatus) return;
      if (!text) {
        aurxHostStatus.hidden = true;
        aurxHostStatus.textContent = "";
      } else {
        aurxHostStatus.hidden = false;
        aurxHostStatus.textContent = text;
      }
    }

    function getAurxGlobal() {
      if (window.AurxEmbed && window.AurxEmbed.Aurx && typeof window.AurxEmbed.Aurx.init === "function") {
        return window.AurxEmbed.Aurx;
      }
      if (window.Aurx && typeof window.Aurx.init === "function") {
        return window.Aurx;
      }
      return null;
    }

    function loadAurxEmbed() {
      const existing = getAurxGlobal();
      if (existing) {
        return Promise.resolve(existing);
      }
      if (aurxLoadPromise) {
        return aurxLoadPromise;
      }

      aurxLoadPromise = new Promise(function (resolve, reject) {
        const script = document.createElement("script");
        script.src = "aurx-embed.iife.js";
        script.async = true;
        script.onload = function () {
          const aurxApi = getAurxGlobal();
          if (aurxApi) {
            resolve(aurxApi);
          } else {
            reject(new Error("Aurx.init not found in aurx-embed.iife.js"));
          }
        };
        script.onerror = function () {
          aurxLoadPromise = null;
          reject(new Error("Failed to load aurx-embed.iife.js"));
        };
        document.head.appendChild(script);
      });

      return aurxLoadPromise;
    }

    function buildAurxConfig() {
      const cfg = {
        agentName: "AURX.AI // PORTFOLIO RAG",
        modelProvider: aurxModelProvider,
        knowledgeSources: [],
        theme: state.theme,
        domainPreset: "engineering",
        minConfidence: AURX_MIN_SCORE,
        topK: 5,
        welcomeMessage:
          "Ask me about Arun Krishnan's public portfolio — VEAS, MAS, MediaCodec Video SDK, Enterprise MDM/DPM, experience, BCA degree, or contact channels.",
        starterPrompts: [
          "Tell me about VEAS and MAS",
          "What is Arun's MediaCodec and Video SDK experience?",
          "Explain Enterprise MDM, DPM, and Kiosk work",
          "What is his education, experience, and contact info?"
        ]
      };
      if (aurxEndpoint) {
        cfg.apiBaseUrl = aurxEndpoint;
      }
      return cfg;
    }

    function ensureAurxMounted() {
      if (aurxInstance) {
        aurxInstance.element.setAttribute("theme", state.theme);
        return Promise.resolve(aurxInstance);
      }

      setHostStatus("Loading Aurx.ai portfolio assistant...");
      return loadAurxEmbed().then(function (AurxApi) {
        if (!aurxInstance) {
          aurxInstance = AurxApi.init(buildAurxConfig(), aurxMountSlot, {
            apiClient: aurxClient
          });
          aurxInstance.element.setAttribute("compact", "true");
          aurxInstance.element.setAttribute("theme", state.theme);
        }
        setHostStatus("");
        return aurxInstance;
      });
    }

    function openAurxHost() {
      if (!aurxChatHost.hidden) return;
      lastFocusedBeforeAurx = document.activeElement;
      aurxChatHost.hidden = false;
      aurxFab.setAttribute("aria-expanded", "true");
      announce("Aurx.ai portfolio assistant opened");

      ensureAurxMounted()
        .then(function (inst) {
          if (aurxChatHost.hidden) return;
          if (inst && inst.element && inst.element.shadowRoot) {
            const inputEl = inst.element.shadowRoot.querySelector("textarea, input");
            if (inputEl && typeof inputEl.focus === "function") {
              inputEl.focus();
              return;
            }
          }
          if (aurxClose) aurxClose.focus();
        })
        .catch(function () {
          setHostStatus("Unable to load Aurx.ai assistant bundle. Browse #systems, #experience, or #contact directly.");
        });
    }

    function closeAurxHost(restoreFocus) {
      if (aurxChatHost.hidden) return;
      aurxChatHost.hidden = true;
      aurxFab.setAttribute("aria-expanded", "false");
      if (restoreFocus !== false) {
        if (lastFocusedBeforeAurx && typeof lastFocusedBeforeAurx.focus === "function" && lastFocusedBeforeAurx !== document.body) {
          lastFocusedBeforeAurx.focus();
        } else {
          aurxFab.focus();
        }
      }
      announce("Aurx.ai portfolio assistant closed");
    }

    aurxFab.addEventListener("click", function () {
      if (aurxChatHost.hidden) {
        openAurxHost();
      } else {
        closeAurxHost(true);
      }
    });

    if (aurxClose) {
      aurxClose.addEventListener("click", function () {
        closeAurxHost(true);
      });
    }

    aurxChatHost.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeAurxHost(true);
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !aurxChatHost.hidden) {
        event.preventDefault();
        closeAurxHost(true);
      }
    });
  }

  /* ------------------------------------------------------------------------
     Interactive Arcade (SPLIT SECOND)
     ------------------------------------------------------------------------ */
  const arcadeSection = document.getElementById("arcade");
  const arcadeBezel = document.getElementById("arcade-bezel");
  const arcadeFrame = document.getElementById("split-second-frame");
  const arcadeOverlay = document.getElementById("arcade-overlay");
  const arcadeLaunchBtn = document.getElementById("arcade-launch-btn");
  const arcadeReloadBtn = document.getElementById("arcade-reload-btn");
  const arcadeUnloadBtn = document.getElementById("arcade-unload-btn");
  const arcadeFullscreenBtn = document.getElementById("arcade-fullscreen-btn");
  const arcadeStatusPill = document.getElementById("arcade-status-pill");
  const arcadeStatusText = document.getElementById("arcade-status-text");
  const arcadeControlsHint = arcadeOverlay ? arcadeOverlay.querySelector(".arcade-controls-hint") : null;
  const arcadeDefaultHintHtml = arcadeControlsHint ? arcadeControlsHint.innerHTML : "";
  const ARCADE_LOAD_TIMEOUT_MS = 12000;
  let arcadeLoadTimer = null;

  function clearArcadeLoadTimer() {
    if (arcadeLoadTimer !== null) {
      window.clearTimeout(arcadeLoadTimer);
      arcadeLoadTimer = null;
    }
  }

  function restoreArcadeHint() {
    if (arcadeControlsHint) {
      arcadeControlsHint.innerHTML = arcadeDefaultHintHtml;
    }
  }

  function handleArcadeLoadFailure() {
    if (!arcadeFrame || !arcadeOverlay || arcadeFrame.hidden) return;
    clearArcadeLoadTimer();
    arcadeFrame.hidden = true;
    arcadeFrame.src = "about:blank";
    arcadeOverlay.hidden = false;
    if (arcadeReloadBtn) arcadeReloadBtn.hidden = true;
    if (arcadeUnloadBtn) arcadeUnloadBtn.hidden = true;
    if (arcadeStatusPill) arcadeStatusPill.removeAttribute("data-running");
    if (arcadeStatusText) arcadeStatusText.textContent = "ERROR";
    if (arcadeControlsHint) {
      arcadeControlsHint.textContent = "Unable to load SPLIT SECOND. Activate Launch SPLIT SECOND to retry or open Standalone.";
    }
    if (arcadeLaunchBtn) arcadeLaunchBtn.focus({ preventScroll: true });
    announce("Failed to load SPLIT SECOND. Activate Launch SPLIT SECOND to retry.");
  }

  function startArcadeLoad(announcement) {
    if (!arcadeFrame || !arcadeOverlay) return;
    clearArcadeLoadTimer();
    restoreArcadeHint();
    arcadeFrame.hidden = false;
    arcadeOverlay.hidden = true;
    if (arcadeReloadBtn) arcadeReloadBtn.hidden = false;
    if (arcadeUnloadBtn) arcadeUnloadBtn.hidden = false;
    if (arcadeStatusPill) arcadeStatusPill.removeAttribute("data-running");
    if (arcadeStatusText) arcadeStatusText.textContent = "LOADING";
    arcadeLoadTimer = window.setTimeout(handleArcadeLoadFailure, ARCADE_LOAD_TIMEOUT_MS);
    arcadeFrame.src = "games/split-second/index.html";
    arcadeFrame.focus({ preventScroll: true });
    announce(announcement);
  }

  function setArcadeRunning(isRunning) {
    if (!arcadeFrame || !arcadeOverlay) return;
    if (isRunning) {
      startArcadeLoad("Loading SPLIT SECOND in arcade viewport");
    } else {
      clearArcadeLoadTimer();
      restoreArcadeHint();
      arcadeFrame.hidden = true;
      arcadeFrame.src = "about:blank";
      arcadeOverlay.hidden = false;
      if (arcadeReloadBtn) arcadeReloadBtn.hidden = true;
      if (arcadeUnloadBtn) arcadeUnloadBtn.hidden = true;
      if (arcadeStatusPill) arcadeStatusPill.removeAttribute("data-running");
      if (arcadeStatusText) arcadeStatusText.textContent = "STANDBY";
      if (arcadeLaunchBtn) arcadeLaunchBtn.focus({ preventScroll: true });
      announce("SPLIT SECOND unloaded");
    }
  }

  function syncArcadeFullscreenState() {
    if (!arcadeFullscreenBtn) return;
    const isFullscreen = Boolean(document.fullscreenElement && (!arcadeBezel || document.fullscreenElement === arcadeBezel));
    arcadeFullscreenBtn.setAttribute("aria-pressed", String(isFullscreen));
    const labelSpan = arcadeFullscreenBtn.querySelector("span");
    if (labelSpan) {
      labelSpan.textContent = isFullscreen ? "Exit Fullscreen" : "Fullscreen";
    } else {
      arcadeFullscreenBtn.textContent = isFullscreen ? "Exit Fullscreen" : "Fullscreen";
    }
  }

  if (arcadeLaunchBtn) {
    arcadeLaunchBtn.addEventListener("click", function () {
      setArcadeRunning(true);
    });
  }

  if (arcadeReloadBtn && arcadeFrame) {
    arcadeReloadBtn.addEventListener("click", function () {
      startArcadeLoad("Restarting SPLIT SECOND in arcade viewport");
    });
  }

  if (arcadeUnloadBtn) {
    arcadeUnloadBtn.addEventListener("click", function () {
      setArcadeRunning(false);
    });
  }

  if (arcadeFullscreenBtn && arcadeBezel) {
    arcadeFullscreenBtn.addEventListener("click", function () {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(function () {});
      } else if (arcadeBezel.requestFullscreen) {
        arcadeBezel.requestFullscreen().catch(function () {});
      }
    });
  }

  document.addEventListener("fullscreenchange", syncArcadeFullscreenState);
  syncArcadeFullscreenState();

  document.querySelectorAll('a[href="#arcade"]').forEach(function (link) {
    link.addEventListener("click", function (event) {
      if (!arcadeSection) return;
      event.preventDefault();
      arcadeSection.scrollIntoView({ behavior: "smooth" });
      const shouldAutoLaunch = link.getAttribute("data-arcade-autolaunch") === "true";
      if (shouldAutoLaunch) {
        if (arcadeFrame && arcadeFrame.hidden) {
          setArcadeRunning(true);
        } else if (arcadeFrame) {
          arcadeFrame.focus({ preventScroll: true });
        }
      } else if (arcadeFrame && !arcadeFrame.hidden) {
        arcadeFrame.focus({ preventScroll: true });
      } else if (arcadeLaunchBtn) {
        arcadeLaunchBtn.focus({ preventScroll: true });
      }
    });
  });

  if (arcadeFrame) {
    arcadeFrame.addEventListener("load", function () {
      if (!arcadeFrame.hidden) {
        clearArcadeLoadTimer();
        if (arcadeStatusPill) arcadeStatusPill.setAttribute("data-running", "true");
        if (arcadeStatusText) arcadeStatusText.textContent = "RUNNING";
        arcadeFrame.focus({ preventScroll: true });
        announce("SPLIT SECOND running in arcade viewport");
      }
    });

    arcadeFrame.addEventListener("error", function () {
      handleArcadeLoadFailure();
    });
  }

  applyTheme(resolveInitialTheme(), false);
  if (systemsWorkbench) systemsWorkbench.selectModule("video-sdk", { announceSelection: false });
  if (experimentsWorkbench) experimentsWorkbench.selectModule("veas", { announceSelection: false });
})();
