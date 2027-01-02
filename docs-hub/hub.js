(function () {
  "use strict";

  var THEME_KEY = "docs-hub-theme";
  var MULTI_SEP = "\u001f";

  function copyText(text, done) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () {
          done(true);
        },
        function () {
          done(fallbackCopy(text));
        }
      );
      return;
    }
    done(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    try {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.left = "-9999px";
      document.body.appendChild(area);
      area.select();
      var ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch (error) {
      return false;
    }
  }

  function flash(button, ok) {
    var original = button.getAttribute("data-label") || button.textContent;
    button.setAttribute("data-label", original);
    button.textContent = ok ? "Copied" : "Copy failed";
    button.classList.toggle("copied", ok);
    window.setTimeout(function () {
      button.textContent = original;
      button.classList.remove("copied");
    }, 1600);
  }

  function initTheme() {
    var buttons = document.querySelectorAll("[data-theme-toggle]");
    var order = ["system", "light", "dark"];
    var labels = { system: "System", light: "Light", dark: "Dark" };
    function current() {
      var fallback = document.documentElement.dataset.brandMode;
      if (fallback !== "light" && fallback !== "dark" && fallback !== "system") fallback = "system";
      try {
        var value = localStorage.getItem(THEME_KEY);
        return value === "light" || value === "dark" ? value : fallback;
      } catch (error) {
        return fallback;
      }
    }
    function paint() {
      var value = current();
      document.documentElement.dataset.brandMode = value;
      buttons.forEach(function (button) {
        var label = button.querySelector("[data-theme-label]");
        if (label) label.textContent = labels[value];
      });
    }
    buttons.forEach(function (button) {
      button.addEventListener("click", function () {
        var next = order[(order.indexOf(current()) + 1) % order.length];
        try {
          if (next === "system") localStorage.removeItem(THEME_KEY);
          else localStorage.setItem(THEME_KEY, next);
        } catch (error) {
          /* Storage can be blocked; the toggle still repaints for this page. */
        }
        document.documentElement.dataset.brandMode = next;
        var label = button.querySelector("[data-theme-label]");
        if (label) label.textContent = labels[next];
      });
    });
    paint();
  }

  function lowerTerm(value) {
    return String(value || "").toLowerCase().trim();
  }

  function splitMulti(value) {
    return String(value || "")
      .split(MULTI_SEP)
      .map(lowerTerm)
      .filter(Boolean);
  }

  function matchesItem(item, filters) {
    var data = item.dataset || {};
    if (filters.search) {
      var terms = lowerTerm(filters.search).split(/\s+/).filter(Boolean);
      var haystack = lowerTerm(data.search) + " " + lowerTerm(item.textContent);
      for (var i = 0; i < terms.length; i += 1) {
        if (haystack.indexOf(terms[i]) === -1) return false;
      }
    }
    if (filters.product && lowerTerm(data.product) !== lowerTerm(filters.product)) return false;
    if (filters.method && lowerTerm(data.method) !== lowerTerm(filters.method)) return false;
    if (filters.tag) {
      var tags = splitMulti(data.tags);
      if (tags.length === 0 && data.tag) tags = [lowerTerm(data.tag)];
      if (tags.indexOf(lowerTerm(filters.tag)) === -1) return false;
    }
    if (filters.auth && lowerTerm(data.auth) !== lowerTerm(filters.auth)) return false;
    if (filters.status && lowerTerm(data.status) !== lowerTerm(filters.status)) return false;
    if (filters.domain && lowerTerm(data.domain) !== lowerTerm(filters.domain)) return false;
    if (filters.mode) {
      var modes = splitMulti(data.modes);
      if (modes.indexOf(lowerTerm(filters.mode)) === -1) return false;
    }
    return true;
  }

  function initFilters() {
    var scopes = document.querySelectorAll("[data-filter-scope]");
    scopes.forEach(function (scope) {
      var controls = scope.querySelectorAll("[data-filter]");
      var counter = scope.querySelector("[data-filter-count]");
      var items = Array.prototype.slice.call(scope.querySelectorAll("[data-filter-item]"));
      if (counter && !counter.getAttribute("data-total")) {
        var match = /^(\d+)\s+(.*)$/.exec(counter.textContent.trim());
        counter.setAttribute("data-total", match ? match[1] : String(items.length));
        counter.setAttribute("data-label", match ? match[2] : "items");
      }
      function apply() {
        var filters = {};
        controls.forEach(function (control) {
          var key = control.getAttribute("data-filter");
          filters[key] = lowerTerm(control.value);
        });
        var shown = 0;
        items.forEach(function (item) {
          var visible = matchesItem(item, filters);
          item.hidden = !visible;
          if (visible) shown += 1;
        });
        if (counter) {
          var total = counter.getAttribute("data-total") || String(items.length);
          var label = counter.getAttribute("data-label") || "items";
          counter.textContent = shown === Number(total) ? total + " " + label : shown + " of " + total + " " + label;
        }
      }
      controls.forEach(function (control) {
        control.addEventListener("input", apply);
        control.addEventListener("change", apply);
      });
    });
  }

  function highlightHash() {
    var hash = window.location.hash;
    var target = null;
    if (hash.indexOf("#op/") === 0) {
      var rawKey = hash.slice(4);
      var key = rawKey;
      try {
        key = decodeURIComponent(rawKey);
      } catch (error) {
        key = rawKey;
      }
      var candidates = document.querySelectorAll("[data-op-key]");
      for (var i = 0; i < candidates.length; i += 1) {
        var candidateKey = candidates[i].getAttribute("data-op-key");
        if (candidateKey === key || candidateKey === rawKey) {
          target = candidates[i];
          break;
        }
      }
    } else if (hash.indexOf("#feature/") === 0) {
      var id = hash.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch (error) {
        /* Keep the raw id when decoding fails. */
      }
      target = document.getElementById(id) || document.getElementById(hash.slice(1));
    }
    var previous = document.querySelectorAll(".highlight-target");
    previous.forEach(function (node) {
      node.classList.remove("highlight-target");
    });
    if (!target) return;
    if (target.tagName === "DETAILS") target.open = true;
    var detailsParent = target.closest ? target.closest("details") : null;
    if (detailsParent) detailsParent.open = true;
    target.classList.add("highlight-target");
    if (typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ block: "start" });
    }
  }

  function initCopyButtons() {
    document.querySelectorAll("[data-copy-target]").forEach(function (button) {
      button.addEventListener("click", function () {
        var targetId = button.getAttribute("data-copy-target");
        var target = targetId ? document.getElementById(targetId) : null;
        if (!target) {
          flash(button, false);
          return;
        }
        copyText(target.textContent || "", function (ok) {
          flash(button, ok);
        });
      });
    });
    document.querySelectorAll("[data-copy-permalink]").forEach(function (button) {
      button.addEventListener("click", function () {
        var key = button.getAttribute("data-permalink") || "";
        var url = window.location.origin + window.location.pathname + "#op/" + key;
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, "", "#op/" + key);
        }
        copyText(url, function (ok) {
          flash(button, ok);
        });
      });
    });
  }

  function init() {
    initTheme();
    initFilters();
    initCopyButtons();
    highlightHash();
    window.addEventListener("hashchange", highlightHash);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", init);
    } else {
      init();
    }
  }
})();
