/** Offline adapter from approved, integrity-checked local release inputs to docs hub profiles. */

import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { buildDocsHub, type DocsHubBuildResult } from "../docs-hub.ts";
import { parseFacesReport } from "./five-faces.ts";
import { extractOperations } from "./openapi.ts";
import {
  assertNoPrivateMarkers,
  assertPublicSafe,
  loadSite,
  parseJsonStrict,
  validateProfile,
  type DocsProfile,
  type ProductKind,
  type Visibility,
} from "./profile.ts";
import { parseReleaseAvailabilityValue, type ReleaseAvailability } from "./status-axes.ts";

export type ReleaseInputsAudience = "public-builder" | "private-engineering";
export type ReleaseInputKind = "service" | "plugin";

export interface ReleaseFileReference {
  readonly file: string;
  readonly sha256?: string;
}

export interface ReleaseMetadata {
  readonly repository: string;
  readonly tag: string;
  readonly version: string;
  readonly commit: string;
  readonly approved: true;
  readonly approval: string;
  readonly source?: "local";
  readonly availability?: ReleaseAvailability;
}

export interface ReleaseSpecInput extends ReleaseFileReference {
  readonly id: string;
  readonly label: string;
  readonly runtimePath?: string;
  readonly listener?: unknown;
  readonly contractMajor?: string | number;
}

export interface ReleaseCookbookInput extends ReleaseFileReference {
  readonly title: string;
  readonly summary: string;
}

export interface ConformanceProjection {
  readonly mode: "public-check-statuses";
  readonly approved: true;
  readonly approval: string;
}

export interface ReleaseConformanceReference extends ReleaseFileReference {
  readonly projection?: ConformanceProjection;
}

interface ReleaseInputCommon {
  readonly id: string;
  readonly name: string;
  readonly kind: ReleaseInputKind;
  readonly tag: string;
  readonly visibility: Visibility;
  readonly summary: string;
  readonly release: ReleaseMetadata;
  readonly checksums?: Required<ReleaseFileReference>;
  readonly listenerPolicy?: unknown;
  readonly faces?: ReleaseFileReference;
  readonly evidence?: ReleaseFileReference;
  readonly runtimeProbe?: ReleaseFileReference;
}

export interface ReleaseServiceInput extends ReleaseInputCommon {
  readonly kind: "service";
  readonly specs: readonly ReleaseSpecInput[];
  readonly featureMatrix?: ReleaseFileReference;
  readonly capabilities?: ReleaseFileReference;
  readonly conformance?: ReleaseConformanceReference;
  readonly cookbooks?: readonly ReleaseCookbookInput[];
}

export interface ReleasePluginInput extends ReleaseInputCommon {
  readonly kind: "plugin";
  readonly packageManifest: ReleaseFileReference;
  readonly conformance: ReleaseConformanceReference;
}

export type ReleaseInput = ReleaseServiceInput | ReleasePluginInput;

export interface ReleaseInputsManifest {
  readonly schema: "rebel.docs-release-inputs/v1";
  readonly audience: ReleaseInputsAudience;
  readonly brand: Readonly<Record<string, unknown>>;
  readonly approval: { readonly approved: true; readonly reference: string };
  readonly themeCss?: Required<ReleaseFileReference>;
  readonly inputs: readonly ReleaseInput[];
}

export interface VerifiedSource {
  readonly productId: string;
  readonly role: string;
  readonly file: string;
  readonly sha256: string;
  readonly staged: string;
}

export interface PreparedReleaseInputs {
  readonly manifest: ReleaseInputsManifest;
  readonly profile: DocsProfile;
  readonly files: ReadonlyMap<string, Buffer>;
  readonly sources: readonly VerifiedSource[];
}

export interface MaterializedReleaseInputs {
  readonly inputDir: string;
  readonly profilePath: string;
  readonly profile: DocsProfile;
  readonly files: readonly string[];
  readonly sources: readonly VerifiedSource[];
}

const ID_PATTERN = /^[a-z][a-z0-9-]{0,62}$/u;
const SHA256_PATTERN = /^[0-9a-f]{64}$/iu;
const COMMIT_PATTERN = /^[0-9a-f]{40}$/iu;
const UNPROVEN_STATUS =
  /^(?:unproven|unverified|unchecked|not[ _-]?run|skipped|pending|unknown|conditional|partial|not[ _-]?proven)$/iu;
const FAILED_STATUS = /^(?:fail|failed|error|errored|blocked)$/iu;
const RESOLVED_STATUS =
  /^(?:pass|passed|performed|ok|success|successful|succeeded|complete|completed|done|valid|verified|accepted)$/iu;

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

function onlyKeys(record: Record<string, unknown>, allowed: readonly string[], context: string): void {
  const permitted = new Set(allowed);
  for (const key of Object.keys(record)) {
    need(permitted.has(key), `${context}: unsupported field ${key}`);
  }
}

function validateDigest(value: unknown, field: string): string {
  const digest = needString(value, field);
  need(SHA256_PATTERN.test(digest), `${field} must be a 64-character SHA-256 hex digest`);
  return digest.toLowerCase();
}

