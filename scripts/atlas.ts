/** Build the complete private guide collection separately from the public website. */
import { deepStrictEqual } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { escape, sha } from "./guides";
import { need, readAtlas, type Row } from "./atlas-data";
import { views, landing, initialProduct, route } from "../guides/atlas.js";

const root = resolve(import.meta.dir, "..");
const asset = (file: string) => readFileSync(join(root, file));
const json = (value: unknown) => Buffer.from(JSON.stringify(value) + "\n");
const integrity = (bytes: Buffer) =>
  "sha256-" + createHash("sha256").update(bytes).digest("base64");
const fonts = [
  "InterVariable-Latin.woff2",
  "Inter-OFL.txt",
  "OpenMono-Regular-Latin.woff2",
  "OpenMono-OFL.txt",
];
const renderer = [
  "scripts/atlas.ts",
  "scripts/atlas-data.ts",
  "scripts/guides.ts",
  "guides/guide.js",
  "guides/guide.css",
  "guides/atlas.js",
  "guides/atlas.css",
  "src/assets/favicon.svg",
  "src/assets/favicon.png",
  ...fonts.map((f) => "src/assets/fonts/" + f),
];
function searchIndex(products: Row[]) {
  const rows: Row[] = [];
  products.forEach((p, product) => {
    for (const view of Object.keys(views)) {
      for (const [index, row] of (p[view] || []).entries()) {
        const title = row.title || row.name || row.path || row.tag || row.id;
        need(
          typeof title === "string" && title.length,
          "Missing search title for " + p.id + " " + view,
        );
        // Keep source, schemas and code out of the landing page and search index.
        const search = [
          p.name,
          p.id,
          title,
          row.area,
          row.status,
          row.id,
          row.method,
          row.summary,
          row.note,
          row.benefit,
          row.description,
          row.example,
          row.setup,
          row.effect,
        ]
          .filter(Boolean)
          .join(" ");
        rows.push({
          product,
          view,
          index,
          title,
          search,
          label: row.method || row.status,
        });
      }
    }
  });
  return { id: "search", tag: "v1", rows };
}

function matrix(products: Row[], api: boolean) {
  const rows = [
    [
      "Guide",
      "Release",
      "Section",
      ...(api
        ? ["Method", "Path", "Operation", "Effect", "Source"]
        : [
            "Feature",
            "Area",
            "Status",
            "Benefit",
            "Requirements",
            "Operations",
          ]),
    ],
  ];
  for (const p of products)
    for (const key of api ? ["operations", "routes"] : ["features"]) {
      for (const r of p[key] || [])
        rows.push([
          p.name + (p.kind === "plugin" ? " plugin" : ""),
          p.tag,
          key,
          ...(api
            ? [r.method, r.path, r.id, r.effect, r.source]
            : [
                r.name,
                r.area,
                r.status,
                r.benefit,
                r.setup,
                r.operations.join(", "),
              ]),
        ]);
    }
  const cell = (value: unknown) => {
    const text = String(value ?? "");
    return (
      '"' +
      (/^\s*[=+@-]/.test(text) ? "'" : "") +
      text.replaceAll('"', '""') +
      '"'
    );
  };
  return (
    "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n"
  );
}

export function prepare(input: string) {
  const { products, inputs, sources, config } = readAtlas(input);
  const search = searchIndex(products);
  const editions = products.map((p) => {
    const counts = Object.fromEntries(
      Object.keys(views)
        .filter((k) => p[k]?.length)
        .map((k) => [k, p[k].length]),
    );
    const { id, kind, tag, commit, sourceCommit, name, area, summary } = p;
    return {
      id,
      kind,
      tag,
      commit,
      sourceCommit,
      name,
      area,
      summary,
      counts,
      sha256: sha(json(p)),
    };
  });
  const lock = {
    schema: 1,
    target: "private-reference",
    brand: "Normal",
    hosted: false,
    renderer: sha(json(renderer.map((path) => [path, sha(asset(path))]))),
    sources,
    config,
    inputs,
    editions,
    search: { rows: search.rows.length, sha256: sha(json(search)) },
  };
  return { products, search, lock };
}

