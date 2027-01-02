/** Static HTML, CSS, CSV and llms.txt rendering for the docs hub. */

import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import {
  buildSchemaNode,
  schemaExample,
  type MediaContent,
  type Operation,
  type SchemaNode,
  type SpecDocument,
} from "./openapi.ts";
import type {
  BrandProfile,
  CapabilityView,
  ConformanceView,
  CookbookView,
  FeatureRow,
  LinkedFeature,
  LoadedProduct,
  LoadedSite,
  LoadedSpec,
} from "./profile.ts";

export const ROOT = path.resolve(import.meta.dir, "..", "..");
const MULTI_SEP = "\u001f";

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-+|-+$/gu, "") || "item";
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ];
}

function rgbToHex(rgb: readonly [number, number, number]): string {
  return `#${rgb.map((part) => Math.max(0, Math.min(255, Math.round(part))).toString(16).padStart(2, "0")).join("")}`;
}

function mix(hex: string, target: readonly [number, number, number], amount: number): string {
  const rgb = hexToRgb(hex);
  return rgbToHex([
    rgb[0] + (target[0] - rgb[0]) * amount,
    rgb[1] + (target[1] - rgb[1]) * amount,
    rgb[2] + (target[2] - rgb[2]) * amount,
  ]);
}

function contrastInk(hex: string): string {
  const rgb = hexToRgb(hex);
  const luminance = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
  return luminance > 0.62 ? "#0b1020" : "#ffffff";
}

/** Emit the per-profile token override stylesheet. */
export function renderBrandCss(brand: BrandProfile, themeCss: string): string {
  const accent = brand.accentHex;
  const darkAccent = mix(accent, [255, 255, 255], 0.18);
  const hover = mix(accent, [0, 0, 0], 0.16);
  const darkHover = mix(darkAccent, [255, 255, 255], 0.16);
  const lines = [
    "/* Brand profile tokens for the docs hub. */",
    ":root {",
    `  --brand-accent: ${accent};`,
    `  --brand-accent-hover: ${hover};`,
    `  --brand-accent-ink: ${contrastInk(accent)};`,
    `  --brand-focus: ${accent};`,
    "}",
    "@media (prefers-color-scheme: dark) {",
    '  :root:where(:not([data-brand-mode="light"])) {',
    `    --brand-accent: ${darkAccent};`,
    `    --brand-accent-hover: ${darkHover};`,
    `    --brand-accent-ink: ${contrastInk(darkAccent)};`,
    `    --brand-focus: ${darkAccent};`,
    "  }",
    "}",
    ':root:where([data-brand-mode="dark"]) {',
    `  --brand-accent: ${darkAccent};`,
    `  --brand-accent-hover: ${darkHover};`,
    `  --brand-accent-ink: ${contrastInk(darkAccent)};`,
    `  --brand-focus: ${darkAccent};`,
    "}",
  ];
  if (themeCss.trim()) {
    lines.push("", "/* Profile theme overrides. */", themeCss.trim());
  }
  return `${lines.join("\n")}\n`;
}