function sha256(bytes: Buffer | string): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function normalizeChecksumPath(relative: string): string {
  const posix = relative.replaceAll("\\", "/");
  need(!posix.startsWith("/") && !/^[A-Za-z]:/u.test(posix), `Invalid checksum entry path: ${relative}`);
  const normalized = path.posix.normalize(posix).replace(/^\.\//u, "");
  need(normalized !== "" && normalized !== "." && !normalized.startsWith("../") && normalized !== "..", `Invalid checksum entry path: ${relative}`);
  return normalized;
}

function resolveInside(rootDir: string, relative: string, label: string): string {
  const raw = needString(relative, label);
  need(!/[\x00-\x1f\x7f]/u.test(raw), `${label}: path contains control characters`);
  need(!/^[A-Za-z][A-Za-z0-9+.-]*:/u.test(raw), `${label}: only local relative paths are allowed`);
  need(!path.isAbsolute(raw) && !raw.startsWith("\\\\") && !raw.startsWith("//"), `${label}: path must be relative`);
  const root = path.resolve(rootDir);
  const full = path.resolve(root, raw);
  need(full.startsWith(root + path.sep), `${label}: path escapes the manifest directory`);
  need(existsSync(full), `${label}: missing source file ${raw}`);
  const stat = lstatSync(full);
  need(!stat.isSymbolicLink(), `${label}: symbolic links are not accepted`);
  need(stat.isFile(), `${label}: source path is not a regular file: ${raw}`);
  const realRoot = realpathSync(root);
  const realFull = realpathSync(full);
  need(realFull.startsWith(realRoot + path.sep), `${label}: path escapes the manifest directory`);
  return realFull;
}

function parseChecksums(rootDir: string, raw: unknown, productId: string, context: string): { entries: Map<string, string>; source: VerifiedSource | undefined; bytes: Buffer } {
  if (raw === undefined) return { entries: new Map(), source: undefined, bytes: Buffer.alloc(0) };
  need(isRecord(raw), `${context}: checksums must be an object`);
  onlyKeys(raw, ["file", "sha256"], context);
  const file = needString(raw.file, `${context}.file`);
  const declared = validateDigest(raw.sha256, `${context}.sha256`);
  const full = resolveInside(rootDir, file, `${context}.file`);
  const bytes = readFileSync(full);
  const actual = sha256(bytes);
  need(actual === declared, `${context}: sha256 mismatch for ${file}`);
  const entries = new Map<string, string>();
  const lines = bytes.toString("utf8").split(/\r?\n/u);
  for (const line of lines) {
    if (line === "") continue;
    const match = /^([0-9a-fA-F]{64}) [ *](.+)$/u.exec(line);
    need(match, `${context}: malformed checksum line`);
    const digest = match[1]!.toLowerCase();
    const name = normalizeChecksumPath(match[2]!);
    need(!entries.has(name), `${context}: duplicate checksum entry for ${name}`);
    entries.set(name, digest);
  }
  return {
    entries,
    source: { productId, role: "checksums", file, sha256: actual, staged: "" },
    bytes,
  };
}

interface VerifiedFile {
  readonly bytes: Buffer;
  readonly text: string;
  readonly digest: string;
  readonly source: VerifiedSource;
}

function readVerified(
  rootDir: string,
  ref: Record<string, unknown>,
  checksums: { entries: Map<string, string>; label: string } | undefined,
  claimedPaths: Set<string>,
  productId: string,
  role: string,
  context: string,
): VerifiedFile {
  onlyKeys(ref, ["file", "sha256"], context);
  const file = needString(ref.file, `${context}.file`);
  const inline = ref.sha256 === undefined ? undefined : validateDigest(ref.sha256, `${context}.sha256`);
  need(inline !== undefined || checksums !== undefined, `${context}: missing sha256 for ${file}`);
  let declared = inline;
  if (checksums) {
    const listed = checksums.entries.get(normalizeChecksumPath(file));
    if (inline === undefined) {
      need(listed, `${context}: ${file} is not listed in ${checksums.label}`);
    }
    if (listed !== undefined) {
      need(declared === undefined || declared === listed, `${context}: sha256 for ${file} conflicts with ${checksums.label}`);
      declared = listed;
    }
  }
  need(declared, `${context}: missing sha256 for ${file}`);
  const full = resolveInside(rootDir, file, `${context}.file`);
  need(!claimedPaths.has(full), `${context}: source file ${file} is declared more than once`);
  claimedPaths.add(full);
  const bytes = readFileSync(full);
  const digest = sha256(bytes);
  need(digest === declared, `${context}: sha256 mismatch for ${file}`);
  return {
    bytes,
    text: bytes.toString("utf8"),
    digest,
    source: { productId, role, file, sha256: digest, staged: "" },
  };
}

function parseConformanceReference(ref: unknown, context: string): ConformanceProjection | undefined {
  need(isRecord(ref), `${context} must be an object`);
  onlyKeys(ref, ["file", "sha256", "projection"], context);
  if (ref.projection === undefined) return undefined;
  const projection = ref.projection;
  need(isRecord(projection), `${context}.projection must be an object`);
  onlyKeys(projection, ["mode", "approved", "approval"], `${context}.projection`);
  need(
    projection.mode === "public-check-statuses",
    `${context}.projection: mode must be public-check-statuses`,
  );
  need(projection.approved === true, `${context}.projection: conformance projection is not explicitly approved`);
  const approval = needString(projection.approval, `${context}.projection.approval`);
  return { mode: "public-check-statuses", approved: true, approval };
}

function validateRelease(value: unknown, inputTag: string, context: string): ReleaseMetadata {
  need(isRecord(value), `${context}: missing release metadata`);
  onlyKeys(value, ["repository", "tag", "version", "commit", "approved", "approval", "source", "availability"], `${context}.release`);
  const repository = needString(value.repository, `${context}.release.repository`);
  need(!/\s/u.test(repository), `${context}.release.repository must not contain whitespace`);
  const tag = needString(value.tag, `${context}.release.tag`);
  need(tag === inputTag, `${context}: tag ${inputTag} does not match release.tag ${tag}`);
  const version = needString(value.version, `${context}.release.version`);
  const commit = needString(value.commit, `${context}.release.commit`);
  need(COMMIT_PATTERN.test(commit), `${context}.release.commit must be a 40-character commit hash`);
  need(value.approved === true, `${context}: release is not explicitly approved`);
  const approval = needString(value.approval, `${context}.release.approval`);
  need(value.source === undefined || value.source === "local", `${context}: release source must be local`);
  const availability =
    value.availability === undefined
      ? undefined
      : parseReleaseAvailabilityValue(value.availability, `${context}.release.availability`);
  return {
    repository,
    tag,
    version,
    commit: commit.toLowerCase(),
    approved: true,
    approval,
    ...(value.source !== undefined ? { source: "local" as const } : {}),
    ...(availability !== undefined ? { availability } : {}),
  };
}

interface NormalizedCheck {
  readonly name: string;
  readonly status: string;
  readonly note?: string;
}

function projectedCheckName(value: unknown, fallback: string): string {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/u.test(trimmed)) return trimmed;
  }
  return fallback;
}

function isUnresolvedConformanceStatus(status: string): boolean {
  return UNPROVEN_STATUS.test(status) || (!FAILED_STATUS.test(status) && !RESOLVED_STATUS.test(status));
}

