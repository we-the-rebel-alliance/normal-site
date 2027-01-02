/** OpenAPI 3.1 loading, local reference resolution and canonical operation identity. */

export type JsonObject = Record<string, unknown>;

export const HTTP_METHODS = [
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
] as const;

export type HttpMethod = (typeof HTTP_METHODS)[number];

export interface SecuritySchemeView {
  readonly name: string;
  readonly type: string;
  readonly scheme: string;
  readonly bearerFormat?: string;
  readonly description?: string;
  readonly apiKeyIn?: string;
  readonly apiKeyName?: string;
}

export interface OperationAuth {
  readonly kind: "declared" | "none" | "optional" | "unspecified" | "policy";
  readonly label: string;
  readonly schemes: readonly string[];
  readonly specified: boolean;
  readonly origin?: "operation" | "document" | "absent";
  readonly policyAuth?: string;
  readonly requirementGroups?: readonly (readonly string[])[];
}

export interface OperationParameter {
  readonly name: string;
  readonly in: string;
  readonly required: boolean;
  readonly description: string;
  readonly deprecated: boolean;
  readonly schema: unknown;
  readonly example: unknown;
}

export interface MediaContent {
  readonly mediaType: string;
  readonly schema: unknown;
  readonly example: unknown;
  readonly examples: readonly unknown[];
}

export interface RequestBodyView {
  readonly required: boolean;
  readonly description: string;
  readonly content: readonly MediaContent[];
}

export interface ResponseView {
  readonly status: string;
  readonly description: string;
  readonly content: readonly MediaContent[];
}

export interface Operation {
  readonly productId: string;
  readonly surface: string;
  readonly contractMajor: string;
  readonly method: string;
  readonly path: string;
  readonly canonicalKey: string;
  readonly operationId?: string;
  readonly summary: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly tag: string;
  readonly deprecated: boolean;
  readonly auth: OperationAuth;
  readonly parameters: readonly OperationParameter[];
  readonly requestBody?: RequestBodyView;
  readonly responses: readonly ResponseView[];
  readonly servers: readonly { readonly url: string; readonly description?: string }[];
  readonly aliasOf?: string;
  readonly specLabel: string;
  readonly runtimePath?: string;
  readonly listener?: unknown;
  readonly securitySchemes: readonly SecuritySchemeView[];
  readonly raw: JsonObject;
}

export interface SpecDocument {
  readonly id: string;
  readonly label: string;
  readonly runtimePath?: string;
  readonly listener?: unknown;
  readonly contractMajor?: string | number;
  readonly document: JsonObject;
  readonly rawText: string;
  readonly sourceFile: string;
}

export interface SchemaNode {
  readonly kind:
    | "object"
    | "array"
    | "primitive"
    | "composition"
    | "enum"
    | "ref"
    | "cycle"
    | "any"
    | "truncated";
  readonly type?: string;
  readonly title?: string;
  readonly description?: string;
  readonly refName?: string;
  readonly format?: string;
  readonly enumValues?: readonly unknown[];
  readonly constValue?: unknown;
  readonly required?: readonly string[];
  readonly properties?: readonly { readonly name: string; readonly required: boolean; readonly schema: SchemaNode }[];
  readonly items?: SchemaNode;
  readonly additionalProperties?: SchemaNode;
  readonly alternatives?: readonly { readonly kind: "oneOf" | "anyOf" | "allOf"; readonly schemas: readonly SchemaNode[] }[];
  readonly nullable?: boolean;
  readonly types?: readonly string[];
  readonly additionalPropertiesAllowed?: boolean;
  readonly unresolved?: boolean;
}

export interface SchemaRenderOptions {
  readonly maxDepth?: number;
  readonly nodeBudget?: number;
}

interface SchemaBudget {
  remaining: number;
}

function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** Decode one JSON Pointer token. */
function unescapeToken(token: string): string {
  return token.replaceAll("~1", "/").replaceAll("~0", "~");
}

function isLocalPointer(ref: string): boolean {
  return ref === "" || ref === "#" || ref.startsWith("#/");
}

/** Parse a local JSON Pointer reference into decoded tokens. */
export function parsePointer(ref: string): string[] {
  if (ref === "" || ref === "#") return [];
  if (!ref.startsWith("#/")) throw new Error(`Unsupported reference: ${ref}`);
  let fragment = ref.slice(2);
  try {
    fragment = decodeURIComponent(fragment);
  } catch {
    // Keep the raw fragment when percent decoding fails.
  }
  return fragment.split("/").map(unescapeToken);
}