/** Emit a small brand mark derived from the profile text and accent. */
export function renderBrandMark(brand: BrandProfile): string {
  const label = (brand.logoText || brand.name).trim().slice(0, 1).toUpperCase() || "D";
  const accent = brand.accentHex;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="${escapeHtml(brand.name)}">
  <rect width="64" height="64" rx="14" fill="${accent}"/>
  <text x="32" y="43" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="34" font-weight="700" fill="${contrastInk(accent)}">${escapeHtml(label)}</text>
</svg>
`;
}

function renderListenerObject(value: unknown, title: string): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") {
    return `<p class="listener-line"><strong>${escapeHtml(title)}:</strong> ${escapeHtml(value)}</p>`;
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    return `<p class="listener-line"><strong>${escapeHtml(title)}:</strong> ${escapeHtml(JSON.stringify(value))}</p>`;
  }
  const record = value as Record<string, unknown>;
  const rows: string[] = [];
  const label = record.label ?? record.name;
  if (typeof label === "string" && label.trim()) rows.push(`<dt>Name</dt><dd>${escapeHtml(label)}</dd>`);
  if (typeof record.address === "string" && record.address.trim()) {
    rows.push(`<dt>Address</dt><dd>${escapeHtml(record.address)}</dd>`);
  }
  const boundary = record.boundary ?? record.securityBoundary;
  if (typeof boundary === "string" && boundary.trim()) {
    rows.push(`<dt>Security boundary</dt><dd>${escapeHtml(boundary)}</dd>`);
  }
  if (typeof record.auth === "string" && record.auth.trim()) {
    rows.push(`<dt>Auth policy</dt><dd>${escapeHtml(record.auth)}</dd>`);
  }
  const note = record.note ?? record.description ?? record.policy;
  if (typeof note === "string" && note.trim()) rows.push(`<dt>Note</dt><dd>${escapeHtml(note)}</dd>`);
  if (rows.length === 0) return "";
  return `<div class="listener-box"><h3>${escapeHtml(title)}</h3><dl class="listener-grid">${rows.join("")}</dl></div>`;
}

function renderSpecListener(loaded: LoadedSpec): string {
  const listener = renderListenerObject(loaded.listener, "Listener");
  if (loaded.listener !== undefined) return listener;
  if (loaded.spec.listener !== undefined) return renderListenerObject(loaded.spec.listener, "Listener");
  return `<p class="listener-line muted">No listener description is declared in the profile for this specification.</p>`;
}

function renderSecuritySchemes(loaded: LoadedSpec, policyAuth?: string): string {
  const lines: string[] = [];
  if (loaded.securitySchemes.length > 0) {
    lines.push('<ul class="scheme-list">');
    for (const scheme of loaded.securitySchemes) {
      const apiKeyDetail = scheme.apiKeyName
        ? `${scheme.apiKeyIn ?? "header"} ${scheme.apiKeyName}`
        : undefined;
      const detail = [scheme.type, scheme.scheme, scheme.bearerFormat, apiKeyDetail].filter(Boolean).join(" ");
      lines.push(
        `<li><code>${escapeHtml(scheme.name)}</code>${detail ? ` <span class="badge">${escapeHtml(detail)}</span>` : ""}${scheme.description ? `<p>${escapeHtml(scheme.description)}</p>` : ""}</li>`,
      );
    }
    lines.push("</ul>");
  }
  if (!loaded.declaresSecurity && !loaded.declaresSecuritySchemes) {
    lines.push(
      '<p class="notice notice-warn">This OpenAPI document omits security blocks from the document and operations. Operations without an explicit security block are labelled <code>auth: unspecified in spec</code>.</p>',
    );
  } else if (!loaded.declaresSecurity) {
    lines.push(
      '<p class="notice">This OpenAPI document defines security schemes without a document-level security block. Each operation states the security it declares; operations that omit their own security block remain labelled <code>auth: unspecified in spec</code>.</p>',
    );
  } else {
    lines.push(
      '<p class="notice">The document declares a top-level security block. Operations that omit their own security block inherit that document default; operations with an empty security block declare <code>auth: none declared</code>.</p>',
    );
  }
  if (policyAuth) {
    lines.push(`<p class="notice">Listener policy auth: <code>${escapeHtml(policyAuth)}</code></p>`);
  }
  return lines.join("\n");
}

function policyAuthFor(listener: unknown, listenerPolicy: unknown): string | undefined {
  for (const value of [listener, listenerPolicy]) {
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      const auth = (value as Record<string, unknown>).auth;
      if (typeof auth === "string" && auth.trim()) return auth.trim();
    }
  }
  return undefined;
}

function renderTypeBits(node: SchemaNode): string {
  const bits: string[] = [];
  if (node.refName) bits.push(`<span class="schema-ref">${escapeHtml(node.refName)}</span>`);
  if (node.types && node.types.length > 0) {
    bits.push(`<span class="badge">${escapeHtml(node.types.join(" | "))}</span>`);
  } else if (node.type) {
    bits.push(`<span class="badge">${escapeHtml(node.type)}${node.nullable ? " or null" : ""}</span>`);
  } else if (node.nullable) bits.push('<span class="badge">nullable</span>');
  if (node.format) bits.push(`<span class="badge">${escapeHtml(node.format)}</span>`);
  if (node.constValue !== undefined) bits.push(`<code>const ${escapeHtml(JSON.stringify(node.constValue))}</code>`);
  if (node.enumValues && node.enumValues.length > 0) {
    bits.push(`<span class="enum-values">${node.enumValues.map((value) => `<code>${escapeHtml(JSON.stringify(value))}</code>`).join(" ")}</span>`);
  }
  return bits.join(" ");
}

function renderSchemaNodeHtml(node: SchemaNode, depth = 0): string {
  if (node.kind === "cycle") {
    return `<span class="schema-ref">${escapeHtml(node.refName ?? "recursive")}</span> <span class="badge badge-warn">recursive reference</span>${node.description ? `<p class="schema-desc">${escapeHtml(node.description)}</p>` : ""}`;
  }
  if (node.kind === "ref") {
    return `<span class="schema-ref">${escapeHtml(node.refName ?? "reference")}</span>${node.unresolved ? ' <span class="badge badge-warn">unresolved reference</span>' : ""}${node.description ? `<p class="schema-desc">${escapeHtml(node.description)}</p>` : ""}`;
  }
  if (node.kind === "truncated") {
    return `<span class="muted">${escapeHtml(node.description ?? "Further schema detail is truncated.")}</span>`;
  }
  const bits = renderTypeBits(node);
  const description = node.description ? `<p class="schema-desc">${escapeHtml(node.description)}</p>` : "";
  const head = bits || description ? `<div class="schema-head">${bits}${description}</div>` : "";
  if (node.kind === "object" && node.properties && node.properties.length > 0) {
    const rows = node.properties.map((property) => {
      const label = `<code>${escapeHtml(property.name)}</code>${property.required ? ' <span class="badge badge-req">required</span>' : ""}`;
      const child = property.schema;
      const complex = child.kind === "object" || child.kind === "array" || child.kind === "composition";
      if (complex) {
        const summaryType = renderTypeBits(child);
        return `<div class="schema-prop"><details class="schema-child"><summary>${label}${summaryType ? ` ${summaryType}` : ""}</summary><div class="schema-child-body">${renderSchemaNodeHtml(child, depth + 1)}</div></details></div>`;
      }
      return `<div class="schema-prop"><div class="schema-prop-line">${label} ${renderSchemaNodeHtml(child, depth + 1)}</div></div>`;
    });
    const additional = node.additionalPropertiesAllowed === false
      ? '<p class="schema-desc">Additional properties: not allowed</p>'
      : node.additionalProperties
        ? `<p class="schema-desc">Additional properties: ${renderSchemaNodeHtml(node.additionalProperties, depth + 1)}</p>`
        : node.additionalPropertiesAllowed === true
          ? '<p class="schema-desc">Additional properties: allowed</p>'
          : "";
    return `${head}<div class="schema-children">${rows.join("")}${additional}</div>`;
  }
  if (node.kind === "array" && node.items) {
    return `${head}<div class="schema-children"><div class="schema-prop"><span class="muted">items</span> ${renderSchemaNodeHtml(node.items, depth + 1)}</div></div>`;
  }
  if (node.kind === "composition" && node.alternatives) {
    const blocks = node.alternatives.map((alternative) => {
      const title = alternative.kind === "oneOf" ? "one of" : alternative.kind === "anyOf" ? "any of" : "all of";
      const items = alternative.schemas.map((schema) => `<div class="schema-prop">${renderSchemaNodeHtml(schema, depth + 1)}</div>`).join("");
      return `<div class="schema-composition"><span class="badge">${title}</span>${items}</div>`;
    });
    const siblingRows = (node.properties ?? []).map((property) => {
      const label = `<code>${escapeHtml(property.name)}</code>${property.required ? ' <span class="badge badge-req">required</span>' : ""}`;
      return `<div class="schema-prop"><div class="schema-prop-line">${label} ${renderSchemaNodeHtml(property.schema, depth + 1)}</div></div>`;
    });
    const siblingAdditional = node.additionalPropertiesAllowed === false
      ? '<p class="schema-desc">Additional properties: not allowed</p>'
      : node.additionalProperties
        ? `<p class="schema-desc">Additional properties: ${renderSchemaNodeHtml(node.additionalProperties, depth + 1)}</p>`
        : "";
    const siblings = siblingRows.length || siblingAdditional
      ? `<div class="schema-children">${siblingRows.join("")}${siblingAdditional}</div>`
      : "";
    return `${head}${blocks.join("")}${siblings}`;
  }
  if (node.additionalProperties || node.additionalPropertiesAllowed !== undefined) {
    const detail = node.additionalPropertiesAllowed === false
      ? "not allowed"
      : node.additionalPropertiesAllowed === true && !node.additionalProperties
        ? "allowed"
        : node.additionalProperties
          ? renderSchemaNodeHtml(node.additionalProperties, depth + 1)
          : "";
    return `${head}<div class="schema-children"><div class="schema-prop"><span class="muted">additional properties</span> ${detail}</div></div>`;
  }
  return head || '<span class="muted">any</span>';
}

function renderSchemaTree(document: Record<string, unknown>, schema: unknown): string {
  const node = buildSchemaNode(document, schema, { maxDepth: 7, nodeBudget: 4000 });
  return `<div class="schema-tree">${renderSchemaNodeHtml(node)}</div>`;
}

function renderMediaContent(
  document: Record<string, unknown>,
  content: readonly MediaContent[],
  idPrefix: string,
  schemaLabel: string,
): string {
  if (content.length === 0) return "";
  return content
    .map((media, index) => {
      const schemaHtml = media.schema !== undefined ? `<details class="schema-block" open><summary>${escapeHtml(schemaLabel)} (${escapeHtml(media.mediaType)})</summary>${renderSchemaTree(document, media.schema)}</details>` : "";
      let example = media.example;
      if (example === undefined && media.examples.length > 0) example = media.examples[0];
      if (example === undefined && media.schema !== undefined) example = schemaExample(document, media.schema);
      const exampleHtml = example !== undefined
        ? `<div class="code-box"><div class="code-head"><span>Example JSON (${escapeHtml(media.mediaType)})</span><button type="button" class="copy-btn" data-copy-target="${escapeHtml(`${idPrefix}-example-${index}`)}">Copy</button></div><pre><code id="${escapeHtml(`${idPrefix}-example-${index}`)}">${escapeHtml(JSON.stringify(example, null, 2))}</code></pre></div>`
        : "";
      return `<div class="media-entry">${schemaHtml}${exampleHtml}</div>`;
    })
    .join("");
}

function typeLabel(schema: unknown): string {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return "any";
  const record = schema as Record<string, unknown>;
  if (typeof record.$ref === "string") return record.$ref.split("/").pop() ?? "reference";
  if (typeof record.type === "string") return record.type;
  if (Array.isArray(record.type)) return record.type.join(" or ");
  if (Array.isArray(record.enum)) return "enum";
  return "value";
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function listenerText(listener: unknown): string {
  if (listener === undefined) return "";
  if (typeof listener === "string") return listener;
  try {
    return JSON.stringify(listener);
  } catch {
    return String(listener);
  }
}

function isSocketTransport(operation: Operation): boolean {
  const text = listenerText(operation.listener);
  if (!/(?:unix[\s_-]*socket|named[\s_-]*pipe|\bipc\b|\.sock\b)/iu.test(text)) return false;
  const baseRaw = operation.runtimePath?.trim();
  if (!baseRaw || !/^https?:\/\//iu.test(baseRaw)) return true;
  try {
    const url = new URL(baseRaw);
    return url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "::1";
  } catch {
    return true;
  }
}

function describeScheme(scheme: {
  readonly type: string;
  readonly scheme: string;
  readonly bearerFormat?: string;
  readonly apiKeyIn?: string;
  readonly apiKeyName?: string;
}): string {
  const parts: string[] = [];
  if (scheme.type) parts.push(scheme.type);
  if (scheme.scheme) parts.push(scheme.scheme);
  if (scheme.bearerFormat) parts.push(scheme.bearerFormat);
  if (scheme.apiKeyName) parts.push(`${scheme.apiKeyIn ?? "header"} ${scheme.apiKeyName}`);
  return parts.join(" ").trim() || "custom";
}

function sanitizeCurlComment(value: string): string {
  return value.replace(/[\x00-\x1f\x7f\u0085\u2028\u2029]+/gu, " ");
}

function curlTemplate(operation: Operation): string {
  const baseRaw = operation.runtimePath?.trim();
  const commands: string[] = [];
  const comments: string[] = [];
  let url: string;
  if (isSocketTransport(operation)) {
    const http2 = /http\s*\/?\s*2|prior[\s_-]*knowledge/iu.test(listenerText(operation.listener));
    url = `http://localhost${operation.path}`;
    comments.push("# Socket-only listener: connect over the local Unix socket or named pipe (--unix-socket shown).");
    commands.push(
      `curl -X ${operation.method} -g${http2 ? " --http2-prior-knowledge" : ""} --unix-socket '<socket-path>' ${shellQuote(url)}`,
    );
  } else {
    let base = "https://api.example.invalid";
    if (baseRaw && /^https?:\/\//iu.test(baseRaw)) base = baseRaw.replace(/\/+$/u, "");
    else if (baseRaw && baseRaw.startsWith("/")) base = `https://api.example.invalid${baseRaw.replace(/\/+$/u, "")}`;
    url = `${base}${operation.path}`;
    commands.push(`curl -X ${operation.method} -g ${shellQuote(url)}`);
  }
  commands.push('  -H "Accept: application/json"');
  const schemeNames = operation.auth.schemes ?? [];
  const schemeDefs = new Map(operation.securitySchemes.map((scheme) => [scheme.name, scheme]));
  const groups =
    operation.auth.requirementGroups && operation.auth.requirementGroups.length > 0
      ? operation.auth.requirementGroups
      : schemeNames.map((name) => [name]);
  const allNames: string[] = [];
  for (const group of groups) {
    for (const name of group) {
      if (!allNames.includes(name)) allNames.push(name);
    }
  }
  const bearerNames = allNames.filter((name) => {
    const scheme = schemeDefs.get(name);
    return scheme !== undefined && scheme.type.toLowerCase() === "http" && scheme.scheme.toLowerCase() === "bearer";
  });
  if (bearerNames.length > 0) {
    commands.push('  -H "Authorization: Bearer <TOKEN>"');
    for (const name of allNames) {
      if (bearerNames.includes(name)) continue;
      const scheme = schemeDefs.get(name);
      const description = scheme ? describeScheme(scheme) : "scheme not declared in the document";
      const nameGroups = groups.filter((group) => group.includes(name));
      const jointWithBearer = nameGroups.find((group) =>
        group.some((other) => other !== name && bearerNames.includes(other)),
      );
      if (jointWithBearer) {
        const others = jointWithBearer.filter((other) => other !== name);
        comments.push(`# auth: ${name} (${description}); jointly required with ${others.join(" + ")}`);
      } else {
        comments.push(`# alternative auth: ${name} (${description})`);
      }
    }
  } else if (allNames.length > 0) {
    for (const name of allNames) {
      const scheme = schemeDefs.get(name);
      const description = scheme ? describeScheme(scheme) : "scheme not declared in the document";
      const jointGroup = groups.find((group) => group.includes(name) && group.length > 1);
      if (jointGroup) {
        const others = jointGroup.filter((other) => other !== name);
        comments.push(`# auth: ${name} (${description}); jointly required with ${others.join(" + ")}`);
      } else if (scheme) {
        comments.push(`# auth: ${name} (${description}); add credentials for this scheme`);
      } else {
        comments.push(`# auth: ${name} (scheme not declared in the document)`);
      }
    }
  } else if (operation.auth.kind === "policy" && operation.auth.policyAuth) {
    comments.push(`# auth: listener policy (${operation.auth.policyAuth}); add credentials as required`);
  }
  const bodyMedia = operation.requestBody?.content.find((media) => /json/iu.test(media.mediaType));
  if (bodyMedia) {
    let example: unknown = bodyMedia.example;
    if (example === undefined && bodyMedia.examples.length > 0) example = bodyMedia.examples[0];
    if (example === undefined && bodyMedia.schema !== undefined) {
      const document = operationDocumentCache.get(operation) ?? {};
      example = schemaExample(document, bodyMedia.schema);
    }
    if (example === undefined) example = {};
    const json = JSON.stringify(example);
    commands.push('  -H "Content-Type: application/json"');
    commands.push(`  --data ${shellQuote(json)}`);
  }
  return [...comments.map(sanitizeCurlComment), commands.join(" \\\n")].join("\n");
}