function projectedCheckStatus(value: unknown, context: string): string {
  const status = optionalString(value, `${context}.status`) ?? "unproven";
  need(/^[A-Za-z][A-Za-z0-9_-]{0,31}$/u.test(status), `${context}: invalid projected conformance status`);
  need(!FAILED_STATUS.test(status), `${context}: conformance check failed`);
  return status;
}

interface ConformanceFindingItem {
  readonly index: number;
  readonly id?: string;
  readonly path?: string;
  readonly message: string;
  readonly fix?: string;
}

interface ConformanceUnprovenEntryItem {
  readonly index: number;
  readonly id?: string;
  readonly path?: string;
  readonly message: string;
  readonly fix?: string;
}

function conformanceMirrorKey(entry: {
  readonly id?: string;
  readonly path?: string;
  readonly message: string;
}): string | undefined {
  if (entry.id === undefined) return undefined;
  return JSON.stringify([entry.id, entry.path ?? "", entry.message]);
}

function mirroredWarningIndexes(
  warnings: readonly ConformanceFindingItem[],
  unprovenEntries: readonly ConformanceUnprovenEntryItem[],
): ReadonlySet<number> {
  const matchedWarnings = new Set<number>();
  const usedUnproven = new Set<number>();
  for (const warning of warnings) {
    const key = conformanceMirrorKey(warning);
    if (key === undefined) continue;
    const matchIndex = unprovenEntries.findIndex(
      (entry, index) => !usedUnproven.has(index) && conformanceMirrorKey(entry) === key,
    );
    if (matchIndex >= 0) {
      usedUnproven.add(matchIndex);
      matchedWarnings.add(warning.index);
    }
  }
  return matchedWarnings;
}

function normalizeConformance(
  raw: unknown,
  label: string,
  projection?: ConformanceProjection,
): { schema: "rebel.conformance/v1"; checks: readonly NormalizedCheck[] } {
  const record = Array.isArray(raw) ? { checks: raw } : raw;
  need(isRecord(record), `${label}: conformance must be an object or array`);
  const checks: NormalizedCheck[] = [];
  let reportOk: boolean | undefined;
  let declaredUnprovenCount = 0;
  let warningFindingChecks = 0;
  let unprovenEntries: ConformanceUnprovenEntryItem[] | undefined;

  if (record.ok !== undefined) {
    need(typeof record.ok === "boolean", `${label}: ok must be a boolean`);
    need(record.ok === true, `${label}: conformance report is not ok`);
    reportOk = true;
  }
  if (record.unproven !== undefined) {
    if (typeof record.unproven === "number") {
      need(Number.isInteger(record.unproven) && record.unproven >= 0, `${label}: unproven must be a non-negative integer or an array`);
      declaredUnprovenCount = record.unproven;
    } else if (Array.isArray(record.unproven)) {
      declaredUnprovenCount = record.unproven.length;
      const entries: ConformanceUnprovenEntryItem[] = [];
      for (const [index, entry] of record.unproven.entries()) {
        const context = `${label}: unproven[${index}]`;
        need(isRecord(entry), `${context} must be an object`);
        const message = needString(entry.reason ?? entry.message, `${context}.reason`);
        const id = optionalString(entry.id, `${context}.id`);
        const entryPath = optionalString(entry.path, `${context}.path`);
        const fix = optionalString(entry.fix, `${context}.fix`);
        entries.push({
          index,
          ...(id !== undefined ? { id } : {}),
          ...(entryPath !== undefined ? { path: entryPath } : {}),
          message,
          ...(fix !== undefined ? { fix } : {}),
        });
      }
      unprovenEntries = entries;
    } else {
      throw new Error(`${label}: unproven must be a non-negative integer or an array`);
    }
  }

  const warningFindings: ConformanceFindingItem[] = [];
  if (record.findings !== undefined) {
    need(Array.isArray(record.findings), `${label}: findings must be an array`);
    for (const [index, finding] of record.findings.entries()) {
      const context = `${label}: findings[${index}]`;
      need(isRecord(finding), `${context} must be an object`);
      const message = needString(finding.message, `${context}.message`);
      const level = typeof finding.level === "string" ? finding.level.trim().toLowerCase() : "";
      need(level === "warning" || level === "error", `${context}.level must be warning or error`);
      need(level !== "error", `${context}: conformance error finding ${typeof finding.id === "string" ? finding.id : "unnamed"}: ${message}`);
      const id = optionalString(finding.id, `${context}.id`);
      const findingPath = optionalString(finding.path, `${context}.path`);
      const fix = optionalString(finding.fix, `${context}.fix`);
      warningFindings.push({
        index,
        ...(id !== undefined ? { id } : {}),
        ...(findingPath !== undefined ? { path: findingPath } : {}),
        message,
        ...(fix !== undefined ? { fix } : {}),
      });
    }
  }

  const matchedWarnings = mirroredWarningIndexes(warningFindings, unprovenEntries ?? []);
  for (const finding of warningFindings) {
    if (matchedWarnings.has(finding.index)) continue;
    warningFindingChecks += 1;
    if (projection) {
      checks.push({
        name: projectedCheckName(finding.id, `Warning finding ${finding.index + 1}`),
        status: "unproven",
        note: "Reported as a warning finding in the attached conformance report.",
      });
    } else {
      const note = [finding.path ? `${finding.path}: ${finding.message}` : finding.message, finding.fix ? `Fix: ${finding.fix}` : ""]
        .filter(Boolean)
        .join(" ");
      checks.push({
        name: finding.id ?? "Conformance warning",
        status: "unproven",
        note,
      });
    }
  }

  let rawUnresolvedCheckCount = 0;
  const rawChecks = record.checks ?? record.cases ?? record.results ?? record.conformance;
  if (rawChecks !== undefined) {
    need(Array.isArray(rawChecks), `${label}: checks must be an array`);
    if (rawChecks.length > 0 && rawChecks.every((item) => typeof item === "string")) {
      for (const [index, item] of rawChecks.entries()) {
        const name = needString(item, `${label}.checks[${index}]`);
        checks.push({
          name: projection ? projectedCheckName(name, `Check ${index + 1}`) : name,
          status: "performed",
          note: "Reported as executed in the attached conformance report.",
        });
      }
    } else {
      for (const [index, item] of rawChecks.entries()) {
        const context = `${label}.checks[${index}]`;
        need(isRecord(item), `${context}: check must be an object`);
        const rawName = needString(item.name ?? item.title ?? item.id, `${context}.name`);
        if (projection) {
          const status = projectedCheckStatus(item.status ?? item.result, context);
          if (isUnresolvedConformanceStatus(status)) rawUnresolvedCheckCount += 1;
          checks.push({
            name: projectedCheckName(rawName, `Check ${index + 1}`),
            status,
            note: "Projected check status from the attached conformance report; freeform notes omitted.",
          });
        } else {
          const status = optionalString(item.status ?? item.result, `${context}.status`) ?? "unproven";
          need(!FAILED_STATUS.test(status), `${context}: conformance check failed: ${rawName}`);
          if (isUnresolvedConformanceStatus(status)) rawUnresolvedCheckCount += 1;
          const note = optionalString(item.note ?? item.description, `${context}.note`) ?? "";
          checks.push({ name: rawName, status, ...(note ? { note } : {}) });
        }
      }
    }
  }

  if (unprovenEntries) {
    for (const entry of unprovenEntries) {
      if (projection) {
        checks.push({
          name: projectedCheckName(entry.id, `Unproven item ${entry.index + 1}`),
          status: "unproven",
          note: "Reported as an unproven item in the attached conformance report.",
        });
      } else {
        const id = entry.id ?? "Unproven check";
        const note = [entry.path ? `${entry.path}: ${entry.message}` : entry.message, entry.fix ? `Fix: ${entry.fix}` : ""]
          .filter(Boolean)
          .join(" ");
        checks.push({ name: id, status: "unproven", note });
      }
    }
  }

  const hasRecognisedInput =
    record.ok !== undefined ||
    record.unproven !== undefined ||
    record.findings !== undefined ||
    rawChecks !== undefined;
  need(hasRecognisedInput, `${label}: conformance file has no checks or report fields`);

  const unresolvedChecks = checks.filter((check) => isUnresolvedConformanceStatus(check.status)).length;
  if (projection) {
    const unresolvedCount = Math.max(
      declaredUnprovenCount,
      (unprovenEntries?.length ?? 0) + rawUnresolvedCheckCount,
    );
    if (unresolvedCount > 0 || warningFindingChecks > 0) {
      const parts: string[] = [];
      if (unresolvedCount > 0) {
        parts.push(`${unresolvedCount} item${unresolvedCount === 1 ? "" : "s"} reported unproven`);
      }
      if (warningFindingChecks > 0) {
        parts.push(`${warningFindingChecks} warning finding${warningFindingChecks === 1 ? "" : "s"}`);
      }
      checks.push({
        name: "Release verification summary",
        status: "unproven",
        note: `${parts.join(" and ")} remain unresolved; the attached report does not establish full verification.`,
      });
    } else if (reportOk === true && checks.every((check) => RESOLVED_STATUS.test(check.status))) {
      checks.push({
        name: "Release verification summary",
        status: "pass",
        note: "The attached report is marked ok with no unproven findings or warnings.",
      });
    }
  } else if (declaredUnprovenCount > 0 || unresolvedChecks > 0) {
    const count = Math.max(declaredUnprovenCount, unresolvedChecks);
    checks.push({
      name: "Release verification summary",
      status: "unproven",
      note: `${count} item${count === 1 ? "" : "s"} remain unproven; the attached report does not establish full verification.`,
    });
  } else if (reportOk === true && checks.every((check) => RESOLVED_STATUS.test(check.status))) {
    checks.push({
      name: "Release verification summary",
      status: "pass",
      note: "The attached report is marked ok with no unproven findings or warnings.",
    });
  }
  need(checks.length > 0, `${label}: conformance file contains no checks`);
  return { schema: "rebel.conformance/v1", checks };
}