/** Resolve a local JSON Pointer reference against a document. */
export function resolvePointer(document: unknown, ref: string): unknown {
  if (ref !== "" && ref !== "#" && !ref.startsWith("#/")) return undefined;
  let tokens: string[];
  try {
    tokens = parsePointer(ref);
  } catch {
    return undefined;
  }
  let current: unknown = document;
  for (const token of tokens) {
    if (Array.isArray(current)) {
      if (!/^(?:0|[1-9][0-9]*)$/u.test(token)) return undefined;
      const index = Number(token);
      if (!Number.isSafeInteger(index) || index < 0 || index >= current.length) return undefined;
      current = current[index];
      continue;
    }
    if (!isRecord(current) || !Object.hasOwn(current, token)) return undefined;
    current = current[token];
  }
  return current;
}

/** Resolve a value with optional `$ref` siblings merged over the target. */
export function deref(document: JsonObject, value: unknown, seen: Set<string> = new Set()): unknown {
  if (!isRecord(value) || typeof value.$ref !== "string") return value;
  const ref = value.$ref;
  if (!isLocalPointer(ref)) throw new Error(`Unsupported external reference: ${ref}`);
  if (seen.has(ref)) return value;
  const target = resolvePointer(document, ref);
  if (target === undefined) return value;
  const next = new Set(seen);
  next.add(ref);
  const resolved = deref(document, target, next);
  const siblings: JsonObject = {};
  for (const [key, sibling] of Object.entries(value)) {
    if (key !== "$ref") siblings[key] = sibling;
  }
  if (Object.keys(siblings).length === 0) return resolved;
  if (isRecord(resolved)) return { ...resolved, ...siblings };
  return resolved;
}

/** Fail closed on any external `$ref` anywhere in a document. */
function assertLocalRefs(value: unknown, context: string, seen: Set<unknown> = new Set()): void {
  if (typeof value !== "object" || value === null) return;
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) assertLocalRefs(item, context, seen);
    seen.delete(value);
    return;
  }
  const record = value as JsonObject;
  if (typeof record.$ref === "string" && !isLocalPointer(record.$ref)) {
    throw new Error(`Unsupported external reference in ${context}: ${record.$ref}`);
  }
  for (const child of Object.values(record)) assertLocalRefs(child, context, seen);
  seen.delete(value);
}

interface PathItemResolution {
  readonly item: JsonObject;
  readonly aliasOf?: string;
}

function resolvePathItemRecord(
  document: JsonObject,
  raw: JsonObject,
  label: string,
  seen: Set<string>,
): PathItemResolution {
  if (typeof raw.$ref !== "string") return { item: raw };
  const ref = raw.$ref;
  if (seen.has(ref)) throw new Error(`Cyclic Path Item reference at ${label}: ${ref}`);
  if (!isLocalPointer(ref)) {
    throw new Error(`Unsupported Path Item reference at ${label}: ${ref}`);
  }
  const next = new Set(seen);
  next.add(ref);
  let resolved: PathItemResolution;
  let aliasOf: string;
  if (ref.startsWith("#/paths/")) {
    const targetTokens = parsePointer(ref);
    if (targetTokens.length !== 2 || targetTokens[0] !== "paths") {
      throw new Error(`Invalid Path Item reference at ${label}: ${ref}`);
    }
    const targetPath = targetTokens[1]!;
    if (targetPath === label) throw new Error(`Self-referential Path Item at ${label}: ${ref}`);
    const paths = isRecord(document.paths) ? document.paths : {};
    const targetRaw = Object.hasOwn(paths, targetPath) ? paths[targetPath] : undefined;
    if (!isRecord(targetRaw)) throw new Error(`Missing Path Item target at ${label}: ${ref}`);
    const targetResolved = resolvePathItemRecord(document, targetRaw, targetPath, next);
    resolved = targetResolved;
    aliasOf = targetResolved.aliasOf ?? targetPath;
  } else {
    const target = resolvePointer(document, ref);
    if (!isRecord(target)) throw new Error(`Unresolved Path Item reference at ${label}: ${ref}`);
    const targetResolved = resolvePathItemRecord(document, target, label, next);
    resolved = targetResolved;
    aliasOf = targetResolved.aliasOf ?? ref;
  }
  const siblings: JsonObject = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key !== "$ref") siblings[key] = value;
  }
  return {
    item: Object.keys(siblings).length ? { ...resolved.item, ...siblings } : resolved.item,
    aliasOf,
  };
}