const operationDocumentCache = new WeakMap<Operation, Record<string, unknown>>();

function renderOperation(
  operation: Operation,
  document: Record<string, unknown>,
  urlIndex: number,
  linkedFeatures: readonly FeatureRow[],
  productId: string,
): string {
  operationDocumentCache.set(operation, document);
  const key = operation.canonicalKey;
  const search = [
    operation.method,
    operation.path,
    operation.canonicalKey,
    operation.operationId ?? "",
    operation.summary,
    operation.description,
    operation.tags.join(" "),
    operation.auth.label,
    operation.specLabel,
    productId,
  ]
    .join(" ")
    .toLowerCase();
  const params = operation.parameters.length
    ? `<div class="op-section"><h3>Parameters</h3><table class="data-table"><thead><tr><th>Name</th><th>In</th><th>Required</th><th>Type</th><th>Description</th></tr></thead><tbody>${operation.parameters
        .map(
          (parameter) =>
            `<tr><td><code>${escapeHtml(parameter.name)}</code></td><td>${escapeHtml(parameter.in)}</td><td>${parameter.required ? "yes" : "no"}</td><td><code>${escapeHtml(typeLabel(parameter.schema))}</code></td><td>${escapeHtml(parameter.description)}</td></tr>`,
        )
        .join("")}</tbody></table></div>`
    : "";
  const request = operation.requestBody
    ? `<div class="op-section"><h3>Request body${operation.requestBody.required ? " (required)" : ""}</h3>${operation.requestBody.description ? `<p>${escapeHtml(operation.requestBody.description)}</p>` : ""}${renderMediaContent(document, operation.requestBody.content, `req-${urlIndex}`, "Request schema")}</div>`
    : "";
  const responses = operation.responses.length
    ? `<div class="op-section"><h3>Responses</h3>${operation.responses
        .map(
          (response) =>
            `<div class="response-entry"><div class="response-head"><span class="badge">${escapeHtml(response.status)}</span> ${escapeHtml(response.description)}</div>${renderMediaContent(document, response.content, `res-${urlIndex}-${slug(response.status)}`, "Response schema")}</div>`,
        )
        .join("")}</div>`
    : "";
  const featureHtml = linkedFeatures.length
    ? `<div class="op-section"><h3>Linked features</h3><ul class="feature-links">${linkedFeatures
        .map(
          (feature) =>
            `<li><a href="#feature/${escapeHtml(feature.id)}"><span class="feature-id">${escapeHtml(feature.id)}</span> ${escapeHtml(feature.title)}</a></li>`,
        )
        .join("")}</ul></div>`
    : `<div class="op-section"><h3>Linked features</h3><p class="muted">No linked feature rows.</p></div>`;
  const curl = curlTemplate(operation);
  const alias = operation.aliasOf
    ? `<p class="notice">Path Item alias of <code>${escapeHtml(operation.aliasOf)}</code>. The canonical key uses this effective path.</p>`
    : "";
  return `<details class="op" id="op/${escapeHtml(key)}" data-op-key="${escapeHtml(key)}" data-filter-item data-op-row data-product="${escapeHtml(productId)}" data-method="${escapeHtml(operation.method)}" data-tag="${escapeHtml(operation.tag)}" data-tags="${escapeHtml((operation.tags.length ? operation.tags : [operation.tag]).join(MULTI_SEP))}" data-auth="${escapeHtml(operation.auth.kind)}" data-search="${escapeHtml(search)}">
  <summary class="op-summary">
    <span class="method method-${operation.method.toLowerCase()}">${escapeHtml(operation.method)}</span>
    <code class="op-path">${escapeHtml(operation.path)}</code>
    <span class="op-title">${escapeHtml(operation.summary)}</span>
    <span class="badge auth auth-${operation.auth.kind}">auth: ${escapeHtml(operation.auth.label)}</span>
  </summary>
  <div class="op-body">
    <div class="op-meta">
      ${operation.operationId ? `<span><strong>operationId:</strong> <code>${escapeHtml(operation.operationId)}</code></span>` : '<span class="muted">operationId: absent from the document</span>'}
      <span><strong>spec:</strong> ${escapeHtml(operation.specLabel)}</span>
      ${operation.deprecated ? '<span class="badge badge-warn">deprecated</span>' : ""}
      ${operation.tags.length ? `<span><strong>tags:</strong> ${operation.tags.map((tag) => `<span class="badge">${escapeHtml(tag)}</span>`).join(" ")}</span>` : ""}
    </div>
    <div class="canonical-line">
      <span><strong>Canonical key:</strong> <code class="canonical-key">${escapeHtml(key)}</code></span>
      <a class="permalink" href="#op/${escapeHtml(key)}">#op/${escapeHtml(key)}</a>
      <button type="button" class="copy-btn" data-copy-permalink data-permalink="${escapeHtml(key)}">Copy permalink</button>
    </div>
    ${alias}
    ${operation.description ? `<div class="op-description">${operation.description
      .split(/\n{2,}/u)
      .map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`)
      .join("")}</div>` : ""}
    ${params}
    ${request}
    ${responses}
    <div class="op-section"><h3>curl template</h3><div class="code-box"><div class="code-head"><span>curl</span><button type="button" class="copy-btn" data-copy-target="curl-${urlIndex}">Copy</button></div><pre><code id="curl-${urlIndex}">${escapeHtml(curl)}</code></pre></div></div>
    ${featureHtml}
  </div>
</details>`;
}

function featureVerificationHtml(feature: FeatureRow, showGate: boolean): string {
  const parts: string[] = [];
  if (showGate && feature.gate) parts.push(`<code class="gate">${escapeHtml(feature.gate)}</code>`);
  if (feature.witnesses.length > 0) {
    const items = feature.witnesses
      .map((witness) => {
        if (typeof witness === "string") return `<li><code>${escapeHtml(witness)}</code></li>`;
        if (witness && typeof witness === "object" && !Array.isArray(witness)) {
          const record = witness as Record<string, unknown>;
          const path = typeof record.path === "string" ? record.path : "";
          const literal = typeof record.literal === "string" ? record.literal : typeof record.symbol === "string" ? record.symbol : "";
          const detail = [path, literal].filter(Boolean).map((item) => escapeHtml(item)).join(": ");
          return `<li>${detail || escapeHtml(JSON.stringify(witness))}</li>`;
        }
        return `<li><code>${escapeHtml(String(witness))}</code></li>`;
      })
      .join("");
    parts.push(`<details class="witnesses"><summary>${plural(feature.witnesses.length, "witness", "witnesses")}</summary><ul>${items}</ul></details>`);
  }
  if (parts.length === 0) return '<span class="muted">Not published</span>';
  return parts.join(" ");
}

function featureLifecycleExtras(feature: FeatureRow): string {
  const extras: string[] = [];
  if (feature.path) extras.push(`Source path: ${feature.path}`);
  if (feature.deprecatedIn) extras.push(`Deprecated in ${feature.deprecatedIn}`);
  if (feature.replacedBy) extras.push(`Replaced by ${feature.replacedBy}`);
  if (feature.removedIn) extras.push(`Removed in ${feature.removedIn}`);
  if (feature.migration) extras.push(`Migration: ${feature.migration}`);
  return extras.length ? `<p class="feature-extra">${escapeHtml(extras.join(". "))}</p>` : "";
}

function renderFeatureRows(
  rows: readonly LinkedFeature[],
  productNames: ReadonlyMap<string, string>,
  anchorFor: (productId: string, featureId: string) => string,
  linkProduct: boolean,
  showGate: boolean,
): string {
  return rows
    .map(({ feature, operations, unresolved }) => {
      const productName = productNames.get(feature.productId) ?? feature.productId;
      const search = [
        feature.productId,
        productName,
        feature.id,
        feature.title,
        feature.domain,
        feature.domainTitle,
        feature.status,
        feature.modes.join(" "),
        feature.notes,
        showGate ? feature.gate ?? "" : "",
        operations.map((operation) => `${operation.method} ${operation.path} ${operation.canonicalKey}`).join(" "),
        unresolved.join(" "),
      ]
        .join(" ")
        .toLowerCase();
      const apiLinks = operations.length
        ? `<ul class="api-links">${operations
            .map(
              (operation) =>
                `<li><a href="/products/${escapeHtml(feature.productId)}/#op/${escapeHtml(operation.canonicalKey)}"><span class="method method-${operation.method.toLowerCase()}">${escapeHtml(operation.method)}</span> <code>${escapeHtml(operation.path)}</code></a></li>`,
            )
            .join("")}</ul>`
        : '<span class="muted">No API binding</span>';
      const unresolvedHtml = unresolved.length
        ? `<div class="unresolved"><span class="badge badge-warn">unresolved</span> ${unresolved.map((ref) => `<code>${escapeHtml(ref)}</code>`).join(" ")}</div>`
        : "";
      const productCell = linkProduct
        ? `<a href="/products/${escapeHtml(feature.productId)}/">${escapeHtml(productName)}</a>`
        : escapeHtml(productName);
      return `<tr id="${escapeHtml(anchorFor(feature.productId, feature.id))}" class="feature-row" data-filter-item data-feature-row data-product="${escapeHtml(feature.productId)}" data-status="${escapeHtml(feature.status)}" data-modes="${escapeHtml(feature.modes.join(MULTI_SEP))}" data-domain="${escapeHtml(feature.domain)}" data-search="${escapeHtml(search)}">
  <td class="col-product">${productCell}<div class="feature-id">${escapeHtml(feature.id)}</div></td>
  <td class="col-feature"><div class="feature-title">${escapeHtml(feature.title)}</div><div class="feature-domain">${escapeHtml(feature.domainTitle)}</div>${feature.notes ? `<p class="feature-notes">${escapeHtml(feature.notes)}</p>` : ""}${featureLifecycleExtras(feature)}</td>
  <td data-axis="status"><span class="badge status-${slug(feature.status)}">${escapeHtml(feature.status)}</span></td>
  <td data-axis="modes">${feature.modes.map((mode) => `<span class="badge">${escapeHtml(mode)}</span>`).join(" ")}</td>
  <td data-axis="contract">${apiLinks}${unresolvedHtml}</td>
  <td data-axis="verification">${featureVerificationHtml(feature, showGate)}</td>
</tr>`;
    })
    .join("\n");
}

function renderFilterScope(
  scopeId: string,
  options: {
    readonly searchLabel: string;
    readonly products?: ReadonlyArray<{ readonly id: string; readonly name: string }>;
    readonly methods?: readonly string[];
    readonly tags?: readonly string[];
    readonly authKinds?: readonly string[];
    readonly statuses?: readonly string[];
    readonly modes?: readonly string[];
    readonly domains?: ReadonlyArray<{ readonly id: string; readonly label: string }>;
    readonly countText: string;
  },
): string {
  const selects: string[] = [];
  if (options.products) {
    selects.push(
      `<label>Service<select data-filter="product"><option value="">All services</option>${options.products.map((product) => `<option value="${escapeHtml(product.id)}">${escapeHtml(product.name)}</option>`).join("")}</select></label>`,
    );
  }
  if (options.methods) {
    selects.push(
      `<label>Method<select data-filter="method"><option value="">All methods</option>${options.methods.map((method) => `<option value="${escapeHtml(method)}">${escapeHtml(method)}</option>`).join("")}</select></label>`,
    );
  }
  if (options.tags) {
    selects.push(
      `<label>Tag<select data-filter="tag"><option value="">All tags</option>${options.tags.map((tag) => `<option value="${escapeHtml(tag)}">${escapeHtml(tag)}</option>`).join("")}</select></label>`,
    );
  }
  if (options.authKinds) {
    selects.push(
      `<label>Auth status<select data-filter="auth"><option value="">Any auth status</option>${options.authKinds.map((kind) => `<option value="${escapeHtml(kind)}">${escapeHtml(kind)}</option>`).join("")}</select></label>`,
    );
  }
  if (options.statuses) {
    selects.push(
      `<label>Status<select data-filter="status"><option value="">Any status</option>${options.statuses.map((status) => `<option value="${escapeHtml(status)}">${escapeHtml(status)}</option>`).join("")}</select></label>`,
    );
  }
  if (options.modes) {
    selects.push(
      `<label>Mode<select data-filter="mode"><option value="">Any mode</option>${options.modes.map((mode) => `<option value="${escapeHtml(mode)}">${escapeHtml(mode)}</option>`).join("")}</select></label>`,
    );
  }
  if (options.domains) {
    selects.push(
      `<label>Domain<select data-filter="domain"><option value="">All domains</option>${options.domains.map((domain) => `<option value="${escapeHtml(domain.id)}">${escapeHtml(domain.label)}</option>`).join("")}</select></label>`,
    );
  }
  return `<div class="filter-panel">
  <div class="filter-controls">
    <label class="filter-search">${escapeHtml(options.searchLabel)}<input type="search" data-filter="search" placeholder="Search" autocomplete="off"></label>
    ${selects.join("\n    ")}
  </div>
  <p class="filter-status" data-filter-count aria-live="polite">${escapeHtml(options.countText)}</p>
  <noscript><p class="notice">Filtering needs JavaScript. Every entry is shown below.</p></noscript>
</div>`;
}

function renderShell(site: LoadedSite, page: { title: string; description: string; canonicalPath: string; body: string; active: string }): string {
  const brand = site.profile.brand;
  const canonical = `${brand.docsUrl}${page.canonicalPath === "/" ? "/" : page.canonicalPath}`;
  const logo = brand.logoText || brand.name;
  const isCustomer = site.profile.audience === "customer";
  const navItems: ReadonlyArray<{ readonly href: string; readonly label: string; readonly key: string }> = isCustomer
    ? [
        { href: "/", label: "Overview", key: "home" },
        { href: "/limitations/", label: "Limitations", key: "limitations" },
        { href: "/llms.txt", label: "llms.txt", key: "llms" },
      ]
    : [
        { href: "/", label: "Overview", key: "home" },
        { href: "/operations/", label: "Operations", key: "operations" },
        { href: "/matrix/", label: "Feature matrix", key: "matrix" },
        { href: "/llms.txt", label: "llms.txt", key: "llms" },
      ];
  const nav = navItems
    .map((item) => `<a href="${item.href}"${item.key === page.active ? ' aria-current="page"' : ""}>${escapeHtml(item.label)}</a>`)
    .join("\n        ");
  return `<!doctype html>
<html lang="en" data-brand-mode="system">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(page.title)}</title>
  <meta name="description" content="${escapeHtml(page.description)}">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  <meta name="color-scheme" content="dark light">
  <meta name="theme-color" content="${escapeHtml(brand.accentHex)}">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'">
  <link rel="icon" type="image/svg+xml" href="/assets/brand-mark.svg">
  <link rel="preload" href="/assets/fonts/InterVariable-Latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/assets/fonts/OpenMono-Regular-Latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/assets/hub.css">
  <link rel="stylesheet" href="/assets/brand.css">${isCustomer ? `\n  <link rel="stylesheet" href="/assets/customer.css">` : ""}
  <script src="/assets/theme.js"></script>
  <script src="/assets/hub.js" defer></script>
