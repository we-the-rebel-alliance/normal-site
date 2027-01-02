/** Profile schema, input allowlisting and feature matrix loading for the docs hub. */

import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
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
import {
  deriveFeatureAxisFields,
  enrichFeatureAxes,
  parseConformanceReport,
  parseEvidenceReport,
  parseProductRelease,
  parseRuntimeProbe,
  type ConformanceCheckView,
  type ConformanceReport,
  type EvidenceReport,
  type ProofView,
  type ReleaseAvailability,
  type RuntimeCapabilityView,
  type RuntimeProbe,
  type ProductRelease,
} from "./status-axes.ts";
import { emptyFiveFaceMap, parseFacesReport, type FiveFaceMap } from "./five-faces.ts";
import {
  matchRuntimeProbeTrust,
  sha256Hex,
  validateEvidenceTrust,
  type EvidenceTrust,
} from "./evidence-trust.ts";

export type Audience = "customer" | "public-builder" | "private-engineering";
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

export interface CustomerOutcome {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly status?: string;
}

export interface CustomerSetup {
  readonly title: string;
  readonly summary?: string;
  readonly steps: readonly string[];
  readonly example?: string;
}

export interface CustomerExample {
  readonly title: string;
  readonly summary?: string;
  readonly example: string;
  readonly setup?: string;
  readonly outcome?: string;
  readonly steps?: readonly string[];
}

export interface CustomerLimitation {
  readonly title: string;
  readonly detail: string;
}

export interface CustomerContent {
  readonly schema: "rebel.customer-input/v1";
  readonly approval: { readonly audience: "customer"; readonly approved: true };
  readonly product: string;
  readonly tag: string;
  readonly outcomes: readonly CustomerOutcome[];
  readonly setup: readonly CustomerSetup[];
  readonly examples: readonly CustomerExample[];
  readonly limitations: readonly CustomerLimitation[];
}