/** Resolve a Path Item Object including Path Item `$ref` aliases. */
export function resolvePathItem(document: JsonObject, pathKey: string, seen: Set<string> = new Set()): PathItemResolution {
  if (/[\x00-\x1f\x7f]/u.test(pathKey)) {
    throw new Error(`Unsafe control character in OpenAPI path key: ${JSON.stringify(pathKey)}`);
  }
  const paths = isRecord(document.paths) ? document.paths : {};
  const raw = Object.hasOwn(paths, pathKey) ? paths[pathKey] : undefined;
  if (!isRecord(raw)) throw new Error(`Missing path item for ${pathKey}`);
  return resolvePathItemRecord(document, raw, pathKey, seen);
}

/** Derive the contract major used in canonical operation keys. */
export function deriveContractMajor(spec: SpecDocument): string {
  if (spec.contractMajor !== undefined) {
    const explicit = String(spec.contractMajor).trim();
    if (!/^[0-9]+$/u.test(explicit)) {
      throw new Error(`Invalid contractMajor: ${String(spec.contractMajor)}`);
    }
    return explicit;
  }
  const doc = spec.document;
  const info = isRecord(doc.info) ? doc.info : {};
  for (const value of [
    doc["x-contract-major"],
    doc["x-api-major"],
    info["x-contract-major"],
    info["x-api-major"],
    info["x-artifacts-contract-version"],
    info["x-contract-version"],
  ]) {
    if (typeof value === "number" && Number.isInteger(value) && value >= 0) return String(value);
    if (typeof value === "string") {
      const match = /^v?([0-9]+)$/iu.exec(value.trim());
      if (match) return match[1]!;
    }
  }
  const paths = isRecord(doc.paths) ? Object.keys(doc.paths).sort() : [];
  for (const path of paths) {
    const match = /^\/v(\d+)(?:\/|$)/u.exec(path);
    if (match) return match[1]!;
  }
  const version = asString(info.version);
  const major = /^v?(\d+)/u.exec(version);
  if (major) return major[1]!;
  return "1";
}

/** Build the canonical operation key. */
export function canonicalOperationKey(
  producer: string,
  surface: string,
  contractMajor: string,
  method: string,
  path: string,
): string {
  return `${producer}:${surface}:${contractMajor}:${method.toUpperCase()}:${canonicalPathTemplate(path)}`;
}

/** Canonicalise a path template without changing its parameters. */
export function canonicalPathTemplate(path: string): string {
  let value = path.trim();
  if (!value.startsWith("/")) value = `/${value}`;
  value = value.replace(/\/{2,}/gu, "/");
  if (value.length > 1) value = value.replace(/\/+$/u, "");
  return value;
}

function collectSchemes(requirements: readonly unknown[]): string[] {
  const schemes = new Set<string>();
  for (const requirement of requirements) {
    if (!isRecord(requirement)) continue;
    for (const name of Object.keys(requirement)) schemes.add(name);
  }
  return [...schemes].sort();
}

function hasEmptyRequirement(requirements: readonly unknown[]): boolean {
  return requirements.some((item) => isRecord(item) && Object.keys(item).length === 0);
}

function describeRequirements(requirements: readonly unknown[]): string {
  const alternatives: string[] = [];
  for (const requirement of requirements) {
    if (!isRecord(requirement)) continue;
    const names = Object.keys(requirement);
    if (names.length === 0) alternatives.push("anonymous allowed");
    else alternatives.push(names.sort().join(" + "));
  }
  return alternatives.join(" or ");
}

