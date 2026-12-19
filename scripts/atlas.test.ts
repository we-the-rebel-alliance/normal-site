import { afterEach, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile, prepare } from "./atlas";
import { hostCompatibility, type Row } from "./atlas-data";
import { checkGuide, pluginNotice } from "../guides/atlas.js";
const services = [
  "orchard",
  "basket",
  "ledger",
  "audio",
  "passage",
  "notes",
  "dispatch",
  "sorter",
];
import { sha } from "./guides";
import { record, route } from "../guides/atlas.js";

const temp: string[] = [];
afterEach(() => {
  for (const path of temp.splice(0))
    rmSync(path, { recursive: true, force: true });
});
const commit = "a".repeat(40),
  tag = "v1.0.0";
const read = (path: string) => readFileSync(path, "utf8");
const doc = (path: string) => JSON.parse(read(path));
const write = (path: string, data: unknown) =>
  writeFileSync(path, JSON.stringify(data));
// Synthetic release fixtures only. No private producer files or cross-repository access.
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "normal-atlas-"));
  temp.push(root);
  const input = join(root, "inputs"),
    lock = join(root, "lock"),
    out = join(root, "site");
  mkdirSync(join(input, "plugins/content"), { recursive: true });
  mkdirSync(join(input, "plugins/editions"), { recursive: true });
  write(join(input, "collection.json"), {
    owner: "example-owner",
    hostKey: "client",
    services,
    runtime: "orchard",
    catalogue: "sample-reviews",
    suggestions: [["Find an order", "orders"]],
  });
  write(join(input, "input-provenance.json"), [
    ...services.map((id) => [id, commit, tag]),
    ["sample-reviews", commit, null],
  ]);
  write(join(input, "orchard.release.json"), {
    tag,
    commit,
    engine: { version: "2.0.0" },
  });
  for (const id of services) {
    const name = id[0].toUpperCase() + id.slice(1);
    const base =
      "https://github.com/example-owner/" + id + "/blob/" + commit + "/";
    const feature = {
      id: "read",
      name: "Read an order",
      area: "Orders",
      benefit: "See delivery times",
      sample: "Check an order",
      status: "Released",
      operations: ["get"],
    };
    const op = {
      id: "get",
      method: "GET",
      path: "/orders",
      source: "src/orders.rs#L11",
    };
    const recipe = {
      id: "verify",
      title: "Confirm delivery",
      steps: ["Read the date"],
      features: ["read"],
      operations: ["get"],
      sources: ["README.md"],
    };
    const d = {
      base,
      service: {
        name,
        commit,
        release: tag,
        description: "Private <copy> & examples",
      },
      evidence: { commit, tag },
      features: { read: feature },
      operations: { get: op },
      examples: [{ ...feature, title: feature.name }],
      interfaces: [
        { name: "orders list", group: "CLI", source: "src/cli.rs#L1" },
      ],
      routes: [{ ...op, id: "view", path: "/orders/page" }],
      recipes: [recipe],
      journeys: [
        {
          title: "Where is my package?",
          flow: ["Read the order"],
          ids: ["read"],
          op: "get",
          recipe: "verify",
        },
      ],
      roadmap: {
        release: tag,
        entries: [
          {
            title: "Upcoming idea",
            benefit: "Plan next steps",
            status: "Requested",
            ref: "issues/4",
          },
        ],
      },
    };
    if (id === "orchard" || id === "basket") {
      const extra = ["In release", "Merged"].map((availability, i) => ({
        group: "Other paths",
        route: i ? "GET /later" : "GET /now",
        link: base + "src/cli.rs#L1",
        availability,
      }));
      write(join(input, id + ".extra.json"), { ...d, routes: [], extra });
      write(join(input, id + ".json"), {
        id,
        name,
        tag,
        commit,
        schema: 1,
        features: [feature],
        recipes: [recipe],
        examples: [
          {
            feature: feature.id,
            title: feature.name,
            benefit: feature.benefit,
            example: feature.sample,
          },
        ],
        operations: [{ ...op, source: base + op.source }],
        interfaces:
          id === "orchard"
            ? extra.map((x) => ({
                name: x.route,
                area: x.group,
                source: x.link,
              }))
            : [
                {
                  name: "orders list",
                  area: "CLI",
                  source: base + "src/cli.rs#L1",
                },
              ],
      });
    } else write(join(input, id + ".json"), d);
  }
  const reviews: Row = {};
  const fingerprint = (v: any) =>
    sha(
      JSON.stringify(v, (_key, x) =>
        x && typeof x === "object" && !Array.isArray(x)
          ? Object.fromEntries(
              Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)),
            )
          : x,
      ),
    );
  for (const kind of ["private", "public"]) {
    const slug = kind + "-example";
    const story = {
      slug,
      title: "Sample " + kind,
      area: "Orders",
      goal: "Confirm a date",
      benefit: "Track delivery",
      setup: "Sign in",
      prompt: "Read the order",
      check: "Compare the date",
      methods: "list",
      more: "list Read orders~list See dates",
    };
    writeFileSync(
      join(input, "plugins/content/" + kind + ".psv"),
      Object.keys(story).join("|") +
        "\n" +
        Object.values(story).join("|") +
        "\n",
    );
    const cap = {
      methods: { list: { class: "read" } },
      actions: [{ id: "lookup" }],
      sources: [],
      events: {},
      plugin: { host: { client: ">=1.0.0 <2.0.0" } },
    };
    const edition = {
      tag,
      sha: commit,
      digest: "b".repeat(64),
      date: "2026-01-01",
      bundle: "Fixture",
      surface: { methods: { list: "read" } },
      capabilities: cap,
      skills: [],
      source: {
        docs: ["README.md"],
        handlers: {},
        registration: "src/example.ts#L11",
        lines: { list: 34 },
      },
      manifest: fingerprint(cap),
    };
    const plugin = {
      private: kind === "private",
      repo: slug + "-plugin",
      head: { prs: [] },
      editions: [
        edition,
        {
          tag: "v0.9.0",
          sha: commit,
          digest: "c".repeat(64),
          surface: null,
          date: "2025-12-01",
        },
      ],
    };
    reviews[slug] = fingerprint([
      {
        ...story,
        more: [
          { key: "list", label: "Read orders" },
          { key: "list", label: "See dates" },
        ],
      },
      plugin,
    ]);
    write(join(input, "plugins/editions/" + slug + ".json"), plugin);
  }
  write(join(input, "plugins/content/reviews.json"), reviews);
  return { input, out, lock };
}

