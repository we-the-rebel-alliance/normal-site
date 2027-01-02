/** Profile schema, input allowlisting and feature matrix loading for the docs hub. */

import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  extractOperations,
  extractSecuritySchemes,
  indexOperations,
  resolveOperationReference,
  type Operation,
  type OperationIndex,
  type SecuritySchemeView,
  type SpecDocument,
} from "./openapi.ts";

export type Audience = "public-builder" | "private-engineering";
export type ProductKind = "service" | "platform" | "plugin";
export type Visibility = "public" | "private";

export interface BrandProfile {
  readonly id: string;
  readonly name: string;
  readonly domain: string;
  readonly docsUrl: string;
  readonly tagline?: string;
  readonly accentHex: string;
  readonly logoText?: string;
  readonly supportUrl?: string;
  readonly themeCss?: string;
}

export interface SpecProfile {
  readonly id: string;
  readonly label: string;
  readonly file: string;
  readonly runtimePath?: string;
  readonly listener?: unknown;
  readonly contractMajor?: string | number;
}

export interface CookbookProfile {
  readonly title: string;
  readonly summary: string;
  readonly file: string;
}

export interface ProductProfile {
  readonly id: string;
  readonly name: string;
  readonly kind: ProductKind;
  readonly tag: string;
  readonly visibility: Visibility;
  readonly summary: string;
  readonly listenerPolicy?: unknown;
  readonly specs: readonly SpecProfile[];
  readonly featureMatrix?: { readonly file: string };
  readonly capabilities?: { readonly file: string };
  readonly conformance?: { readonly file: string };
  readonly cookbooks?: readonly CookbookProfile[];
}

export interface DocsProfile {
  readonly schema: "rebel.docs-profile/v1";
  readonly audience: Audience;
  readonly brand: BrandProfile;
  readonly products: readonly ProductProfile[];
}

export interface FeatureRow {
  readonly productId: string;
  readonly id: string;
  readonly title: string;
  readonly domain: string;
  readonly domainTitle: string;
  readonly status: string;
  readonly modes: readonly string[];
  readonly openapiOps: readonly string[];
  readonly notes: string;
  readonly path?: string;
  readonly gate?: string;
  readonly witnesses: readonly unknown[];
  readonly visibility?: string;
  readonly deprecatedIn?: string;
  readonly replacedBy?: string;
  readonly migration?: string;
  readonly removedIn?: string;
}

export interface LinkedFeature {
  readonly feature: FeatureRow;
  readonly operations: readonly Operation[];
  readonly unresolved: readonly string[];
}

export interface FeatureMatrix {
  readonly schema: string;
  readonly snapshot?: { readonly label?: string; readonly version?: string };
  readonly domains: ReadonlyMap<string, string>;
  readonly rows: readonly LinkedFeature[];
}

export interface CapabilityView {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly status?: string;
}

export interface ConformanceView {
  readonly name: string;
  readonly status: string;
  readonly note: string;
}

export interface CookbookView {
  readonly title: string;
  readonly summary: string;
  readonly file: string;
  readonly content: string;
}

export interface LoadedSpec {
  readonly spec: SpecDocument;
  readonly listener: unknown;
  readonly securitySchemes: readonly SecuritySchemeView[];
  readonly declaresSecurity: boolean;
  readonly declaresSecuritySchemes: boolean;
}

export interface LoadedProduct {
  readonly profile: ProductProfile;
  readonly specs: readonly LoadedSpec[];
  readonly operations: readonly Operation[];
  readonly featureMatrix?: FeatureMatrix;
  readonly capabilities: readonly CapabilityView[];
  readonly conformance: readonly ConformanceView[];
  readonly cookbooks: readonly CookbookView[];
}

export interface LoadedSite {
  readonly profile: DocsProfile;
  readonly products: readonly LoadedProduct[];
  readonly operations: readonly Operation[];
  readonly operationIndex: OperationIndex;
  readonly features: readonly LinkedFeature[];
  readonly themeCss: string;
}

const ID_PATTERN = /^[a-z][a-z0-9-]{0,62}$/u;
const ACCENT_PATTERN = /^#(?:[0-9a-fA-F]{6})$/u;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function need(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function needString(value: unknown, field: string): string {
  need(typeof value === "string" && value.trim() !== "", `Missing ${field}`);
  return value.trim();
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  need(typeof value === "string" && value.trim() !== "", `Invalid ${field}`);
  return value.trim();
}

