(function () {
  "use strict";
  try {
    var theme = localStorage.getItem("docs-hub-theme");
    if (theme === "light" || theme === "dark") {
      document.documentElement.dataset.brandMode = theme;
    }
  } catch (error) {
    /* Storage may be blocked; the system default stays active. */
  }
})();