</head>
<body>
  <a class="skip-link" href="#content">Skip to content</a>
  <header class="topbar">
    <a class="brand-lockup" href="/" aria-label="${escapeHtml(brand.name)} home">
      <img src="/assets/brand-mark.svg" alt="" width="24" height="24">
      <span>${escapeHtml(logo)}</span>
    </a>
    <nav class="topnav" aria-label="Primary">
        ${nav}
    </nav>
    <div class="topbar-actions">
      ${brand.supportUrl ? `<a class="text-link" href="${escapeHtml(brand.supportUrl)}" rel="noopener">Support</a>` : ""}
      <button type="button" class="theme-btn" data-theme-toggle><span>Theme</span> <span data-theme-label>System</span></button>
    </div>
  </header>
  <main id="content" class="container" tabindex="-1">
${page.body}
  </main>
  <footer class="site-footer">
    <div>
      <strong>${escapeHtml(brand.name)}</strong>
      <span>${escapeHtml(brand.domain)}</span>
    </div>
    <div class="footer-links">
      ${isCustomer
        ? `<a href="/">Overview</a>
      <a href="/limitations/">Limitations</a>
      <a href="/llms.txt">llms.txt</a>`
        : `<a href="/">Overview</a>
      <a href="/operations/">Operations</a>
      <a href="/matrix/">Feature matrix</a>
      <a href="/llms.txt">llms.txt</a>
      <a href="/downloads/api.csv">api.csv</a>
      <a href="/downloads/features.csv">features.csv</a>`}
    </div>
  </footer>