/** Classify operation authentication without inventing a claim the document omits. */
export function classifyOperationAuth(
  operation: JsonObject,
  document: JsonObject,
  policyAuth?: string,
): OperationAuth {
  const hasOwnSecurity = Object.prototype.hasOwnProperty.call(operation, "security");
  const hasDocSecurity = Object.prototype.hasOwnProperty.call(document, "security");
  const effective = hasOwnSecurity
    ? operation.security
    : hasDocSecurity
      ? document.security
      : undefined;
  if (effective === undefined) {
    if (policyAuth && policyAuth.trim()) {
      return {
        kind: "policy",
        label: `listener policy (${policyAuth.trim()})`,
        schemes: [],
        specified: true,
        origin: "absent",
        policyAuth: policyAuth.trim(),
      };
    }
    return {
      kind: "unspecified",
      label: "unspecified in spec",
      schemes: [],
      specified: false,
      origin: "absent",
    };
  }
  if (!Array.isArray(effective)) {
    return {
      kind: "unspecified",
      label: "unspecified in spec",
      schemes: [],
      specified: false,
      origin: hasOwnSecurity ? "operation" : "document",
    };
  }
  const source = hasOwnSecurity ? "operation" : "document";
  if (effective.length === 0) {
    return {
      kind: "none",
      label: "none declared",
      schemes: [],
      specified: true,
      origin: source,
    };
  }
  const schemes = collectSchemes(effective);
  const suffix = hasOwnSecurity ? "" : " (document default)";
  const requirementGroups = (requirements: readonly unknown[]): string[][] =>
    requirements
      .filter(isRecord)
      .map((requirement) => Object.keys(requirement).sort());
  if (hasEmptyRequirement(effective)) {
    const named = effective.filter((item) => isRecord(item) && Object.keys(item).length > 0);
    if (named.length === 0) {
      return {
        kind: "optional",
        label: "optional (anonymous allowed)",
        schemes: [],
        specified: true,
        origin: source,
        requirementGroups: [],
      };
    }
    return {
      kind: "optional",
      label: `optional ${describeRequirements(named)}${suffix}`,
      schemes,
      specified: true,
      origin: source,
      requirementGroups: requirementGroups(named),
    };
  }
  return {
    kind: "declared",
    label: `requires ${describeRequirements(effective)}${suffix}`,
    schemes,
    specified: true,
    origin: source,
    requirementGroups: requirementGroups(effective),
  };
}

function policyAuthFor(listener: unknown, listenerPolicy: unknown): string | undefined {
  for (const value of [listener, listenerPolicy]) {
    if (isRecord(value) && typeof value.auth === "string" && value.auth.trim()) return value.auth;
  }
  return undefined;
}

function extractMediaContent(document: JsonObject, content: unknown): MediaContent[] {
  if (!isRecord(content)) return [];
  return Object.entries(content).map(([mediaType, media]) => {
    const record = isRecord(media) ? media : {};
    const examples: unknown[] = [];
    if (record.example !== undefined) examples.push(record.example);
    if (isRecord(record.examples)) {
      for (const item of Object.values(record.examples)) {
        const resolved = isRecord(item) && typeof item.$ref === "string" ? deref(document, item) : item;
        if (isRecord(resolved) && resolved.value !== undefined) examples.push(resolved.value);
        else if (resolved !== undefined && !isRecord(resolved)) examples.push(resolved);
      }
    }
    return {
      mediaType,
      schema: record.schema,
      example: record.example,
      examples,
    };
  });
}

function extractParameters(
  document: JsonObject,
  pathParameters: unknown,
  operationParameters: unknown,
): OperationParameter[] {
  const merged = new Map<string, OperationParameter>();
  const add = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const raw of list) {
      const parameter = deref(document, raw);
      if (!isRecord(parameter)) continue;
      const name = asString(parameter.name);
      const location = asString(parameter.in);
      if (!name || !location) continue;
      merged.set(`${location}:${name}`, {
        name,
        in: location,
        required: parameter.required === true || location === "path",
        description: asString(parameter.description),
        deprecated: parameter.deprecated === true,
        schema: parameter.schema ?? parameter.content ?? undefined,
        example: parameter.example,
      });
    }
  };
  add(pathParameters);
  add(operationParameters);
  return [...merged.values()];
}

function extractRequestBody(document: JsonObject, raw: unknown): RequestBodyView | undefined {
  if (raw === undefined) return undefined;
  const body = deref(document, raw);
  if (!isRecord(body)) return undefined;
  return {
    required: body.required === true,
    description: asString(body.description),
    content: extractMediaContent(document, body.content),
  };
}

function extractResponses(document: JsonObject, raw: unknown): ResponseView[] {
  if (!isRecord(raw)) return [];
  return Object.entries(raw).map(([status, value]) => {
    const response = deref(document, value);
    const record = isRecord(response) ? response : {};
    return {
      status,
      description: asString(record.description),
      content: extractMediaContent(document, record.content),
    };
  });
}