function validateUrl(value: unknown, field: string): string {
  const raw = needString(value, field);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`Invalid ${field}: ${raw}`);
  }
  const localHttp =
    url.protocol === "http:" &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1");
  need(url.protocol === "https:" || localHttp, `${field} must use https`);
  need(!url.username && !url.password, `${field} must not include credentials`);
  need(!url.search && !url.hash, `${field} must not include a query or fragment`);
  return `${url.origin}${url.pathname.replace(/\/+$/u, "")}`;
}

function expandAccent(value: string): string {
  const lower = value.toLowerCase();
  if (lower.length === 4) {
    return `#${lower[1]}${lower[1]}${lower[2]}${lower[2]}${lower[3]}${lower[3]}`;
  }
  return lower;
}

/** Validate a `rebel.docs-profile/v1` object. */
export function validateProfile(raw: unknown): DocsProfile {
  need(isRecord(raw), "Profile must be a JSON object");
  need(raw.schema === "rebel.docs-profile/v1", "Profile schema must be rebel.docs-profile/v1");
  const audience = raw.audience;
  need(audience === "public-builder" || audience === "private-engineering", "Invalid audience");
  const brandRaw = raw.brand;
  need(isRecord(brandRaw), "Missing brand");
  const brandId = needString(brandRaw.id, "brand.id");
  need(ID_PATTERN.test(brandId), `Invalid brand.id: ${brandId}`);
  const brandName = needString(brandRaw.name, "brand.name");
  const domain = needString(brandRaw.domain, "brand.domain");
  need(/^[a-z0-9.-]+$/iu.test(domain), `Invalid brand.domain: ${domain}`);
  const docsUrl = validateUrl(brandRaw.docsUrl, "brand.docsUrl");
  const accentRaw = needString(brandRaw.accentHex, "brand.accentHex");
  const accentSize = accentRaw.length === 4 || accentRaw.length === 7;
  need(ACCENT_PATTERN.test(accentRaw) || (accentSize && /^#[0-9a-fA-F]{3}$/u.test(accentRaw)), "brand.accentHex must be a hex colour");
  const brand: BrandProfile = {
    id: brandId,
    name: brandName,
    domain,
    docsUrl,
    accentHex: expandAccent(accentRaw),
    ...(optionalString(brandRaw.tagline, "brand.tagline")
      ? { tagline: optionalString(brandRaw.tagline, "brand.tagline") }
      : {}),
    ...(optionalString(brandRaw.logoText, "brand.logoText")
      ? { logoText: optionalString(brandRaw.logoText, "brand.logoText") }
      : {}),
    ...(brandRaw.supportUrl !== undefined
      ? { supportUrl: validateUrl(brandRaw.supportUrl, "brand.supportUrl") }
      : {}),
    ...(brandRaw.themeCss !== undefined
      ? { themeCss: needString(brandRaw.themeCss, "brand.themeCss") }
      : {}),
  };
  const productsRaw = raw.products;
  need(Array.isArray(productsRaw) && productsRaw.length > 0, "Select at least one product");
  const ids = new Set<string>();
  const products: ProductProfile[] = productsRaw.map((entry, index) => {
    need(isRecord(entry), `Invalid product at index ${index}`);
    const id = needString(entry.id, `products[${index}].id`);
    need(ID_PATTERN.test(id), `Invalid product id: ${id}`);
    need(!ids.has(id), `Duplicate product id: ${id}`);
    ids.add(id);
    const kind = entry.kind;
    need(kind === "service" || kind === "platform" || kind === "plugin", `Invalid kind for ${id}`);
    const visibility = entry.visibility;
    need(visibility === "public" || visibility === "private", `Invalid visibility for ${id}`);
    const specsRaw = entry.specs;
    need(Array.isArray(specsRaw), `Missing specs for ${id}`);
    const specIds = new Set<string>();
    const specs = specsRaw.map((specRaw, specIndex): SpecProfile => {
      need(isRecord(specRaw), `Invalid spec at ${id}[${specIndex}]`);
      const specId = needString(specRaw.id, `${id}.specs[${specIndex}].id`);
      need(ID_PATTERN.test(specId), `Invalid spec id: ${specId}`);
      need(!specIds.has(specId), `Duplicate spec id for ${id}: ${specId}`);
      specIds.add(specId);
      const runtimePath = optionalString(specRaw.runtimePath, `${id}.specs[${specIndex}].runtimePath`);
      const contractRaw = specRaw.contractMajor;
      need(
        contractRaw === undefined ||
          typeof contractRaw === "string" ||
          typeof contractRaw === "number",
        `Invalid contractMajor for ${id}.${specId}`,
      );
      return {
        id: specId,
        label: needString(specRaw.label, `${id}.specs[${specIndex}].label`),
        file: needString(specRaw.file, `${id}.specs[${specIndex}].file`),
        ...(runtimePath ? { runtimePath } : {}),
        ...(specRaw.listener !== undefined ? { listener: specRaw.listener } : {}),
        ...(contractRaw !== undefined ? { contractMajor: contractRaw } : {}),
      };
    });
    const fileBox = (key: "featureMatrix" | "capabilities" | "conformance") => {
      const value = entry[key];
      if (value === undefined) return undefined;
      need(isRecord(value), `Invalid ${key} for ${id}`);
      return { file: needString(value.file, `${id}.${key}.file`) };
    };
    const cookbooksRaw = entry.cookbooks;
    let cookbooks: CookbookProfile[] | undefined;
    if (cookbooksRaw !== undefined) {
      need(Array.isArray(cookbooksRaw), `Invalid cookbooks for ${id}`);
      cookbooks = cookbooksRaw.map((item, cookbookIndex) => {
        need(isRecord(item), `Invalid cookbook at ${id}[${cookbookIndex}]`);
        return {
          title: needString(item.title, `${id}.cookbooks[${cookbookIndex}].title`),
          summary: needString(item.summary, `${id}.cookbooks[${cookbookIndex}].summary`),
          file: needString(item.file, `${id}.cookbooks[${cookbookIndex}].file`),
        };
      });
    }
    const featureMatrix = fileBox("featureMatrix");
    const capabilities = fileBox("capabilities");
    const conformance = fileBox("conformance");
    return {
      id,
      name: needString(entry.name, `${id}.name`),
      kind,
      tag: needString(entry.tag, `${id}.tag`),
      visibility,
      summary: needString(entry.summary, `${id}.summary`),
      ...(entry.listenerPolicy !== undefined ? { listenerPolicy: entry.listenerPolicy } : {}),
      specs,
      ...(featureMatrix ? { featureMatrix } : {}),
      ...(capabilities ? { capabilities } : {}),
      ...(conformance ? { conformance } : {}),
      ...(cookbooks ? { cookbooks } : {}),
    };
  });
  return { schema: "rebel.docs-profile/v1", audience, brand, products };
}

function resolveInside(inputDir: string, relative: string, label: string): string {
  need(typeof relative === "string" && relative.trim() !== "", `Missing file for ${label}`);
  need(!path.isAbsolute(relative), `${label} must be a relative path`);
  const root = path.resolve(inputDir);
  const full = path.resolve(root, relative);
  need(full === root || full.startsWith(root + path.sep), `${label} escapes the input directory`);
  need(existsSync(full) && statSync(full).isFile(), `Missing input file for ${label}: ${relative}`);
  return full;
}

function readJsonFile(inputDir: string, relative: string, label: string): { value: unknown; raw: string } {
  const full = resolveInside(inputDir, relative, label);
  const raw = readFileSync(full, "utf8");
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid JSON in ${relative}`);
  }
  return { value, raw };
}

/** Refuse private markers and internal source evidence for the public-builder audience. */
export function assertPublicSafe(value: unknown, context: string): void {
  const stack = new Set<unknown>();
  const checkString = (text: string, field: string) => {
    need(!/^\s*visibility\s*:\s*["']?private["']?\s*$/imu.test(text), `${context}: private visibility in ${field}`);
    need(
      !/"(?:visibility)"\s*:\s*"private"/iu.test(text),
      `${context}: private visibility in ${field}`,
    );
    const patterns: ReadonlyArray<{ readonly regex: RegExp; readonly reason: string }> = [
      {
        regex: /(?:^|[\s`'"(])(?:(?:crates|apps|packages|src|scripts|\.github)\/|docs\/[\w.-]+)/u,
        reason: "internal source path",
      },
      {
        regex: /github\.com\/[\w.-]+\/[\w.-]+\/blob\/[0-9a-f]{7,}/iu,
        reason: "pinned source witness",
      },
      {
        regex: /(?:^|[\s`'"(])\/(?:home|Users|tmp|workspace)\//u,
        reason: "local filesystem path",
      },
      { regex: /^[A-Za-z]:\\/u, reason: "local filesystem path" },
      { regex: /file:\/\//iu, reason: "local file reference" },
      { regex: /\b[0-9a-f]{40}\b/iu, reason: "full commit hash" },
    ];
    for (const { regex, reason } of patterns) {
      need(!regex.test(text), `${context}: ${reason} in ${field}`);
    }
  };
  const walk = (node: unknown, field: string) => {
    if (typeof node === "string") {
      checkString(node, field);
      return;
    }
    if (typeof node !== "object" || node === null) return;
    if (stack.has(node)) return;
    stack.add(node);
    if (Array.isArray(node)) {
      node.forEach((item, index) => walk(item, `${field}[${index}]`));
      stack.delete(node);
      return;
    }
    const record = node as Record<string, unknown>;
    if (typeof record.visibility === "string" && record.visibility.toLowerCase() === "private") {
      throw new Error(`${context}: private visibility in ${field}`);
    }
    for (const [key, child] of Object.entries(record)) {
      if (key.toLowerCase() === "witnesses") {
        const empty =
          child === null ||
          child === undefined ||
          (Array.isArray(child) && child.length === 0) ||
          (isRecord(child) && Object.keys(child).length === 0) ||
          child === "";
        need(empty, `${context}: private source witnesses in ${field}.${key}`);
      }
      walk(child, `${field}.${key}`);
    }
    stack.delete(node);
  };
  walk(value, context);
}

function cleanModes(value: unknown, context: string): string[] {
  if (value === undefined) return ["All"];
  if (typeof value === "string" && value.trim()) {
    const parts = value.split(",").map((item) => item.trim()).filter(Boolean);
    need(parts.length > 0, `${context}: empty modes`);
    return parts;
  }
  need(Array.isArray(value), `${context}: invalid modes`);
  const modes = value.map((item) => needString(item, `${context}.modes`));
  need(modes.length > 0, `${context}: empty modes`);
  return modes;
}

function collectOperationRefs(value: unknown, context: string): string[] {
  if (value === undefined) return [];
  need(Array.isArray(value), `${context}: invalid openapi_ops`);
  const refs: string[] = [];
  for (const item of value) {
    if (typeof item === "string" && item.trim()) {
      refs.push(item.trim());
      continue;
    }
    if (isRecord(item)) {
      if (typeof item.operationId === "string" && item.operationId.trim()) {
        refs.push(item.operationId.trim());
      } else if (typeof item.canonical_key === "string" && item.canonical_key.trim()) {
        refs.push(item.canonical_key.trim());
      } else if (typeof item.canonicalKey === "string" && item.canonicalKey.trim()) {
        refs.push(item.canonicalKey.trim());
      } else if (typeof item.method === "string" && typeof item.path === "string") {
        refs.push(`${item.method.trim().toUpperCase()} ${item.path.trim()}`);
      } else {
        throw new Error(`${context}: invalid operation reference`);
      }
      continue;
    }
    throw new Error(`${context}: invalid operation reference`);
  }
  return refs;
}

interface LoadedMatrixRaw {
  readonly schema: string;
  readonly snapshot?: { readonly label?: string; readonly version?: string };
  readonly domains: ReadonlyMap<string, string>;
  readonly rows: readonly FeatureRow[];
}

function loadFeatureMatrixRaw(
  inputDir: string,
  productId: string,
  file: string,
  audience: Audience,
): { matrix: LoadedMatrixRaw; rawValue: unknown } {
  const { value } = readJsonFile(inputDir, file, `${productId}.featureMatrix`);
  if (audience === "public-builder") assertPublicSafe(value, file);
  let rawMatrix: Record<string, unknown>;
  if (Array.isArray(value)) rawMatrix = { features: value };
  else {
    need(isRecord(value), `${file}: feature matrix must be an object or array`);
    rawMatrix = value;
  }
  if (rawMatrix.schema !== undefined) {
    need(typeof rawMatrix.schema === "string" && rawMatrix.schema.trim() !== "", `${file}: invalid feature matrix schema`);
  }
  const schema = typeof rawMatrix.schema === "string" ? rawMatrix.schema : "rebel.feature-matrix/v1";
  const featuresRaw = rawMatrix.features ?? rawMatrix.rows;
  need(Array.isArray(featuresRaw), `${file}: missing features array`);
  const domainTitles = new Map<string, string>();
  if (Array.isArray(rawMatrix.domains)) {
    for (const entry of rawMatrix.domains) {
      if (!isRecord(entry)) continue;
      if (typeof entry.id === "string" && typeof entry.title === "string") {
        domainTitles.set(entry.id, entry.title);
      }
    }
  }
  const ids = new Set<string>();
  const rows: FeatureRow[] = featuresRaw.map((entry, index) => {
    const context = `${file}.features[${index}]`;
    need(isRecord(entry), `${context}: invalid row`);
    const id = needString(entry.id, `${context}.id`);
    need(!ids.has(id), `${context}: duplicate feature id ${id}`);
    ids.add(id);
    const title = needString(entry.title ?? entry.name, `${context}.title`);
    const status = needString(entry.status ?? entry.state, `${context}.status`);
    const domain = optionalString(entry.domain ?? entry.area, `${context}.domain`) ?? "general";
    const modes = cleanModes(entry.modes ?? entry.mode, context);
    const openapiOps = collectOperationRefs(
      entry.openapi_ops ?? entry.operations ?? entry.api_ops ?? entry.apiOperations,
      context,
    );
    const notes = optionalString(entry.notes ?? entry.summary ?? entry.description, `${context}.notes`) ?? "";
    const pathValue = optionalString(entry.path, `${context}.path`);
    const gate = optionalString(entry.gate ?? entry.verification, `${context}.gate`);
    const witnessRaw = entry.witnesses ?? entry.witness;
    const witnesses = Array.isArray(witnessRaw)
      ? witnessRaw
      : witnessRaw === undefined
        ? []
        : [witnessRaw];
    if (audience === "public-builder") {
      need(!pathValue, `${file}: internal source path in ${id}`);
      need(witnesses.length === 0, `${file}: private source witnesses in ${id}`);
      need(
        entry.visibility === undefined || String(entry.visibility).toLowerCase() !== "private",
        `${file}: private visibility in ${id}`,
      );
    }
    return {
      productId,
      id,
      title,
      domain,
      domainTitle: domainTitles.get(domain) ?? domain,
      status,
      modes,
      openapiOps,
      notes,
      ...(pathValue ? { path: pathValue } : {}),
      ...(gate ? { gate } : {}),
      witnesses,
      ...(entry.visibility !== undefined ? { visibility: String(entry.visibility) } : {}),
      ...(optionalString(entry.deprecated_in, `${context}.deprecated_in`)
        ? { deprecatedIn: optionalString(entry.deprecated_in, `${context}.deprecated_in`) }
        : {}),
      ...(optionalString(entry.replaced_by, `${context}.replaced_by`)
        ? { replacedBy: optionalString(entry.replaced_by, `${context}.replaced_by`) }
        : {}),
      ...(optionalString(entry.migration, `${context}.migration`)
        ? { migration: optionalString(entry.migration, `${context}.migration`) }
        : {}),
      ...(optionalString(entry.removed_in, `${context}.removed_in`)
        ? { removedIn: optionalString(entry.removed_in, `${context}.removed_in`) }
        : {}),
    };
  });
  const snapshotRaw = isRecord(rawMatrix.snapshot) ? rawMatrix.snapshot : undefined;
  return {
    matrix: {
      schema,
      ...(snapshotRaw
        ? {
            snapshot: {
              ...(typeof snapshotRaw.label === "string" ? { label: snapshotRaw.label } : {}),
              ...(typeof snapshotRaw.version === "string" ? { version: snapshotRaw.version } : {}),
            },
          }
        : {}),
      domains: domainTitles,
      rows,
    },
    rawValue: rawMatrix,
  };
}

function loadCapabilities(
  inputDir: string,
  productId: string,
  file: string,
  audience: Audience,
): CapabilityView[] {
  const { value } = readJsonFile(inputDir, file, `${productId}.capabilities`);
  if (audience === "public-builder") assertPublicSafe(value, file);
  const entries: unknown[] = [];
  if (Array.isArray(value)) entries.push(...value);
  else if (isRecord(value)) {
    if (Array.isArray(value.capabilities)) entries.push(...value.capabilities);
    else if (isRecord(value.capabilities)) {
      for (const [key, item] of Object.entries(value.capabilities)) {
        entries.push(isRecord(item) ? { id: key, ...item } : { id: key, label: String(item) });
      }
    } else entries.push(value);
  }
  return entries.flatMap((entry): CapabilityView[] => {
    if (typeof entry === "string") return [{ id: entry, label: entry, summary: "" }];
    if (!isRecord(entry)) return [];
    const id = optionalString(entry.id ?? entry.name ?? entry.key, `${file}.capability.id`);
    if (!id) return [];
    return [
      {
        id,
        label: optionalString(entry.label ?? entry.title, `${file}.capability.label`) ?? id,
        summary: optionalString(entry.summary ?? entry.description ?? entry.note, `${file}.capability.summary`) ?? "",
        ...(optionalString(entry.status, `${file}.capability.status`)
          ? { status: optionalString(entry.status, `${file}.capability.status`) }
          : {}),
      },
    ];
  });
}

function loadConformance(
  inputDir: string,
  productId: string,
  file: string,
  audience: Audience,
): ConformanceView[] {
  const { value } = readJsonFile(inputDir, file, `${productId}.conformance`);
  if (audience === "public-builder") assertPublicSafe(value, file);
  let entries: unknown[] = [];
  if (Array.isArray(value)) entries = value;
  else if (isRecord(value)) {
    for (const key of ["checks", "cases", "results", "conformance"]) {
      if (Array.isArray(value[key])) {
        entries = value[key] as unknown[];
        break;
      }
    }
  }
  return entries.flatMap((entry): ConformanceView[] => {
    if (!isRecord(entry)) return [];
    const name = optionalString(entry.name ?? entry.title ?? entry.id, `${file}.check.name`);
    if (!name) return [];
    return [
      {
        name,
        status: optionalString(entry.status ?? entry.result, `${file}.check.status`) ?? "unknown",
        note: optionalString(entry.note ?? entry.description, `${file}.check.note`) ?? "",
      },
    ];
  });
}

function loadCookbook(
  inputDir: string,
  productId: string,
  profile: CookbookProfile,
  audience: Audience,
): CookbookView {
  const full = resolveInside(inputDir, profile.file, `${productId}.cookbook`);
  const content = readFileSync(full, "utf8");
  if (audience === "public-builder") assertPublicSafe(content, `${productId}.cookbook`);
  return { ...profile, content };
}

function loadSpec(inputDir: string, productId: string, spec: SpecProfile, audience: Audience): LoadedSpec {
  const { value, raw } = readJsonFile(inputDir, spec.file, `${productId}.spec`);
  need(isRecord(value), `${spec.file}: OpenAPI document must be an object`);
  need(typeof value.openapi === "string" && /^3\.1(?:\.|$)/u.test(value.openapi), `${spec.file}: expected OpenAPI 3.1`);
  need(isRecord(value.paths), `${spec.file}: missing paths`);
  if (audience === "public-builder") assertPublicSafe(value, spec.file);
  const document = value;
  const specDocument: SpecDocument = {
    id: spec.id,
    label: spec.label,
    ...(spec.runtimePath ? { runtimePath: spec.runtimePath } : {}),
    ...(spec.listener !== undefined ? { listener: spec.listener } : {}),
    ...(spec.contractMajor !== undefined ? { contractMajor: spec.contractMajor } : {}),
    document,
    rawText: raw,
    sourceFile: spec.file,
  };
  return {
    spec: specDocument,
    listener: spec.listener,
    securitySchemes: extractSecuritySchemes(document),
    declaresSecurity: Object.prototype.hasOwnProperty.call(document, "security"),
    declaresSecuritySchemes: Object.keys(
      isRecord(document.components) && isRecord(document.components.securitySchemes)
        ? document.components.securitySchemes
        : {},
    ).length > 0,
  };
}

function loadThemeCss(inputDir: string, brand: BrandProfile, audience: Audience): string {
  const raw = brand.themeCss?.trim();
  if (!raw) return "";
  let css: string;
  if (raw.includes("{") || raw.includes("\n") || raw.includes("--brand") || raw.includes(":root")) {
    css = raw;
  } else {
    const full = resolveInside(inputDir, raw, "brand.themeCss");
    css = readFileSync(full, "utf8");
  }
  need(!/@import\b/iu.test(css), "brand.themeCss must not import another stylesheet");
  need(!/url\(\s*['"]?\s*(?:https?:)?\/\//iu.test(css), "brand.themeCss must not load an external host");
  need(
    !/fonts\.googleapis|fonts\.gstatic|unpkg\.com|jsdelivr|cdnjs/iu.test(css),
    "brand.themeCss must not reference an external CDN",
  );
  if (audience === "public-builder") assertPublicSafe(css, "brand.themeCss");
  return css;
}

/** Load and validate every input for a profile before any rendering starts. */
export function loadSite(profileRaw: unknown, inputDir: string): LoadedSite {
  const profile = validateProfile(profileRaw);
  const audience = profile.audience;
  if (audience === "public-builder") {
    for (const product of profile.products) {
      need(product.visibility !== "private", `Public builder profile refuses private product ${product.id}`);
    }
    assertPublicSafe(profileRaw, "profile");
  }
  const themeCss = loadThemeCss(inputDir, profile.brand, audience);
  const products: LoadedProduct[] = profile.products.map((product) => {
    const loadedSpecs = product.specs.map((spec) => loadSpec(inputDir, product.id, spec, audience));
    const operations: Operation[] = [];
    for (const loaded of loadedSpecs) {
      operations.push(
        ...extractOperations(
          product.id,
          loaded.spec.id,
          loaded.spec.label,
          loaded.spec.runtimePath,
          loaded.listener,
          product.listenerPolicy,
          loaded.spec,
        ),
      );
    }
    let featureMatrix: FeatureMatrix | undefined;
    if (product.featureMatrix) {
      const { matrix } = loadFeatureMatrixRaw(inputDir, product.id, product.featureMatrix.file, audience);
      const index = indexOperations(operations);
      const rows: LinkedFeature[] = matrix.rows.map((feature) => {
        const operationsForFeature: Operation[] = [];
        const unresolved: string[] = [];
        const seenKeys = new Set<string>();
        for (const reference of feature.openapiOps) {
          const matches = resolveOperationReference(reference, index);
          if (matches.length === 0) unresolved.push(reference);
          for (const operation of matches) {
            if (seenKeys.has(operation.canonicalKey)) continue;
            seenKeys.add(operation.canonicalKey);
            operationsForFeature.push(operation);
          }
        }
        return { feature, operations: operationsForFeature, unresolved };
      });
      featureMatrix = {
        schema: matrix.schema,
        ...(matrix.snapshot ? { snapshot: matrix.snapshot } : {}),
        domains: matrix.domains,
        rows,
      };
    }
    const capabilities = product.capabilities
      ? loadCapabilities(inputDir, product.id, product.capabilities.file, audience)
      : [];
    const conformance = product.conformance
      ? loadConformance(inputDir, product.id, product.conformance.file, audience)
      : [];
    const cookbooks = (product.cookbooks ?? []).map((cookbook) =>
      loadCookbook(inputDir, product.id, cookbook, audience),
    );
    return {
      profile: product,
      specs: loadedSpecs,
      operations,
      ...(featureMatrix ? { featureMatrix } : {}),
      capabilities,
      conformance,
      cookbooks,
    };
  });
  const operations = products.flatMap((product) => product.operations);
  const operationIndex = indexOperations(operations);
  const features = products.flatMap((product) => product.featureMatrix?.rows ?? []);
  return { profile, products, operations, operationIndex, features, themeCss };
}