interface CapabilityEntry {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  readonly status: string;
}

function capabilityEntry(
  id: string,
  label: string,
  summary: string,
  status: string,
): CapabilityEntry {
  return { id, label, summary, status };
}

function derivePluginCapabilities(pkg: Record<string, unknown>, inputName: string, inputSummary: string, label: string): CapabilityEntry[] {
  const caps = pkg.capabilities;
  need(isRecord(caps) || Array.isArray(caps), `${label}: package manifest has no capabilities`);
  const entries: CapabilityEntry[] = [];
  const explicit = Array.isArray(caps)
    ? caps
    : Array.isArray(caps.capabilities)
      ? caps.capabilities
      : Array.isArray(caps.items)
        ? caps.items
        : undefined;
  if (explicit) {
    for (const [index, entry] of explicit.entries()) {
      const context = `${label}.capabilities[${index}]`;
      need(isRecord(entry), `${context} must be an object`);
      const id = needString(entry.id ?? entry.name ?? entry.key, `${context}.id`);
      const labelText = optionalString(entry.label ?? entry.title ?? entry.name, `${context}.label`) ?? id;
      const summary = optionalString(entry.summary ?? entry.description ?? entry.note, `${context}.summary`) ?? "";
      const status = optionalString(entry.status, `${context}.status`) ?? "Declared";
      entries.push(capabilityEntry(id, labelText, summary, status));
    }
  } else {
    const record = caps as Record<string, unknown>;
    const plugin = isRecord(record.plugin) ? record.plugin : undefined;
    if (plugin) {
      const title = optionalString(plugin.title ?? plugin.name, `${label}.capabilities.plugin.title`);
      const summary = optionalString(plugin.summary ?? plugin.description, `${label}.capabilities.plugin.summary`);
      entries.push(
        capabilityEntry(
          "plugin",
          title ?? inputName,
          summary ?? inputSummary,
          "Declared",
        ),
      );
    }
    if (record.methods !== undefined) {
      need(isRecord(record.methods), `${label}: capabilities.methods must be an object`);
      for (const method of Object.keys(record.methods).sort()) {
        need(method.trim() !== "", `${label}: capabilities.methods contains an empty method name`);
        const info = record.methods[method];
        const details: string[] = [];
        if (isRecord(info)) {
          const description = optionalString(info.description ?? info.summary ?? info.note, `${label}.capabilities.methods.${method}.description`);
          if (description) details.push(description);
          const methodClass = optionalString(info.class, `${label}.capabilities.methods.${method}.class`);
          if (methodClass) details.push(`class: ${methodClass}`);
          const accounts = optionalString(info.accounts, `${label}.capabilities.methods.${method}.accounts`);
          if (accounts) details.push(`accounts: ${accounts}`);
          if (Array.isArray(info.operations)) {
            const operations = info.operations.filter((item): item is string => typeof item === "string");
            if (operations.length > 0) details.push(`operations: ${operations.join(", ")}`);
          }
        }
        entries.push(
          capabilityEntry(
            `method.${method}`,
            method,
            details.join("; "),
            "Declared",
          ),
        );
      }
    }
    const deriveCollection = (key: "sources" | "actions" | "events") => {
      const collection = record[key];
      if (collection === undefined) return;
      const prefix = key === "sources" ? "source" : key === "actions" ? "action" : "event";
      const list: Array<[string, unknown]> = Array.isArray(collection)
        ? collection.map((item, index) => [String(index), item])
        : isRecord(collection)
          ? Object.entries(collection)
          : (() => {
              throw new Error(`${label}: capabilities.${key} must be an array or object`);
            })();
      for (const [keyName, item] of list) {
        const context = `${label}.capabilities.${key}[${keyName}]`;
        if (typeof item === "string") {
          entries.push(capabilityEntry(`${prefix}.${item}`, item, "", "Declared"));
          continue;
        }
        need(isRecord(item), `${context} must be an object`);
        const itemId = needString(item.id ?? item.name ?? keyName, `${context}.id`);
        const title = optionalString(item.title ?? item.label ?? item.name, `${context}.title`) ?? itemId;
        const summary = optionalString(item.summary ?? item.description ?? item.note, `${context}.summary`) ?? "";
        entries.push(capabilityEntry(`${prefix}.${itemId}`, title, summary, "Declared"));
      }
    };
    deriveCollection("sources");
    deriveCollection("actions");
    deriveCollection("events");
  }
  need(entries.length > 0, `${label}: capabilities manifest declares no entries`);
  const seen = new Set<string>();
  for (const entry of entries) {
    need(!seen.has(entry.id), `${label}: duplicate capability id ${entry.id}`);
    seen.add(entry.id);
  }
  return entries;
}

