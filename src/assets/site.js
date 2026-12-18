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

  if (window.location.hostname === "staging.itsnormal.ai") {
    document.querySelectorAll('a[href^="https://"]').forEach((link) => {
      const href = link.getAttribute("href");
      if (!href) return;
      const updated = href.replace(
        /^https:\/\/(app|console|docs|status|releases)\.itsnormal\.ai(\/|$)/u,
        "https://$1.staging.itsnormal.ai$2",
      );
      if (updated !== href) link.setAttribute("href", updated);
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
})();
