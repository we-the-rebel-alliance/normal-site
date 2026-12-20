import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildGuides, project, validate, sha } from "./guides.ts";
import { matchEdition, editionCache } from "../guides/guide.js";
import { createHash } from "node:crypto";
import { compose } from "./compose.ts";

const commit = "a".repeat(40);
const sample = {
  schema: 1,
  id: "example",
  name: "Example",
  tag: "v1.0.0",
  commit,
  features: [
    {
      id: "f",
      name: "List records",
      status: "Conditional",
      area: "Records",
      benefit: "Browse records",
      setup: "PRIVATE_SETUP_SENTINEL",
      operations: ["list"],
    },
  ],
  examples: [
    {
      feature: "f",
      title: "Read a record",
      benefit: "Find the right record",
      example: "Look up your order.",
      setup: "Sign in with a reader role.",
    },
  ],
  operations: [
    {
      id: "list",
      method: "GET",
      path: "/records",
      source:
        "https://github.com/example/example/blob/" + commit + "/main.ts#L2",
    },
  ],
  recipes: [
    {
      title: "Get started",
      steps: ["Private fixture"],
      check: "One match",
      code: "INTERNAL_SENTINEL",
    },
  ],
  interfaces: [{ area: "CLI", name: "list-records" }],
  unexpected: "NEVER_COPY",
};
const folders: string[] = [];
afterEach(() => {
  for (const t of folders.splice(0))
    rmSync(t, { recursive: true, force: true });
});
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), "guides-"));
  folders.push(dir);
  const bytes = JSON.stringify(sample);
  writeFileSync(join(dir, "example.json"), bytes);
  const pin = {
    id: sample.id,
    tag: sample.tag,
    commit,
    kind: "service",
    summary: "Look up orders.",
    sha256: sha(bytes),
  };
  const profile = {
    schema: 1,
    name: "Sample",
    theme: "graphite",
    heading: "A guide",
    intro: "Learn about records.",
    scope: "review",
    products: [pin],
  };
  return { dir, profile, out: join(dir, "out") };
}
test("checks reference integrity, lifecycle and evidence URLs", () => {
  validate(sample);
  for (const change of [
    (d) => (d.tag = "latest"),
    (d) => (d.id = "../x"),
    (d) => (d.features[0].status = "Planned"),
    (d) =>
      (d.operations[0].source =
        "https://github.com/example/example/blob/master/file"),
    (d) => (d.examples[0].feature = "other"),
    (d) => d.operations.push(d.operations[0]),
    (d) => (d.features[0].operations = []),
    (d) => (d.features[0].setup = ""),
    (d) => (d.recipes[0].steps = []),
    (d) => (d.recipes[0].operations = ["retired"]),
    (d) => (d.recipes[0].features = ["missing"]),
    (d) => (d.examples[0].status = "Released"),
  ] as ((a: any) => void)[]) {
    const d = structuredClone(sample);
    change(d);
    expect(() => validate(d)).toThrow();
  }
});
test("rejects unsupported release schemas before projection", () => {
  for (const change of [
    (d) => (d.schema = 2),
    (d) => (d.schema = "1"),
    (d) => (d.commit = "A".repeat(40)),
    (d) => (d.tag = "v1.0"),
    (d) => (d.id = "Example"),
    (d) => (d.features = []),
    (d) => (d.operations = []),
    (d) => delete d.recipes,
    (d) => (d.interfaces = {}),
  ] as ((d: any) => void)[]) {
    const d = structuredClone(sample);
    change(d);
    expect(() => validate(d)).toThrow();
  }
});

test("rejects unsupported profile schemas without writing output", () => {
  const { dir, profile } = fixture();
  const changes = [
    (p) => (p.schema = 2),
    (p) => (p.theme = "unknown"),
    (p) => (p.scope = "public"),
    (p) => (p.products = []),
    (p) => (p.products[0].kind = "project"),
    (p) => (p.products[0].sha256 = "ABC"),
  ] as ((p: any) => void)[];
  changes.forEach((change, index) => {
    const bad = structuredClone(profile);
    change(bad);
    const dest = join(dir, "invalid-" + index);
    expect(() => buildGuides(bad, dir, dest)).toThrow();
    expect(existsSync(dest)).toBe(false);
  });
});