/** Extract every operation from one OpenAPI document, resolving Path Item aliases. */
export function extractOperations(
  productId: string,
  surface: string,
  specLabel: string,
  runtimePath: string | undefined,
  listener: unknown,
  listenerPolicy: unknown,
  spec: SpecDocument,
): Operation[] {
  const doc = spec.document;
  assertLocalRefs(doc, specLabel);
  const paths = isRecord(doc.paths) ? doc.paths : {};
  const contractMajor = deriveContractMajor(spec);
  const policyAuth = policyAuthFor(listener, listenerPolicy);
  const securitySchemes = extractSecuritySchemes(doc);
  const operations: Operation[] = [];
  const seenCanonical = new Set<string>();
  for (const pathKey of Object.keys(paths)) {
    if (/[\x00-\x1f\x7f]/u.test(pathKey)) {
      throw new Error(`Unsafe control character in OpenAPI path key: ${JSON.stringify(pathKey)}`);
    }
    const resolved = resolvePathItem(doc, pathKey);
    const item = resolved.item;
    const pathParameters = item.parameters;
    for (const method of HTTP_METHODS) {
      const rawOperation = item[method];
      if (!isRecord(rawOperation)) continue;
      const operation = rawOperation;
      const templatePath = canonicalPathTemplate(pathKey);
      const uppercaseMethod = method.toUpperCase();
      const canonicalKey = canonicalOperationKey(productId, surface, contractMajor, uppercaseMethod, templatePath);
      if (seenCanonical.has(canonicalKey)) {
        throw new Error(`Duplicate canonical operation key: ${canonicalKey}`);
      }
      seenCanonical.add(canonicalKey);
      const tags = Array.isArray(operation.tags)
        ? operation.tags.filter((tag): tag is string => typeof tag === "string" && tag.trim() !== "")
        : [];
      const summary = asString(operation.summary) || asString(operation.operationId) || `${uppercaseMethod} ${templatePath}`;
      const operationId = asString(operation.operationId) || undefined;
      const servers = Array.isArray(operation.servers)
        ? operation.servers
            .filter(isRecord)
            .map((server) => ({
              url: asString(server.url),
              description: asString(server.description) || undefined,
            }))
            .filter((server) => server.url !== "")
        : [];
      operations.push({
        productId,
        surface,
        contractMajor,
        method: uppercaseMethod,
        path: templatePath,
        canonicalKey,
        ...(operationId ? { operationId } : {}),
        summary,
        description: asString(operation.description),
        tags,
        tag: tags[0] ?? "untagged",
        deprecated: operation.deprecated === true,
        auth: classifyOperationAuth(operation, doc, policyAuth),
        parameters: extractParameters(doc, pathParameters, operation.parameters),
        ...(() => {
          const requestBody = extractRequestBody(doc, operation.requestBody);
          return requestBody ? { requestBody } : {};
        })(),
        responses: extractResponses(doc, operation.responses),
        servers,
        ...(resolved.aliasOf ? { aliasOf: resolved.aliasOf } : {}),
        specLabel,
        ...(runtimePath ? { runtimePath } : {}),
        ...(listener !== undefined ? { listener } : {}),
        securitySchemes,
        raw: operation,
      });
    }
  }
  return operations.sort((a, b) => a.canonicalKey.localeCompare(b.canonicalKey));
}

/** Extract the declared security schemes for a document. */
export function extractSecuritySchemes(document: JsonObject): SecuritySchemeView[] {
  assertLocalRefs(document, "securitySchemes");
  const components = isRecord(document.components) ? document.components : {};
  const schemes = isRecord(components.securitySchemes) ? components.securitySchemes : {};
  return Object.entries(schemes).map(([name, raw]) => {
    const resolved = deref(document, raw);
    const scheme = isRecord(resolved) ? resolved : {};
    const apiKeyIn = asString(scheme.in) || undefined;
    const apiKeyName = asString(scheme.name) || undefined;
    return {
      name,
      type: asString(scheme.type),
      scheme: asString(scheme.scheme),
      ...(asString(scheme.bearerFormat) ? { bearerFormat: asString(scheme.bearerFormat) } : {}),
      ...(asString(scheme.description) ? { description: asString(scheme.description) } : {}),
      ...(apiKeyIn ? { apiKeyIn } : {}),
      ...(apiKeyName ? { apiKeyName } : {}),
    };
  });
}

export interface OperationIndex {
  readonly all: readonly Operation[];
  readonly byKey: ReadonlyMap<string, Operation>;
  readonly byOperationId: ReadonlyMap<string, readonly Operation[]>;
  readonly byMethodPath: ReadonlyMap<string, readonly Operation[]>;
  readonly byPath: ReadonlyMap<string, readonly Operation[]>;
}

/** Index operations for feature cross-links by canonical key, operationId and method path. */
export function indexOperations(operations: readonly Operation[]): OperationIndex {
  const byKey = new Map<string, Operation>();
  const byOperationId = new Map<string, Operation[]>();
  const byMethodPath = new Map<string, Operation[]>();
  const byPath = new Map<string, Operation[]>();
  for (const operation of operations) {
    byKey.set(operation.canonicalKey, operation);
    if (operation.operationId) {
      const list = byOperationId.get(operation.operationId) ?? [];
      list.push(operation);
      byOperationId.set(operation.operationId, list);
    }
    const methodPath = `${operation.method} ${operation.path}`;
    const list = byMethodPath.get(methodPath) ?? [];
    list.push(operation);
    byMethodPath.set(methodPath, list);
    const pathList = byPath.get(operation.path) ?? [];
    pathList.push(operation);
    byPath.set(operation.path, pathList);
  }
  return { all: operations, byKey, byOperationId, byMethodPath, byPath };
}

