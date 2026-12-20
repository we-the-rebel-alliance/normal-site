/** Private reference view. The pilot reader remains byte-for-byte unchanged. */
import { editionCache } from "./guide.js";

const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const base = "/products/index.html";
const link = (text, href, cls = "") =>
  '<a class="' + cls + '" href="' + esc(href) + '">' + esc(text) + "</a>";
// Source evidence may point at a pinned upstream dependency. Reviews and
// release metadata must belong to this guide's own repository.
const github = /^https:\/\/github\.com\/[a-zA-Z0-9][\w-]*\/[\w.-]+\/(.+)$/;
const blob =
  /^blob\/[a-f0-9]{40}\/[\w.@+-]+(?:\/[\w.@+-]+)*(?:#L[1-9]\d*(?:-L?[1-9]\d*)?)?$/;
export function destination(href, kind = "source", data) {
  const path = typeof href === "string" && github.exec(href)?.[1];
  if (path && new URL(href).href === href) {
    if (["source", "evidence", "review"].includes(kind) && blob.test(path))
      return href;
    if (data && href === data.repository + "/" + path) {
      if (
        kind === "docs" &&
        /^tree\/[a-f0-9]{40}\/docs$/.test(path) &&
        path === "tree/" + (data.sourceCommit || data.commit) + "/docs"
      )
        return href;
      if (
        /^tree\/[a-f0-9]{40}$/.test(path) &&
        ((kind === "tree" && path === "tree/" + data.commit) ||
          (kind === "review" && data.kind === "plugin"))
      )
        return href;
      if (
        ["evidence", "review"].includes(kind) &&
        (/^(?:issues|pull)\/[1-9]\d*$/.test(path) ||
          (/^releases\/tag\/v\d+\.\d+\.\d+$/.test(path) &&
            path === "releases/tag/" + data.tag))
      )
        return href;
    }
  }
  throw Error("Unsupported GitHub " + kind + " destination");
}
const external = (label, href, kind = "source", data) =>
  href != null
    ? '<a class="source" href="' +
      esc(destination(href, kind, data)) +
      '" target="_blank" rel="noopener noreferrer">' +
      esc(label) +
      " ↗</a>"
    : "";
const note = (text) => (text ? '<p class="notice">' + esc(text) + "</p>" : "");
const small = (text) => "<small>" + esc(text) + "</small>";
const para = (text) => (text ? "<p>" + esc(text) + "</p>" : "");
const badge = (text) =>
  text
    ? '<span class="badge" data-state="' +
      esc(text) +
      '">' +
      esc(text) +
      "</span>"
    : "";
const code = (value) =>
  value
    ? "<pre><code>" +
      esc(typeof value === "string" ? value : JSON.stringify(value, null, 2)) +
      "</code></pre>"
    : "";
const query = (params) => "?" + new URLSearchParams(params);
export const route = (item, view = "examples", options = {}) =>
  "/products/" +
  item.id +
  "/" +
  item.tag +
  "/index.html" +
  query({ view, ...options });
export const views = {
  examples: "Examples",
  journeys: "Workflows",
  features: "Features",
  operations: "API & methods",
  routes: "Other routes",
  interfaces: "Interfaces",
  recipes: "Cookbooks",
  roadmap: "Beyond this release",
  releases: "Releases",
};
const shortcut = (label, q) => link(label, base + query({ view: "search", q }));
const arrow = '<span aria-hidden="true">↗</span>';
const glyphs = {
  0: "M4 19V5l8 9 8-9v14M8 16l4 4 4-4",
  1: "M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5",
  2: "M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10M8 5l9 5v4",
  3: "M3 10v4M7 6v12M12 3v18M17 7v10M21 10v4",
  4: "M12 3 3 7v4q0 7 9 11 9-4 9-11V7zM8 12l3 3 5-6",
  5: "M12 3c-11 0-11 17 0 17s11-17 0-17M12 7c-6 0-6 9 0 9s6-9 0-9M12 11v11",
  6: "M4 4h16v13h-9l-6 4v-4H3V4zM7 9h10M7 13h6",
  7: "M4 4v13q0 3 3 3h12M4 12h7l5-6M13 6h4v4M16 17l3 3-3 3",
  plugin: "M8 4h8v6h6v6h-6v5H8v-5H3v-6h5z",
};
function icon(p) {
  return (
    '<svg class="symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    (glyphs[p.glyph] || glyphs.plugin) +
    '"/></svg>'
  );
}
export function frame(c, active, content) {
  const index = (label, view) =>
    link(
      label,
      view === "services" ? base : base + query({ view }),
      active === view ? "selected" : "",
    );
  return (
    '<header><a class="brand" href="' +
    base +
    '"><img class="mark" width="31" height="31" alt="" src="/assets/orb.svg">Normal</a><div class="links">' +
    index("Services", "services") +
    index("Plugins", "plugins") +
    index("Features", "features") +
    index("API", "api") +
    index("Cookbooks", "recipes") +
    index("Search", "search") +
    '</div><small class="review">Private reference</small></header>' +
    content +
    "<footer>" +
    small("Normal · Developer guides") +
    para(
      "These guides describe tagged releases. A listing does not establish access, deployment or compatibility with a hosted service.",
    ) +
    "</footer>"
  );
}

export function pluginNotice(data) {
  const prefix =
    "Standalone plugin. This guide covers " +
    data.tag +
    ". Newer releases may exist. ";
  if (data.inRange == null)
    return prefix + "Runtime support and hosted availability are unverified.";
  return (
    prefix +
    "The declared range is " +
    data.range +
    ". Runtime " +
    data.runtime +
    (data.inRange
      ? " falls within that range."
      : " falls outside that range.") +
    " Hosted availability is unverified."
  );
}
function tile(p) {
  const plugin = p.kind === "plugin";
  return (
    '<article class="card"><div class="spread">' +
    icon(p) +
    small(plugin ? p.area : p.tag) +
    "</div><h2>" +
    link(p.name, route(p)) +
    "</h2>" +
    para(p.summary) +
    '<div class="refs">' +
    link(
      plugin
        ? p.counts.operations + " methods"
        : p.counts.features + " features",
      route(p, plugin ? "operations" : "features"),
    ) +
    link(
      plugin ? "Cookbook →" : p.counts.operations + " API operations",
      route(p, plugin ? "recipes" : "operations"),
    ) +
    "</div></article>"
  );
}
const searchBar = (placeholder = "", q = "", name = "Search all guides") =>
  '<input type="search" aria-label="' +
  esc(name) +
  '" placeholder="' +
  esc(placeholder) +
  '" autocomplete="off" value="' +
  esc(q) +
  '">';
export function landing(c) {
  const products = c.items.filter((x) => x.kind === "service");
  const plugins = c.items.length - products.length;
  return frame(
    c,
    "services",
    '<section class="hero"><div>' +
      small("Product guides / Release reference") +
      "<h1>Inside Normal.</h1>" +
      para(
        "Find a feature, try a cookbook or follow an API call to its source. Explore " +
          products.length +
          " services and " +
          plugins +
          " standalone plugins.",
      ) +
      '<form action="' +
      base +
      '" class="finder"><input type="hidden" name="view" value="search"><input aria-label="Search all guides" type="search" name="q" placeholder="Search guides, paths and methods" required><button>Search <span aria-hidden="true">↗</span></button></form>' +
      '<div class="refs suggestions">' +
      c.suggestions.map(([label, q]) => shortcut(label, q)).join("") +
      "</div></div>" +
      '<div class="illustration" aria-hidden="true"></div></section><div class="spread section-head"><h2>Services</h2>' +
      link(
        "Browse " + plugins + " plugins →",
        base + "?view=plugins",
        "source",
      ) +
      '</div><section class="grid">' +
      products.map(tile).join("") +
      "</section>",
  );
}

const displayName = (p) => p.name + (p.kind === "plugin" ? " plugin" : "");
const scopeOf = (p) => (p.kind === "plugin" ? "plugins" : "services");
const itemHeading = (p, data) =>
  '<section class="product"><div class="spread">' +
  link(
    "← " + (p.kind === "plugin" ? "Plugins" : "Services"),
    base + "?view=" + scopeOf(p),
  ) +
  small(p.kind + " / " + p.tag) +
  "</div><h1>" +
  esc(p.name) +
  "</h1>" +
  para(p.summary) +
  (data
    ? '<div class="refs productLinks">' +
      external("Developer docs", data.docs, "docs", data) +
      external(
        "Source " + data.commit.slice(0, 8),
        data.repository + "/tree/" + data.commit,
        "tree",
        data,
      ) +
      '<a download href="/assets/guides/' +
      p.id +
      "-" +
      p.tag +
      '.json">Release JSON ↓</a></div>' +
      note(p.kind === "plugin" ? pluginNotice(data) : "")
    : "") +
  "</section>";
export function initialProduct(c, p) {
  return frame(
    c,
    scopeOf(p),
    itemHeading(p) +
      '<p role="status">Loading release guide…</p><noscript>' +
      link(
        "Download release data",
        "/assets/guides/" + p.id + "-" + p.tag + ".json",
      ) +
      "</noscript>",
  );
}
function related(p, data, view, ids) {
  if (!ids?.length) return "";
  return (
    '<div class="refs">' +
    ids
      .map((id) => {
        const index = data[view].findIndex((x) => x.id === id);
        if (index < 0) return "";
        const record = data[view][index];
        return link(
          record.name || record.title || id,
          route(p, view, { item: index }),
        );
      })
      .join("") +
    "</div>"
  );
}
const listOf = (label, items) =>
  items?.length ? small(label) + para(items.join(", ")) : "";
const disclosures = (label, value) =>
  value
    ? "<details><summary>" +
      esc(label) +
      "</summary>" +
      code(value) +
      "</details>"
    : "";
const titleOf = (r, view) =>
  view === "releases" ? r.tag : r.title || r.name || r.path || r.id;
const sourceOf = (r, data) =>
  external(
    r.registration ? "Method registration" : "View source",
    r.source,
    data ? "evidence" : "source",
    data,
  );

// Exercise the same rendering paths as the browser before locking an edition.
// Include rows that only appear after a search or a change of page.
export function checkGuide(data) {
  itemHeading(data, data);
  for (const view of Object.keys(views))
    for (const row of data[view] ?? []) record(data, data, view, row);
}
export function record(p, data, view, r, open = false) {
  const title = titleOf(r, view);
  if (view === "examples")
    return (
      "<article>" +
      badge(r.status) +
      "<h3>" +
      esc(title) +
      "</h3>" +
      para(r.benefit) +
      "<blockquote>" +
      esc(r.example) +
      "</blockquote>" +
      (r.setup
        ? "<details><summary>Requirements</summary>" +
          para(r.setup) +
          "</details>"
        : "") +
      (r.feature ? related(p, data, "features", [r.feature]) : "") +
      "</article>"
    );
  const refs = (key, ids) => related(p, data, key, ids);
  let body = "";
  if (view === "recipes" || view === "journeys") {
    body =
      para(r.benefit || r.goal) +
      para(r.setup || r.needs) +
      "<ol>" +
      (r.steps || r.flow).map((x) => "<li>" + esc(x) + "</li>").join("") +
      "</ol>" +
      para(r.developer) +
      code(r.code) +
      (r.check ? small("How to verify") + para(r.check) : "") +
      para(r.limit) +
      refs("recipes", r.recipe ? [r.recipe] : []) +
      refs("features", r.features || r.ids) +
      refs("operations", r.operations || (r.op ? [r.op] : [])) +
      '<div class="refs">' +
      (r.sources || [])
        .map((href, i) => external("Source " + (i + 1), href))
        .join("") +
      "</div>";
  } else if (view === "features") {
    body =
      para(r.benefit) +
      para(r.sample) +
      para(r.setup) +
      para(r.developer) +
      para(r.check) +
      refs("operations", r.operations) +
      sourceOf(r, data);
  } else if (view === "roadmap") {
    body =
      para(r.benefit) +
      para(r.today) +
      para(r.reviewed ? "Reviewed " + r.reviewed : "") +
      (r.paths || [])
        .map((x) => external(x.method + " " + x.path, x.source))
        .join("<br>") +
      refs("features", r.related ? [r.related] : []) +
      external("Review evidence", r.review, "review", data);
  } else if (view === "releases") {
    const s = r.surface;
    body =
      para(r.date.slice(0, 10) + " · " + r.bundle) +
      external("Tagged manifest", r.source) +
      code("SHA-256 " + r.digest) +
      (s
        ? listOf("Methods", Object.keys(s.methods)) +
          listOf("Actions", s.actions) +
          listOf("Sources", s.sources) +
          listOf("Events", s.events) +
          listOf("Settings", s.options) +
          disclosures("Recorded method policies", s.methods)
        : para(
            "This archive has release evidence only. No method inventory was recorded.",
          ));
  } else {
    const links = (r.links ?? []).filter((pair) => {
      if (
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        typeof pair[0] !== "string" ||
        !pair[0].trim() ||
        typeof pair[1] !== "string"
      )
        throw Error("Invalid evidence link");
      return pair[1] !== r.source;
    });
    body =
      (r.id ? "<b>" + esc(r.id) + "</b>" : "") +
      para(r.summary) +
      para(r.description || r.note) +
      para(r.host) +
      para(r.effect ? "Declared effect · " + r.effect : "") +
      '<div class="refs">' +
      sourceOf(r) +
      external("Declaration", r.declaration) +
      links
        .map(([name, href]) => external(name, href, "evidence", data))
        .join("") +
      "</div>" +
      disclosures("Contract", r.contract || r.request) +
      disclosures("Response codes", r.responses) +
      disclosures("Schema", r.schema) +
      refs(
        "features",
        view === "operations"
          ? data.features
              .filter((f) => f.operations.includes(r.id))
              .map((f) => f.id)
              .filter(Boolean)
          : [],
      );
  }
  const label = r.status || r.method || r.area || r.language;
  return (
    '<details class="record"' +
    (open ? " open" : "") +
    "><summary>" +
    (r.status ? badge(label) : label ? small(label) : "") +
    (r.method
      ? "<code>" + esc(title) + "</code>"
      : "<b>" + esc(title) + "</b>") +
    (r.availability
      ? badge(r.availability)
      : r.status && r.area
        ? small(r.area)
        : "") +
    "</summary>" +
    body +
    "</details>"
  );
}
function tools(placeholder, q, name) {
  return (
    '<section class="tools">' +
    searchBar(placeholder, q, name) +
    '<select hidden aria-label="Filter results"></select><output aria-live="polite"></output></section><div id="rows"></div><button hidden id="more" type="button">Show more</button>'
  );
}
const normalise = (value) =>
  String(value || "")
    .toLowerCase()
    .trim();
function filterRows(main, data, render, category, params, grid = false) {
  const input = main.querySelector("input[type=search]"),
    select = main.querySelector("select"),
    more = main.querySelector("#more"),
    rows = main.querySelector("#rows");
  rows.className = grid ? "grid" : "list";
  const options = [...new Set(data.map(category).filter(Boolean))].sort();
  select.hidden = !options.length;
  select.add(new Option("All", ""));
  options.forEach((k) => select.add(new Option(k, k)));
  if (options.includes(params.get("filter")))
    select.value = params.get("filter");
  const corpus = data.map((r, i) => ({
    r,
    i,
    text: normalise(r.search || JSON.stringify(r)),
  }));
  let target = params.has("item") ? Number(params.get("item")) : null,
    limit = 30;
  function draw(update) {
    const q = normalise(input.value),
      parts = q.split(/\s+/);
    const matches = corpus.filter(
      ({ r, i, text }) =>
        (target === null || i === target) &&
        (!select.value || category(r) === select.value) &&
        parts.every((w) => text.includes(w)),
    );
    if (update) {
      const u = new URL(location.href);
      for (const [key, value] of [
        ["q", input.value],
        ["filter", select.value],
        ["item", target],
      ])
        value ? u.searchParams.set(key, value) : u.searchParams.delete(key);
      history.replaceState(history.state, "", u);
    }
    main.querySelector("output").textContent =
      matches.length + " of " + data.length;
    rows.innerHTML =
      (target !== null
        ? '<button type="button" class="clear">Show entire section</button>'
        : "") +
      (matches
        .slice(0, limit)
        .map(({ r, i }) => render(r, i, target !== null))
        .join("") ||
        "<p>No results. Clear the search or change the filter.</p>");
    more.hidden = matches.length <= limit;
    const clear = rows.querySelector(".clear");
    if (clear)
      clear.onclick = () => {
        target = null;
        draw(true);
      };
  }
  input.oninput = select.onchange = () => {
    target = null;
    limit = 30;
    draw(true);
  };
  more.onclick = () => {
    limit += 60;
    draw(false);
  };
  draw(false);
}
function displayProduct(main, c, p, data, params) {
  const keys = Object.keys(views).filter((k) => data[k]?.length);
  const view = keys.includes(params.get("view"))
    ? params.get("view")
    : "examples";
  const hint = {
    examples: data.setup,
    roadmap:
      "These notes cover proposals, later changes and release limitations. A merged change does not establish availability in " +
      p.tag +
      ".",
    releases:
      "Historical inventories reflect the evidence available for each tag. The other sections describe " +
      p.tag +
      ".",
    routes:
      "Additional service routes, separate from the documented API operations. Some are for a specific listener or host.",
    interfaces: data.interfaces.some((r) => r.availability)
      ? "The full inventory includes exclusions, examples and later changes. Check each label before relying on an interface."
      : "",
    operations:
      p.kind === "plugin"
        ? "The manifest defines each method and its policy. Open a row to inspect the declaration and implementation."
        : "",
  }[view];
  main.innerHTML = frame(
    c,
    scopeOf(p),
    itemHeading(p, data) +
      '<nav aria-label="Guide sections">' +
      keys
        .map((k) =>
          link(
            views[k] + " · " + data[k].length,
            route(p, k),
            view === k ? "active" : "",
          ),
        )
        .join("") +
      "</nav>" +
      para(hint) +
      tools(
        "Search " + views[view].toLowerCase(),
        params.get("q"),
        "Search this section",
      ),
  );
  const nav = main.querySelector("nav"),
    active = nav.querySelector(".active");
  if (active && nav.scrollWidth > nav.clientWidth)
    nav.scrollLeft = active.offsetLeft - nav.offsetLeft - 18;
  filterRows(
    main,
    data[view],
    (r, i, open) => record(p, data, view, r, open),
    (r) => r.availability || r.method || r.status || r.area,
    params,
    view === "examples",
  );
}
function displayIndex(main, c, view, params, search) {
  const plugins = view === "plugins",
    recipes = view === "recipes",
    api = view === "api",
    features = view === "features";
  const intro = plugins
    ? [
        "Plugins",
        "Explore standalone integrations. This review covers selected releases and may trail published versions. Check each declared runtime range before use.",
      ]
    : api
      ? [
          "API & methods",
          "Compare operations, other service routes and plugin method declarations. Select a row to read its source and contract.",
        ]
      : features
        ? [
            "Feature matrix",
            "Compare capabilities by release. Open a row for setup, limits and related operations.",
          ]
        : recipes
          ? [
              "Cookbooks",
              "Choose a task to see its steps, requirements and verification.",
            ]
          : [
              "Search guides",
              "Search services and plugins by feature, example, method, interface or path.",
            ];
  main.innerHTML = frame(
    c,
    view,
    '<section class="product">' +
      small("Release reference") +
      "<h1>" +
      intro[0] +
      "</h1>" +
      para(intro[1]) +
      (api || features
        ? '<div class="refs productLinks"><a download href="/assets/guides/' +
          view +
          '.csv">Download matrix ↓</a></div>'
        : "") +
      "</section>" +
      tools(
        plugins
          ? "Search plugins"
          : recipes
            ? "Find a task"
            : "Search all guides",
        params.get("q"),
        "Search " + view,
      ),
  );
  const rows = plugins
    ? c.items
        .filter((p) => p.kind === "plugin")
        .sort((a, b) => a.name.localeCompare(b.name))
    : search.rows.filter((r) =>
        recipes
          ? r.view === "recipes"
          : api
            ? ["operations", "routes"].includes(r.view)
            : features
              ? r.view === "features"
              : true,
      );
  filterRows(
    main,
    rows,
    plugins
      ? tile
      : (r) =>
          '<a class="result" href="' +
          route(c.items[r.product], r.view, { item: r.index }) +
          '">' +
          small(
            displayName(c.items[r.product]) +
              " / " +
              (api || features ? c.items[r.product].tag : views[r.view]),
          ) +
          "<b>" +
          esc(r.title) +
          "</b>" +
          (api || features ? badge(r.label) : arrow) +
          "</a>",
    plugins ? (r) => r.area : (r) => displayName(c.items[r.product]),
    params,
    plugins,
  );
  if (!params.get("q"))
    main.querySelector("input").focus({ preventScroll: true });
}

// Generate a lightweight wireframe on first paint without moving the search form.
function orb() {
  const curves = [];
  for (let i = 0; i < 64; i++) {
    const t = (i * Math.PI) / 64;
    const x = 205 + 28 * Math.cos(2 * t),
      y = 153 + 20 * Math.sin(2 * t);
    curves.push(
      '<ellipse cx="' +
        x.toFixed(2) +
        '" cy="' +
        y.toFixed(2) +
        '" rx="134" ry="' +
        (53 + 23 * Math.sin(4 * t)).toFixed(2) +
        '" transform="rotate(' +
        (i * 180) / 64 +
        ' 205 153)"/>',
    );
  }
  return (
    '<svg class="sculpture" viewBox="0 0 410 310" fill="none" stroke="currentColor" stroke-width=".92" opacity=".82">' +
    curves.join("") +
    "</svg>"
  );
}
function start() {
  const main = document.querySelector("#atlas");
  const status = document.querySelector("#guide-status");
  const c = JSON.parse(
    document.querySelector("#catalogue").content.textContent,
  );
  const get = editionCache(window.fetch.bind(window));
  const routeToProduct = new Map(
    c.items.map((p) => [route(p).split("?")[0], p]),
  );
  let latest = 0,
    art;
  function decorate() {
    const target = main.querySelector(".illustration");
    if (target) target.innerHTML = art ??= orb();
  }
  function destination(e) {
    const a = e.target.closest("a[href]");
    if (!a || a.target || a.hasAttribute("download")) return;
    const u = new URL(a.href);
    if (u.origin !== location.origin || u.hash) return;
    if (u.pathname === base || routeToProduct.has(u.pathname)) return u;
  }
  async function visit(dest, mode) {
    const sequence = ++latest;
    const p = routeToProduct.get(dest.pathname),
      params = dest.searchParams;
    const view = params.get("view") || "services";
    status.replaceChildren();
    const delay = setTimeout(() => {
      if (sequence === latest) status.textContent = "Loading guides…";
    }, 165);
    try {
      const section = [
        "recipes",
        "search",
        "plugins",
        "api",
        "features",
      ].includes(view);
      const payload = p
        ? await get(p)
        : section && view !== "plugins"
          ? await get(c.search)
          : null;
      if (sequence !== latest) return;
      if (mode === "push") {
        history.replaceState({ y: window.scrollY }, "", location.href);
        history.pushState({ y: 0 }, "", dest);
      }
      if (p) displayProduct(main, c, p, payload, params);
      else if (section) displayIndex(main, c, view, params, payload);
      else {
        if (mode !== "initial") main.innerHTML = landing(c);
        decorate();
      }
      status.replaceChildren();
      document.title = p
        ? p.name + " " + p.tag + " | Normal"
        : "Normal | Product guides";
      if (mode !== "initial") {
        if (!main.contains(document.activeElement))
          main.focus({ preventScroll: true });
        window.scrollTo(0, mode === "pop" ? history.state?.y || 0 : 0);
      }
    } catch {
      if (sequence !== latest) return;
      status.textContent = "Unable to load the selected guide. ";
      const retry = document.createElement("button");
      retry.textContent = "Try again";
      retry.onclick = () => visit(dest, mode);
      status.append(retry);
    } finally {
      clearTimeout(delay);
    }
  }
  main.addEventListener("click", (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    const u = destination(event);
    if (u) {
      event.preventDefault();
      visit(u, "push");
    }
  });
  main.addEventListener("submit", (event) => {
    if (!event.target.matches(".finder")) return;
    event.preventDefault();
    visit(
      new URL(
        base +
          query({ view: "search", q: new FormData(event.target).get("q") }),
        location.href,
      ),
      "push",
    );
  });
  window.addEventListener("popstate", () =>
    visit(new URL(location.href), "pop"),
  );
  const network = navigator.connection;
  if (!network?.saveData && !/2g/.test(network?.effectiveType || "")) {
    for (const name of ["pointerover", "focusin"])
      main.addEventListener(name, (event) => {
        const u = destination(event);
        const next = u
          ? routeToProduct.get(u.pathname) ||
            (["recipes", "search", "api", "features"].includes(
              u.searchParams.get("view"),
            )
              ? c.search
              : null)
          : event.target.matches(".finder input")
            ? c.search
            : null;
        if (next) get(next, "low").catch(() => {});
      });
  }
  visit(new URL(location.href), "initial");
}
if (typeof document !== "undefined") start();