</body>
</html>
`;
}

function renderBrandPolicy(value: unknown): string {
  if (value === undefined) return "";
  return renderListenerObject(value, "Listener policy");
}

function renderHome(site: LoadedSite): string {
  const brand = site.profile.brand;
  const specCount = site.products.reduce((total, product) => total + product.specs.length, 0);
  const productCards = site.products
    .map((product) => {
      const featureCount = product.featureMatrix?.rows.length ?? 0;
      const listeners = product.specs
        .map((spec) => {
          const raw = spec.listener ?? spec.spec.listener;
          if (typeof raw === "string") return `<li>${escapeHtml(spec.spec.label)}: ${escapeHtml(raw)}</li>`;
          if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
            const record = raw as Record<string, unknown>;
            const label = record.label ?? record.name ?? record.boundary ?? record.securityBoundary;
            return `<li>${escapeHtml(spec.spec.label)}${typeof label === "string" ? `: ${escapeHtml(label)}` : ""}</li>`;
          }
          return `<li>${escapeHtml(spec.spec.label)}</li>`;
        })
        .join("");
      return `<article class="product-card">
  <div class="card-badges"><span class="badge">${escapeHtml(product.profile.kind)}</span><span class="badge">${escapeHtml(product.profile.tag)}</span><span class="badge visibility-${escapeHtml(product.profile.visibility)}">${escapeHtml(product.profile.visibility)}</span></div>
  <h2><a href="/products/${escapeHtml(product.profile.id)}/">${escapeHtml(product.profile.name)}</a></h2>
  <p>${escapeHtml(product.profile.summary)}</p>
  <ul class="spec-list">${listeners}</ul>
  <div class="card-stats">
    <span>${plural(product.specs.length, "specification")}</span>
    <span>${plural(product.operations.length, "operation")}</span>
    <span>${plural(featureCount, "feature")}</span>
  </div>
  <a class="button" href="/products/${escapeHtml(product.profile.id)}/">Open docs</a>
</article>`;
    })
    .join("\n");
  return `<section class="hero">
  <p class="eyebrow">OpenAPI 3.1 explorer</p>
  <h1>${escapeHtml(brand.name)}</h1>
  <p class="lead">${escapeHtml(brand.tagline || "OpenAPI and feature documentation for the selected services.")}</p>
  <div class="stats">
    <div><strong>${site.products.length}</strong><span>services</span></div>
    <div><strong>${specCount}</strong><span>specifications</span></div>
    <div><strong>${site.operations.length}</strong><span>operations</span></div>
    <div><strong>${site.features.length}</strong><span>features</span></div>
  </div>
  <div class="hero-actions">
    <a class="button" href="/operations/">Browse operations</a>
    <a class="button button-secondary" href="/matrix/">Feature matrix</a>
    <a class="button button-secondary" href="/llms.txt">llms.txt</a>
  </div>
</section>
<section class="section">
  <div class="section-head"><h2>Services</h2><p>Each service is selected from the profile, with its own OpenAPI documents, listeners and feature rows.</p></div>
  <div class="product-grid">
${productCards}
  </div>
</section>
<section class="section">
  <div class="section-head"><h2>Downloads</h2><p>Canonical documents and formula-safe exports.</p></div>
  <ul class="download-links">
    ${site.products.flatMap((product) => product.specs.map((spec) => `<li><a href="/openapi/${escapeHtml(product.profile.id)}/${escapeHtml(spec.spec.id)}.json">openapi/${escapeHtml(product.profile.id)}/${escapeHtml(spec.spec.id)}.json</a> <span class="muted">${escapeHtml(spec.spec.label)}</span></li>`)).join("\n    ")}
    <li><a href="/downloads/api.csv">downloads/api.csv</a> <span class="muted">Operation inventory</span></li>
    <li><a href="/downloads/features.csv">downloads/features.csv</a> <span class="muted">Feature matrix</span></li>
    <li><a href="/llms.txt">llms.txt</a> <span class="muted">Curated agent index</span></li>
  </ul>
</section>`;
}

function operationTagList(operation: Operation): readonly string[] {
  return operation.tags.length > 0 ? operation.tags : [operation.tag];
}

function renderOperationsPage(site: LoadedSite): string {
  const products = site.products.map((product) => ({ id: product.profile.id, name: product.profile.name }));
  const methods = [...new Set(site.operations.map((operation) => operation.method))].sort();
  const tags = [...new Set(site.operations.flatMap((operation) => operationTagList(operation)))].sort();
  const authKinds = [...new Set(site.operations.map((operation) => operation.auth.kind))].sort();
  const rows = site.operations
    .map((operation) => {
      const product = site.products.find((item) => item.profile.id === operation.productId);
      const productName = product?.profile.name ?? operation.productId;
      const search = [
        operation.method,
        operation.path,
        operation.canonicalKey,
        operation.operationId ?? "",
        operation.summary,
        operation.description,
        operation.tags.join(" "),
        operation.auth.label,
        operation.specLabel,
        productName,
        operation.productId,
      ]
        .join(" ")
        .toLowerCase();
      return `<li class="op-row" data-filter-item data-op-row data-product="${escapeHtml(operation.productId)}" data-method="${escapeHtml(operation.method)}" data-tag="${escapeHtml(operation.tag)}" data-tags="${escapeHtml(operationTagList(operation).join(MULTI_SEP))}" data-auth="${escapeHtml(operation.auth.kind)}" data-search="${escapeHtml(search)}">
  <a class="op-row-link" href="/products/${escapeHtml(operation.productId)}/#op/${escapeHtml(operation.canonicalKey)}">
    <span class="method method-${operation.method.toLowerCase()}">${escapeHtml(operation.method)}</span>
    <code class="op-path">${escapeHtml(operation.path)}</code>
    <span class="op-title">${escapeHtml(operation.summary)}</span>
  </a>
  <div class="op-meta"><span>${escapeHtml(productName)}</span><span>${escapeHtml(operation.specLabel)}</span><span class="badge">${escapeHtml(operation.tag)}</span><span class="badge auth auth-${operation.auth.kind}">auth: ${escapeHtml(operation.auth.label)}</span></div>
</li>`;
    })
    .join("\n");
  const filter = renderFilterScope("operations", {
    searchLabel: "Search operations",
    products,
    methods,
    tags,
    authKinds,
    countText: plural(site.operations.length, "operation"),
  });
  const body = `<section class="page-head">
  <p class="eyebrow">Operation index</p>
  <h1>Operations</h1>
  <p class="lead">Every selected OpenAPI operation with its canonical key, method, path and declared authentication status.</p>
</section>
<div data-filter-scope="operations">
${filter}
<ul class="op-list" data-filter-list="operations">
${rows}
</ul>
</div>`;
  return renderShell(site, {
    title: `Operations | ${site.profile.brand.name}`,
    description: `All operations for ${site.profile.brand.name}.`,
    canonicalPath: "/operations/",
    body,
    active: "operations",
  });
}

function renderMatrixPage(site: LoadedSite): string {
  const productNames = new Map(site.products.map((product) => [product.profile.id, product.profile.name]));
  const products = site.products
    .filter((product) => (product.featureMatrix?.rows.length ?? 0) > 0)
    .map((product) => ({ id: product.profile.id, name: product.profile.name }));
  const features = site.features;
  const statuses = [...new Set(features.map((row) => row.feature.status))].sort();
  const modes = [...new Set(features.flatMap((row) => row.feature.modes))].sort();
  const domains = [...new Map(features.map((row) => [row.feature.domain, row.feature.domainTitle])).entries()]
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const filter = renderFilterScope("features", {
    searchLabel: "Search features",
    products,
    statuses,
    modes,
    domains,
    countText: plural(features.length, "feature"),
  });
  const showGate = site.profile.audience === "private-engineering";
  const body = `<section class="page-head">
  <p class="eyebrow">Cross-service inventory</p>
  <h1>Feature matrix</h1>
  <p class="lead">One row per feature with four independent axes: Code lifecycle, Verification/proof, Release availability and Runtime/modes.</p>
  <ul class="axis-legend">
    <li data-axis="status"><strong>Code lifecycle</strong>: Active, Experimental, Deprecated or Removed.</li>
    <li data-axis="modes"><strong>Runtime/modes</strong>: All, Local, One-Server or Cloud.</li>
    <li data-axis="contract"><strong>Release availability</strong>: release version and linked OpenAPI operations by canonical key or operationId.</li>
    <li data-axis="verification"><strong>Verification/proof</strong>: published gate and witness count when the profile allows it.</li>
  </ul>
</section>
<div data-filter-scope="features">
${filter}
<div class="table-wrap">
<table class="data-table feature-table">
  <thead><tr><th>Service</th><th>Feature</th><th>Code lifecycle</th><th>Runtime/modes</th><th>Release availability / API contract</th><th>Verification/proof</th></tr></thead>
  <tbody data-filter-list="features">
${renderFeatureRows(features, productNames, (productId, featureId) => `feature/${productId}/${featureId}`, true, showGate)}
  </tbody>