function stageName(productId: string, role: string, suffix = ""): string {
  return `${productId}/${role}${suffix}`;
}

function addStaged(files: Map<string, Buffer>, staged: string, bytes: Buffer | string, context: string): void {
  need(!files.has(staged), `${context}: duplicate staged file ${staged}`);
  files.set(staged, typeof bytes === "string" ? Buffer.from(bytes, "utf8") : bytes);
}

function updateSource(source: VerifiedSource, staged: string): VerifiedSource {
  return { ...source, staged };
}

function parseManifest(raw: unknown, context: string): ReleaseInputsManifest {
  need(isRecord(raw), `${context}: manifest must be an object`);
  onlyKeys(raw, ["schema", "audience", "brand", "approval", "themeCss", "inputs"], context);
  need(raw.schema === "rebel.docs-release-inputs/v1", `${context}: schema must be rebel.docs-release-inputs/v1`);
  need(
    raw.audience === "public-builder" || raw.audience === "private-engineering",
    `${context}: invalid audience (customer profiles use the isolated customer profile schema)`,
  );
  need(isRecord(raw.brand), `${context}: missing brand`);
  need(isRecord(raw.approval), `${context}: missing approval`);
  onlyKeys(raw.approval, ["approved", "reference"], `${context}.approval`);
  need(raw.approval.approved === true, `${context}: manifest is not explicitly approved`);
  needString(raw.approval.reference, `${context}.approval.reference`);
  return raw as unknown as ReleaseInputsManifest;
}