test("complete reference replay verifies every output and separates private evidence", () => {
  const { input, lock, out } = fixture();
  compile(input, lock);
  const pin = doc(join(lock, "atlas.lock.json"));
  expect(pin.editions).toHaveLength(10);
  expect(pin.hosted).toBe(false);
  compile(input, out, pin);
  const inventory = doc(join(out, "inventory.json"));
  expect(inventory.scope).toBe("private-reference");
  for (const [name, value] of Object.entries(inventory.files))
    expect(sha(readFileSync(join(out, name)))).toBe(value);
  const html = read(join(out, "index.html"));
  expect(html).toContain("noindex,nofollow");
  expect(html).toContain("Private &lt;copy&gt; &amp; examples");
  expect(html).not.toContain("<copy>");
  expect(html).not.toMatch(
    /<script[^>]+src="https?:|atlas.lock.json|input-provenance.json|reviews.json|\.psv/,
  );
  expect(html).toContain("orb.svg");
  expect(html).toContain("InterVariable-Latin.woff2");
  expect(existsSync(join(out, "atlas.lock.json"))).toBe(false);
  const index = doc(join(out, "assets/guides/search-v1.json"));
  const catalogue = doc(join(out, "assets/guides/catalogue.json"));
  expect(index.rows.length).toBe(pin.search.rows);
  const products = catalogue.items.map((p: Row) => {
    expect(existsSync(join(out, route(p).split("?")[0]))).toBe(true);
    return doc(join(out, "assets/guides/" + p.id + "-" + p.tag + ".json"));
  });
  for (const r of index.rows) {
    const d = products[r.product];
    expect(record(d, d, r.view, d[r.view][r.index], true)).toContain(r.title);
  }
  expect(read(join(out, "assets/guides/features.csv"))).toContain(
    "Read an order",
  );
  const api = read(join(out, "assets/guides/api.csv"));
  expect(api).toContain("/orders/page");
  expect(api).toContain("/now");
  expect(api).not.toContain("/later");
  expect(
    products[0].interfaces.some((row: Row) => row.availability === "Merged"),
  ).toBe(true);
  expect(api).toContain("src/example.ts#L11");
  const plugin = products.find((p: Row) => p.id === "private-example-plugin");
  expect(plugin.inRange).toBe(false);
  expect(plugin.operations[0].declaration).toEndWith("/package.json#L34");
  expect(record(plugin, plugin, "releases", plugin.releases[1])).toContain(
    "release evidence only",
  );
  expect(() => compile(input, out, pin)).toThrow("fresh destination");
});