</table>
</div>
</div>`;
  return renderShell(site, {
    title: `Feature matrix | ${site.profile.brand.name}`,
    description: `Cross-service feature matrix for ${site.profile.brand.name}.`,
    canonicalPath: "/matrix/",
    body,
    active: "matrix",
  });
}

function renderCapabilities(capabilities: readonly CapabilityView[]): string {
  if (capabilities.length === 0) return "";
  return `<section class="section">
  <div class="section-head"><h2>Capabilities</h2></div>
  <ul class="capability-list">
    ${capabilities
      .map(
        (capability) =>
          `<li><div><code>${escapeHtml(capability.id)}</code> <strong>${escapeHtml(capability.label)}</strong>${capability.status ? ` <span class="badge status-${slug(capability.status)}">${escapeHtml(capability.status)}</span>` : ""}</div>${capability.summary ? `<p>${escapeHtml(capability.summary)}</p>` : ""}</li>`,
      )
      .join("\n    ")}
  </ul>
</section>`;
}

function renderConformance(conformance: readonly ConformanceView[]): string {
  if (conformance.length === 0) return "";
  return `<section class="section">
  <div class="section-head"><h2>Conformance</h2></div>
  <div class="table-wrap"><table class="data-table"><thead><tr><th>Check</th><th>Status</th><th>Note</th></tr></thead><tbody>
    ${conformance
      .map(
        (check) =>
          `<tr><td>${escapeHtml(check.name)}</td><td><span class="badge status-${slug(check.status)}">${escapeHtml(check.status)}</span></td><td>${escapeHtml(check.note)}</td></tr>`,
      )
      .join("\n    ")}
  </tbody></table></div>
</section>`;
}

function renderCookbooks(cookbooks: readonly CookbookView[]): string {
  if (cookbooks.length === 0) return "";
  return `<section class="section">
  <div class="section-head"><h2>Cookbooks</h2></div>
  <div class="cookbook-list">
    ${cookbooks
      .map(
        (cookbook) =>
          `<article class="cookbook"><h3>${escapeHtml(cookbook.title)}</h3><p>${escapeHtml(cookbook.summary)}</p><details><summary>Read cookbook</summary><pre class="cookbook-text">${escapeHtml(cookbook.content)}</pre></details></article>`,
      )
      .join("\n    ")}
  </div>
</section>`;
}

function renderProductPage(site: LoadedSite, product: LoadedProduct): string {
  const featuresByOp = new Map<string, FeatureRow[]>();
  for (const linked of product.featureMatrix?.rows ?? []) {
    for (const operation of linked.operations) {
      const list = featuresByOp.get(operation.canonicalKey) ?? [];
      list.push(linked.feature);
      featuresByOp.set(operation.canonicalKey, list);
    }
  }
  const showGate = site.profile.audience === "private-engineering";
  let urlIndex = 0;
  const specSections = product.specs
    .map((loaded) => {
      const spec = loaded.spec;
      const operations = product.operations.filter((operation) => operation.surface === spec.id);
      const specMethods = [...new Set(operations.map((operation) => operation.method))].sort();
      const specTags = [...new Set(operations.flatMap((operation) => operationTagList(operation)))].sort();
      const specAuthKinds = [...new Set(operations.map((operation) => operation.auth.kind))].sort();
      const operationHtml = operations
        .map((operation) => renderOperation(operation, spec.document, urlIndex++, featuresByOp.get(operation.canonicalKey) ?? [], product.profile.id))
        .join("\n");
      const opFilter = renderFilterScope(`ops-${product.profile.id}-${spec.id}`, {
        searchLabel: "Search operations",
        methods: specMethods,
        tags: specTags,
        authKinds: specAuthKinds,
        countText: plural(operations.length, "operation"),
      });
      return `<section class="spec-card" data-spec="${escapeHtml(spec.id)}">
  <div class="spec-head">
    <div>
      <p class="eyebrow">Specification</p>
      <h2>${escapeHtml(spec.label)}</h2>
      <p class="spec-meta"><span class="badge">surface: ${escapeHtml(spec.id)}</span> <span class="badge">contract major: ${escapeHtml(operations[0]?.contractMajor ?? "1")}</span>${spec.runtimePath ? ` <span class="badge">runtime: <code>${escapeHtml(spec.runtimePath)}</code></span>` : ""}</p>
    </div>
    <a class="button button-secondary" href="/openapi/${escapeHtml(product.profile.id)}/${escapeHtml(spec.id)}.json" download>Download OpenAPI</a>
  </div>
  ${renderSpecListener(loaded)}
  <div class="spec-security"><h3>Authentication and security schemes</h3>${renderSecuritySchemes(loaded, policyAuthFor(loaded.listener, product.profile.listenerPolicy))}</div>
  <div class="spec-operations">
    <h3>Operations (${operations.length})</h3>
    <div data-filter-scope="ops-${escapeHtml(product.profile.id)}-${escapeHtml(spec.id)}">
    ${opFilter}
    <div class="op-list">
${operationHtml}
    </div>
    </div>
  </div>
</section>`;
    })
    .join("\n");
  const featureSection = product.featureMatrix
    ? (() => {
        const rows = product.featureMatrix.rows;
        const productNames = new Map([[product.profile.id, product.profile.name]]);
        const statuses = [...new Set(rows.map((row) => row.feature.status))].sort();
        const modes = [...new Set(rows.flatMap((row) => row.feature.modes))].sort();
        const filter = renderFilterScope(`features-${product.profile.id}`, {
          searchLabel: "Search features",
          statuses,
          modes,
          countText: plural(rows.length, "feature"),
        });
        return `<section class="section" id="features">
  <div class="section-head"><h2>Feature matrix</h2><p>Rows selected for this service, linked to their OpenAPI operations and published on the cross-service <a href="/matrix/">feature matrix</a>.</p></div>
  <div data-filter-scope="features-${escapeHtml(product.profile.id)}">
  ${filter}
  <div class="table-wrap"><table class="data-table feature-table">
    <thead><tr><th>Service</th><th>Feature</th><th>Code lifecycle</th><th>Runtime/modes</th><th>Release availability / API contract</th><th>Verification/proof</th></tr></thead>
    <tbody data-filter-list="features">
${renderFeatureRows(rows, productNames, (_productId, featureId) => `feature/${featureId}`, false, showGate)}
    </tbody>
  </table></div>
  </div>
</section>`;
      })()
    : "";
  const body = `<section class="page-head">
  <p class="breadcrumb"><a href="/">${escapeHtml(site.profile.brand.name)}</a> / ${escapeHtml(product.profile.name)}</p>
  <div class="card-badges"><span class="badge">${escapeHtml(product.profile.kind)}</span><span class="badge">${escapeHtml(product.profile.tag)}</span><span class="badge visibility-${escapeHtml(product.profile.visibility)}">${escapeHtml(product.profile.visibility)}</span></div>
  <h1>${escapeHtml(product.profile.name)}</h1>
  <p class="lead">${escapeHtml(product.profile.summary)}</p>
  <div class="stats">
    <div><strong>${product.specs.length}</strong><span>specifications</span></div>
    <div><strong>${product.operations.length}</strong><span>operations</span></div>
    <div><strong>${product.featureMatrix?.rows.length ?? 0}</strong><span>features</span></div>
  </div>
  ${renderBrandPolicy(product.profile.listenerPolicy)}
</section>
${specSections}
${featureSection}
${renderCapabilities(product.capabilities)}
${renderConformance(product.conformance)}
${renderCookbooks(product.cookbooks)}`;
  return renderShell(site, {
    title: `${product.profile.name} | ${site.profile.brand.name}`,
    description: product.profile.summary,
    canonicalPath: `/products/${product.profile.id}/`,
    body,
    active: "product",
  });
}

function llmsText(value: unknown): string {
  return String(value ?? "")
    .replace(/[\x00-\x1f\x7f\u0085\u2028\u2029]+/gu, " ")
    .replace(/[<>\[\]()]/gu, "")
    .replace(/\s+/gu, " ")
    .trim();
}

function renderLlms(site: LoadedSite): string {
  const brand = site.profile.brand;
  const lines: string[] = [`# ${llmsText(brand.name)}`, ""];
  lines.push(llmsText(brand.tagline) || "OpenAPI and feature documentation for the selected services.");
  lines.push("");
  lines.push(`Canonical: ${brand.docsUrl}/`);
  lines.push("");
  lines.push("## Products");
  lines.push("");
  for (const product of site.products) {
    lines.push(`### ${llmsText(product.profile.name)} (${llmsText(product.profile.tag)})`);
    lines.push("");
    lines.push(llmsText(product.profile.summary));
    lines.push("");
    lines.push(`- [Product page](products/${product.profile.id}/index.html)`);
    for (const spec of product.specs) {
      lines.push(`- [OpenAPI ${llmsText(spec.spec.label)}](openapi/${product.profile.id}/${spec.spec.id}.json)`);
    }
    lines.push(`- Operations: ${product.operations.length}`);
    if (product.featureMatrix) {
      lines.push(`- Features: ${product.featureMatrix.rows.length}`);
      for (const row of product.featureMatrix.rows) {
        lines.push(
          `  - ${llmsText(row.feature.id)} ${llmsText(row.feature.title)} (${llmsText(row.feature.status)}; modes: ${llmsText(row.feature.modes.join(", "))})`,
        );
      }
    }
    lines.push("");
  }
  lines.push("## Indexes");
  lines.push("");
  lines.push("- [Overview](index.html)");
  lines.push("- [Operations](operations/index.html)");
  lines.push("- [Feature matrix](matrix/index.html)");
  lines.push("- [Operation inventory CSV](downloads/api.csv)");
  lines.push("- [Feature matrix CSV](downloads/features.csv)");
  lines.push("- [llms.txt](llms.txt)");
  lines.push("");
  return lines.join("\n");
}