export interface ProductProfile {
  readonly id: string;
  readonly name: string;
  readonly kind: ProductKind;
  readonly tag: string;
  readonly visibility: Visibility;
  readonly summary: string;
  readonly listenerPolicy?: unknown;
  readonly release?: ProductRelease;
  readonly specs: readonly SpecProfile[];
  readonly featureMatrix?: { readonly file: string };
  readonly capabilities?: { readonly file: string };
  readonly conformance?: { readonly file: string };
  readonly runtimeProbe?: { readonly file: string };
  readonly evidence?: { readonly file: string };
  readonly faces?: { readonly file: string };
  readonly cookbooks?: readonly CookbookProfile[];
  readonly customer?: { readonly file: string };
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
  readonly lifecycle: string;
  readonly releaseAvailability: ReleaseAvailability;
  readonly releaseTag?: string;
  readonly releaseVersion?: string;
  readonly capabilityIds: readonly string[];
  readonly proof: ProofView;
  readonly runtime: RuntimeCapabilityView;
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

export type ConformanceView = ConformanceCheckView;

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
  readonly conformance: ConformanceReport;
  readonly runtimeProbe?: RuntimeProbe;
  readonly evidence?: EvidenceReport;
  readonly faces: FiveFaceMap;
  readonly cookbooks: readonly CookbookView[];
  readonly customer?: CustomerContent;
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

function needExactKeys(
  record: Record<string, unknown>,
  allowed: readonly string[],
  context: string,
): void {
  const allowedSet = new Set(allowed);
  for (const key of Object.keys(record)) {
    need(allowedSet.has(key), `${context}: unsupported field ${key}`);
  }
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
  need(
    audience === "customer" || audience === "public-builder" || audience === "private-engineering",
    "Invalid audience",
  );
  const brandRaw = raw.brand;
  need(isRecord(brandRaw), "Missing brand");
  if (audience === "customer") {
    needExactKeys(raw, ["schema", "audience", "brand", "products"], "profile");
    needExactKeys(
      brandRaw,
      ["id", "name", "domain", "docsUrl", "tagline", "accentHex", "logoText", "supportUrl", "themeCss"],
      "brand",
    );
  }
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
    if (audience === "customer") {
      needExactKeys(
        entry,
        ["id", "name", "kind", "tag", "visibility", "summary", "customer"],
        `product ${id}`,
      );
      need(visibility === "public", `Customer profile refuses private product ${id}`);
      const customerRaw = entry.customer;
      need(isRecord(customerRaw), `Missing customer input for ${id}`);
      needExactKeys(customerRaw, ["file"], `${id}.customer`);
      return {
        id,
        name: needString(entry.name, `${id}.name`),
        kind,
        tag: needString(entry.tag, `${id}.tag`),
        visibility,
        summary: needString(entry.summary, `${id}.summary`),
        specs: [],
        customer: { file: needString(customerRaw.file, `${id}.customer.file`) },
      };
    }
    const specsRaw = entry.specs;
    need(Array.isArray(specsRaw), `Missing specs for ${id}`);
    const specIds = new Set<string>();
    const specs = specsRaw.map((specRaw, specIndex): SpecProfile => {
      need(isRecord(specRaw), `Invalid spec at ${id}[${specIndex}]`);
      const specId = needString(specRaw.id, `${id}.specs[${specIndex}].id`);
      need(ID_PATTERN.test(specId), `Invalid spec id: ${specId}`);
      need(!specIds.has(specId), `Duplicate spec id for ${id}: ${specId}`);
      specIds.add(specId);
      let runtimePath: string | undefined;
      if (specRaw.runtimePath !== undefined) {
        const runtimeRaw = needString(specRaw.runtimePath, `${id}.specs[${specIndex}].runtimePath`);
        need(!/[\x00-\x1f\x7f]/u.test(runtimeRaw), `Invalid runtimePath for ${id}.${specId}`);
        if (runtimeRaw.startsWith("/")) {
          need(
            /^\/[A-Za-z0-9._~:@!$&'()*+,;=%{}/-]*$/u.test(runtimeRaw),
            `Invalid runtimePath for ${id}.${specId}`,
          );
          runtimePath = runtimeRaw;
        } else {
          runtimePath = validateUrl(runtimeRaw, `${id}.specs[${specIndex}].runtimePath`);
        }
      }
      const contractRaw = specRaw.contractMajor;
      let contractMajor: string | number | undefined;
      if (contractRaw !== undefined) {
        if (typeof contractRaw === "number") {
          need(
            Number.isInteger(contractRaw) && contractRaw >= 0,
            `Invalid contractMajor for ${id}.${specId}`,
          );
          contractMajor = contractRaw;
        } else if (typeof contractRaw === "string") {
          const trimmed = contractRaw.trim();
          need(/^[0-9]+$/u.test(trimmed), `Invalid contractMajor for ${id}.${specId}`);
          contractMajor = trimmed;
        } else {
          throw new Error(`Invalid contractMajor for ${id}.${specId}`);
        }
      }
      return {
        id: specId,
        label: needString(specRaw.label, `${id}.specs[${specIndex}].label`),
        file: needString(specRaw.file, `${id}.specs[${specIndex}].file`),
        ...(runtimePath ? { runtimePath } : {}),
        ...(specRaw.listener !== undefined ? { listener: specRaw.listener } : {}),
        ...(contractMajor !== undefined ? { contractMajor } : {}),
      };
    });
    const fileBox = (
      key: "featureMatrix" | "capabilities" | "conformance" | "runtimeProbe" | "evidence" | "faces",
    ) => {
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
    const release = parseProductRelease(entry.release, id);
    const featureMatrix = fileBox("featureMatrix");
    const capabilities = fileBox("capabilities");
    const conformance = fileBox("conformance");
    const runtimeProbe = fileBox("runtimeProbe");
    const evidence = fileBox("evidence");
    const faces = fileBox("faces");
    return {
      id,
      name: needString(entry.name, `${id}.name`),
      kind,
      tag: needString(entry.tag, `${id}.tag`),
      visibility,
      summary: needString(entry.summary, `${id}.summary`),
      ...(entry.listenerPolicy !== undefined ? { listenerPolicy: entry.listenerPolicy } : {}),
      ...(release ? { release } : {}),
      specs,
      ...(featureMatrix ? { featureMatrix } : {}),
      ...(capabilities ? { capabilities } : {}),
      ...(conformance ? { conformance } : {}),
      ...(runtimeProbe ? { runtimeProbe } : {}),
      ...(evidence ? { evidence } : {}),
      ...(faces ? { faces } : {}),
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
  need(full.startsWith(root + path.sep), `${label} escapes the input directory`);
  need(existsSync(full) && statSync(full).isFile(), `Missing input file for ${label}: ${relative}`);
  const realRoot = realpathSync(root);
  const realFull = realpathSync(full);
  need(realFull.startsWith(realRoot + path.sep), `${label} escapes the input directory`);
  return realFull;
}

export function parseJsonStrict(raw: string, label: string): unknown {
  let index = 0;
  const len = raw.length;
  const fail = (message: string): never => {
    throw new Error(`Invalid JSON in ${label}: ${message}`);
  };
  const skipWs = () => {
    while (index < len && /\s/u.test(raw[index]!)) index += 1;
  };
  const parseString = (): string => {
    if (raw[index] !== '"') return fail("expected string");
    const start = index;
    index += 1;
    while (index < len) {
      const ch = raw[index];
      if (ch === '"') {
        index += 1;
        try {
          return JSON.parse(raw.slice(start, index)) as string;
        } catch {
          return fail("invalid string");
        }
      }
      if (ch === "\\") {
        index += 1;
        if (index >= len) return fail("unterminated escape");
        const esc = raw[index]!;
        if (esc === "u") {
          const hex = raw.slice(index + 1, index + 5);
          if (!/^[0-9a-fA-F]{4}$/u.test(hex)) return fail("invalid unicode escape");
          index += 5;
        } else if ('"\\/bfnrt'.includes(esc)) {
          index += 1;
        } else {
          return fail("invalid escape");
        }
        continue;
      }
      if (ch !== undefined && ch < " ") return fail("control character in string");
      index += 1;
    }
    return fail("unterminated string");
  };
  const parseNumber = (): number => {
    const match = /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/u.exec(raw.slice(index));
    if (!match) return fail("invalid number");
    index += match[0].length;
    return Number(match[0]);
  };
  const parseArray = (): unknown[] => {
    index += 1;
    skipWs();
    const out: unknown[] = [];
    if (raw[index] === "]") {
      index += 1;
      return out;
    }
    while (true) {
      out.push(parseValue());
      skipWs();
      if (raw[index] === ",") {
        index += 1;
        continue;
      }
      if (raw[index] === "]") {
        index += 1;
        return out;
      }
      return fail("expected , or ]");
    }
  };
  const parseObject = (): Record<string, unknown> => {
    index += 1;
    skipWs();
    const out: Record<string, unknown> = {};
    if (raw[index] === "}") {
      index += 1;
      return out;
    }
    while (true) {
      skipWs();
      const key = parseString();
      if (Object.hasOwn(out, key)) return fail(`duplicate key "${key}"`);
      skipWs();
      if (raw[index] !== ":") return fail("expected :");
      index += 1;
      const value = parseValue();
      Object.defineProperty(out, key, { value, enumerable: true, configurable: true, writable: true });
      skipWs();
      if (raw[index] === ",") {
        index += 1;
        continue;
      }
      if (raw[index] === "}") {
        index += 1;
        return out;
      }
      return fail("expected , or }");
    }
  };
  const parseValue = (): unknown => {
    skipWs();
    const ch = raw[index];
    if (ch === "{") return parseObject();
    if (ch === "[") return parseArray();
    if (ch === '"') return parseString();
    if (raw.startsWith("true", index)) {
      index += 4;
      return true;
    }
    if (raw.startsWith("false", index)) {
      index += 5;
      return false;
    }
    if (raw.startsWith("null", index)) {
      index += 4;
      return null;
    }
    if (ch !== undefined && (ch === "-" || (ch >= "0" && ch <= "9"))) return parseNumber();
    return fail("unexpected token");
  };
  const result = parseValue();
  skipWs();
  if (index !== len) return fail("trailing data");
  return result;
}

function readJsonFile(
  inputDir: string,
  relative: string,
  label: string,
): { value: unknown; raw: string; bytes: Buffer } {
  const full = resolveInside(inputDir, relative, label);
  const bytes = readFileSync(full);
  const raw = bytes.toString("utf8");
  const value = parseJsonStrict(raw, relative);
  return { value, raw, bytes };
}

const OPENAPI_METHOD_KEYS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"] as const;

const OPENAPI_ROOT_KEYS = new Set([
  "openapi",
  "info",
  "jsonSchemaDialect",
  "servers",
  "paths",
  "webhooks",
  "components",
  "security",
  "tags",
  "externalDocs",
]);

function isOpenApiDocument(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  if (typeof value.openapi !== "string" || !/^3\.1(?:\.|$)/u.test(value.openapi)) return false;
  if (!isRecord(value.info) || typeof value.info.title !== "string" || typeof value.info.version !== "string") {
    return false;
  }
  if (!isRecord(value.paths)) return false;
  return Object.keys(value).every(
    (key) => OPENAPI_ROOT_KEYS.has(key) || key.toLowerCase().startsWith("x-"),
  );
}

const SCHEMA_OBJECT_KEYWORDS = new Set([
  "$schema",
  "$id",
  "$ref",
  "$anchor",
  "$dynamicRef",
  "$dynamicAnchor",
  "$comment",
  "$defs",
  "definitions",
  "title",
  "description",
  "default",
  "deprecated",
  "readOnly",
  "writeOnly",
  "examples",
  "example",
  "type",
  "enum",
  "const",
  "multipleOf",
  "maximum",
  "exclusiveMaximum",
  "minimum",
  "exclusiveMinimum",
  "maxLength",
  "minLength",
  "pattern",
  "format",
  "contentEncoding",
  "contentMediaType",
  "contentSchema",
  "items",
  "prefixItems",
  "additionalItems",
  "contains",
  "minContains",
  "maxContains",
  "maxItems",
  "minItems",
  "uniqueItems",
  "properties",
  "patternProperties",
  "additionalProperties",
  "unevaluatedProperties",
  "unevaluatedItems",
  "dependentSchemas",
  "dependentRequired",
  "propertyNames",
  "required",
  "minProperties",
  "maxProperties",
  "allOf",
  "anyOf",
  "oneOf",
  "not",
  "if",
  "then",
  "else",
  "nullable",
  "discriminator",
  "externalDocs",
  "x-internal",
]);

const SCHEMA_TYPES = new Set(["object", "array", "string", "number", "integer", "boolean", "null"]);

function isGenuineSchemaObject(
  value: unknown,
  seen: WeakSet<object> = new WeakSet(),
): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  if (seen.has(value)) return true;
  seen.add(value);
  try {
    for (const key of Object.keys(value)) {
      if (!SCHEMA_OBJECT_KEYWORDS.has(key)) return false;
    }
    const has = (key: string) => Object.prototype.hasOwnProperty.call(value, key);
    if (has("type")) {
      const type = value.type;
      if (typeof type === "string") {
        if (!SCHEMA_TYPES.has(type)) return false;
      } else if (Array.isArray(type)) {
        if (
          type.length === 0 ||
          !type.every((item) => typeof item === "string" && SCHEMA_TYPES.has(item)) ||
          new Set(type).size !== type.length
        ) {
          return false;
        }
      } else {
        return false;
      }
    }
    for (const key of ["deprecated", "readOnly", "writeOnly", "nullable", "uniqueItems"]) {
      if (has(key) && typeof value[key] !== "boolean") return false;
    }
    for (const key of [
      "$schema",
      "$id",
      "$ref",
      "$anchor",
      "$dynamicRef",
      "$dynamicAnchor",
      "$comment",
      "title",
      "description",
      "pattern",
      "format",
      "contentEncoding",
      "contentMediaType",
    ]) {
      if (has(key) && typeof value[key] !== "string") return false;
    }
    for (const key of ["maximum", "exclusiveMaximum", "minimum", "exclusiveMinimum"]) {
      if (has(key) && (typeof value[key] !== "number" || !Number.isFinite(value[key]))) return false;
    }
    if (has("multipleOf")) {
      const multipleOf = value.multipleOf;
      if (typeof multipleOf !== "number" || !Number.isFinite(multipleOf) || multipleOf <= 0) return false;
    }
    for (const key of [
      "maxLength",
      "minLength",
      "maxItems",
      "minItems",
      "maxContains",
      "minContains",
      "maxProperties",
      "minProperties",
    ]) {
      const raw = value[key];
      if (has(key) && !(typeof raw === "number" && Number.isInteger(raw) && raw >= 0)) return false;
    }
    if (has("enum") && (!Array.isArray(value.enum) || value.enum.length === 0)) return false;
    if (has("examples") && !Array.isArray(value.examples)) return false;
    if (has("required")) {
      if (
        !Array.isArray(value.required) ||
        !value.required.every((item) => typeof item === "string") ||
        new Set(value.required).size !== value.required.length
      ) {
        return false;
      }
    }
    if (has("dependentRequired")) {
      if (!isRecord(value.dependentRequired)) return false;
      for (const entry of Object.values(value.dependentRequired)) {
        if (!Array.isArray(entry) || !entry.every((item) => typeof item === "string") || new Set(entry).size !== entry.length) return false;
      }
    }
    for (const key of [
      "properties",
      "patternProperties",
      "dependentSchemas",
      "$defs",
      "definitions",
    ]) {
      if (!has(key)) continue;
      const map = value[key];
      if (!isRecord(map)) return false;
      for (const child of Object.values(map)) {
        if (!(typeof child === "boolean" || isGenuineSchemaObject(child, seen))) return false;
      }
    }
    for (const key of [
      "additionalProperties",
      "unevaluatedProperties",
      "unevaluatedItems",
      "additionalItems",
      "contains",
      "propertyNames",
      "not",
      "if",
      "then",
      "else",
      "contentSchema",
    ]) {
      if (!has(key)) continue;
      const child = value[key];
      if (!(typeof child === "boolean" || isGenuineSchemaObject(child, seen))) return false;
    }
    if (has("items")) {
      const items = value.items;
      if (typeof items === "boolean" || isGenuineSchemaObject(items, seen)) {
        // Valid single schema.
      } else if (Array.isArray(items)) {
        for (const child of items) {
          if (!(typeof child === "boolean" || isGenuineSchemaObject(child, seen))) return false;
        }
      } else {
        return false;
      }
    }
    if (has("prefixItems")) {
      const prefixItems = value.prefixItems;
      if (!Array.isArray(prefixItems) || prefixItems.length === 0) return false;
      for (const child of prefixItems) {
        if (!(typeof child === "boolean" || isGenuineSchemaObject(child, seen))) return false;
      }
    }
    for (const key of ["allOf", "anyOf", "oneOf"]) {
      if (!has(key)) continue;
      const list = value[key];
      if (!Array.isArray(list) || list.length === 0) return false;
      for (const child of list) {
        if (!(typeof child === "boolean" || isGenuineSchemaObject(child, seen))) return false;
      }
    }
    if (has("discriminator")) {
      const discriminator = value.discriminator;
      if (!isRecord(discriminator) || typeof discriminator.propertyName !== "string") return false;
      if (Object.keys(discriminator).some((k) => k !== "propertyName" && k !== "mapping")) return false;
      if (discriminator.mapping !== undefined) {
        if (!isRecord(discriminator.mapping)) return false;
        if (!Object.values(discriminator.mapping).every((item) => typeof item === "string")) return false;
      }
    }
    if (has("externalDocs")) {
      const externalDocs = value.externalDocs;
      if (
        !isRecord(externalDocs) ||
        Object.keys(externalDocs).some((k) => k !== "url" && k !== "description") ||
        typeof externalDocs.url !== "string" ||
        (externalDocs.description !== undefined && typeof externalDocs.description !== "string")
      ) {
        return false;
      }
    }
    if (has("x-internal") && !(typeof value["x-internal"] === "boolean" || typeof value["x-internal"] === "string")) {
      return false;
    }
    return true;
  } finally {
    seen.delete(value);
  }
}

/** Record schema objects used as `visibility` property values in genuine Schema Object property maps. */
function collectSchemaPropertyValues(schema: unknown, allowed: WeakSet<object>, visited: WeakSet<object>): void {
  if (!isGenuineSchemaObject(schema) || visited.has(schema)) return;
  visited.add(schema);
  const properties = schema.properties;
  if (isRecord(properties)) {
    for (const [name, child] of Object.entries(properties)) {
      if (name === "visibility" && isGenuineSchemaObject(child)) allowed.add(child);
      collectSchemaPropertyValues(child, allowed, visited);
    }
  }
  for (const key of ["patternProperties", "dependentSchemas", "$defs", "definitions"]) {
    const map = schema[key];
    if (!isRecord(map)) continue;
    for (const child of Object.values(map)) collectSchemaPropertyValues(child, allowed, visited);
  }
  for (const key of [
    "additionalProperties",
    "unevaluatedProperties",
    "unevaluatedItems",
    "contains",
    "propertyNames",
    "not",
    "if",
    "then",
    "else",
    "contentSchema",
    "items",
  ]) {
    const child = schema[key];
    if (Array.isArray(child)) {
      for (const item of child) collectSchemaPropertyValues(item, allowed, visited);
    } else {
      collectSchemaPropertyValues(child, allowed, visited);
    }
  }
  for (const key of ["allOf", "anyOf", "oneOf", "prefixItems"]) {
    const list = schema[key];
    if (!Array.isArray(list)) continue;
    for (const child of list) collectSchemaPropertyValues(child, allowed, visited);
  }
}

/** Record schema positions only from documented plugin package action input and output fields. */
function collectPackageSchemaPropertyValues(value: unknown): WeakSet<object> {
  const allowed = new WeakSet<object>();
  const visited = new WeakSet<object>();
  if (
    !isRecord(value) ||
    typeof value.name !== "string" ||
    typeof value.version !== "string" ||
    (!isRecord(value.capabilities) && !isRecord(value.metal))
  ) {
    return allowed;
  }
  const collectActions = (container: unknown) => {
    if (!isRecord(container) || !Array.isArray(container.actions)) return;
    for (const action of container.actions) {
      if (!isRecord(action)) continue;
      for (const key of ["input", "output"]) {
        const schema = action[key];
        if (isGenuineSchemaObject(schema)) collectSchemaPropertyValues(schema, allowed, visited);
      }
    }
  };
  if (isRecord(value.capabilities)) collectActions(value.capabilities);
  if (isRecord(value.metal)) collectActions(value.metal);
  return allowed;
}

/** Locate schemas from documented OpenAPI 3.1 Schema Object positions only. */
function collectOpenApiSchemaPropertyValues(document: Record<string, unknown>): WeakSet<object> {
  const allowed = new WeakSet<object>();
  const visited = new WeakSet<object>();
  const visitSchema = (schema: unknown) => collectSchemaPropertyValues(schema, allowed, visited);
  const isExtensionKey = (key: string) => key.toLowerCase().startsWith("x-");
  const isResponseKey = (key: string) => key === "default" || /^[1-5](?:[0-9]{2}|XX)$/iu.test(key);
  const isMediaTypeKey = (key: string) => /^[^/\s]+\/[^/\s]+$/u.test(key);
  const visitContent = (content: unknown) => {
    if (!isRecord(content)) return;
    for (const [mediaType, media] of Object.entries(content)) {
      if (!isMediaTypeKey(mediaType)) continue;
      if (isRecord(media) && media.schema !== undefined) visitSchema(media.schema);
    }
  };
  const visitParameter = (parameter: unknown) => {
    if (!isRecord(parameter)) return;
    if (parameter.schema !== undefined) visitSchema(parameter.schema);
    visitContent(parameter.content);
  };
  const visitRequestBody = (body: unknown) => {
    if (!isRecord(body)) return;
    visitContent(body.content);
  };
  const visitResponse = (response: unknown) => {
    if (!isRecord(response)) return;
    if (isRecord(response.headers)) {
      for (const [name, header] of Object.entries(response.headers)) {
        if (isExtensionKey(name)) continue;
        visitParameter(header);
      }
    }
    visitContent(response.content);
  };
  const visitOperation = (operation: unknown) => {
    if (!isRecord(operation)) return;
    if (Array.isArray(operation.parameters)) {
      for (const parameter of operation.parameters) visitParameter(parameter);
    }
    if (operation.requestBody !== undefined) visitRequestBody(operation.requestBody);
    if (isRecord(operation.responses)) {
      for (const [status, response] of Object.entries(operation.responses)) {
        if (!isResponseKey(status)) continue;
        visitResponse(response);
      }
    }
    if (isRecord(operation.callbacks)) {
      for (const [name, callback] of Object.entries(operation.callbacks)) {
        if (isExtensionKey(name) || !isRecord(callback)) continue;
        for (const [expression, pathItem] of Object.entries(callback)) {
          if (isExtensionKey(expression)) continue;
          visitPathItem(pathItem);
        }
      }
    }
  };
  const visitPathItem = (item: unknown): void => {
    if (!isRecord(item)) return;
    if (Array.isArray(item.parameters)) {
      for (const parameter of item.parameters) visitParameter(parameter);
    }
    for (const method of OPENAPI_METHOD_KEYS) {
      if (item[method] !== undefined) visitOperation(item[method]);
    }
  };
  if (isRecord(document.paths)) {
    for (const [pathKey, item] of Object.entries(document.paths)) {
      if (!pathKey.startsWith("/")) continue;
      visitPathItem(item);
    }
  }
  if (isRecord(document.webhooks)) {
    for (const [name, item] of Object.entries(document.webhooks)) {
      if (isExtensionKey(name)) continue;
      visitPathItem(item);
    }
  }
  const components = document.components;
  if (isRecord(components)) {
    const collectMap = (map: unknown, visit: (value: unknown) => void) => {
      if (!isRecord(map)) return;
      for (const [name, value] of Object.entries(map)) {
        if (isExtensionKey(name)) continue;
        visit(value);
      }
    };
    collectMap(components.schemas, visitSchema);
    collectMap(components.responses, visitResponse);
    collectMap(components.parameters, visitParameter);
    collectMap(components.requestBodies, visitRequestBody);
    collectMap(components.headers, visitParameter);
    if (isRecord(components.callbacks)) {
      for (const [name, callback] of Object.entries(components.callbacks)) {
        if (isExtensionKey(name) || !isRecord(callback)) continue;
        for (const [expression, pathItem] of Object.entries(callback)) {
          if (isExtensionKey(expression)) continue;
          visitPathItem(pathItem);
        }
      }
    }
    collectMap(components.pathItems, visitPathItem);
  }
  return allowed;
}

export interface PublicSafetyOptions {
  readonly openApiSchemaObjects?: boolean;
  readonly packageActionSchemas?: boolean;
}

/** Refuse private markers and internal source evidence for the public-builder audience. */
export function assertPublicSafe(value: unknown, context: string, options: PublicSafetyOptions = {}): void {
  const stack = new Set<unknown>();
  const allowedVisibilitySchemas =
    options.openApiSchemaObjects === true && isOpenApiDocument(value)
      ? collectOpenApiSchemaPropertyValues(value)
      : new WeakSet<object>();
  const visibilityPattern = /["']?(?:x-)?visibility["']?\s*[:=]\s*(?:"([^"]*)"|'([^']*)'|([^#\s,;}\]]+))/giu;
  const patterns: ReadonlyArray<{ readonly regex: RegExp; readonly reason: string }> = [
    {
      regex: /(?:^|[\s`'"(\[:=\[]|\.\/)(?:(?:crates|apps|packages|src|scripts|\.github)\/|docs\/[\w.-]+)/iu,
      reason: "internal source path",
    },
    {
      regex: /github\.com\/[\w.-]+\/[\w.-]+\/(?:blob|commit|tree)\//iu,
      reason: "source witness link",
    },
    {
      regex: /raw\.githubusercontent\.com\//iu,
      reason: "source witness link",
    },
    {
      regex: /(?:^|[\s`'"(\[:=\[]|\.\/)(?:\/|\.\/)?(?:home|Users|tmp|workspace|workspaces|var|etc|opt|root)\//iu,
      reason: "local filesystem path",
    },
    { regex: /[A-Za-z]:\\/u, reason: "local filesystem path" },
    { regex: /file:\/\//iu, reason: "local file reference" },
    { regex: /\b[0-9a-f]{40}\b/iu, reason: "full commit hash" },
    {
      regex: /\b(?:cargo|bun|npm|pnpm|yarn|pytest|unittest|go)\s+test\b/iu,
      reason: "internal verification command",
    },
    { regex: /\bvitest\b/iu, reason: "internal verification command" },
    { regex: /\bmake\s+verify\b/iu, reason: "internal verification command" },
  ];
  const checkString = (text: string, field: string) => {
    visibilityPattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = visibilityPattern.exec(text)) !== null) {
      const raw = match[1] ?? match[2] ?? match[3] ?? "";
      need(raw === "public", `${context}: non-public visibility in ${field}`);
    }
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
    for (const [key, child] of Object.entries(record)) {
      checkString(key, `${field}.<key>`);
      if (/^(?:x-)?witness(?:es)?$/iu.test(key)) {
        throw new Error(`${context}: private source witness key in ${field}.${key}`);
      }
      if (key === "visibility" || key === "x-visibility") {
        if (!(key === "visibility" && isRecord(child) && allowedVisibilitySchemas.has(child))) {
          need(
            typeof child === "string" && child === "public",
            `${context}: visibility must be "public" in ${field}.${key}`,
          );
        }
      }
      if (key === "x-internal") {
        need(
          !(child === true || (typeof child === "string" && child.trim().toLowerCase() === "true")),
          `${context}: internal marker in ${field}.${key}`,
        );
      }
      walk(child, `${field}.${key}`);
    }
    stack.delete(node);
  };
  walk(value, context);
}

/** Refuse private markers in a raw input before any normalisation or projection can drop them. */
export function assertNoPrivateMarkers(
  value: unknown,
  context: string,
  options: PublicSafetyOptions = {},
): void {
  const stack = new Set<unknown>();
  const allowedVisibilitySchemas =
    options.openApiSchemaObjects === true && isOpenApiDocument(value)
      ? collectOpenApiSchemaPropertyValues(value)
      : options.packageActionSchemas === true
        ? collectPackageSchemaPropertyValues(value)
        : new WeakSet<object>();
  const visibilityPattern = /["']?(?:x-)?visibility["']?\s*[:=]\s*(?:"([^"]*)"|'([^']*)'|([^#\s,;}\]]+))/giu;
  const checkString = (text: string, field: string) => {
    visibilityPattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = visibilityPattern.exec(text)) !== null) {
      const raw = match[1] ?? match[2] ?? match[3] ?? "";
      need(raw === "public", `${context}: non-public visibility in ${field}`);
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
    for (const [key, child] of Object.entries(record)) {
      checkString(key, `${field}.<key>`);
      if (/^(?:x-)?witness(?:es)?$/iu.test(key)) {
        throw new Error(`${context}: private source witness key in ${field}.${key}`);
      }
      if (key === "visibility" || key === "x-visibility") {
        if (!(key === "visibility" && isRecord(child) && allowedVisibilitySchemas.has(child))) {
          need(
            typeof child === "string" && child === "public",
            `${context}: visibility must be "public" in ${field}.${key}`,
          );
        }
      }
      if (key === "x-internal") {
        need(
          !(child === true || (typeof child === "string" && child.trim().toLowerCase() === "true")),
          `${context}: internal marker in ${field}.${key}`,
        );
      }
      walk(child, `${field}.${key}`);
    }
    stack.delete(node);
  };
  walk(value, context);
}

/** Refuse other audience content, service internals and evidence in customer inputs. */
export function assertCustomerSafe(value: unknown, context: string): void {
  assertPublicSafe(value, context);
  const patterns: ReadonlyArray<{ readonly regex: RegExp; readonly reason: string }> = [
    { regex: /github\.com/iu, reason: "source evidence" },
    { regex: /\bbloodproof\b/iu, reason: "proof evidence" },
    { regex: /\b(?:private-engineering|public-builder)\b/iu, reason: "other audience marker" },
    {
      regex: /\b(?:witness|witnesses|verification gate|source path|source witness|internal source|internal evidence)\b/iu,
      reason: "internal evidence",
    },
    { regex: /(?:^|[^a-z0-9_-])x-internal(?:[^a-z0-9_-]|$)/iu, reason: "internal marker" },
  ];
  const seen = new Set<unknown>();
  const check = (text: string, field: string) => {
    for (const { regex, reason } of patterns) {
      need(!regex.test(text), `${context}: ${reason} in ${field}`);
    }
  };
  const walk = (node: unknown, field: string) => {
    if (typeof node === "string") {
      check(node, field);
      return;
    }
    if (typeof node !== "object" || node === null) return;
    if (seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      node.forEach((item, index) => walk(item, `${field}[${index}]`));
      seen.delete(node);
      return;
    }
    for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
      check(key, `${field}.<key>`);
      walk(child, `${field}.${key}`);
    }
    seen.delete(node);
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

function loadCustomerContent(
  inputDir: string,
  product: ProductProfile,
): CustomerContent {
  const customerRef = product.customer;
  need(customerRef, `Missing customer input for ${product.id}`);
  const context = `${product.id}.customer`;
  const { value } = readJsonFile(inputDir, customerRef.file, context);
  assertCustomerSafe(value, context);
  need(isRecord(value), `${context}: customer input must be an object`);
  needExactKeys(
    value,
    ["schema", "approval", "product", "tag", "outcomes", "setup", "examples", "limitations"],
    context,
  );
  need(value.schema === "rebel.customer-input/v1", `${context}: schema must be rebel.customer-input/v1`);
  need(isRecord(value.approval), `${context}: missing explicit customer approval`);
  needExactKeys(value.approval, ["audience", "approved"], `${context}.approval`);
  need(
    value.approval.audience === "customer" && value.approval.approved === true,
    `${context}: customer approval requires audience customer and approved true`,
  );
  need(value.product === product.id, `${context}: customer input product does not match ${product.id}`);
  need(value.tag === product.tag, `${context}: customer input tag does not match ${product.tag}`);

  const outcomesRaw = value.outcomes;
  need(Array.isArray(outcomesRaw) && outcomesRaw.length > 0, `${context}: outcomes must be a non-empty array`);
  const outcomeIds = new Set<string>();
  const outcomes: CustomerOutcome[] = outcomesRaw.map((entry, index) => {
    const itemContext = `${context}.outcomes[${index}]`;
    need(isRecord(entry), `${itemContext}: invalid outcome`);
    needExactKeys(entry, ["id", "title", "summary", "status"], itemContext);
    const id = needString(entry.id, `${itemContext}.id`);
    need(ID_PATTERN.test(id), `${itemContext}: invalid outcome id ${id}`);
    need(!outcomeIds.has(id), `${itemContext}: duplicate outcome id ${id}`);
    outcomeIds.add(id);
    const status = optionalString(entry.status, `${itemContext}.status`);
    return {
      id,
      title: needString(entry.title, `${itemContext}.title`),
      summary: needString(entry.summary, `${itemContext}.summary`),
      ...(status ? { status } : {}),
    };
  });

  const setupRaw = value.setup;
  need(Array.isArray(setupRaw) && setupRaw.length > 0, `${context}: setup must be a non-empty array`);
  const setup: CustomerSetup[] = setupRaw.map((entry, index) => {
    const itemContext = `${context}.setup[${index}]`;
    need(isRecord(entry), `${itemContext}: invalid setup`);
    needExactKeys(entry, ["title", "summary", "steps", "example"], itemContext);
    const stepsRaw = entry.steps;
    need(Array.isArray(stepsRaw) && stepsRaw.length > 0, `${itemContext}: steps must be a non-empty array`);
    const steps = stepsRaw.map((step, stepIndex) => needString(step, `${itemContext}.steps[${stepIndex}]`));
    const summary = optionalString(entry.summary, `${itemContext}.summary`);
    const example = optionalString(entry.example, `${itemContext}.example`);
    return {
      title: needString(entry.title, `${itemContext}.title`),
      ...(summary ? { summary } : {}),
      steps,
      ...(example ? { example } : {}),
    };
  });

  const examplesRaw = value.examples;
  need(Array.isArray(examplesRaw) && examplesRaw.length > 0, `${context}: examples must be a non-empty array`);
  const examples: CustomerExample[] = examplesRaw.map((entry, index) => {
    const itemContext = `${context}.examples[${index}]`;
    need(isRecord(entry), `${itemContext}: invalid example`);
    needExactKeys(entry, ["title", "summary", "example", "setup", "outcome", "steps"], itemContext);
    const summary = optionalString(entry.summary, `${itemContext}.summary`);
    const setup = optionalString(entry.setup, `${itemContext}.setup`);
    const outcome = optionalString(entry.outcome, `${itemContext}.outcome`);
    if (outcome) need(outcomeIds.has(outcome), `${itemContext}: unresolved outcome ${outcome}`);
    let steps: string[] | undefined;
    if (entry.steps !== undefined) {
      need(Array.isArray(entry.steps) && entry.steps.length > 0, `${itemContext}: steps must be a non-empty array`);
      steps = entry.steps.map((step, stepIndex) => needString(step, `${itemContext}.steps[${stepIndex}]`));
    }
    return {
      title: needString(entry.title, `${itemContext}.title`),
      ...(summary ? { summary } : {}),
      example: needString(entry.example, `${itemContext}.example`),
      ...(setup ? { setup } : {}),
      ...(outcome ? { outcome } : {}),
      ...(steps ? { steps } : {}),
    };
  });

  const limitationsRaw = value.limitations;
  need(Array.isArray(limitationsRaw) && limitationsRaw.length > 0, `${context}: limitations must be a non-empty array`);
  const limitations: CustomerLimitation[] = limitationsRaw.map((entry, index) => {
    const itemContext = `${context}.limitations[${index}]`;
    need(isRecord(entry), `${itemContext}: invalid limitation`);
    needExactKeys(entry, ["title", "detail"], itemContext);
    return {
      title: needString(entry.title, `${itemContext}.title`),
      detail: needString(entry.detail, `${itemContext}.detail`),
    };
  });

  return {
    schema: "rebel.customer-input/v1",
    approval: { audience: "customer", approved: true },
    product: product.id,
    tag: product.tag,
    outcomes,
    setup,
    examples,
    limitations,
  };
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
    const axes = deriveFeatureAxisFields(entry, context, { audience });
    const status = axes.lifecycle;
    const domain = optionalString(entry.domain ?? entry.area, `${context}.domain`) ?? "general";
    const modes = cleanModes(entry.modes ?? entry.mode, context);
    const openapiOps = collectOperationRefs(
      entry.openapi_ops ?? entry.operations ?? entry.api_ops ?? entry.apiOperations,
      context,
    );
    const notes = optionalString(entry.notes ?? entry.summary ?? entry.description, `${context}.notes`) ?? "";
    const pathValue = optionalString(entry.path, `${context}.path`);
    const gateRaw = entry.gate ?? entry.verification;
    const witnessRaw = entry.witnesses ?? entry.witness;
    const witnesses = Array.isArray(witnessRaw)
      ? witnessRaw
      : witnessRaw === undefined
        ? []
        : [witnessRaw];
    if (audience === "public-builder") {
      need(!pathValue, `${file}: internal source path in ${id}`);
      need(witnesses.length === 0, `${file}: private source witnesses in ${id}`);
      need(entry.visibility === undefined || entry.visibility === "public", `${file}: non-public visibility in ${id}`);
      need(entry["x-visibility"] === undefined || entry["x-visibility"] === "public", `${file}: non-public visibility in ${id}`);
      need(gateRaw === undefined, `${file}: verification gate is reserved for private-engineering in ${id}`);
    }
    const gate = audience === "private-engineering" ? optionalString(gateRaw, `${context}.gate`) : undefined;
    return {
      productId,
      id,
      title,
      domain,
      domainTitle: domainTitles.get(domain) ?? domain,
      status,
      lifecycle: axes.lifecycle,
      releaseAvailability: axes.releaseAvailability,
      ...(axes.releaseTag ? { releaseTag: axes.releaseTag } : {}),
      ...(axes.releaseVersion ? { releaseVersion: axes.releaseVersion } : {}),
      capabilityIds: axes.capabilityIds,
      proof: axes.proof,
      runtime: axes.runtime,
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
): ConformanceReport {
  const { value } = readJsonFile(inputDir, file, `${productId}.conformance`);
  if (audience === "public-builder") assertPublicSafe(value, file);
  return parseConformanceReport(value, file);
}

function loadRuntimeProbe(
  inputDir: string,
  product: ProductProfile,
  file: string,
  trust: EvidenceTrust | undefined,
): RuntimeProbe {
  const { value, bytes } = readJsonFile(inputDir, file, `${product.id}.runtimeProbe`);
  const service =
    isRecord(value) && typeof value.service === "string" && value.service.trim() !== ""
      ? value.service.trim()
      : product.id;
  const match = matchRuntimeProbeTrust({
    productId: product.id,
    edition: product.tag,
    runtimeFile: file,
    runtimeSha256: sha256Hex(bytes),
    service,
    trust,
  });
  return parseRuntimeProbe(value, product.id, file, {
    trusted: match.ok,
    ...(match.reason ? { reason: match.reason } : {}),
  });
}

function loadEvidence(
  inputDir: string,
  product: ProductProfile,
  file: string,
  trust: EvidenceTrust | undefined,
  audience: Audience,
): EvidenceReport {
  const { value, bytes } = readJsonFile(inputDir, file, `${product.id}.evidence`);
  return parseEvidenceReport(value, file, {
    audience,
    productId: product.id,
    edition: product.tag,
    evidenceFile: file,
    evidenceSha256: sha256Hex(bytes),
    ...(trust ? { trust } : {}),
  });
}

function loadFaces(
  inputDir: string,
  productId: string,
  file: string,
  audience: Audience,
): FiveFaceMap {
  const { value } = readJsonFile(inputDir, file, `${productId}.faces`);
  if (audience === "public-builder") assertPublicSafe(value, file);
  return parseFacesReport(value, file);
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
  if (audience === "public-builder") {
    assertPublicSafe(value, spec.file, { openApiSchemaObjects: true });
  }
  const document = value;
  const specDocument: SpecDocument = {
    id: spec.id,
    label: spec.label,
    ...(spec.runtimePath ? { runtimePath: spec.runtimePath } : {}),
    ...(spec.listener !== undefined ? { listener: spec.listener } : {}),
    ...(spec.contractMajor !== undefined ? { contractMajor: spec.contractMajor } : {}),
    document,
    rawText: `${JSON.stringify(document, null, 2)}\n`,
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

function inputFileExists(inputDir: string, relative: string): boolean {
  if (typeof relative !== "string" || relative.trim() === "" || path.isAbsolute(relative)) return false;
  if (/[{};\n\r]/u.test(relative)) return false;
  const root = path.resolve(inputDir);
  const full = path.resolve(root, relative);
  if (!full.startsWith(root + path.sep)) return false;
  try {
    if (!existsSync(full) || !statSync(full).isFile()) return false;
    const realRoot = realpathSync(root);
    const realFull = realpathSync(full);
    return realFull.startsWith(realRoot + path.sep);
  } catch {
    return false;
  }
}

type ThemeDeclaration = readonly [property: string, value: string];

interface ThemeRule {
  readonly kind: "rule";
  readonly selector: string;
  readonly declarations: readonly ThemeDeclaration[];
}

interface ThemeMedia {
  readonly kind: "media";
  readonly query: string;
  readonly rules: readonly ThemeRule[];
}

type ThemeNode = ThemeRule | ThemeMedia;

function isSafeBrandValue(value: string): boolean {
  if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/u.test(value)) return true;
  if (value === "0") return true;
  if (/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:px|rem|em|%)$/u.test(value)) return true;
  const fontToken = String.raw`(?:"[A-Za-z0-9 ._-]+"|'[A-Za-z0-9 ._-]+'|[A-Za-z0-9-][A-Za-z0-9 _-]*)`;
  return new RegExp(`^${fontToken}(?:\\s*,\\s*${fontToken})*$`, "u").test(value);
}

function parseThemeCss(css: string): ThemeNode[] {
  need(!css.includes("\\"), "brand.themeCss must not contain CSS escapes or backslashes");
  need(!css.includes("/*") && !css.includes("*/"), "brand.themeCss must not contain comments");
  need(!/@import\b/iu.test(css), "brand.themeCss must not import another stylesheet");
  need(!/\burl\s*\(/iu.test(css), "brand.themeCss must not use url()");
  need(!/\bimage-set\s*\(/iu.test(css), "brand.themeCss must not use image-set()");
  need(!/\bexpression\s*\(/iu.test(css), "brand.themeCss must not use expression()");
  need(!/data:/iu.test(css), "brand.themeCss must not use data: URLs");
  need(
    !/@(?:charset|namespace|font-face|supports|layer|scope)\b/iu.test(css),
    "brand.themeCss contains an unsupported at-rule",
  );
  const selectorMode = String.raw`(?:light|dark|system)`;
  const modeAttr = String.raw`\[data-brand-mode\s*=\s*(?:"${selectorMode}"|'${selectorMode}'|${selectorMode})\]`;
  const attrPattern = new RegExp(`^${modeAttr}$`, "u");
  const combinedPattern = new RegExp(`^:root(?:${modeAttr}|:where\\(${modeAttr}\\))$`, "u");
  const validSelector = (selector: string): boolean =>
    selector === ":root" || attrPattern.test(selector) || combinedPattern.test(selector);
  let index = 0;
  const len = css.length;
  const skipWs = () => {
    while (index < len && /\s/u.test(css[index]!)) index += 1;
  };
  const parseDeclarations = (body: string): ThemeDeclaration[] => {
    const declarations: ThemeDeclaration[] = [];
    for (const part of body.split(";")) {
      const declaration = part.trim();
      if (!declaration) continue;
      const colon = declaration.indexOf(":");
      need(colon > 0, "brand.themeCss must contain only custom property declarations");
      const property = declaration.slice(0, colon).trim();
      const value = declaration.slice(colon + 1).trim();
      need(/^--brand-[A-Za-z0-9-]+$/u.test(property), `brand.themeCss may declare only --brand-* properties: ${property}`);
      need(value.length > 0, `brand.themeCss has an empty value for ${property}`);
      need(!/[{};\\<>@]|:\/\//u.test(value), `brand.themeCss has an unsafe value for ${property}`);
      need(isSafeBrandValue(value), `brand.themeCss has an unsafe value for ${property}: ${value}`);
      declarations.push([property, value]);
    }
    return declarations;
  };
  const parseNodes = (inMedia: boolean): ThemeNode[] => {
    const nodes: ThemeNode[] = [];
    while (true) {
      skipWs();
      if (index >= len) {
        if (inMedia) throw new Error("brand.themeCss is missing a closing brace");
        break;
      }
      if (css[index] === "}") {
        if (inMedia) break;
        throw new Error("brand.themeCss has an unexpected closing brace");
      }
      const start = index;
      while (index < len && css[index] !== "{" && css[index] !== "}" && css[index] !== ";") {
        index += 1;
      }
      if (index >= len || css[index] !== "{") {
        throw new Error("brand.themeCss contains an incomplete or unsupported rule");
      }
      const selector = css.slice(start, index).trim();
      index += 1;
      if (selector.startsWith("@")) {
        need(!inMedia, "brand.themeCss must not nest at-rules");
        need(
          /^@media\s*\(\s*prefers-color-scheme\s*:\s*(?:dark|light)\s*\)$/iu.test(selector),
          `brand.themeCss allows only @media (prefers-color-scheme: dark|light) blocks: ${selector}`,
        );
        const children = parseNodes(true);
        need(
          children.every((child): child is ThemeRule => child.kind === "rule"),
          "brand.themeCss must not nest at-rules",
        );
        skipWs();
        need(css[index] === "}", "brand.themeCss is missing a closing brace");
        index += 1;
        nodes.push({ kind: "media", query: selector, rules: children });
        continue;
      }
      need(validSelector(selector), `brand.themeCss selector is not allowed: ${selector}`);
      const bodyStart = index;
      while (index < len && css[index] !== "}") {
        need(css[index] !== "{", "brand.themeCss must not nest braces");
        index += 1;
      }
      need(index < len, "brand.themeCss is missing a closing brace");
      const declarations = parseDeclarations(css.slice(bodyStart, index));
      index += 1;
      nodes.push({ kind: "rule", selector, declarations });
    }
    return nodes;
  };
  const nodes = parseNodes(false);
  skipWs();
  need(index === len, "brand.themeCss contains trailing content");
  return nodes;
}

function serializeThemeCss(nodes: readonly ThemeNode[]): string {
  const serializeRule = (rule: ThemeRule, indent: string): string => {
    const lines = [`${indent}${rule.selector} {`];
    for (const [property, value] of rule.declarations) {
      lines.push(`${indent}  ${property}: ${value};`);
    }
    lines.push(`${indent}}`);
    return lines.join("\n");
  };
  const parts: string[] = [];
  for (const node of nodes) {
    if (node.kind === "media") {
      const inner = node.rules.map((rule) => serializeRule(rule, "  ")).join("\n");
      parts.push(`${node.query} {\n${inner}\n}`);
    } else {
      parts.push(serializeRule(node, ""));
    }
  }
  return parts.join("\n");
}

function loadThemeCss(inputDir: string, brand: BrandProfile, audience: Audience): string {
  const raw = brand.themeCss?.trim();
  if (!raw) return "";
  const isFile = /\.css$/iu.test(raw) || inputFileExists(inputDir, raw);
  let css: string;
  if (isFile) {
    const full = resolveInside(inputDir, raw, "brand.themeCss");
    css = readFileSync(full, "utf8");
  } else {
    css = raw;
  }
  const canonical = serializeThemeCss(parseThemeCss(css));
  need(
    !/fonts\.googleapis|fonts\.gstatic|unpkg\.com|jsdelivr|cdnjs/iu.test(canonical),
    "brand.themeCss must not reference an external CDN",
  );
  if (audience === "public-builder") assertPublicSafe(canonical, "brand.themeCss");
  else if (audience === "customer") assertCustomerSafe(canonical, "brand.themeCss");
  return canonical;
}

function loadEvidenceTrustInput(trustInput: unknown): EvidenceTrust | undefined {
  if (trustInput === undefined) return undefined;
  let raw: unknown = trustInput;
  let label = "evidence trust";
  if (typeof trustInput === "string") {
    const full = path.resolve(trustInput);
    need(
      existsSync(full) && statSync(full).isFile(),
      `Missing evidence trust input: ${trustInput}`,
    );
    const bytes = readFileSync(full);
    label = trustInput;
    raw = parseJsonStrict(bytes.toString("utf8"), trustInput);
  }
  return validateEvidenceTrust(raw, label);
}

/** Load and validate every input for a profile before any rendering starts. */
export function loadSite(profileRaw: unknown, inputDir: string, trustInput?: unknown): LoadedSite {
  const profile = validateProfile(profileRaw);
  const audience = profile.audience;
  if (audience === "public-builder") {
    for (const product of profile.products) {
      need(product.visibility !== "private", `Public builder profile refuses private product ${product.id}`);
    }
    assertPublicSafe(profileRaw, "profile");
  } else if (audience === "customer") {
    assertCustomerSafe(profileRaw, "profile");
  }
  const themeCss = loadThemeCss(inputDir, profile.brand, audience);
  if (audience === "customer") {
    const products: LoadedProduct[] = profile.products.map((product) => ({
      profile: product,
      specs: [],
      operations: [],
      capabilities: [],
      conformance: parseConformanceReport([], `${product.id}.conformance`),
      faces: emptyFiveFaceMap(),
      cookbooks: [],
      customer: loadCustomerContent(inputDir, product),
    }));
    return {
      profile,
      products,
      operations: [],
      operationIndex: indexOperations([]),
      features: [],
      themeCss,
    };
  }
  const privateEngineering = audience === "private-engineering";
  const trust = privateEngineering ? loadEvidenceTrustInput(trustInput) : undefined;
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
    const runtimeProbe =
      privateEngineering && product.runtimeProbe
        ? loadRuntimeProbe(inputDir, product, product.runtimeProbe.file, trust)
        : undefined;
    const evidence =
      privateEngineering && product.evidence
        ? loadEvidence(inputDir, product, product.evidence.file, trust, audience)
        : undefined;
    const faces = product.faces
      ? loadFaces(inputDir, product.id, product.faces.file, audience)
      : emptyFiveFaceMap();
    let featureMatrix: FeatureMatrix | undefined;
    if (product.featureMatrix) {
      const { matrix } = loadFeatureMatrixRaw(inputDir, product.id, product.featureMatrix.file, audience);
      const index = indexOperations(operations);
      const rows: LinkedFeature[] = matrix.rows.map((feature) => {
        const enriched = enrichFeatureAxes(feature, {
          productId: product.id,
          ...(product.release ? { release: product.release } : {}),
          ...(runtimeProbe ? { runtimeProbe } : {}),
          ...(evidence ? { evidence } : {}),
        });
        const operationsForFeature: Operation[] = [];
        const unresolved: string[] = [];
        const seenKeys = new Set<string>();
        for (const reference of enriched.openapiOps) {
          const matches = resolveOperationReference(reference, index);
          if (matches.length === 0) unresolved.push(reference);
          for (const operation of matches) {
            if (seenKeys.has(operation.canonicalKey)) continue;
            seenKeys.add(operation.canonicalKey);
            operationsForFeature.push(operation);
          }
        }
        return { feature: enriched, operations: operationsForFeature, unresolved };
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
      : parseConformanceReport([], `${product.id}.conformance`);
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
      ...(runtimeProbe ? { runtimeProbe } : {}),
      ...(evidence ? { evidence } : {}),
      faces,
      cookbooks,
    };
  });
  const operations = products.flatMap((product) => product.operations);
  const operationIndex = indexOperations(operations);
  const features = products.flatMap((product) => product.featureMatrix?.rows ?? []);
  return { profile, products, operations, operationIndex, features, themeCss };
}