test("replay rejects changed guide content or renderer before writing", () => {
  const { input, lock, out } = fixture();
  compile(input, lock);
  const pin = doc(join(lock, "atlas.lock.json"));
  expect(() =>
    compile(input, out, { ...pin, renderer: "0".repeat(64) }),
  ).toThrow("Reviewed guide");
  const path = join(input, "ledger.json"),
    changed = doc(path);
  changed.features.read.benefit = "New copy";
  write(path, changed);
  expect(() => compile(input, out, pin)).toThrow("Reviewed guide");
  expect(existsSync(out)).toBe(false);
});
test("rejects stale releases, incomplete references and unreviewed plugin changes", () => {
  const { input } = fixture();
  const cases: [string, (r: any) => void][] = [
    ["orchard.release.json", (d) => (d.commit = "c".repeat(40))],
    ["orchard.extra.json", (d) => (d.features.read.status = "Limited")],
    ["basket.extra.json", (d) => (d.service.commit = "c".repeat(40))],
    ["basket.json", (d) => (d.candidate = true)],
    ["notes.json", (d) => (d.roadmap.release = "v0.1.0")],
    ["passage.json", (d) => (d.journeys[0].op = "missing")],
    ["ledger.json", (d) => (d.routes[0].id = "get")],
    ["dispatch.json", (d) => (d.routes[0].source = "../other")],
    ["sorter.json", (d) => (d.features.read.operations = [])],
    ["audio.json", (d) => (d.evidence.tag = "v0.1.0")],
    ["plugins/editions/public-example.json", (d) => (d.private = true)],
    ["plugins/editions/private-example.json", (d) => d.editions.pop()],
    ["plugins/content/reviews.json", (d) => delete d["private-example"]],
    ["input-provenance.json", (d) => d.pop()],
  ];
  for (const [name, mutate] of cases) {
    const path = join(input, name),
      original = read(path);
    const data = JSON.parse(original);
    mutate(data);
    write(path, data);
    expect(() => prepare(input)).toThrow();
    writeFileSync(path, original);
  }
  write(join(input, "plugins/editions/extra.json"), {});
  expect(() => prepare(input)).toThrow("plugin files");
});

test("review and rendering accept pinned upstream code and release-specific links", () => {
  const { input } = fixture();
  const file = join(input, "ledger.json");
  const d = doc(file);
  const repo = "https://github.com/example-owner/ledger";
  const upstream =
    "https://github.com/example-upstream/lib/blob/" +
    "b".repeat(40) +
    "/src/order.ts#L3-L9";
  d.journeys[0].sources = ["docs/orders.md", upstream];
  d.operations.get.links = [
    ["Implementation", upstream],
    ["Discussion", "issues/4"],
  ];
  d.routes[0].declaration = "src/page.rs#L8";
  d.interfaces[0].links = [["Review", repo + "/pull/9"]];
  d.roadmap.master = "c".repeat(40);
  d.roadmap.entries[0].paths = [
    { method: "GET", path: "/status", source: "src/status.rs#L4" },
  ];
  d.roadmap.entries.push({
    title: "Release",
    evidence: repo + "/releases/tag/" + tag,
  });
  write(file, d);
  const guide = prepare(input).products.find((p: Row) => p.id === "ledger")!;
  expect(guide.journeys[0].sources).toEqual([
    d.base + "docs/orders.md",
    upstream,
  ]);
  expect(guide.routes[0].declaration).toBe(d.base + "src/page.rs#L8");
  expect(guide.operations[0].links[1][1]).toBe(repo + "/issues/4");
  expect(record(guide, guide, "operations", guide.operations[0])).toContain(
    upstream,
  );
  expect(guide.roadmap[0].paths[0].source).toContain(
    "/blob/" + d.roadmap.master + "/",
  );
  expect(guide.roadmap[1].review).toBe(repo + "/releases/tag/" + tag);
  const preview = {
    ...guide,
    kind: "plugin",
    roadmap: [
      { title: "Development", review: repo + "/tree/" + d.roadmap.master },
    ],
  };
  expect(() => checkGuide(preview)).not.toThrow();
});