test("customer build keeps limits and omits implementation fields", () => {
  const c = JSON.stringify(project(sample, "customer"));
  expect(c).toContain("Conditional");
  expect(c).toContain("reader role");
  for (const word of [
    "INTERNAL_SENTINEL",
    "NEVER_COPY",
    "PRIVATE_SETUP_SENTINEL",
    "Private fixture",
    "source",
    "/records",
    "commit",
    "github.com",
  ])
    expect(c).not.toContain(word);
  const d = structuredClone(sample);
  d.examples[0].setup = "";
  expect(() => project(d, "customer")).toThrow();
  d.examples[0].setup = "Approved requirement";
  d.examples[0].example = "https://github.com/example/private";
  expect(() => project(d, "customer")).toThrow();
});
test("rejects changed source, duplicate products and an unpinned edition", () => {
  for (const change of [
    (p) => p.products.push(p.products[0]),
    (p) => (p.products[0].sha256 = "0".repeat(64)),
    (p) => (p.products[0].tag = "v1.0.1"),
    (p) => (p.scope = "public"),
  ] as ((p: any) => void)[]) {
    const { dir, profile, out } = fixture();
    change(profile);
    expect(() => buildGuides(profile, dir, out)).toThrow();
  }
});
test("three profiles retain release data and resolve local routes without cross-brand state", () => {
  const { dir, profile, out } = fixture();
  let datum = "";
  for (const theme of ["graphite", "orb", "paper"]) {
    const path = join(out, theme);
    const build = { ...profile, theme, name: theme };
    const inv = buildGuides(build, dir, path);
    expect(inv).toEqual(buildGuides(build, dir, path + "2"));
    expect(() =>
      buildGuides({ ...build, scope: "customer" }, dir, path),
    ).toThrow();
    for (const [file, hash] of Object.entries(inv)) {
      const b = readFileSync(join(path, file));
      expect(sha(b)).toBe(hash);
      if (file.endsWith(".html")) {
        for (const [, url] of b.toString().matchAll(/(?:href|src)="(.*?)"/gu)) {
          expect(url.startsWith("/")).toBe(true);
          expect(inv[url.slice(1).split("?")[0]]).toBeTruthy();
        }
      }
    }
    const doc = readFileSync(
      join(path, "assets/guides/example-v1.0.0.json"),
      "utf8",
    );
    expect(doc).toContain("INTERNAL_SENTINEL");
    expect(doc).not.toContain("NEVER_COPY");
    if (datum) expect(doc).toBe(datum);
    datum = doc;
  }
});
test("every page uses its own profile's local tab and touch icons for both audiences", () => {
  const { dir, profile, out } = fixture();
  const unique = new Set<string>();
  for (const theme of ["graphite", "orb", "paper"]) {
    const icon =
      theme === "orb" ? "src/assets/favicon" : "guides/icons/" + theme;
    const url = (ext: string) => {
      const bytes = readFileSync(join(import.meta.dir, "..", icon + "." + ext));
      const name = "/assets/guide-" + sha(bytes).slice(0, 12) + "." + ext;
      unique.add(name);
      return name;
    };
    const svg = url("svg"),
      png = url("png");
    for (const scope of ["review", "customer"]) {
      const path = join(out, theme, scope);
      const files = buildGuides({ ...profile, theme, scope }, dir, path);
      expect(
        Object.keys(files)
          .filter((f) => /\.(svg|png)$/.test(f))
          .sort(),
      ).toEqual([svg.slice(1), png.slice(1)].sort());
      const buffer = readFileSync(join(path, png));
      expect([buffer.readUInt32BE(16), buffer.readUInt32BE(20)]).toEqual([
        180, 180,
      ]);
      for (const file of Object.keys(files).filter((f) =>
        f.endsWith(".html"),
      )) {
        const head = readFileSync(join(path, file), "utf8").split("</head>")[0];
        expect(head).toContain(
          `rel="icon" type="image/svg+xml" sizes="any" href="${svg}"`,
        );
        expect(head).toContain(
          `rel="icon" type="image/png" sizes="180x180" href="${png}"`,
        );
        expect(head).toContain(
          `rel="apple-touch-icon" sizes="180x180" href="${png}"`,
        );
      }
    }
  }
  expect(unique.size).toBe(6);
});
test("brand overlays and editorial content are text", () => {
  const { dir, profile, out } = fixture();
  profile.products[0].summary = '<script src="bad"></script>';
  buildGuides(profile, dir, out);
  expect(
    readFileSync(join(out, "products/example/index.html"), "utf8"),
  ).toContain("&lt;script");
});
test("the optional apex composition accepts customer-only builds and preserves the main site", () => {
  const { dir, profile, out } = fixture();
  expect(() => compose(profile, dir, out)).toThrow();
  const files = compose({ ...profile, scope: "customer" }, dir, out);
  expect(files["privacy/index.html"]).toBeTruthy();
  expect(files["products/example/v1.0.0/index.html"]).toBeTruthy();
  for (const path of ["index.html", "index.md", "sitemap.xml", "llms.txt"])
    expect(readFileSync(join(out, path), "utf8")).toContain("/products/");
  for (const file of Object.keys(files).filter((f) => f.endsWith(".html")))
    expect(readFileSync(join(out, file), "utf8")).not.toContain("<!-- product-guides-link -->");
  for (const path of Object.keys(files))
    expect(
      readFileSync(join(out, path)).includes(Buffer.from("INTERNAL_SENTINEL")),
    ).toBe(false);
});

