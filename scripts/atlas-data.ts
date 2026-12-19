/** Adapters for private, reviewed inputs. Only the renderer owns executable files. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { checkGuide, destination } from "../guides/atlas.js";
import { sha, validate } from "./guides";

export type Row = Record<string, any>;

const commit = /^[a-f0-9]{40}$/;
const digest = /^[a-f0-9]{64}$/;
const tag = /^v\d+\.\d+\.\d+$/;
export function need(value: unknown, why: string): asserts value {
  if (!value) throw Error(why);
}
function sameMembers(a: string[], b: string[], what: string) {
  need(
    JSON.stringify([...a].sort()) === JSON.stringify([...b].sort()),
    "Inventory mismatch: " + what,
  );
}
function source(url: string) {
  return destination(url);
}
function refs(ids: string[] | undefined, list: Row[], kind: string) {
  if (!ids) return;
  need(
    Array.isArray(ids) && ids.every((v) => list.some((x) => x.id === v)),
    "Missing " + kind + " reference",
  );
}
const entries = (obj: Row) => Object.entries(obj) as [string, Row][];
function dictionary(obj: Row) {
  return entries(obj).map(([id, row]) => {
    need(id === row.id, "Changed record ID " + id);
    return row;
  });
}
function reviewLink(repo: string, value: string) {
  if (value == null) return;
  const href = value.startsWith("https://") ? value : repo + "/" + value;
  return destination(href, "review", { repository: repo });
}

function serviceGuide(
  id: string,
  raw: Row,
  extra: Row,
  org: string,
  runtime: boolean,
): Row {
  const portable = raw !== extra;
  const meta = extra.service;
  const repo = org + id;
  const linked = (file: string) => {
    need(typeof file === "string" && file, "Missing source path");
    return source(extra.base + file);
  };
  need(
    meta.name.toLowerCase() === id &&
      commit.test(meta.commit) &&
      extra.base === repo + "/blob/" + meta.commit + "/" &&
      !extra.evidence?.candidate &&
      !raw.candidate,
    "Wrong release source for " + id,
  );
  if (extra.evidence?.tag)
    need(
      extra.evidence.tag === meta.release &&
        extra.evidence.commit === meta.commit,
      "Mixed evidence for " + id,
    );
  let d: Row;
  if (portable) {
    need(
      raw.id === id &&
        raw.tag === meta.release &&
        (runtime || raw.commit === meta.commit),
      "Mixed editions for " + id,
    );
    sameMembers(
      raw.features.map((r: Row) => r.id),
      Object.keys(extra.features),
      id + " features",
    );
    sameMembers(
      raw.operations.map((r: Row) => r.id),
      Object.keys(extra.operations),
      id + " operations",
    );
    sameMembers(
      raw.recipes.map((r: Row) => r.id),
      extra.recipes.map((r: Row) => r.id || r.slug),
      id + " cookbooks",
    );
    // The portable runtime export uses the release tag. The implementation snapshot
    // may use the reviewed source commit just before the release metadata change.
    d = { ...raw };
    d.features = raw.features.map((r: Row) => {
      const x = extra.features[r.id];
      need(x.status === r.status, "Feature status changed for " + r.id);
      return {
        ...r,
        sample: x.sample || x.example,
        developer: x.developer,
        check: x.check,
        source:
          x.evidence === repo + "/releases/tag/" + raw.tag
            ? x.evidence
            : x.evidence
              ? reviewLink(repo, x.evidence)
              : x.source
                ? linked(x.source)
                : undefined,
      };
    });
    d.operations = raw.operations.map((r: Row) => {
      const x = extra.operations[r.id];
      need(
        x.path === r.path && x.method === r.method,
        "Operation changed for " + r.id,
      );
      return {
        ...x,
        ...r,
        links: x.links ?? r.links,
      };
    });
  } else {
    d = {
      schema: 1,
      id,
      name: meta.name,
      tag: meta.release,
      commit: meta.commit,
      features: dictionary(extra.features).map((f) => ({
        ...f,
        source: f.source ? linked(f.source) : undefined,
      })),
      examples: extra.examples.map((e: Row) => ({
        feature: e.id,
        title: e.title,
        benefit: e.benefit,
        example: e.sample,
        setup: e.setup,
        status: e.status,
      })),
      operations: dictionary(extra.operations).map((op) => ({
        ...op,
        source: linked(op.source),
      })),
      interfaces: extra.interfaces.map((i: Row) => ({
        ...i,
        area: i.group,
        note: i.description,
        source: linked(i.source),
      })),
      recipes: extra.recipes.map((r: Row) => ({
        ...r,
        check: r.verify,
        setup: r.needs,
      })),
    };
    sameMembers(
      d.examples.map((e: Row) => e.feature),
      Object.keys(extra.features),
      id + " examples",
    );
  }
  validate(d);
  need(
    new Set(d.recipes.map((r: Row) => r.id)).size === d.recipes.length,
    "Duplicate cookbook",
  );
  d.kind = "service";
  d.repository = repo;
  d.sourceCommit = meta.commit;
  d.summary = meta.description;
  d.setup = meta.prerequisite;
  d.docs = repo + "/tree/" + meta.commit + "/docs";
  d.recipes = d.recipes.map((row: Row) => {
    const original = extra.recipes.find(
      (r: Row) => (r.id || r.slug) === row.id,
    );
    return {
      ...row,
      sources: row.source
        ? [source(row.source)]
        : (original.sources || []).map(linked),
    };
  });
  // Keep the entire interface inventory. Only evidenced, released supplemental
  // routes belong in the cross-product API matrix.
  if (runtime) {
    need(
      extra.extra.length === d.interfaces.length,
      "Runtime interface count changed",
    );
    d.interfaces = d.interfaces.map((r: Row, i: number) => {
      const x = extra.extra[i];
      need(
        r.name === x.route &&
          r.source === x.link &&
          r.area === x.group &&
          x.availability,
        "Mixed runtime interface editions",
      );
      return { ...r, availability: x.availability };
    });
    d.routes = d.interfaces
      .filter(
        (r: Row) => r.area === "Other paths" && r.availability === "In release",
      )
      .map((r: Row, i: number) => {
        const [method, ...path] = r.name.split(" ");
        return {
          method,
          path: path.join(" "),
          id: "Supplemental route " + (i + 1),
          description: r.note,
          source: r.source,
        };
      });
  } else {
    d.routes = extra.routes.map((r: Row) => ({
      ...r,
      source: linked(r.source),
    }));
    if (portable)
      sameMembers(
        d.routes.map((r: Row) => r.method + " " + r.path),
        d.interfaces
          .filter((r: Row) => r.area === "Additional routes")
          .map((r: Row) => r.name),
        "supplemental routes",
      );
  }
  const all = [...d.operations, ...d.routes];
  need(
    new Set(all.map((r) => r.id)).size === all.length &&
      d.routes.every((r: Row) => r.id && r.method && r.path && r.source),
    "Incomplete route inventory",
  );
  const reference = (url: string) =>
    url.startsWith("https://") ? source(url) : linked(url);
  for (const row of [...all, ...d.interfaces]) {
    if (row.declaration != null) row.declaration = reference(row.declaration);
    if (row.links != null)
      row.links = row.links.map((pair: string[]) => {
        need(Array.isArray(pair) && pair.length === 2, "Invalid evidence link");
        return [pair[0], reviewLink(repo, pair[1])];
      });
  }
  d.journeys = extra.journeys.map((row: Row) => ({
    ...row,
    sources: row.sources?.map(reference),
  }));
  for (const j of d.journeys) {
    refs(j.ids, d.features, "feature");
    if (j.op) refs([j.op], d.operations, "operation");
    if (j.recipe) refs([j.recipe], d.recipes, "cookbook");
    need(j.title && j.flow?.length, "Empty workflow");
  }
  const plan = extra.roadmap;
  if (!Array.isArray(plan))
    need(plan.release === d.tag, "Wrong baseline for roadmap");
  d.roadmap = (Array.isArray(plan) ? plan : plan.entries).map((r: Row) => ({
    title: r.title || r.heading,
    area: r.area,
    status: r.status,
    benefit: r.benefit,
    reviewed: plan.reviewed || meta.reviewed,
    related: r.related || r.relatedNow,
    review:
      r.evidence === repo + "/releases/tag/" + d.tag
        ? r.evidence
        : reviewLink(repo, r.ref || r.evidence),
    today: r.today,
    paths: r.paths?.map((p: Row) => ({
      ...p,
      source: source(repo + "/blob/" + plan.master + "/" + p.source),
    })),
  }));
  return d;
}

// Matches the catalogue producer's reviewed Python JSON encoding, including numeric keys.
function canonical(v: any): string {
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  if (v && typeof v === "object")
    return (
      "{" +
      Object.keys(v)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(v[k]))
        .join(",") +
      "}"
    );
  return JSON.stringify(v);
}
// A range is a manifest fact, never evidence of an installed integration.
// Unknown host keys or unfamiliar range forms must stay explicitly unverified.
export function hostCompatibility(runtime: string, declared: unknown) {
  const range = typeof declared === "string" ? declared.trim() : null;
  if (!range || !/^>=\d+\.\d+\.\d+ <\d+\.\d+\.\d+$/.test(range))
    return { range, inRange: null };
  const [lower, upper] = range.split(" ");
  if (Bun.semver.order(lower.slice(2), upper.slice(1)) >= 0)
    return { range, inRange: null };
  return { range, inRange: Bun.semver.satisfies(runtime, range) };
}
export function pluginGuide(
  row: Row,
  story: Row,
  restricted: boolean,
  review: string,
  runtime: string,
  org: string,
  hostKey?: string,
): Row {
  const id = story.slug + "-plugin";
  need(
    /^[a-z0-9][a-z0-9-]*-plugin$/.test(id) &&
      row.repo === id &&
      row.private === restricted,
    "Wrong plugin or visibility: " + id,
  );
  const more = story.more.split("~").map((pair: string) => {
    const [key, ...label] = pair.split(" ");
    need(label.length, "Empty method label");
    return { key, label: label.join(" ") };
  });
  need(
    sha(canonical([{ ...story, more }, row])) === review,
    "Unreviewed plugin data: " + id,
  );
  const selected = row.editions[0];
  const cap = selected.capabilities;
  const tags = new Set();
  for (const e of row.editions) {
    need(
      tag.test(e.tag) &&
        !tags.has(e.tag) &&
        commit.test(e.sha) &&
        digest.test(e.digest),
      "Invalid plugin edition: " + id,
    );
    tags.add(e.tag);
  }
  need(sha(canonical(cap)) === selected.manifest, "Changed manifest: " + id);
  sameMembers(
    Object.keys(cap.methods),
    Object.keys(selected.source.lines),
    id + " declarations",
  );
  const methods = story.methods.split(" ");
  for (const name of [...methods, ...more.map((m: Row) => m.key)])
    need(
      cap.methods[name] &&
        cap.methods[name].effect !== "deny" &&
        !name.includes("*"),
      "Unusable example: " + id,
    );
  const repo = org + id;
  const linked = (file: string) =>
    source(repo + "/blob/" + selected.sha + "/" + file);
  const manifest = linked("package.json");
  const operations = entries(cap.methods).map(([name, spec]) => {
    const handler = selected.source.handlers[name];
    const declaration = source(manifest + "#L" + selected.source.lines[name]);
    return {
      id: name,
      path: name,
      method: spec.class,
      description: spec.description,
      effect: spec.effect,
      source: linked(handler || selected.source.registration),
      registration: !handler,
      declaration,
      contract: spec,
    };
  });
  const interfaces: Row[] = [];
  for (const [area, rows] of [
    ["Action", cap.actions],
    ["Source", cap.sources],
  ] as const)
    for (const spec of rows)
      interfaces.push({
        area,
        name: spec.id,
        contract: spec,
        source: manifest,
      });
  for (const [area, obj] of [
    ["Event", cap.events],
    ["Setting", cap.options?.properties],
    ["Account", cap.accounts],
  ] as const)
    for (const [name, spec] of Object.entries(obj || {}))
      interfaces.push({ area, name, contract: spec, source: manifest });
  for (const file of [...selected.source.docs, ...selected.skills])
    interfaces.push({
      area: "Documentation",
      name: file,
      source: linked(file),
    });
  const { range, inRange } = hostCompatibility(
    runtime,
    hostKey ? cap.plugin?.host?.[hostKey] : null,
  );
  const examples = [
    {
      title: story.goal,
      benefit: story.benefit,
      example: story.prompt,
      setup: story.setup,
      status: "Conditional",
    },
  ];
  const features = [
    { name: story.goal, operations: methods },
    ...more.map((f: Row) => ({ name: f.label, operations: [f.key] })),
  ].map((f) => ({
    ...f,
    area: story.area,
    status: "Conditional",
    setup: story.setup,
  }));
  const recipes = [
    {
      title: story.goal,
      setup: story.setup,
      steps: [story.prompt],
      check: story.check,
      operations: methods,
    },
  ];
  const roadmap = row.head.prs.map((pr: Row) => ({
    title: pr.title,
    status: "Under review",
    review: reviewLink(repo, "pull/" + pr.number),
  }));
  for (const [area, changes] of Object.entries(row.head.changes || {})) {
    need(
      commit.test(row.head.sha) && Array.isArray(changes),
      "Invalid development snapshot",
    );
    roadmap.push({
      title: area,
      status: "Development",
      benefit: changes.join(", "),
      review: repo + "/tree/" + row.head.sha,
    });
  }
  for (const preview of row.previews || [])
    roadmap.push({ title: preview, status: "Preview" });
  return {
    id,
    name: story.title,
    kind: "plugin",
    repository: repo,
    area: story.area,
    tag: selected.tag,
    commit: selected.sha,
    summary: story.benefit,
    setup: story.setup,
    docs: repo + "/tree/" + selected.sha + "/docs",
    visibility: restricted ? "Private" : "Public",
    examples,
    features,
    operations,
    interfaces,
    recipes,
    runtime,
    range,
    inRange,
    package: selected.package,
    accounts: selected.surface.accounts,
    releases: row.editions.map((e: Row) => ({
      tag: e.tag,
      date: e.date,
      commit: e.sha,
      digest: e.digest,
      bundle: e.bundle,
      file: e.file,
      surface: e.surface,
      source: source(repo + "/blob/" + e.sha + "/package.json"),
    })),
    roadmap,
  };
}

export function readAtlas(input: string) {
  const inputs: Record<string, string> = {};
  const text = (path: string) => {
    const bytes = readFileSync(join(input, path));
    inputs[path] = sha(bytes);
    return bytes.toString("utf8");
  };
  const load = (path: string) => JSON.parse(text(path));
  const config = load("collection.json");
  const services: string[] = config.services;
  const slug = (v: unknown) =>
    typeof v === "string" && /^[a-z][a-z0-9-]{0,62}$/.test(v);
  need(
    slug(config.owner) &&
      slug(config.catalogue) &&
      Array.isArray(services) &&
      services.every(slug) &&
      new Set(services).size === services.length &&
      services.includes(config.runtime) &&
      !services.includes(config.catalogue),
    "Invalid collection",
  );
  need(
    Array.isArray(config.suggestions) &&
      config.suggestions.every(
        (pair: unknown) =>
          Array.isArray(pair) &&
          pair.length === 2 &&
          pair.every((s) => typeof s === "string" && s.trim()),
      ),
    "Invalid search suggestions",
  );
  const org = "https://github.com/" + config.owner + "/";
  const rawServices = services.map((id) => load(id + ".json"));
  const portable = services.filter((_, i) => rawServices[i].schema === 1);
  need(portable.includes(config.runtime), "Missing runtime export");
  sameMembers(
    readdirSync(input).filter((f) => f.endsWith(".json")),
    [
      ...services.map((s) => s + ".json"),
      ...portable.map((s) => s + ".extra.json"),
      "collection.json",
      "input-provenance.json",
      config.runtime + ".release.json",
    ],
    "guide files",
  );
  const sources = load("input-provenance.json");
  const provenance = new Map<string, any>(
    sources.map(([id, revision, tag]: string[]) => {
      need(commit.test(revision), "Missing producer revision: " + id);
      return [id, tag];
    }),
  );
  sameMembers(
    sources.map((r: string[]) => r[0]),
    [...services, config.catalogue],
    "guide producers",
  );
  const products = services.map((id, i) => {
    const raw = rawServices[i];
    const guide = serviceGuide(
      id,
      raw,
      portable.includes(id) ? load(id + ".extra.json") : raw,
      org,
      id === config.runtime,
    );
    need(guide.tag === provenance.get(id), "Wrong producer release for " + id);
    return guide;
  });
  const runtimeGuide = products[services.indexOf(config.runtime)];
  const release = load(config.runtime + ".release.json");
  const runtime = release.engine.version;
  need(
    release.tag === runtimeGuide.tag &&
      release.commit === runtimeGuide.commit &&
      /^\d+\.\d+\.\d+$/.test(runtime),
    "Wrong runtime release",
  );
  const reviews = load("plugins/content/reviews.json");
  const slugs: string[] = [];
  for (const kind of ["public", "private"]) {
    const [header, ...lines] = text("plugins/content/" + kind + ".psv")
      .trimEnd()
      .split(/\r?\n/);
    const keys = header.split("|");
    for (const line of lines) {
      const cells = line.split("|");
      need(
        cells.length === keys.length && cells.every(Boolean),
        "Incomplete plugin copy",
      );
      const story = Object.fromEntries(keys.map((k, i) => [k, cells[i]]));
      need(/^[a-z0-9][a-z0-9-]*$/.test(story.slug), "Invalid plugin slug");
      slugs.push(story.slug);
      products.push(
        pluginGuide(
          load("plugins/editions/" + story.slug + ".json"),
          story,
          kind === "private",
          reviews[story.slug],
          runtime,
          org,
          config.hostKey,
        ),
      );
    }
  }
  need(slugs.length > 0, "Missing plugins");
  sameMembers(slugs, Object.keys(reviews), "plugin reviews");
  sameMembers(
    slugs.map((s) => s + ".json"),
    readdirSync(join(input, "plugins/editions")).filter((f) =>
      f.endsWith(".json"),
    ),
    "plugin files",
  );
  for (const product of products) checkGuide(product);
  return { products, inputs, sources, config };
}