test("unsupported destinations cannot enter a proposed review receipt", () => {
  const { input } = fixture();
  const outside = "https://example.test/guide";
  const repo = "https://github.com/example-owner/ledger";
  const cases: [string, (d: Row) => void][] = [
    ["ledger", (d) => (d.journeys[0].sources = [outside])],
    ["ledger", (d) => (d.operations.get.links = [["Guide", outside]])],
    ["ledger", (d) => (d.interfaces[0].declaration = outside)],
    ["ledger", (d) => (d.routes[0].links = [["Guide", repo + "/wiki"]])],
    [
      "ledger",
      (d) => (d.operations.get.declaration = repo + "/blob/main/src/a.rs"),
    ],
    ["ledger", (d) => (d.routes[0].declaration = "docs/../README.md")],
    [
      "ledger",
      (d) => (d.interfaces[0].links = [["Issue", "issues/1", "extra"]]),
    ],
    [
      "ledger",
      (d) =>
        (d.roadmap.entries[0].ref =
          "https://github.com/example-owner/other/pull/2"),
    ],
    [
      "ledger",
      (d) => (d.roadmap.entries[0].ref = repo + "/releases/tag/v0.9.0"),
    ],
    [
      "ledger",
      (d) => {
        d.roadmap.master = commit;
        d.roadmap.entries[0].paths = [{ source: outside }];
      },
    ],
    ["basket", (d) => (d.operations[0].links = [["Guide", outside]])],
    ["basket", (d) => (d.interfaces[0].links = [["Guide", outside]])],
    ["orchard.extra", (d) => (d.operations.get.links = [["Guide", outside]])],
  ];
  for (const [name, change] of cases) {
    const file = join(input, name + ".json");
    const original = read(file);
    const d = JSON.parse(original);
    change(d);
    write(file, d);
    expect(() => prepare(input)).toThrow(/destination|evidence link/);
    writeFileSync(file, original);
  }
});

test("the browser independently checks every external link type", () => {
  const { input } = fixture();
  const d = prepare(input).products[0];
  const href = "https://example.test/guide";
  const invalid = (view: string, fields: Row) => {
    const row = { ...d[view][0], ...fields };
    expect(() => record(d, d, view, row)).toThrow("destination");
  };
  for (const view of ["operations", "routes", "interfaces"]) {
    invalid(view, { source: href });
    invalid(view, { declaration: href });
    invalid(view, { links: [["Details", href]] });
  }
  for (const view of ["journeys", "recipes"])
    invalid(view, { sources: [href] });
  invalid("features", { source: href });
  invalid("roadmap", { review: href });
  invalid("roadmap", { paths: [{ source: href }] });
  for (const docs of [
    href,
    d.repository + "/tree/main/docs",
    d.repository + "/tree/" + "f".repeat(40) + "/docs",
  ])
    expect(() => checkGuide({ ...d, docs })).toThrow("destination");
  expect(() => checkGuide({ ...d, repository: href, docs: null })).toThrow(
    "destination",
  );
  const plugin = prepare(input).products.at(-1)!;
  expect(() =>
    record(plugin, plugin, "releases", { ...plugin.releases[0], source: href }),
  ).toThrow("destination");
});

test("range checks never promise deployment or current catalogue coverage", () => {
  for (const [spec, expected] of [
    [">=3.0.4 <3.1.0", true],
    [">=3.0.1 <3.0.4", false],
    ["unknown", null],
    [null, null],
    [">=3.1.0 <3.0.4", null],
  ] as const) {
    const report = hostCompatibility("3.0.4", spec);
    expect(report.inRange).toBe(expected);
    const text = pluginNotice({ ...report, runtime: "3.0.4", tag });
    expect(text).toContain("Standalone plugin");
    expect(text).toContain("unverified");
    expect(text).toContain("Newer releases may exist");
  }
});