/** Resolve one feature operation reference to matching operations. */
export function resolveOperationReference(reference: string, index: OperationIndex): readonly Operation[] {
  const ref = reference.trim();
  if (!ref) return [];
  const byKey = index.byKey.get(ref);
  if (byKey) return [byKey];
  const methodPath = index.byMethodPath.get(ref.replace(/^([a-zA-Z]+)\s+/u, (_, method: string) => `${method.toUpperCase()} `));
  if (methodPath) return methodPath;
  const byOperationId = index.byOperationId.get(ref);
  if (byOperationId) return byOperationId;
  const byPath = index.byPath.get(ref);
  if (byPath) return byPath;
  return [];
}

function schemaTypeName(schema: JsonObject): string {
  const raw = schema.type;
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    for (const value of raw) {
      if (typeof value === "string" && value !== "null") return value;
    }
  }
  if (isRecord(schema.properties)) return "object";
  if (schema.items !== undefined) return "array";
  return "";
}

function schemaHasNull(schema: JsonObject): boolean {
  if (schema.nullable === true) return true;
  return Array.isArray(schema.type) && schema.type.includes("null");
}

function refNameFor(ref: string): string {
  try {
    const tokens = parsePointer(ref);
    return tokens[tokens.length - 1] ?? ref;
  } catch {
    return ref;
  }
}

/** Build a bounded schema tree with cycle protection. */
export function buildSchemaNode(
  document: JsonObject,
  schema: unknown,
  options: SchemaRenderOptions = {},
  stack: readonly string[] = [],
  depth = 0,
  budget?: SchemaBudget,
): SchemaNode {
  const maxDepth = options.maxDepth ?? 7;
  const shared: SchemaBudget = budget ?? { remaining: options.nodeBudget ?? 4000 };
  if (shared.remaining <= 0 || depth > maxDepth) {
    return { kind: "truncated", description: "Further schema detail is truncated. See the OpenAPI document." };
  }
  shared.remaining -= 1;
  if (!isRecord(schema)) {
    if (schema === true) return { kind: "any", type: "any" };
    if (schema === false) return { kind: "any", type: "never" };
    return { kind: "any" };
  }
  if (typeof schema.$ref === "string") {
    const ref = schema.$ref;
    const refName = refNameFor(ref);
    if (!isLocalPointer(ref)) {
      throw new Error(`Unsupported external schema reference: ${ref}`);
    }
    if (stack.includes(ref)) {
      return {
        kind: "cycle",
        refName,
        description: "Recursive reference to an earlier schema.",
        ...(asString(schema.description) ? { description: asString(schema.description) } : {}),
      };
    }
    const target = resolvePointer(document, ref);
    if (target === undefined) {
      return { kind: "ref", refName, unresolved: true, description: `Unresolved reference ${ref}` };
    }
    const siblings: JsonObject = {};
    for (const [key, value] of Object.entries(schema)) {
      if (key !== "$ref") siblings[key] = value;
    }
    const merged = isRecord(target) ? { ...target, ...siblings } : target;
    const child = buildSchemaNode(document, merged, options, [...stack, ref], depth, shared);
    return { ...child, refName, ...(asString(schema.description) ? { description: asString(schema.description) } : {}) };
  }
  const description = asString(schema.description) || undefined;
  const title = asString(schema.title) || undefined;
  const typesRaw = Array.isArray(schema.type)
    ? schema.type.filter((value): value is string => typeof value === "string")
    : undefined;
  const base = {
    ...(description ? { description } : {}),
    ...(title ? { title } : {}),
    ...(schema.format !== undefined ? { format: String(schema.format) } : {}),
    ...(schema.const !== undefined ? { constValue: schema.const } : {}),
    ...(Array.isArray(schema.enum) ? { enumValues: schema.enum } : {}),
    ...(schemaHasNull(schema) ? { nullable: true } : {}),
    ...(typesRaw && typesRaw.length > 0 ? { types: typesRaw } : {}),
  };
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return { kind: "enum", type: schemaTypeName(schema) || "enum", ...base };
  }
  const typeName = schemaTypeName(schema);
  const objectFields = () => {
    const propertiesRaw = isRecord(schema.properties) ? schema.properties : {};
    const required = Array.isArray(schema.required)
      ? schema.required.filter((item): item is string => typeof item === "string")
      : [];
    const properties = Object.entries(propertiesRaw).map(([name, child]) => ({
      name,
      required: required.includes(name),
      schema: buildSchemaNode(document, child, options, stack, depth + 1, shared),
    }));
    let additional: SchemaNode | undefined;
    let additionalPropertiesAllowed: boolean | undefined;
    if (schema.additionalProperties === false) {
      additionalPropertiesAllowed = false;
      additional = { kind: "any", type: "never" };
    } else if (schema.additionalProperties === true) {
      additionalPropertiesAllowed = true;
    } else if (schema.additionalProperties !== undefined) {
      additional = buildSchemaNode(document, schema.additionalProperties, options, stack, depth + 1, shared);
    }
    return {
      required,
      properties,
      ...(additional ? { additionalProperties: additional } : {}),
      ...(additionalPropertiesAllowed !== undefined ? { additionalPropertiesAllowed } : {}),
    };
  };
  const objectLike =
    typeName === "object" ||
    isRecord(schema.properties) ||
    schema.additionalProperties !== undefined ||
    Array.isArray(schema.required);
  const compositionKeys = ["oneOf", "anyOf", "allOf"] as const;
  const compositions = compositionKeys.filter((key) => Array.isArray(schema[key]));
  if (compositions.length > 0) {
    const alternatives = compositions.map((kind) => ({
      kind,
      schemas: (schema[kind] as unknown[]).map((item) =>
        buildSchemaNode(document, item, options, stack, depth + 1, shared),
      ),
    }));
    return {
      kind: "composition",
      ...base,
      alternatives,
      ...(objectLike ? objectFields() : {}),
    };
  }
  if (objectLike) {
    return {
      kind: "object",
      type: "object",
      ...base,
      ...objectFields(),
    };
  }
  if (typeName === "array" || schema.items !== undefined) {
    return {
      kind: "array",
      type: "array",
      ...base,
      ...(schema.items !== undefined
        ? { items: buildSchemaNode(document, schema.items, options, stack, depth + 1, shared) }
        : {}),
    };
  }
  if (typeName && ["string", "integer", "number", "boolean", "null"].includes(typeName)) {
    return { kind: "primitive", type: typeName, ...base };
  }
  return { kind: "any", ...(typeName ? { type: typeName } : {}), ...base };
}

