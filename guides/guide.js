"use strict";
const main = document.querySelector("#guide");
const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const enc = encodeURIComponent;
const get = async (file) => {
  const response = await fetch("/" + file);
  if (!response.ok) throw Error("Missing file");
  return response.json();
};
const views = {
  examples: "Overview",
  features: "Features",
  operations: "API & methods",
  interfaces: "Interfaces",
  recipes: "Cookbooks",
};
const url = (product, view = "examples", query = "") =>
  "/products/" +
  product.id +
  "/" +
  product.tag +
  "/index.html?view=" +
  view +
  (query ? "&q=" + enc(query) : "");
function mark(theme) {
  const icons = {
    graphite: '<path d="M3 25V6l13 13L29 6v19M9 25v-5l7 7 7-7v5"/>',
    paper:
      '<circle cx="16" cy="16" r="13"/><ellipse cx="16" cy="16" rx="7" ry="13"/><path d="M3 16h26M16 3v26"/>',
    orb: '<defs><radialGradient id="orb" cx="32%" cy="25%" r="80%"><stop stop-color="#eee4ff"/><stop offset=".5" stop-color="#a78bfa"/><stop offset="1" stop-color="#5046c9"/></radialGradient></defs><circle cx="16" cy="16" r="14" fill="url(#orb)" stroke="none"/>',
  };
  return (
    '<svg class="mark" aria-hidden="true" viewBox="0 0 32 32" stroke="currentColor" fill="none" stroke-width="2">' +
    icons[theme] +
    "</svg>"
  );
}
// Cross sections of three solids, drawn without runtime dependencies or remote requests.
function sculpture(theme) {
  const lines = [];
  const point = (n) => n.toFixed(1),
    pi = Math.PI;
  for (let i = 0; i < 78; i++) {
    const t = i / 77,
      a = t * 2 * pi;
    const points = [];
    for (let k = 0; k <= 88; k++) {
      const b = (k * 2 * pi) / 88;
      let x, y;
      if (theme === "orb") {
        const r = 117 + 48 * Math.cos(b + 2 * a) + 17 * Math.cos(3 * a);
        x = 205 + r * Math.cos(a);
        y =
          154 +
          0.67 * r * Math.sin(a) -
          52 * Math.sin(b + 2 * a) -
          22 * Math.cos(2 * a);
      } else if (theme === "paper") {
        x =
          205 +
          155 * Math.cos(b) * Math.cos(a / 2) -
          52 * Math.sin(b) * Math.sin(a / 2);
        y =
          155 +
          126 * Math.cos(b) * Math.sin(a / 2) +
          49 * Math.sin(b) * Math.cos(a / 2);
      } else {
        const wave = (u) => Math.sign(u) * Math.pow(Math.abs(u), 0.42);
        const u = wave(Math.cos(b)),
          v = wave(Math.sin(b)),
          c = 0.94 * t - 0.47;
        x = 205 + 114 * (u * Math.cos(c) - v * Math.sin(c)) + (t - 0.5) * 95;
        y = 153 + 63 * (u * Math.sin(c) + v * Math.cos(c)) - (t - 0.5) * 119;
      }
      points.push(point(x) + "," + point(y));
    }
    lines.push(
      '<polyline points="' +
        points.join(" ") +
        '" opacity="' +
        point(0.27 + 0.66 * (0.5 + 0.5 * Math.cos(a - 1))) +
        '"/>',
    );
  }
  return (
    '<svg class="sculpture" viewBox="0 0 410 310" stroke="currentColor" fill="none" stroke-width=".92" aria-hidden="true">' +
    lines.join("") +
    "</svg>"
  );
}
function link(text, href, cls = "") {
  return (
    '<a class="' + cls + '" href="' + esc(href) + '">' + esc(text) + "</a>"
  );
}
function source(href) {
  return href
    ? '<a class="source" rel="noreferrer noopener" target="_blank" href="' +
        esc(href) +
        '">View source ↗</a>'
    : "";
}
function badge(status) {
  return (
    '<span class="badge" data-state="' +
    esc(status) +
    '">' +
    esc(status) +
    "</span>"
  );
}
function note(text) {
  return text ? '<p class="notice">' + esc(text) + "</p>" : "";
}
function description(text) {
  if (Array.isArray(text)) return text.map(description).join("");
  return text ? "<p>" + esc(text) + "</p>" : "";
}
const small = (text) => "<small>" + esc(text) + "</small>";
function row(r, view, item) {
  const title = "<h3>" + esc(r.name || r.title || r.path) + "</h3>";
  if (view === "examples") {
    return (
      "<article>" +
      badge(r.status) +
      title +
      description(r.benefit) +
      "<blockquote>" +
      esc(r.example) +
      "</blockquote>" +
      (r.setup
        ? "<details><summary>Requirements</summary>" +
          description(r.setup) +
          "</details>"
        : "") +
      "</article>"
    );
  }
  if (view === "features") {
    return (
      '<details class="record"><summary>' +
      badge(r.status) +
      "<b>" +
      esc(r.name) +
      "</b>" +
      small(r.area) +
      "</summary>" +
      description(r.benefit) +
      description(r.setup) +
      '<div class="refs">' +
      r.operations.map((op) => link(op, url(item, "operations", op))).join("") +
      "</div></details>"
    );
  }
  if (view === "recipes") {
    return (
      '<details class="record"><summary><b>' +
      esc(r.title) +
      "</b></summary>" +
      description(r.setup) +
      "<ol>" +
      r.steps.map((s) => "<li>" + esc(s) + "</li>").join("") +
      "</ol>" +
      (r.code ? "<pre><code>" + esc(r.code) + "</code></pre>" : "") +
      (r.check ? small("How to verify") + description(r.check) : "") +
      description(r.limit) +
      "</details>"
    );
  }
  return (
    '<details class="record"><summary>' +
    small(r.method || r.area) +
    "<code>" +
    esc(r.path || r.name) +
    "</code></summary>" +
    (r.id ? "<b>" + esc(r.id) + "</b>" : "") +
    description(r.description || r.note) +
    source(r.source) +
    "</details>"
  );
}
function hub(c, review) {
  const cards = c.items
    .map(
      (p, i) =>
        '<article class="card"><div class="spread">' +
        small(String(i + 1).padStart(2, "0") + " / " + p.kind) +
        small(p.tag) +
        "</div><h2>" +
        link(p.name, url(p)) +
        "</h2>" +
        description(p.summary) +
        note(p.notice) +
        '<div class="refs">' +
        link("Explore →", url(p)) +
        (review ? link("Developers", url(p, "features")) : "") +
        "</div></article>",
    )
    .join("");
  return (
    '<section class="hero"><div>' +
    small("Product guides") +
    "<h1>" +
    esc(c.heading) +
    "</h1>" +
    description(c.intro) +
    "</div>" +
    sculpture(c.theme) +
    "</section>" +
    '<section class="grid">' +
    cards +
    "</section>"
  );
}
function explorer(c, p, data, review) {
  const params = new URLSearchParams(location.search);
  const keys = review
    ? Object.keys(views).filter((k) => data[k]?.length)
    : ["examples"];
  const view = keys.includes(params.get("view"))
    ? params.get("view")
    : "examples";
  const file = "/assets/guides/" + p.id + "-" + p.tag + ".json";
  const content =
    '<section class="product"><div class="spread">' +
    link("← All guides", "/products/index.html") +
    small(p.kind + " / " + p.tag) +
    "</div><h1>" +
    esc(p.name) +
    "</h1>" +
    description(p.summary) +
    note(p.notice) +
    "</section>" +
    '<nav aria-label="Guide sections">' +
    keys
      .map((k) =>
        link(
          views[k] + " · " + data[k].length,
          url(p, k),
          k === view ? "active" : "",
        ),
      )
      .join("") +
    "</nav>" +
    '<section class="tools"><input type="search" aria-label="Search this section" placeholder="Search ' +
    esc(views[view].toLowerCase()) +
    '">' +
    '<select aria-label="Filter results"></select><output aria-live="polite"></output><a download href="' +
    file +
    '">Release JSON ↓</a></section>' +
    '<div id="rows" class="' +
    (view === "examples" ? "grid" : "list") +
    '"></div><button hidden id="more" type="button">Show more</button>';
  return [
    content,
    () => {
      const input = main.querySelector("input"),
        filter = main.querySelector("select"),
        rows = main.querySelector("#rows"),
        more = main.querySelector("#more");
      input.value = params.get("q") || "";
      const category = (r) => r.method || r.status || r.area;
      const groups = [
        ...new Set(data[view].map(category).filter(Boolean)),
      ].sort();
      filter.hidden = !groups.length;
      filter.add(new Option("All", ""));
      groups.forEach((g) => filter.add(new Option(g, g)));
      if (groups.includes(params.get("filter")))
        filter.value = params.get("filter");
      let limit = 36;
      const corpus = data[view].map((r) => [
        r,
        Object.values(r).flat().join(" ").toLowerCase(),
      ]);
      function draw(update) {
        const q = input.value.trim().toLowerCase();
        const matches = corpus.filter(
          ([r, text]) =>
            (!filter.value || category(r) === filter.value) && text.includes(q),
        );
        if (update) {
          const u = new URL(location.href);
          for (const [key, value] of [
            ["q", input.value],
            ["filter", filter.value],
          ])
            value ? u.searchParams.set(key, value) : u.searchParams.delete(key);
          history.replaceState(null, "", u);
        }
        main.querySelector("output").textContent =
          matches.length + " of " + corpus.length;
        rows.innerHTML =
          matches
            .slice(0, limit)
            .map(([r]) => row(r, view, p))
            .join("") ||
          "<p>No results. Clear the search or change the filter.</p>";
        if (view === "operations" && q)
          for (const [i, [r]] of matches.slice(0, limit).entries())
            if (r.id.toLowerCase() === q) rows.children[i].open = true;
        more.hidden = matches.length <= limit;
      }
      input.oninput = filter.onchange = () => {
        limit = 36;
        draw(true);
      };
      more.onclick = () => {
        limit += 72;
        draw(false);
      };
      draw(false);
    },
  ];
}
async function init() {
  const c = await get("assets/guides/catalogue.json"),
    review = c.scope === "review";
  const p = c.items.find((r) => r.id === document.body.dataset.id);
  if (document.body.dataset.id && p?.tag !== document.body.dataset.tag)
    throw Error("The requested edition is missing");
  const header =
    '<header><a class="brand" href="/products/index.html">' +
    mark(c.theme) +
    esc(c.name) +
    '</a><div class="links">' +
    c.items
      .map((r) => link(r.name, url(r), p?.id === r.id ? "selected" : ""))
      .join("") +
    "</div>" +
    small(review ? "Private review" : "Customer preview") +
    "</header>";
  const footer =
    "<footer>" +
    small("Release reference") +
    description(
      "These guides describe specific releases. Deployment settings, access and provider requirements apply.",
    ) +
    "</footer>";
  const data = p
    ? await get("assets/guides/" + p.id + "-" + p.tag + ".json")
    : null;
  if (p && (data.id !== p.id || data.tag !== p.tag))
    throw Error("Mismatched edition");
  const [content, bind] = p
    ? explorer(c, p, data, review)
    : [hub(c, review), () => {}];
  main.innerHTML = header + content + footer;
  bind();
}
init().catch(() => {
  main.textContent =
    "The guide could not load its release files. Refresh the page or contact the site owner.";
});