function csvCell(value: unknown): string {
  let text = value === undefined || value === null ? "" : String(value);
  if (/^[\x00-\x1f\s]*[=+\-@|]/u.test(text)) text = `'${text}`;
  if (/[",\r\n\t]|^\s|\s$/u.test(text)) text = `"${text.replaceAll('"', '""')}"`;
  return text;
}

/** Render formula-safe CSV with quoted cells. */
export function toCsv(rows: readonly (readonly unknown[])[]): string {
  return `${rows.map((row) => row.map(csvCell).join(",")).join("\n")}\n`;
}

export { csvCell };

function renderFeaturesCsv(site: LoadedSite): string {
  const productNames = new Map(site.products.map((product) => [product.profile.id, product.profile.name]));
  const showGate = site.profile.audience === "private-engineering";
  const rows: unknown[][] = [
    [
      "product",
      "product_name",
      "feature_id",
      "title",
      "domain",
      "status",
      "modes",
      "api_operations",
      "unresolved_operations",
      "verification_gate",
      "witness_count",
      "notes",
    ],
  ];
  for (const linked of site.features) {
    const feature = linked.feature;
    rows.push([
      feature.productId,
      productNames.get(feature.productId) ?? feature.productId,
      feature.id,
      feature.title,
      feature.domain,
      feature.status,
      feature.modes.join("; "),
      linked.operations.map((operation) => operation.canonicalKey).join("; "),
      linked.unresolved.join("; "),
      showGate ? feature.gate ?? "" : "",
      feature.witnesses.length,
      feature.notes,
    ]);
  }
  return toCsv(rows);
}

function renderApiCsv(site: LoadedSite): string {
  const productNames = new Map(site.products.map((product) => [product.profile.id, product.profile.name]));
  const featureMap = new Map<string, string[]>();
  for (const linked of site.features) {
    for (const operation of linked.operations) {
      const list = featureMap.get(operation.canonicalKey) ?? [];
      list.push(linked.feature.id);
      featureMap.set(operation.canonicalKey, list);
    }
  }
  const rows: unknown[][] = [
    [
      "product",
      "product_name",
      "spec",
      "spec_label",
      "contract_major",
      "canonical_key",
      "method",
      "path",
      "operation_id",
      "summary",
      "tags",
      "auth_kind",
      "auth_label",
      "listener_policy",
      "feature_ids",
    ],
  ];
  for (const operation of site.operations) {
    rows.push([
      operation.productId,
      productNames.get(operation.productId) ?? operation.productId,
      operation.surface,
      operation.specLabel,
      operation.contractMajor,
      operation.canonicalKey,
      operation.method,
      operation.path,
      operation.operationId ?? "",
      operation.summary,
      operation.tags.join("; "),
      operation.auth.kind,
      operation.auth.label,
      renderPolicyText(site.products.find((product) => product.profile.id === operation.productId)?.profile.listenerPolicy),
      (featureMap.get(operation.canonicalKey) ?? []).join("; "),
    ]);
  }
  return toCsv(rows);
}

function renderPolicyText(value: unknown): string {
  if (value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    return [record.label ?? record.name, record.boundary ?? record.securityBoundary, record.note ?? record.description]
      .filter((item): item is string => typeof item === "string" && item.trim() !== "")
      .join("; ");
  }
  return String(value);
}

function renderCustomerHome(site: LoadedSite): string {
  const brand = site.profile.brand;
  const totals = { outcomes: 0, setup: 0, examples: 0, limitations: 0 };
  for (const product of site.products) {
    const content = product.customer;
    if (!content) continue;
    totals.outcomes += content.outcomes.length;
    totals.setup += content.setup.length;
    totals.examples += content.examples.length;
    totals.limitations += content.limitations.length;
  }
  const productCards = site.products
    .map((product) => {
      const content = product.customer!;
      const outcomeItems = content.outcomes
        .slice(0, 3)
        .map((outcome) => `<li>${escapeHtml(outcome.title)}</li>`)
        .join("");
      const more = content.outcomes.length > 3 ? `<li class="muted">And ${content.outcomes.length - 3} more</li>` : "";
      return `<article class="product-card">
  <div class="card-badges"><span class="badge">${escapeHtml(product.profile.kind)}</span><span class="badge">${escapeHtml(product.profile.tag)}</span></div>
  <h2><a href="/products/${escapeHtml(product.profile.id)}/">${escapeHtml(product.profile.name)}</a></h2>
  <p>${escapeHtml(product.profile.summary)}</p>
  <ul class="spec-list">${outcomeItems}${more}</ul>
  <div class="card-stats">
    <span>${plural(content.outcomes.length, "outcome")}</span>
    <span>${plural(content.examples.length, "example")}</span>
    <span>${plural(content.limitations.length, "limitation")}</span>
  </div>
  <a class="button" href="/products/${escapeHtml(product.profile.id)}/">Open guide</a>
</article>`;
    })
    .join("\n");
  return `<section class="hero">
  <p class="eyebrow">Customer guide</p>
  <h1>${escapeHtml(brand.name)}</h1>
  <p class="lead">${escapeHtml(brand.tagline || "Approved outcomes, setup, examples and limitations for the selected products.")}</p>
  <div class="stats">
    <div><strong>${site.products.length}</strong><span>products</span></div>
    <div><strong>${totals.outcomes}</strong><span>outcomes</span></div>
    <div><strong>${totals.examples}</strong><span>examples</span></div>
    <div><strong>${totals.limitations}</strong><span>limitations</span></div>
  </div>
  <div class="hero-actions">
    <a class="button" href="/limitations/">Read limitations</a>
    <a class="button button-secondary" href="/llms.txt">llms.txt</a>
  </div>
</section>
<section class="section">
  <div class="section-head"><h2>Products</h2><p>Approved customer material for each selected product.</p></div>
  <div class="product-grid">
${productCards}
  </div>
</section>`;
}

function renderCustomerProductPage(site: LoadedSite, product: LoadedProduct): string {
  const content = product.customer!;
  const outcomeTitles = new Map(content.outcomes.map((outcome) => [outcome.id, outcome.title]));
  const outcomes = content.outcomes
    .map(
      (outcome) => `<article class="customer-item" id="outcome-${slug(outcome.id)}">
    <div class="customer-head"><h3>${escapeHtml(outcome.title)}</h3>${outcome.status ? `<span class="badge">${escapeHtml(outcome.status)}</span>` : ""}</div>
    <p>${escapeHtml(outcome.summary)}</p>
  </article>`,
    )
    .join("\n    ");
  let setupIndex = 0;
  let exampleIndex = 0;
  const setup = content.setup
    .map((item) => {
      setupIndex += 1;
      const target = `customer-setup-example-${setupIndex}`;
      const exampleHtml = item.example
        ? `<div class="code-box"><div class="code-head"><span>Example</span><button type="button" class="copy-btn" data-copy-target="${escapeHtml(target)}">Copy</button></div><pre><code id="${escapeHtml(target)}">${escapeHtml(item.example)}</code></pre></div>`
        : "";
      return `<article class="customer-item" id="setup-${setupIndex}">
    <h3>${escapeHtml(item.title)}</h3>
    ${item.summary ? `<p>${escapeHtml(item.summary)}</p>` : ""}
    <ol class="customer-steps">${item.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
    ${exampleHtml}
  </article>`;
    })
    .join("\n    ");
  const examples = content.examples
    .map((item) => {
      exampleIndex += 1;
      const target = `customer-example-${exampleIndex}`;
      const meta: string[] = [];
      if (item.setup) meta.push(`<span><strong>Needs:</strong> ${escapeHtml(item.setup)}</span>`);
      if (item.outcome) {
        const title = outcomeTitles.get(item.outcome) ?? item.outcome;
        meta.push(
          `<span><strong>Outcome:</strong> <a href="#outcome-${slug(item.outcome)}">${escapeHtml(title)}</a></span>`,
        );
      }
      return `<article class="customer-item" id="example-${exampleIndex}">
    <h3>${escapeHtml(item.title)}</h3>
    ${item.summary ? `<p>${escapeHtml(item.summary)}</p>` : ""}
    ${meta.length ? `<div class="customer-meta">${meta.join(" ")}</div>` : ""}
    ${item.steps ? `<ol class="customer-steps">${item.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>` : ""}
    <div class="code-box"><div class="code-head"><span>Example</span><button type="button" class="copy-btn" data-copy-target="${escapeHtml(target)}">Copy</button></div><pre><code id="${escapeHtml(target)}">${escapeHtml(item.example)}</code></pre></div>
  </article>`;
    })
    .join("\n    ");
  const limitations = content.limitations
    .map(
      (item, index) => `<article class="customer-item" id="limitation-${escapeHtml(product.profile.id)}-${index + 1}">
    <h3>${escapeHtml(item.title)}</h3>
    <p>${escapeHtml(item.detail)}</p>
  </article>`,
    )
    .join("\n    ");
  const body = `<section class="page-head">
  <p class="breadcrumb"><a href="/">${escapeHtml(site.profile.brand.name)}</a> / ${escapeHtml(product.profile.name)}</p>
  <div class="card-badges"><span class="badge">${escapeHtml(product.profile.kind)}</span><span class="badge">${escapeHtml(product.profile.tag)}</span></div>
  <h1>${escapeHtml(product.profile.name)}</h1>
  <p class="lead">${escapeHtml(product.profile.summary)}</p>
  <div class="stats">
    <div><strong>${content.outcomes.length}</strong><span>outcomes</span></div>
    <div><strong>${content.setup.length}</strong><span>setup guides</span></div>
    <div><strong>${content.examples.length}</strong><span>examples</span></div>
    <div><strong>${content.limitations.length}</strong><span>limitations</span></div>
  </div>
</section>
<section class="section" id="outcomes">
  <div class="section-head"><h2>Approved outcomes</h2><p>What this product does for approved customer use.</p></div>
  <div class="customer-list">
    ${outcomes}
  </div>
</section>
<section class="section" id="setup">
  <div class="section-head"><h2>Setup</h2><p>Prerequisites and steps for a working setup.</p></div>
  <div class="customer-list">
    ${setup}
  </div>
</section>
<section class="section" id="examples">
  <div class="section-head"><h2>Examples</h2><p>Approved examples with their setup conditions.</p></div>
  <div class="customer-list">
    ${examples}
  </div>
</section>
<section class="section" id="limitations">
  <div class="section-head"><h2>Limitations</h2><p>Known limits for this release. See the <a href="/limitations/">combined limitations page</a>.</p></div>
  <div class="customer-list">
    ${limitations}
  </div>
</section>`;
  return renderShell(site, {
    title: `${product.profile.name} | ${site.profile.brand.name}`,
    description: product.profile.summary,
    canonicalPath: `/products/${product.profile.id}/`,
    body,
    active: "product",
  });
}

function renderCustomerLimitationsPage(site: LoadedSite): string {
  const sections = site.products
    .map((product) => {
      const content = product.customer!;
      const items = content.limitations
        .map(
          (item, index) => `<article class="customer-item" id="limitation-${escapeHtml(product.profile.id)}-${index + 1}">
    <h3>${escapeHtml(item.title)}</h3>
    <p>${escapeHtml(item.detail)}</p>
  </article>`,
        )
        .join("\n    ");
      return `<section class="section">
  <div class="section-head"><h2><a href="/products/${escapeHtml(product.profile.id)}/">${escapeHtml(product.profile.name)}</a></h2><p>${escapeHtml(product.profile.summary)}</p></div>
  <div class="customer-list">
    ${items}
  </div>
</section>`;
    })
    .join("\n");
  const count = site.products.reduce((total, product) => total + (product.customer?.limitations.length ?? 0), 0);
  const body = `<section class="page-head">
  <p class="eyebrow">Customer guide</p>
  <h1>Limitations</h1>
  <p class="lead">${plural(count, "known limitation")} across the selected products.</p>
</section>
${sections}`;
  return renderShell(site, {
    title: `Limitations | ${site.profile.brand.name}`,
    description: `Known limitations for ${site.profile.brand.name}.`,
    canonicalPath: "/limitations/",
    body,
    active: "limitations",
  });
}

function renderCustomerLlms(site: LoadedSite): string {
  const brand = site.profile.brand;
  const lines: string[] = [`# ${llmsText(brand.name)}`, ""];
  lines.push(llmsText(brand.tagline) || "Approved outcomes, setup, examples and limitations for the selected products.");
  lines.push("");
  lines.push(`Canonical: ${brand.docsUrl}/`);
  lines.push("");
  lines.push("## Products");
  lines.push("");
  for (const product of site.products) {
    const content = product.customer!;
    lines.push(`### ${llmsText(product.profile.name)} (${llmsText(product.profile.tag)})`);
    lines.push("");
    lines.push(llmsText(product.profile.summary));
    lines.push("");
    lines.push(`- [Product guide](products/${product.profile.id}/index.html)`);
    lines.push("- Outcomes:");
    for (const outcome of content.outcomes) {
      const status = outcome.status ? ` (${llmsText(outcome.status)})` : "";
      lines.push(`  - ${llmsText(outcome.id)} ${llmsText(outcome.title)}${status}. ${llmsText(outcome.summary)}`);
    }
    lines.push("- Setup:");
    for (const item of content.setup) {
      lines.push(`  - ${llmsText(item.title)}. ${llmsText(item.steps.join(" "))}`);
    }
    lines.push("- Examples:");
    for (const item of content.examples) {
      lines.push(`  - ${llmsText(item.title)}. ${llmsText(item.example)}`);
    }
    lines.push("- Limitations:");
    for (const item of content.limitations) {
      lines.push(`  - ${llmsText(item.title)}. ${llmsText(item.detail)}`);
    }
    lines.push("");
  }
  lines.push("## Indexes");
  lines.push("");
  lines.push("- [Overview](index.html)");
  lines.push("- [Limitations](limitations/index.html)");
  lines.push("- [llms.txt](llms.txt)");
  lines.push("");
  return lines.join("\n");
}

function addBrandAssets(files: Map<string, string | Uint8Array>, site: LoadedSite): void {
  const brand = site.profile.brand;
  files.set("assets/hub.css", readFileSync(path.join(ROOT, "docs-hub", "hub.css")));
  files.set("assets/hub.js", readFileSync(path.join(ROOT, "docs-hub", "hub.js")));
  files.set("assets/theme.js", readFileSync(path.join(ROOT, "docs-hub", "theme.js")));
  files.set("assets/brand.css", renderBrandCss(brand, site.themeCss));
  files.set("assets/brand-mark.svg", renderBrandMark(brand));
  const fonts = [
    "InterVariable.woff2",
    "InterVariable-Latin.woff2",
    "InterVariable-Italic.woff2",
    "OpenMono-Regular.woff2",
    "OpenMono-Regular-Latin.woff2",
    "OpenMono-SemiBold.woff2",
    "Inter-OFL.txt",
    "OpenMono-OFL.txt",
  ];
  for (const font of fonts) {
    files.set(`assets/fonts/${font}`, readFileSync(path.join(ROOT, "src", "assets", "fonts", font)));
  }
}

function renderCustomerSite(site: LoadedSite): RenderedSite {
  const files = new Map<string, string | Uint8Array>();
  const brand = site.profile.brand;
  files.set("index.html", renderShell(site, {
    title: `${brand.name} | Customer guide`,
    description: brand.tagline || `Approved outcomes, setup, examples and limitations for ${brand.name}.`,
    canonicalPath: "/",
    body: renderCustomerHome(site),
    active: "home",
  }));
  files.set("limitations/index.html", renderCustomerLimitationsPage(site));
  for (const product of site.products) {
    files.set(`products/${product.profile.id}/index.html`, renderCustomerProductPage(site, product));
  }
  files.set("llms.txt", renderCustomerLlms(site));
  addBrandAssets(files, site);
  files.set("assets/customer.css", readFileSync(path.join(ROOT, "docs-hub", "customer.css")));
  return { files };
}

export interface RenderedSite {
  readonly files: ReadonlyMap<string, string | Uint8Array>;
}

/** Render every file for a loaded site before anything touches the output directory. */
export function renderSite(site: LoadedSite): RenderedSite {
  if (site.profile.audience === "customer") return renderCustomerSite(site);
  const files = new Map<string, string | Uint8Array>();
  const brand = site.profile.brand;
  files.set("index.html", renderShell(site, {
    title: `${brand.name} | OpenAPI and feature documentation`,
    description: brand.tagline || `OpenAPI and feature documentation for ${brand.name}.`,
    canonicalPath: "/",
    body: renderHome(site),
    active: "home",
  }));
  files.set("operations/index.html", renderOperationsPage(site));
  files.set("matrix/index.html", renderMatrixPage(site));
  for (const product of site.products) {
    files.set(`products/${product.profile.id}/index.html`, renderProductPage(site, product));
    for (const spec of product.specs) {
      files.set(`openapi/${product.profile.id}/${spec.spec.id}.json`, `${JSON.stringify(spec.spec.document, null, 2)}\n`);
    }
  }
  files.set("downloads/features.csv", renderFeaturesCsv(site));
  files.set("downloads/api.csv", renderApiCsv(site));
  files.set("llms.txt", renderLlms(site));
  addBrandAssets(files, site);
  return { files };
}

/** Compute the deterministic inventory of output files. */
export function buildInventory(files: ReadonlyMap<string, string | Uint8Array>): string {
  const entries: Record<string, { readonly bytes: number; readonly sha256: string }> = {};
  for (const file of [...files.keys()].sort()) {
    const content = files.get(file)!;
    const bytes = typeof content === "string" ? Buffer.from(content, "utf8") : Buffer.from(content);
    entries[file] = {
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  }
  return `${JSON.stringify({ schema: "docs-hub.inventory/v1", files: entries }, null, 2)}\n`;
}

export function loadAssetFiles(): { readonly fonts: readonly string[] } {
  const fonts = [
    "InterVariable.woff2",
    "InterVariable-Latin.woff2",
    "InterVariable-Italic.woff2",
    "OpenMono-Regular.woff2",
    "OpenMono-Regular-Latin.woff2",
    "OpenMono-SemiBold.woff2",
    "Inter-OFL.txt",
    "OpenMono-OFL.txt",
  ];
  for (const font of fonts) {
    const full = path.join(ROOT, "src", "assets", "fonts", font);
    if (!existsSync(full)) throw new Error(`Missing font asset: ${font}`);
  }
  return { fonts };
}

export type { LoadedProduct, LoadedSite, SpecDocument };