function sampleForType(type: string, format: string | undefined): unknown {
  switch (type) {
    case "string":
      switch (format) {
        case "date":
          return "2026-01-01";
        case "date-time":
          return "2026-01-01T00:00:00Z";
        case "email":
          return "person@example.invalid";
        case "uri":
        case "url":
          return "https://example.invalid";
        case "uuid":
          return "00000000-0000-4000-8000-000000000000";
        default:
          return "string";
      }
    case "boolean":
      return false;
    case "null":
      return null;
    default:
      return "value";
  }
}

function sampleForSchema(schema: JsonObject, type: string, format: string | undefined): unknown {
  if (type === "integer" || type === "number") {
    const exclusiveMinimum = schema.exclusiveMinimum;
    if (typeof exclusiveMinimum === "number") {
      return type === "integer"
        ? Math.floor(exclusiveMinimum) + 1
        : exclusiveMinimum + (Number.isInteger(exclusiveMinimum) ? 1 : 0.01);
    }
    const minimum = schema.minimum;
    if (typeof minimum === "number") {
      if (exclusiveMinimum === true) {
        return type === "integer" ? Math.floor(minimum) + 1 : minimum + 0.01;
      }
      return minimum;
    }
    if (exclusiveMinimum === true) return 1;
    return 0;
  }
  return sampleForType(type, format);
}

interface ExampleBudget {
  remaining: number;
}

const MAX_EXAMPLE_PROPERTIES = 16;

function defineExampleKey(target: JsonObject, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, enumerable: true, configurable: true, writable: true });
}

function collectRequiredNames(document: JsonObject, schema: unknown, seen: Set<unknown> = new Set()): Set<string> {
  const names = new Set<string>();
  if (!isRecord(schema) || seen.has(schema)) return names;
  seen.add(schema);
  if (typeof schema.$ref === "string" && isLocalPointer(schema.$ref)) {
    const target = resolvePointer(document, schema.$ref);
    if (target !== undefined) {
      for (const name of collectRequiredNames(document, target, seen)) names.add(name);
    }
  }
  if (Array.isArray(schema.required)) {
    for (const item of schema.required) if (typeof item === "string") names.add(item);
  }
  for (const key of ["allOf", "oneOf", "anyOf"] as const) {
    const list = schema[key];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      for (const name of collectRequiredNames(document, item, seen)) names.add(name);
    }
  }
  seen.delete(schema);
  return names;
}