export function compile(input: string, dest: string, reviewed?: Row) {
  need(
    !resolve(dest).startsWith(root + sep),
    "Private outputs must stay outside the site repository",
  );
  need(!existsSync(dest), "Use a fresh destination outside the public site");
  const { lock, products, search } = prepare(input);
  if (!reviewed) {
    mkdirSync(dest, { recursive: true });
    writeFileSync(
      join(dest, "atlas.lock.json"),
      JSON.stringify(lock, null, 2) + "\n",
    );
    return lock;
  }
  // Lock the input, renderer and uncompressed documents across Bun platforms.
  // Verify each transfer copy independently and inventory the exact published bytes.
  deepStrictEqual(
    JSON.parse(JSON.stringify(lock)),
    reviewed,
    "Reviewed guide selection, renderer or data changed",
  );
  const files = new Map<string, Buffer>();
  const write = (file: string, value: Buffer | string) => {
    need(!files.has(file), "Duplicate output: " + file);
    const bytes = typeof value === "string" ? Buffer.from(value) : value;
    need(bytes.length < 6_000_000, "Asset exceeds staging limit: " + file);
    files.set(file, bytes);
  };
  const emit = (doc: Row) => {
    const raw = json(doc);
    const base = "assets/guides/" + doc.id + "-" + doc.tag;
    write(base + ".json", raw);
    const plain = {
      id: doc.id,
      tag: doc.tag,
      integrity: integrity(raw),
      bytes: raw.length,
    };
    const zip = Bun.gzipSync(raw);
    const packed = Buffer.from(Buffer.from(zip).toString("base64"));
    if (packed.length >= raw.length * 0.8) return plain;
    need(
      Buffer.from(
        Bun.gunzipSync(Buffer.from(packed.toString(), "base64")),
      ).equals(raw),
      "Invalid compressed edition",
    );
    write(base + ".txt", packed);
    return { ...plain, packed: integrity(packed), packedBytes: packed.length };
  };
  const items = products.map((p, i) => {
    const { name, kind, summary, area, counts } = lock.editions[i];
    return {
      name,
      kind,
      summary,
      area,
      counts,
      glyph: kind === "service" ? i : undefined,
      ...emit(p),
    };
  });
  const catalogue = {
    schema: 1,
    scope: "private-reference",
    items,
    suggestions: lock.config.suggestions,
    search: emit(search),
  };
  write("assets/guides/catalogue.json", json(catalogue));
  write("assets/guides/features.csv", matrix(products, false));
  write("assets/guides/api.csv", matrix(products, true));
  const css = Buffer.concat([
    asset("guides/guide.css"),
    asset("guides/atlas.css"),
  ]);
  const style = "assets/atlas-" + sha(css).slice(0, 12) + ".css";
  const module = asset("guides/atlas.js");
  const js = "assets/atlas-" + sha(module).slice(0, 12) + ".js";
  write(style, css);
  write(js, module);
  write("assets/guide.js", asset("guides/guide.js"));
  for (const ext of ["svg", "png"])
    write("assets/orb." + ext, asset("src/assets/favicon." + ext));
  for (const font of fonts)
    write("assets/fonts/" + font, asset("src/assets/fonts/" + font));
  const page = (title: string, body: string) =>
    '<!doctype html><html lang="en" data-theme="orb"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">' +
    "<title>" +
    escape(title) +
    '</title><link rel="icon" type="image/png" sizes="180x180" href="/assets/orb.png"><link rel="icon" type="image/svg+xml" sizes="any" href="/assets/orb.svg"><link rel="apple-touch-icon" href="/assets/orb.png">' +
    '<link rel="stylesheet" href="/' +
    style +
    '"><link rel="modulepreload" href="/assets/guide.js">' +
    fonts
      .filter((f) => f.endsWith("woff2"))
      .map(
        (f) =>
          '<link rel="preload" href="/assets/fonts/' +
          f +
          '" as="font" type="font/woff2" crossorigin>',
      )
      .join("") +
    '<script type="module" src="/' +
    js +
    '"></script></head><body><template id="catalogue">' +
    escape(JSON.stringify(catalogue)) +
    "</template>" +
    '<main id="atlas" tabindex="-1">' +
    body +
    '</main><div id="guide-status" role="status" aria-live="polite"></div></body></html>\n';
  const home = page("Normal | Product guides", landing(catalogue));
  write("index.html", home);
  write("products/index.html", home);
  for (const p of items)
    write(
      route(p).slice(1).split("?")[0],
      page(p.name + " " + p.tag + " | Normal", initialProduct(catalogue, p)),
    );
  for (const [file, bytes] of files)
    if (file.endsWith(".html")) {
      for (const [, path] of bytes
        .toString()
        .matchAll(/(?:href|src|action)="(\/[^"?]*)/g))
        need(files.has(path.slice(1)), "Missing internal resource " + path);
    }
  write(
    "inventory.json",
    json({
      schema: 1,
      scope: "private-reference",
      selection: sha(json(lock)),
      files: Object.fromEntries(
        [...files].map(([path, data]) => [path, sha(data)]),
      ),
    }),
  );
  const initial = [...files.entries()].filter(
    ([name]) =>
      name === "index.html" ||
      /^assets\/[^/]+$/.test(name) ||
      name.endsWith(".woff2"),
  );
  need(
    initial.reduce((n, [, b]) => n + b.length, 0) < 256 * 1024,
    "Landing page exceeds the initial transfer budget",
  );
  const total = [...files.values()].reduce((sum, b) => sum + b.length, 0);
  need(total < 25_000_000, "Site exceeds the private staging transfer budget");
  for (const [path, data] of files) {
    mkdirSync(resolve(dest, path, ".."), { recursive: true });
    writeFileSync(join(dest, path), data);
  }
  return lock;
}

if (import.meta.main) {
  const [mode, source, ...args] = Bun.argv.slice(2);
  need(
    (mode === "record" && args.length === 1) ||
      (mode === "build" && args.length === 2),
    "Use record INPUTS NEW_RECEIPT_DIR or build INPUTS ATLAS_LOCK NEW_SITE_DIR",
  );
  const lock = compile(
    resolve(source),
    resolve(args.at(-1)!),
    mode === "build" ? JSON.parse(readFileSync(args[0], "utf8")) : undefined,
  );
  console.log(
    mode === "build" ? "Verified private site" : "Proposed review receipt",
    lock.editions.length,
    "guides,",
    lock.search.rows,
    "searchable records. No publication.",
  );
}
