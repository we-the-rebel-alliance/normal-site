(() => {
  const KEY = "normal-site-theme";
  const ORDER = ["system", "dark", "light"];
  const root = document.documentElement;

  const currentTheme = () => {
    const val = root.dataset.theme;
    return ORDER.includes(val) ? val : "system";
  };

  const applyTheme = (mode) => {
    root.dataset.theme = mode;
    try {
      localStorage.setItem(KEY, mode);
    } catch {
      // Storage may be blocked in strict browsing modes.
    }
    const label = mode.charAt(0).toUpperCase() + mode.slice(1);
    document.querySelectorAll("[data-theme-label]").forEach((el) => {
      el.textContent = label;
    });
  };

  applyTheme(currentTheme());

  document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = ORDER.indexOf(currentTheme());
      applyTheme(ORDER[(idx + 1) % ORDER.length]);
    });
  });

  const menuBtn = document.querySelector("[data-menu-toggle]");
  const drawer = document.querySelector("[data-drawer]");
  if (menuBtn && drawer) {
    const setOpen = (open) => {
      drawer.dataset.open = open ? "true" : "false";
      menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    };
    menuBtn.addEventListener("click", () => {
      setOpen(drawer.dataset.open !== "true");
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && drawer.dataset.open === "true") {
        setOpen(false);
      }
    });
  }

  document.querySelectorAll("[data-copy-target]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-copy-target");
      const target = id ? document.getElementById(id) : null;
      if (!target) return;
      const text = target.textContent || "";
      try {
        await navigator.clipboard.writeText(text.trim());
        const prev = btn.textContent;
        btn.textContent = "Copied";
        setTimeout(() => {
          btn.textContent = prev || "Copy";
        }, 1400);
      } catch {
        btn.textContent = "Copy";
      }
    });
  });

  const inviteForm = document.querySelector("[data-invite-form]");
  const inviteResult = document.querySelector("[data-invite-result]");
  if (inviteForm && inviteResult) {
    const input = inviteForm.querySelector("[data-invite-input]");
    const rawBase = inviteForm.getAttribute("data-app-url") || "";

    const safeBase = (value) => {
      if (!value) return "";
      try {
        const parsed = new URL(value);
        const localHttp =
          parsed.protocol === "http:" &&
          (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
        if (parsed.protocol !== "https:" && !localHttp) return "";
        if (parsed.username || parsed.password || parsed.search || parsed.hash) return "";
        return parsed.origin + parsed.pathname.replace(/\/+$/u, "");
      } catch {
        return "";
      }
    };

    const showResult = (rawCode) => {
      const code = rawCode.trim();
      inviteResult.textContent = "";
      if (!code) {
        inviteResult.hidden = true;
        return;
      }
      const base = safeBase(rawBase);
      const fragment = "#code=" + encodeURIComponent(code);
      if (base) {
        const strong = document.createElement("strong");
        strong.textContent = "Your invitation link is ready: ";
        const link = document.createElement("a");
        link.href = base + fragment;
        link.setAttribute("rel", "noopener");
        link.textContent = "Continue with invitation";
        const note = document.createElement("div");
        note.className = "form-hint";
        note.textContent = "The code stays in the URL fragment after #code=.";
        inviteResult.append(strong, link, note);
      } else {
        const strong = document.createElement("strong");
        strong.textContent = "Code prepared locally: ";
        const snippet = document.createElement("code");
        snippet.textContent = fragment;
        const note = document.createElement("div");
        note.className = "form-hint";
        note.textContent = "Add this fragment to the app address from your invitation message.";
        inviteResult.append(strong, snippet, note);
      }
      inviteResult.hidden = false;
    };

    const hashMatch = /(?:^#|&)code=([^&]+)/u.exec(window.location.hash || "");
    if (hashMatch && hashMatch[1]) {
      try {
        const decoded = decodeURIComponent(hashMatch[1]);
        if (input) input.value = decoded;
        showResult(decoded);
      } catch {
        // Ignore malformed percent-encoding in the URL fragment.
      }
    }

    inviteForm.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!input) return;
      showResult(input.value);
    });
  }
})();