function capExampleObject(
  object: JsonObject,
  requiredSibling: readonly string[],
  requiredAll: ReadonlySet<string>,
): JsonObject {
  const siblingRequired = new Set(requiredSibling);
  const keys = Object.keys(object);
  const ordered = [
    ...keys.filter((key) => siblingRequired.has(key)),
    ...keys.filter((key) => !siblingRequired.has(key) && requiredAll.has(key)),
    ...keys.filter((key) => !siblingRequired.has(key) && !requiredAll.has(key)),
  ];
  const capped: JsonObject = {};
  for (const key of ordered.slice(0, MAX_EXAMPLE_PROPERTIES)) {
    defineExampleKey(capped, key, object[key]);
  }
  return capped;
}

function buildExample(
  document: JsonObject,
  schema: unknown,
  stack: readonly string[],
  depth: number,
  budget: ExampleBudget,
): unknown {
  if (depth > 6 || budget.remaining <= 0) return null;
  budget.remaining -= 1;
  if (!isRecord(schema)) return schema === true ? "value" : null;
  if (typeof schema.$ref === "string") {
    if (!isLocalPointer(schema.$ref)) {
      throw new Error(`Unsupported external schema reference: ${schema.$ref}`);
    }
    if (stack.includes(schema.$ref)) return null;
    const target = resolvePointer(document, schema.$ref);
    if (!isRecord(target)) return null;
    const siblings: JsonObject = {};
    for (const [key, value] of Object.entries(schema)) {
      if (key !== "$ref") siblings[key] = value;
    }
    return buildExample(document, { ...target, ...siblings }, [...stack, schema.$ref], depth + 1, budget);
  }
  if (schema.example !== undefined) return schema.example;
  if (Array.isArray(schema.examples) && schema.examples.length > 0) return schema.examples[0];
  if (schema.const !== undefined) return schema.const;
  if (schema.default !== undefined) return schema.default;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];
  let result: unknown;
  for (const key of ["oneOf", "anyOf"] as const) {
    const list = schema[key];
    if (Array.isArray(list) && list.length > 0) {
      result = buildExample(document, list[0], stack, depth + 1, budget);
      break;
    }
  }
  if (Array.isArray(schema.allOf) && schema.allOf.length > 0) {
    const samples = schema.allOf.map((item) =>
      buildExample(document, item, stack, depth + 1, budget),
    );
    const objectSamples = samples.filter((sample): sample is JsonObject => isRecord(sample));
    if (objectSamples.length > 0) {
      const merged: JsonObject = {};
      for (const sample of objectSamples) {
        for (const [key, value] of Object.entries(sample)) defineExampleKey(merged, key, value);
      }
      result = isRecord(result) ? { ...merged, ...result } : merged;
    } else if (result === undefined) {
      result = samples.find((value) => value !== undefined && value !== null) ?? samples[0];
    }
  }
  const typeName = schemaTypeName(schema);
  const objectLike =
    typeName === "object" ||
    isRecord(schema.properties) ||
    schema.additionalProperties !== undefined ||
    isRecord(result);
  if (objectLike) {
    const out: JsonObject = isRecord(result) ? { ...result } : {};
    const properties = isRecord(schema.properties) ? schema.properties : {};
    const required = Array.isArray(schema.required)
      ? schema.required.filter((item): item is string => typeof item === "string")
      : [];
    const requiredAll = collectRequiredNames(document, schema);
    const names = Object.keys(properties);
    const ordered = [
      ...names.filter((name) => required.includes(name)),
      ...names.filter((name) => !required.includes(name)),
    ];
    for (const name of ordered) {
      if (budget.remaining <= 0) break;
      defineExampleKey(out, name, buildExample(document, properties[name], stack, depth + 1, budget));
    }
    return capExampleObject(out, required, requiredAll);
  }
  if (result !== undefined) return result;
  if (typeName === "array" || schema.items !== undefined) {
    return [buildExample(document, schema.items, stack, depth + 1, budget)];
  }
  return sampleForSchema(schema, typeName, typeof schema.format === "string" ? schema.format : undefined);
}

/** Generate a concise JSON example from a schema. */
export function schemaExample(document: JsonObject, schema: unknown): unknown {
  return buildExample(document, schema, [], 0, { remaining: 256 });
}
