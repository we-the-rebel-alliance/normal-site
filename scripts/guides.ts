/** Offline static guide compiler. A release supplies data, never templates or executable code. */
import { createHash } from "node:crypto";
import {
  readFileSync,
  readdirSync,
  mkdirSync,
  existsSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
export const sha = (bytes: string | Buffer) =>
  createHash("sha256").update(bytes).digest("hex");
export const escape = (v: string) =>
  v
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
function need(ok: unknown, why: string): asserts ok {
  if (!ok) throw Error(why);
}
function strings(row: Row, fields: string[]) {
  for (const key of fields)
    need(typeof row[key] === "string" && row[key].trim(), "Missing " + key);
}
type Row = Record<string, any>;
const idOK = (s: string) =>
  typeof s === "string" && /^[a-z][a-z0-9-]{0,62}$/.test(s);
const source =
  /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/blob\/[0-9a-f]{40}\/[^?#\s]+(?:#L\d+(?:-L?\d+)?)?$/;
const tagOK = /^v\d+\.\d+\.\d+$/;
function unique(rows: Row[], key: string) {
  const keys = new Set(rows.map((r) => r[key]));
  need(keys.size === rows.length, "Duplicate " + key);
  return keys;
}
export function validate(data: Row) {
  const {
    id,
    tag,
    commit,
    features,
    operations,
    examples,
    recipes,
    interfaces,
  } = data;
  strings(data, ["name", "id", "tag", "commit"]);
  need(
    data.schema === 1 &&
      idOK(id) &&
      tagOK.test(tag) &&
      /^[a-f0-9]{40}$/.test(commit),
    "Invalid release",
  );
  for (const group of [features, operations, examples, recipes, interfaces])
    need(Array.isArray(group), "Missing inventory");
  need(
    features.length && operations.length && examples.length && recipes.length,
    "Empty guide",
  );
  const featureIds = unique(features, "id"),
    operationIds = unique(operations, "id"),
    used = new Set();
  for (const op of operations) {
    strings(op, ["id", "method", "path", "source"]);
    need(source.test(op.source), "Expected an immutable source link");
  }
  for (const item of interfaces) {
    strings(item, ["name", "area"]);
    if (item.source) need(source.test(item.source), "Unpinned interface");
  }
  for (const f of features) {
    strings(f, ["id", "name", "area", "benefit", "status"]);
    need(
      ["Released", "Limited", "Conditional"].includes(f.status),
      "Unknown feature state",
    );
    need(
      f.setup == null || typeof f.setup === "string",
      "Invalid prerequisite",
    );
    if (f.status !== "Released") strings(f, ["setup"]);
    need(Array.isArray(f.operations), "Missing feature references");
    for (const op of f.operations) {
      need(operationIds.has(op), "Unresolved operation");
      used.add(op);
    }
  }
  need(used.size === operations.length, "Unmapped operation");
  for (const e of examples) {
    strings(e, ["feature", "title", "example", "benefit"]);
    need(
      e.setup == null || typeof e.setup === "string",
      "Invalid example prerequisite",
    );
    need(featureIds.has(e.feature), "Missing example feature");
    if (e.status !== undefined)
      need(
        e.status ===
          features.find((feature: Row) => feature.id === e.feature).status,
        "Stale example status",
      );
  }
  for (const recipe of recipes) {
    strings(recipe, ["title"]);
    for (const [refs, ids] of [
      [recipe.features, featureIds],
      [recipe.operations, operationIds],
    ] as const) {
      if (refs !== undefined)
        need(
          Array.isArray(refs) && refs.every((id) => ids.has(id)),
          "Unresolved recipe reference",
        );
    }
    need(
      Array.isArray(recipe.steps) &&
        recipe.steps.length &&
        recipe.steps.every((v: any) => typeof v === "string" && v.trim()),
      "Empty recipe",
    );
  }
}
export function project(d: Row, scope: "review" | "customer") {
  need(scope === "customer" || scope === "review", "Invalid audience");
  validate(d);
  const { id, name, tag } = d;
  const examples = d.examples.map((e: Row) => {
    const f = d.features.find((r: Row) => r.id === e.feature);
    // Full feature setup can include private engineering notes.
    if (f.status !== "Released") strings(e, ["setup"]);
    const setup = e.setup || "";
    return {
      title: e.title,
      benefit: e.benefit,
      example: e.example,
      status: f.status,
      setup,
    };
  });
  const clean = { id, name, tag, examples };
  if (scope === "customer") {
    // The operator must also approve the exact output. No automatic public promotion.
    need(
      !/github\.com|\/blob\/|[0-9a-f]{40}|\/Users\/|\/home\//i.test(
        JSON.stringify(clean),
      ),
      "Source evidence in customer fields",
    );
    return clean;
  }
  return {
    ...clean,
    commit: d.commit,
    features: d.features.map(
      ({ id, name, area, benefit, status, setup, operations }: Row) => ({
        id,
        name,
        area,
        benefit,
        status,
        setup,
        operations,
      }),
    ),
    operations: d.operations.map(
      ({ id, method, path, source, description }: Row) => ({
        id,
        method,
        path,
        source,
        description,
      }),
    ),
    interfaces: d.interfaces.map(({ name, area, note, source }: Row) => ({
      name,
      area,
      note,
      source,
    })),
    recipes: d.recipes.map(
      ({
        title,
        steps,
        check,
        code,
        language,
        limit,
        needs,
        setup,
        features,
      }: Row) => ({
        title,
        steps,
        check,
        code,
        language,
        limit,
        setup: setup || needs,
        features,
      }),
    ),
  };
}

export function buildGuides(profile: Row, input: string, dest: string) {
  need(
    !existsSync(dest) || !readdirSync(dest).length,
    "Use a fresh destination for each audience",
  );
  const { name, theme, heading, intro, scope, products } = profile;
  strings(profile, ["name", "theme", "heading", "intro", "scope"]);
  need(
    profile.schema === 1 && ["graphite", "orb", "paper"].includes(theme),
    "Invalid profile",
  );
  need(scope === "customer" || scope === "review", "Invalid audience");
  need(Array.isArray(products) && products.length, "Select a product");
  unique(products, "id");
  const inventory: Record<string, string> = {};
  const write = (file: string, value: string | Buffer) => {
    const path = join(dest, file);
    mkdirSync(resolve(path, ".."), { recursive: true });
    writeFileSync(path, value);
    inventory[file] = sha(value);
  };
  const emit = (file: string, value: unknown) =>
    write(file, JSON.stringify(value) + "\n");
  const records = products.map((pin: Row) => {
    const { id, tag, commit, sha256, summary, kind, notice } = pin;
    need(
      idOK(id) && tagOK.test(tag) && ["service", "plugin"].includes(kind),
      "Invalid product",
    );
    strings(pin, ["summary", "tag", "commit", "sha256"]);
    for (const key of ["label", "notice"]) if (key in pin) strings(pin, [key]);
    const bytes = readFileSync(join(input, id + ".json"));
    need(sha(bytes) === sha256, "Guide digest mismatch for " + id);
    const data = JSON.parse(bytes.toString());
    need(
      data.id === id && data.tag === tag && data.commit === commit,
      "Wrong edition for " + id,
    );
    const projected = project(data, scope);
    const publishedName = pin.label || data.name;
    return {
      id,
      tag,
      name: publishedName,
      kind,
      summary,
      notice: notice || "",
      data: { ...projected, name: publishedName },
    };
  });
  const items = records.map(({ data, ...product }) => product);
  if (scope === "customer")
    need(
      !/github\.com|\/blob\/|[0-9a-f]{40}/i.test(
        JSON.stringify([name, heading, intro, items]),
      ),
      "Unreviewed profile metadata",
    );
  emit("assets/guides/catalogue.json", {
    schema: 1,
    name,
    theme,
    heading,
    intro,
    scope,
    items,
  });
  for (const file of ["guide.css", "guide.js"])
    write("assets/" + file, readFileSync(join(root, "guides", file)));
  // Every page gets same-origin icons, even when opened directly without JS.
  const icon = theme === "orb" ? "src/assets/favicon" : "guides/icons/" + theme;
  const iconURL = (ext: "svg" | "png") => {
    const bytes = readFileSync(join(root, icon + "." + ext));
    const file = "assets/guide-" + sha(bytes).slice(0, 12) + "." + ext;
    write(file, bytes);
    return "/" + file;
  };
  const svg = iconURL("svg");
  const png = iconURL("png");
  const icons =
    `<link rel="icon" type="image/png" sizes="180x180" href="${png}">` +
    `<link rel="icon" type="image/svg+xml" sizes="any" href="${svg}">` +
    `<link rel="apple-touch-icon" sizes="180x180" href="${png}">`;
  for (const file of [
    "InterVariable.woff2",
    "Inter-OFL.txt",
    "OpenMono-Regular.woff2",
    "OpenMono-OFL.txt",
  ])
    write(
      "assets/fonts/" + file,
      readFileSync(join(root, "src/assets/fonts", file)),
    );
  const page = (selected?: Row) => {
    const title = selected
      ? selected.name + " " + selected.tag + " | " + name
      : name + " | Product guides";
    const fallback = selected
      ? selected.data.examples
          .map(
            (e: Row) =>
              "<h3>" +
              escape(e.title) +
              "</h3><p>" +
              escape(e.benefit) +
              "</p><p>" +
              escape(e.example) +
              "</p><p>" +
              escape(e.status) +
              " · " +
              escape(e.setup) +
              "</p>",
          )
          .join("")
      : records
          .map(
            (r) =>
              '<p><a href="/products/' +
              r.id +
              "/" +
              r.tag +
              '/index.html">' +
              escape(r.name) +
              " " +
              r.tag +
              "</a> " +
              escape(r.notice) +
              "</p>",
          )
          .join("");
    return (
      '<!doctype html><html lang="en" data-theme="' +
      theme +
      '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>' +
      escape(title) +
      "</title>" + icons +
      '<link rel="stylesheet" href="/assets/guide.css"><script defer src="/assets/guide.js"></script></head><body data-id="' +
      (selected?.id || "") +
      '" data-tag="' +
      (selected?.tag || "") +
      '"><main id="guide"><h1>' +
      escape(title) +
      "</h1><p>" +
      escape(selected?.summary || intro) +
      "</p><noscript>" +
      (selected?.notice ? "<p>" + escape(selected.notice) + "</p>" : "") +
      fallback +
      "</noscript></main></body></html>\n"
    );
  };
  write("index.html", page());
  write("products/index.html", page());
  const lines = ["# " + name, "", intro, ""];
  for (const r of records) {
    emit("assets/guides/" + r.id + "-" + r.tag + ".json", r.data);
    write("products/" + r.id + "/index.html", page(r));
    write("products/" + r.id + "/" + r.tag + "/index.html", page(r));
    lines.push(
      "## " + r.name + " " + r.tag,
      r.summary,
      r.notice,
      "/products/" + r.id + "/" + r.tag + "/",
      "",
    );
    for (const e of r.data.examples)
      lines.push(
        "- " + e.title + " (" + e.status + "). " + e.benefit + " " + e.setup,
      );
    lines.push("");
  }
  write("llms.txt", lines.join("\n"));
  emit("inventory.json", { schema: 1, scope, files: inventory });
  return inventory;
}
if (import.meta.main) {
  const [profile, input, dest] = Bun.argv.slice(2);
  if (!dest)
    throw Error(
      "Expected profile.json, input directory and fresh output directory",
    );
  buildGuides(JSON.parse(readFileSync(profile, "utf8")), input, dest);
}