test("static routes bind the edition and retain the notice with scripts disabled", () => {
  const { dir, profile, out } = fixture();
  const products = [{ ...profile.products[0], notice: "Reference only" }];
  buildGuides({ ...profile, products }, dir, out);
  const html = readFileSync(
    join(out, "products/example/v1.0.0/index.html"),
    "utf8",
  );
  expect(html).toContain('data-tag="v1.0.0"');
  expect(html).toContain("Reference only");
  expect(html).not.toContain("PRIVATE_SETUP_SENTINEL");
});

test("first paint includes working navigation, a bounded shell and the correct product notice", () => {
  const { dir, profile, out } = fixture();
  buildGuides(profile, dir, out);
  const bytes = (file: string) => readFileSync(join(out, file));
  const html = bytes("index.html").toString();
  expect(html).toContain('<article class="card">');
  expect(html).toContain("/products/example/v1.0.0/index.html?view=features");
  expect(html).toContain('<template id="catalogue">');
  expect(html).not.toContain("INTERNAL_SENTINEL");
  const route = bytes("products/example/index.html").toString();
  expect(route).toContain('<section class="product">');
  expect(route).toContain("<h1>Example</h1>");
  const shell = Array.from(
    html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g),
    (m) => m[1],
  );
  const total = [...new Set(shell)].reduce(
    (n, file) => n + bytes(file).length,
    Buffer.byteLength(html),
  );
  expect(total).toBeLessThan(200 * 1024);
});

test("recognises exact guide paths and ignores unrelated destinations", () => {
  const product = { id: "example", tag: "v1.0.0" };
  const c = { items: [product] };
  expect(matchEdition(c, "/products/index.html")).toBeNull();
  for (const path of [
    "/products/example/",
    "/products/example/v1.0.0/index.html",
  ])
    expect(matchEdition(c, path)).toBe(product);
  for (const path of [
    "/",
    "/products/example/v2.0.0/",
    "/products/example/v1.0.0/full",
    "/privacy/",
    "/assets/guides/example-v1.0.0.json",
  ])
    expect(matchEdition(c, path)).toBeUndefined();
});

test("the small transfer copy is exactly the approved audience JSON", async () => {
  for (const scope of ["review", "customer"]) {
    const { dir, profile, out } = fixture();
    const d = structuredClone(sample);
    d.examples[0].example = "A repeated review example. ".repeat(120);
    const bytes = JSON.stringify(d);
    writeFileSync(join(dir, "example.json"), bytes);
    profile.products[0].sha256 = sha(bytes);
    buildGuides({ ...profile, scope }, dir, out);
    const load = (file: string) => readFileSync(join(out, file));
    const [item] = JSON.parse(
      load("assets/guides/catalogue.json").toString(),
    ).items;
    const raw = load("assets/guides/example-v1.0.0.json");
    const packed = load("assets/guides/example-v1.0.0.txt");
    expect(packed.length).toBeLessThan(raw.length);
    expect(item.packedBytes).toBe(packed.length);
    expect(
      Buffer.from(
        Bun.gunzipSync(Buffer.from(packed.toString(), "base64")),
      ).equals(raw),
    ).toBe(true);
    let requests = 0;
    const fetchEdition = editionCache(
      async (path: string, opts: RequestInit) => {
        requests++;
        const body = load(path);
        expect(opts.integrity).toBe(
          "sha256-" + createHash("sha256").update(body).digest("base64"),
        );
        return new Response(body);
      },
    );
    const first = fetchEdition(item);
    const next = fetchEdition(item);
    expect(first).toBe(next);
    expect(await first).toEqual(JSON.parse(raw.toString()));
    await fetchEdition(item);
    expect(requests).toBe(1);
    if (scope === "customer")
      expect(raw.toString()).not.toContain("INTERNAL_SENTINEL");
  }
});

test("failed, stale and evicted editions are fetched again", async () => {
  const p = { id: "example", tag: "v1.0.0" };
  let attempts = 0;
  const load = editionCache(async (url: string) => {
    attempts++;
    if (attempts === 1) return new Response(null, { status: 404 });
    const id = url.split("/").pop()!.split("-")[0];
    return Response.json({ id, tag: attempts === 2 ? "v2.0.0" : p.tag });
  });
  await expect(load(p)).rejects.toThrow("Missing file");
  await expect(load(p)).rejects.toThrow("Mismatched edition");
  expect(await load(p)).toEqual(p);
  for (let n = 0; n < 6; n++) await load({ ...p, id: "example" + n });
  await load(p);
  expect(attempts).toBe(10);
});