function prepareReleaseInputs(rootDir: string, manifest: ReleaseInputsManifest): PreparedReleaseInputs {
  const files = new Map<string, Buffer>();
  const stagedSources: VerifiedSource[] = [];
  const claimedPaths = new Set<string>();
  const productIds = new Set<string>();
  const visibilityValues = new Set<Visibility>();
  const audience = manifest.audience;

  const brandInput = { ...(manifest.brand as Record<string, unknown>) };
  onlyKeys(
    brandInput,
    ["id", "name", "domain", "docsUrl", "tagline", "accentHex", "logoText", "supportUrl", "themeCss"],
    "brand",
  );
  if (brandInput.themeCss !== undefined) {
    const inline = needString(brandInput.themeCss, "brand.themeCss");
    need(inline.includes("{"), "brand.themeCss must be inline CSS; declare a file with themeCss");
    need(manifest.themeCss === undefined, "Declare brand.themeCss or themeCss, not both");
  }
  if (manifest.themeCss !== undefined) {
    const ref = manifest.themeCss as unknown as Record<string, unknown>;
    const verified = readVerified(rootDir, ref, undefined, claimedPaths, "", "themeCss", "themeCss");
    const staged = "brand-theme.css";
    addStaged(files, staged, verified.bytes, "themeCss");
    stagedSources.push(updateSource(verified.source, staged));
    brandInput.themeCss = staged;
  }

  need(Array.isArray(manifest.inputs) && manifest.inputs.length > 0, "Manifest must select at least one release input");
  const products: Record<string, unknown>[] = [];

  for (const [index, rawInput] of manifest.inputs.entries()) {
    need(isRecord(rawInput), `inputs[${index}] must be an object`);
    const context = `inputs[${index}]`;
    const id = needString(rawInput.id, `${context}.id`);
    need(ID_PATTERN.test(id), `${context}: invalid product id ${id}`);
    need(!productIds.has(id), `${context}: duplicate product id ${id}`);
    productIds.add(id);
    const kind = rawInput.kind;
    need(kind === "service" || kind === "plugin", `${context}: kind must be service or plugin`);
    onlyKeys(
      rawInput,
      [
        "id",
        "name",
        "kind",
        "tag",
        "visibility",
        "summary",
        "release",
        "checksums",
        "listenerPolicy",
        "faces",
        "evidence",
        "runtimeProbe",
        ...(kind === "service"
          ? ["specs", "featureMatrix", "capabilities", "conformance", "cookbooks"]
          : ["packageManifest", "conformance"]),
      ],
      `${context} (${id})`,
    );
    const name = needString(rawInput.name, `${id}.name`);
    const tag = needString(rawInput.tag, `${id}.tag`);
    need(rawInput.visibility === "public" || rawInput.visibility === "private", `${id}: invalid visibility`);
    const visibility = rawInput.visibility;
    visibilityValues.add(visibility);
    const publicSafe = audience === "public-builder" || visibility === "public";
    const summary = needString(rawInput.summary, `${id}.summary`);
    const release = validateRelease(rawInput.release, tag, id);

    const checksumRaw = rawInput.checksums;
    const checksumBox = checksumRaw === undefined ? undefined : parseChecksums(rootDir, checksumRaw, id, `${id}.checksums`);
    if (checksumBox?.source) {
      const staged = stageName(id, "SHA256SUMS");
      addStaged(files, staged, checksumBox.bytes, id);
      stagedSources.push(updateSource(checksumBox.source, staged));
    }
    const checksums = checksumBox ? { entries: checksumBox.entries, label: `${id}.checksums` } : undefined;

    const readInputFile = (
      ref: unknown,
      role: string,
      fileContext: string,
      extraKeys: readonly string[] = [],
    ): VerifiedFile => {
      need(isRecord(ref), `${fileContext} must be an object`);
      onlyKeys(ref, ["file", "sha256", ...extraKeys], fileContext);
      const fileRef = {
        file: ref.file,
        ...(ref.sha256 !== undefined ? { sha256: ref.sha256 } : {}),
      };
      return readVerified(rootDir, fileRef, checksums, claimedPaths, id, role, fileContext);
    };

    const attachSharedInputs = (product: Record<string, unknown>): void => {
      if (release.availability !== undefined) {
        product.release = {
          availability: release.availability,
          tag: release.tag,
          version: release.version,
        };
      }
      if (rawInput.faces !== undefined) {
        const facesRef = rawInput.faces;
        const verified = readInputFile(facesRef, "faces", `${id}.faces`);
        const value = parseJsonStrict(verified.text, (facesRef as Record<string, unknown>).file as string);
        if (publicSafe) assertPublicSafe(value, `${id}.faces`);
        parseFacesReport(value, `${id}.faces`);
        const staged = stageName(id, "faces.json");
        addStaged(files, staged, verified.bytes, `${id}.faces`);
        stagedSources.push(updateSource(verified.source, staged));
        product.faces = { file: staged };
      }
      for (const key of ["evidence", "runtimeProbe"] as const) {
        if (rawInput[key] === undefined) continue;
        need(
          visibility === "private",
          `${id}.${key}: ${key} is private-only and cannot be attached to a public product`,
        );
        need(
          audience === "private-engineering",
          `${id}.${key}: ${key} is available only in private-engineering builds`,
        );
        const ref = rawInput[key];
        const verified = readInputFile(ref, key, `${id}.${key}`);
        parseJsonStrict(verified.text, (ref as Record<string, unknown>).file as string);
        const staged = stageName(id, key === "evidence" ? "evidence.json" : "runtime-probe.json");
        addStaged(files, staged, verified.bytes, `${id}.${key}`);
        stagedSources.push(updateSource(verified.source, staged));
        product[key] = { file: staged };
      }
    };

    if (kind === "service") {
      const specsRaw = rawInput.specs;
      need(Array.isArray(specsRaw) && specsRaw.length > 0, `${id}: service input needs at least one OpenAPI surface`);
      const seenSpecIds = new Set<string>();
      const specs: Record<string, unknown>[] = [];
      const listenerPolicy = rawInput.listenerPolicy;
      for (const [specIndex, rawSpec] of specsRaw.entries()) {
        need(isRecord(rawSpec), `${id}.specs[${specIndex}] must be an object`);
        onlyKeys(rawSpec, ["id", "label", "file", "sha256", "runtimePath", "listener", "contractMajor"], `${id}.specs[${specIndex}]`);
        const specId = needString(rawSpec.id, `${id}.specs[${specIndex}].id`);
        need(ID_PATTERN.test(specId), `${id}: invalid surface id ${specId}`);
        need(!seenSpecIds.has(specId), `${id}: duplicate surface id ${specId}`);
        seenSpecIds.add(specId);
        const specLabel = needString(rawSpec.label, `${id}.specs[${specIndex}].label`);
        const verified = readInputFile(rawSpec, `spec:${specId}`, `${id}.specs[${specIndex}]`, [
          "id",
          "label",
          "runtimePath",
          "listener",
          "contractMajor",
        ]);
        const document = parseJsonStrict(verified.text, rawSpec.file as string);
        need(isRecord(document), `${id}.specs[${specIndex}]: OpenAPI document must be an object`);
        need(typeof document.openapi === "string" && /^3\.1(?:\.|$)/u.test(document.openapi), `${id}.specs[${specIndex}]: expected OpenAPI 3.1`);
        need(isRecord(document.paths), `${id}.specs[${specIndex}]: missing paths`);
        const declaredSurface = document["x-surface"];
        if (declaredSurface !== undefined) {
          need(
            typeof declaredSurface === "string" && declaredSurface === specId,
            `${id}.specs[${specIndex}]: document x-surface does not match surface id ${specId}`,
          );
        }
        if (publicSafe) assertPublicSafe(document, `${id}.specs[${specIndex}]`, { openApiSchemaObjects: true });
        const runtimePath = rawSpec.runtimePath;
        const specDocument = {
          id: specId,
          label: specLabel,
          ...(runtimePath !== undefined ? { runtimePath: runtimePath as string } : {}),
          ...(rawSpec.listener !== undefined ? { listener: rawSpec.listener } : {}),
          ...(rawSpec.contractMajor !== undefined ? { contractMajor: rawSpec.contractMajor as string | number } : {}),
          document: document as Record<string, unknown>,
          rawText: verified.text,
          sourceFile: rawSpec.file as string,
        };
        extractOperations(
          id,
          specId,
          specLabel,
          runtimePath as string | undefined,
          rawSpec.listener,
          listenerPolicy,
          specDocument as Parameters<typeof extractOperations>[6],
        );
        const staged = stageName(id, `specs/${specId}.openapi.json`);
        addStaged(files, staged, verified.bytes, `${id}.specs[${specIndex}]`);
        stagedSources.push(updateSource(verified.source, staged));
        specs.push({
          id: specId,
          label: specLabel,
          file: staged,
          ...(rawSpec.runtimePath !== undefined ? { runtimePath: rawSpec.runtimePath } : {}),
          ...(rawSpec.listener !== undefined ? { listener: rawSpec.listener } : {}),
          ...(rawSpec.contractMajor !== undefined ? { contractMajor: rawSpec.contractMajor } : {}),
        });
      }

      const product: Record<string, unknown> = {
        id,
        name,
        kind: "service" as ProductKind,
        tag,
        visibility,
        summary,
        specs,
      };
      if (listenerPolicy !== undefined) product.listenerPolicy = listenerPolicy;

      if (rawInput.featureMatrix !== undefined) {
        const verified = readInputFile(rawInput.featureMatrix, "featureMatrix", `${id}.featureMatrix`);
        const value = parseJsonStrict(verified.text, (rawInput.featureMatrix as Record<string, unknown>).file as string);
        if (publicSafe) assertPublicSafe(value, `${id}.featureMatrix`);
        const staged = stageName(id, "feature-matrix.json");
        addStaged(files, staged, verified.bytes, `${id}.featureMatrix`);
        stagedSources.push(updateSource(verified.source, staged));
        product.featureMatrix = { file: staged };
      }
      if (rawInput.capabilities !== undefined) {
        const verified = readInputFile(rawInput.capabilities, "capabilities", `${id}.capabilities`);
        const value = parseJsonStrict(verified.text, (rawInput.capabilities as Record<string, unknown>).file as string);
        if (publicSafe) assertPublicSafe(value, `${id}.capabilities`);
        const staged = stageName(id, "capabilities.json");
        addStaged(files, staged, verified.bytes, `${id}.capabilities`);
        stagedSources.push(updateSource(verified.source, staged));
        product.capabilities = { file: staged };
      }
      if (rawInput.conformance !== undefined) {
        const conformanceProjection = parseConformanceReference(rawInput.conformance, `${id}.conformance`);
        const verified = readInputFile(rawInput.conformance, "conformance", `${id}.conformance`, ["projection"]);
        const value = parseJsonStrict(verified.text, (rawInput.conformance as Record<string, unknown>).file as string);
        if (publicSafe) assertNoPrivateMarkers(value, `${id}.conformance`);
        const normalized = normalizeConformance(value, `${id}.conformance`, conformanceProjection);
        if (publicSafe) assertPublicSafe(normalized, `${id}.conformance`);
        const staged = stageName(id, "conformance.json");
        addStaged(files, staged, `${JSON.stringify(normalized, null, 2)}\n`, `${id}.conformance`);
        stagedSources.push(updateSource(verified.source, staged));
        product.conformance = { file: staged };
      }
      if (rawInput.cookbooks !== undefined) {
        need(Array.isArray(rawInput.cookbooks), `${id}: cookbooks must be an array`);
        const cookbooks: Record<string, unknown>[] = [];
        for (const [cookbookIndex, rawCookbook] of rawInput.cookbooks.entries()) {
          need(isRecord(rawCookbook), `${id}.cookbooks[${cookbookIndex}] must be an object`);
          onlyKeys(rawCookbook, ["title", "summary", "file", "sha256"], `${id}.cookbooks[${cookbookIndex}]`);
          const title = needString(rawCookbook.title, `${id}.cookbooks[${cookbookIndex}].title`);
          const cookbookSummary = needString(rawCookbook.summary, `${id}.cookbooks[${cookbookIndex}].summary`);
          const verified = readInputFile(rawCookbook, `cookbook:${cookbookIndex}`, `${id}.cookbooks[${cookbookIndex}]`, [
            "title",
            "summary",
          ]);
          if (publicSafe) assertPublicSafe(verified.text, `${id}.cookbooks[${cookbookIndex}]`);
          const staged = stageName(id, "cookbooks", `/${cookbookIndex}.md`);
          addStaged(files, staged, verified.bytes, `${id}.cookbooks[${cookbookIndex}]`);
          stagedSources.push(updateSource(verified.source, staged));
          cookbooks.push({ title, summary: cookbookSummary, file: staged });
        }
        product.cookbooks = cookbooks;
      }
      attachSharedInputs(product);
      products.push(product);
    } else {
      need(rawInput.specs === undefined, `${id}: plugin inputs do not declare HTTP surfaces`);
      const packageRef = rawInput.packageManifest;
      const conformanceRef = rawInput.conformance;
      need(isRecord(packageRef), `${id}: missing plugin package manifest`);
      need(isRecord(conformanceRef), `${id}: missing plugin conformance input`);
      const packageVerified = readInputFile(packageRef, "packageManifest", `${id}.packageManifest`);
      const packageFile = packageRef.file as string;
      const pkg = parseJsonStrict(packageVerified.text, packageFile);
      need(isRecord(pkg), `${id}: plugin package manifest must be an object`);
      if (publicSafe) assertNoPrivateMarkers(pkg, `${id}.packageManifest`, { packageActionSchemas: true });
      const packageName = needString(pkg.name, `${id}.packageManifest.name`);
      const packageVersion = needString(pkg.version, `${id}.packageManifest.version`);
      need(
        packageVersion === release.version,
        `${id}: package manifest version ${packageVersion} does not match release version ${release.version}`,
      );
      const capabilityEntries = derivePluginCapabilities(pkg, name, summary, `${id}.packageManifest`);
      need(packageName !== "", `${id}: plugin package name is empty`);
      const capabilitiesValue = {
        schema: "rebel.capabilities/v1",
        capabilities: capabilityEntries.map((entry) => ({
          id: entry.id,
          label: entry.label,
          ...(entry.summary ? { summary: entry.summary } : {}),
          status: entry.status,
        })),
      };
      if (publicSafe) assertPublicSafe(capabilitiesValue, `${id}.capabilities`);
      const stagedPackage = stageName(id, "package.json");
      addStaged(files, stagedPackage, packageVerified.bytes, `${id}.packageManifest`);
      stagedSources.push(updateSource(packageVerified.source, stagedPackage));
      const stagedCapabilities = stageName(id, "capabilities.json");
      addStaged(files, stagedCapabilities, `${JSON.stringify(capabilitiesValue, null, 2)}\n`, `${id}.capabilities`);

      const conformanceProjection = parseConformanceReference(conformanceRef, `${id}.conformance`);
      const conformanceVerified = readInputFile(conformanceRef, "conformance", `${id}.conformance`, ["projection"]);
      const conformanceRaw = parseJsonStrict(conformanceVerified.text, conformanceRef.file as string);
      if (publicSafe) assertNoPrivateMarkers(conformanceRaw, `${id}.conformance`);
      const normalizedConformance = normalizeConformance(conformanceRaw, `${id}.conformance`, conformanceProjection);
      if (publicSafe) assertPublicSafe(normalizedConformance, `${id}.conformance`);
      const stagedConformance = stageName(id, "conformance.json");
      addStaged(files, stagedConformance, `${JSON.stringify(normalizedConformance, null, 2)}\n`, `${id}.conformance`);
      stagedSources.push(updateSource(conformanceVerified.source, stagedConformance));

      const pluginProduct: Record<string, unknown> = {
        id,
        name,
        kind: "plugin" as ProductKind,
        tag,
        visibility,
        summary,
        specs: [],
        ...(rawInput.listenerPolicy !== undefined ? { listenerPolicy: rawInput.listenerPolicy } : {}),
        capabilities: { file: stagedCapabilities },
        conformance: { file: stagedConformance },
      };
      attachSharedInputs(pluginProduct);
      products.push(pluginProduct);
    }
  }

  if (audience === "public-builder") {
    if (visibilityValues.has("private") && visibilityValues.has("public")) {
      throw new Error("Refusing to mix public and private release inputs in one public-builder profile");
    }
    need(
      !visibilityValues.has("private") && visibilityValues.has("public"),
      "public-builder profiles require public release inputs only",
    );
  }

  const rawProfile = {
    schema: "rebel.docs-profile/v1",
    audience,
    brand: brandInput,
    products,
  };
  const profile = validateProfile(rawProfile);
  if (audience === "public-builder") {
    assertPublicSafe(profile, "profile");
  } else {
    for (const product of profile.products) {
      if (product.visibility === "public") {
        assertPublicSafe(product, `profile product ${product.id}`);
      }
    }
  }
  return { manifest, profile, files, sources: stagedSources };
}

/** Read, approve, verify and prepare local release inputs without writing to disk. */
export function loadReleaseInputs(manifestPath: string): PreparedReleaseInputs {
  const resolved = path.resolve(manifestPath);
  need(existsSync(resolved), `Missing release inputs manifest: ${manifestPath}`);
  const stat = lstatSync(resolved);
  need(!stat.isSymbolicLink(), "Release inputs manifest must not be a symbolic link");
  need(stat.isFile(), `Release inputs manifest must be a regular file: ${manifestPath}`);
  const rootDir = path.dirname(resolved);
  const raw = parseJsonStrict(readFileSync(resolved, "utf8"), manifestPath);
  const manifest = parseManifest(raw, manifestPath);
  return prepareReleaseInputs(rootDir, manifest);
}

/** Verify all inputs and write a fresh profile input directory accepted by the existing generator. */
export function materializeReleaseInputs(
  manifestPath: string,
  outDir: string,
  trustInput?: unknown,
): MaterializedReleaseInputs {
  const prepared = loadReleaseInputs(manifestPath);
  const destination = path.resolve(outDir);
  if (existsSync(destination)) {
    need(statSync(destination).isDirectory(), "Output destination must be a directory");
    need(readdirSync(destination).length === 0, "Use a fresh destination for each release input materialisation");
  }
  const parent = path.dirname(destination);
  mkdirSync(parent, { recursive: true });
  const temp = mkdtempSync(path.join(parent, ".release-inputs-"));
  try {
    const profileJson = `${JSON.stringify(prepared.profile, null, 2)}\n`;
    const allFiles = new Map<string, Buffer>();
    for (const [name, bytes] of prepared.files) allFiles.set(name, bytes);
    allFiles.set("profile.json", Buffer.from(profileJson, "utf8"));
    for (const name of [...allFiles.keys()].sort()) {
      const full = path.join(temp, name);
      mkdirSync(path.dirname(full), { recursive: true });
      writeFileSync(full, allFiles.get(name)!);
    }
    // Validate with the existing loader before exposing the staged directory.
    loadSite(prepared.profile, temp, trustInput);
    if (existsSync(destination)) rmSync(destination, { recursive: true, force: true });
    renameSync(temp, destination);
    return {
      inputDir: destination,
      profilePath: path.join(destination, "profile.json"),
      profile: prepared.profile,
      files: [...allFiles.keys()].sort(),
      sources: prepared.sources,
    };
  } catch (error) {
    rmSync(temp, { recursive: true, force: true });
    throw error;
  }
}

/** Materialise release inputs and render the result through the existing docs hub generator. */
export function buildReleaseDocsHub(
  manifestPath: string,
  stageDir: string,
  siteDir: string,
  trustInput?: unknown,
): MaterializedReleaseInputs & { readonly site: DocsHubBuildResult } {
  const materialized = materializeReleaseInputs(manifestPath, stageDir, trustInput);
  const site = buildDocsHub(materialized.profile, materialized.inputDir, siteDir, trustInput);
  return { ...materialized, site };
}

if (import.meta.main) {
  const [manifestPath, stageDir, siteDir, trustPath] = Bun.argv.slice(2);
  if (!manifestPath || !stageDir) {
    console.error("Expected manifest.json, fresh stage directory, optional fresh site directory and optional operator trust file");
    process.exit(1);
  }
  if (trustPath !== undefined && siteDir === undefined) {
    console.error("An operator trust file requires a fresh site directory");
    process.exit(1);
  }
  try {
    if (siteDir) {
      const result = buildReleaseDocsHub(manifestPath, stageDir, siteDir, trustPath);
      console.log(`built verified release docs hub into ${result.site.outDir} (${result.site.files.length} files)`);
    } else {
      const result = materializeReleaseInputs(manifestPath, stageDir);
      console.log(`materialised verified release inputs into ${result.inputDir} (${result.files.length} files)`);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
