/** Four-axis status, proof boundaries and capability probe logic for the docs hub. */

import { escapeHtml } from "./html.ts";
import {
  matchBloodproofTrust,
  validateBloodproofSummary,
  type EvidenceTrust,
} from "./evidence-trust.ts";

export const CODE_LIFECYCLES = ["Active", "Skeleton", "Experimental", "Deprecated", "Removed"] as const;
export type CodeLifecycle = (typeof CODE_LIFECYCLES)[number];

export const RELEASE_AVAILABILITIES = ["Released", "Limited", "Conditional"] as const;
export type DeclaredReleaseAvailability = (typeof RELEASE_AVAILABILITIES)[number];
export type ReleaseAvailability = DeclaredReleaseAvailability | "Unknown";

const LIFECYCLE_ALIASES = new Map<string, CodeLifecycle>(
  CODE_LIFECYCLES.map((value) => [value.toLowerCase(), value]),
);
const RELEASE_ALIASES = new Map<string, DeclaredReleaseAvailability>(
  RELEASE_AVAILABILITIES.map((value) => [value.toLowerCase(), value]),
);

const UNPROVEN_STATUS =
  /^(?:unproven|unverified|unchecked|not[ _-]?run|skipped|pending|unknown|conditional|partial|not[ _-]?proven)$/iu;
const FAILED_STATUS = /^(?:fail|failed|error|errored|blocked)$/iu;
const RESOLVED_STATUS =
  /^(?:pass|passed|performed|ok|success|successful|succeeded|complete|completed|done|valid|verified|accepted)$/iu;

function isUnresolvedStatus(status: string): boolean {
  return UNPROVEN_STATUS.test(status) || (!FAILED_STATUS.test(status) && !RESOLVED_STATUS.test(status));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function need(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function optionalString(value: unknown, field: string): string | undefined {
  if (value === undefined) return undefined;
  need(typeof value === "string" && value.trim() !== "", `Invalid ${field}`);
  return value.trim();
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/gu, "-").replace(/^-+|-+$/gu, "") || "item";
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function normalizeLifecycle(value: unknown, context: string): CodeLifecycle {
  need(typeof value === "string" && value.trim() !== "", `Missing ${context}.lifecycle`);
  const raw = value.trim();
  const canonical = LIFECYCLE_ALIASES.get(raw.toLowerCase());
  need(
    canonical !== undefined,
    `${context}: invalid code lifecycle ${raw} (expected ${CODE_LIFECYCLES.join(", ")})`,
  );
  return canonical;
}

export function parseReleaseAvailabilityValue(value: unknown, context: string): ReleaseAvailability {
  need(typeof value === "string" && value.trim() !== "", `Missing ${context}.releaseAvailability`);
  const raw = value.trim();
  if (raw.toLowerCase() === "unknown") return "Unknown";
  const canonical = RELEASE_ALIASES.get(raw.toLowerCase());
  need(
    canonical !== undefined,
    `${context}: invalid release availability ${raw} (expected ${RELEASE_AVAILABILITIES.join(", ")})`,
  );
  return canonical;
}

export interface ProductRelease {
  readonly availability?: ReleaseAvailability;
  readonly tag?: string;
  readonly version?: string;
}

export function parseProductRelease(value: unknown, productId: string): ProductRelease | undefined {
  if (value === undefined) return undefined;
  const record: Record<string, unknown> = typeof value === "string" ? { availability: value } : (() => {
    need(isRecord(value), `Invalid release metadata for ${productId}`);
    return value;
  })();
  const availabilityRaw =
    record.availability ?? record.releaseAvailability ?? record.release_availability ?? record.status;
  const availability =
    availabilityRaw === undefined
      ? undefined
      : parseReleaseAvailabilityValue(availabilityRaw, `${productId}.release`);
  const tag = optionalString(record.tag, `${productId}.release.tag`);
  const version = optionalString(record.version, `${productId}.release.version`);
  return {
    ...(availability ? { availability } : {}),
    ...(tag ? { tag } : {}),
    ...(version ? { version } : {}),
  };
}

export type ProofRecordStatus = "verified" | "unverified" | "rejected" | "not-proof";

export interface ProofRecordView {
  readonly source: string;
  readonly status: ProofRecordStatus;
  readonly detail: string;
}

export interface ProofView {
  readonly verified: boolean;
  readonly state: "verified" | "rejected" | "unverified" | "none";
  readonly label: string;
  readonly records: readonly ProofRecordView[];
}

export type RuntimeState = "available" | "unavailable" | "degraded" | "disabled" | "unknown";

export interface RuntimeEndpoint {
  readonly method: string;
  readonly path: string;
  readonly auth: string;
}

export interface RuntimeProbe {
  readonly grounded: boolean;
  readonly reason?: string;
  readonly service?: string;
  readonly endpoint?: RuntimeEndpoint;
  readonly observedAt?: string;
  readonly source?: string;
  readonly capabilities: ReadonlyMap<string, RuntimeState>;
}

export interface RuntimeCapabilityView {
  readonly state: RuntimeState;
  readonly label: string;
  readonly grounded: boolean;
  readonly reason?: string;
  readonly probe?: RuntimeEndpoint & { readonly observedAt: string; readonly source?: string };
}

export interface EvidenceRecordView {
  readonly featureIds: readonly string[];
  readonly appliesToAll: boolean;
  readonly view: ProofRecordView;
}

export interface EvidenceReport {
  readonly schema?: string;
  readonly records: readonly EvidenceRecordView[];
}

export interface FeatureAxisFields {
  readonly lifecycle: CodeLifecycle;
  readonly releaseAvailability: ReleaseAvailability;
  readonly releaseTag?: string;
  readonly releaseVersion?: string;
  readonly capabilityIds: readonly string[];
  readonly proof: ProofView;
  readonly runtime: RuntimeCapabilityView;
}

const RUNTIME_STATE_ALIASES: ReadonlyMap<string, RuntimeState> = new Map([
  ["available", "available"],
  ["present", "available"],
  ["bound", "available"],
  ["ready", "available"],
  ["enabled", "available"],
  ["supported", "available"],
  ["unavailable", "unavailable"],
  ["absent", "unavailable"],
  ["unbound", "unavailable"],
  ["disabled", "disabled"],
  ["degraded", "degraded"],
  ["partial", "degraded"],
  ["unknown", "unknown"],
  ["unspecified", "unknown"],
]);

const RUNTIME_STATE_LABELS: Readonly<Record<RuntimeState, string>> = {
  available: "Available",
  unavailable: "Unavailable",
  degraded: "Degraded",
  disabled: "Disabled",
  unknown: "Unknown",
};

function normalizeRuntimeState(value: unknown): RuntimeState {
  if (typeof value !== "string") return "unknown";
  return RUNTIME_STATE_ALIASES.get(value.trim().toLowerCase()) ?? "unknown";
}

function unsignedMarker(record: Record<string, unknown>): string | undefined {
  if (record.signed === false || record.unsigned === true) return "unsigned";
  if (record.self_attested === true || record.selfAttested === true) return "self-attested";
  const provenance = record.provenance_mode ?? record.provenanceMode ?? record.provenance;
  if (typeof provenance === "string" && /^(?:unsigned|unverified_external|self[ -_]?attested|none)$/iu.test(provenance.trim())) {
    return provenance.trim();
  }
  if (Object.prototype.hasOwnProperty.call(record, "signature")) {
    const signature = record.signature;
    if (
      signature === false ||
      signature === null ||
      (typeof signature === "string" && /^(?:|none|unsigned|self[ -_]?attested)$/iu.test(signature.trim()))
    ) {
      return "unsigned";
    }
  }
  if (record.independently_verified === false || record.independentlyVerified === false) return "unverified";
  return undefined;
}

function proofText(record: Record<string, unknown>, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") return value.trim();
  }
  return undefined;
}

function looksLikeConformance(raw: Record<string, unknown>): boolean {
  const schema = proofText(raw, ["schema", "record_schema"]) ?? "";
  const kind = proofText(raw, ["kind", "type", "proof_type", "record_kind", "source"]) ?? "";
  const identity = `${schema} ${kind}`.toLowerCase();
  return (
    /conformance/iu.test(identity) ||
    Array.isArray(raw.checks) ||
    Array.isArray(raw.findings) ||
    Array.isArray(raw.cases) ||
    Array.isArray(raw.results)
  );
}

function looksLikeEvals(raw: Record<string, unknown>): boolean {
  const schema = proofText(raw, ["schema", "record_schema"]) ?? "";
  const kind = proofText(raw, ["kind", "type", "proof_type", "record_kind", "source"]) ?? "";
  return /evals?/iu.test(`${schema} ${kind}`) || /scorecard/iu.test(`${schema} ${kind}`);
}

function looksLikeBloodproof(raw: Record<string, unknown>): boolean {
  const schema = proofText(raw, ["schema", "record_schema"]) ?? "";
  const kind = proofText(raw, ["kind", "type", "proof_type", "record_kind", "source"]) ?? "";
  const identity = `${schema} ${kind}`.toLowerCase();
  if (/bloodproof/iu.test(identity)) return true;
  if (isRecord(raw.summary)) {
    const summarySchema = typeof raw.summary.schema === "string" ? raw.summary.schema : "";
    return summarySchema === "bloodproof.evidence-summary/v1";
  }
  return false;
}

/** Classify one untrusted producer proof record. It can never mark anything Verified. */
export function classifyProofRecord(raw: unknown, context: string): ProofRecordView {
  if (!isRecord(raw)) {
    return {
      source: "Unrecognised record",
      status: "unverified",
      detail: `${context}: proof record must be an object.`,
    };
  }
  if (looksLikeConformance(raw)) {
    return {
      source: "Conformance report",
      status: "not-proof",
      detail: "A conformance report is not independent proof.",
    };
  }
  if (looksLikeBloodproof(raw)) {
    const summaryRaw = isRecord(raw.summary) ? raw.summary : raw;
    const validation = validateBloodproofSummary(summaryRaw, context);
    if (!validation.ok) {
      return {
        source: "Bloodproof record",
        status: "unverified",
        detail: `The bloodproof summary is not trusted: ${validation.reason}`,
      };
    }
    if (validation.summary.acceptance_verdict === "rejected") {
      return {
        source: "Bloodproof record",
        status: "rejected",
        detail: "The bloodproof summary reports a rejected verdict.",
      };
    }
    if (validation.summary.acceptance_verdict === "unverified") {
      return {
        source: "Bloodproof record",
        status: "unverified",
        detail: "The bloodproof summary reports an unverified verdict.",
      };
    }
    return {
      source: "Bloodproof record",
      status: "unverified",
      detail: "Accepted bloodproof evidence requires an explicit operator trust attestation.",
    };
  }
  if (looksLikeEvals(raw)) {
    return {
      source: "Evals scorecard",
      status: "unverified",
      detail: "Evals scorecards are held unverified; no trusted evals attestation schema is defined.",
    };
  }
  const looksGate =
    "gate" in raw ||
    "witness" in raw ||
    "witnesses" in raw ||
    "verification" in raw ||
    "commands" in raw;
  if (looksGate) {
    return {
      source: "Implementation evidence",
      status: "not-proof",
      detail: "A gate, witness or run command is self-attested and is not independent proof.",
    };
  }
  return {
    source: "Unrecognised record",
    status: "unverified",
    detail: "The record is not a trusted bloodproof evidence summary.",
  };
}

export function proofViewFromRecords(records: readonly ProofRecordView[]): ProofView {
  if (records.length === 0) {
    return { verified: false, state: "none", label: "Not verified", records };
  }
  if (records.some((record) => record.status === "rejected")) {
    return { verified: false, state: "rejected", label: "Rejected", records };
  }
  if (records.some((record) => record.status === "verified")) {
    return { verified: true, state: "verified", label: "Verified", records };
  }
  return { verified: false, state: "unverified", label: "Not verified", records };
}

function proofRecordsFromFeature(entry: Record<string, unknown>): unknown[] {
  const records: unknown[] = [];
  for (const key of ["proof", "proofs", "attestation", "attestations", "verified_proof", "verifiedProof", "evidence"]) {
    const value = entry[key];
    if (value === undefined) continue;
    if (Array.isArray(value)) records.push(...value);
    else records.push(value);
  }
  return records;
}

function releaseFieldsFromFeature(
  entry: Record<string, unknown>,
  context: string,
): { availability: ReleaseAvailability; tag?: string; version?: string } {
  let availability: ReleaseAvailability = "Unknown";
  let tag = optionalString(entry.releaseTag ?? entry.release_tag, `${context}.releaseTag`);
  let version = optionalString(entry.releaseVersion ?? entry.release_version, `${context}.releaseVersion`);
  const raw = entry.releaseAvailability ?? entry.release_availability ?? entry.release;
  if (raw !== undefined) {
    if (typeof raw === "string") {
      availability = parseReleaseAvailabilityValue(raw, context);
    } else if (isRecord(raw)) {
      const availabilityRaw =
        raw.availability ?? raw.releaseAvailability ?? raw.release_availability ?? raw.status;
      if (availabilityRaw !== undefined) {
        availability = parseReleaseAvailabilityValue(availabilityRaw, `${context}.release`);
      }
      tag = tag ?? optionalString(raw.tag, `${context}.release.tag`);
      version = version ?? optionalString(raw.version, `${context}.release.version`);
    } else {
      throw new Error(`${context}: invalid release availability`);
    }
  }
  return {
    availability,
    ...(tag ? { tag } : {}),
    ...(version ? { version } : {}),
  };
}

function capabilityIdsFromFeature(entry: Record<string, unknown>, context: string): string[] {
  const raw =
    entry.capability ??
    entry.capabilities ??
    entry.capability_ids ??
    entry.capabilityIds ??
    entry.capability_id ??
    entry.capabilityId;
  if (raw === undefined) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const ids: string[] = [];
  for (const item of list) {
    need(typeof item === "string" && item.trim() !== "", `${context}: invalid capability id`);
    const id = item.trim();
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

function endpointFromValue(record: Record<string, unknown>): RuntimeEndpoint | undefined {
  const endpointRaw = record.endpoint;
  const source = isRecord(endpointRaw) ? endpointRaw : record;
  const method = optionalString(source.method, "probe endpoint method");
  const probePath = optionalString(source.path, "probe endpoint path");
  const auth = optionalString(source.auth, "probe endpoint authentication");
  if (!method || !probePath || !auth) return undefined;
  if (!/^[A-Za-z]+$/u.test(method)) return undefined;
  if (!probePath.startsWith("/") || /[\x00-\x1f\x7f\s]/u.test(probePath)) return undefined;
  return { method: method.toUpperCase(), path: probePath, auth };
}

function observedAtFromValue(record: Record<string, unknown>): string | undefined {
  const raw = optionalString(record.observed_at ?? record.observedAt, "probe observed_at");
  if (!raw) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(raw)) return undefined;
  if (!Number.isFinite(Date.parse(raw))) return undefined;
  return raw;
}

function parseCapabilities(raw: unknown): Map<string, RuntimeState> | undefined {
  if (raw === undefined) return new Map();
  let entries: unknown[];
  if (Array.isArray(raw)) entries = raw;
  else if (isRecord(raw)) entries = Object.entries(raw).map(([id, value]) => (isRecord(value) ? { id, ...value } : { id, state: value }));
  else return undefined;
  const capabilities = new Map<string, RuntimeState>();
  for (const entry of entries) {
    if (typeof entry === "string" && entry.trim() !== "") {
      capabilities.set(entry.trim(), "available");
      continue;
    }
    if (!isRecord(entry)) return undefined;
    const id = optionalString(entry.id ?? entry.name ?? entry.key, "probe capability id");
    if (!id) return undefined;
    const stateRaw = entry.state ?? entry.status ?? entry.result ?? "unknown";
    capabilities.set(id, normalizeRuntimeState(stateRaw));
  }
  return capabilities;
}

export interface RuntimeProbeVerification {
  readonly trusted: boolean;
  readonly reason?: string;
}

/** Validate a recorded capability probe; producer JSON alone never grounds observed availability. */
export function parseRuntimeProbe(
  value: unknown,
  productId: string,
  context = "runtimeProbe",
  verification: RuntimeProbeVerification = {
    trusted: false,
    reason: "No operator trust attestation accompanies the runtime probe.",
  },
): RuntimeProbe {
  if (!isRecord(value)) {
    return { grounded: false, reason: `${context}: probe record must be an object.`, capabilities: new Map() };
  }
  const schema = optionalString(value.schema, `${context}.schema`);
  if (
    schema !== undefined &&
    schema !== "rebel.runtime-probe/v1" &&
    schema !== "rebel.runtime-capability/v1"
  ) {
    return { grounded: false, reason: `${context}: unsupported probe schema.`, capabilities: new Map() };
  }
  const unsigned = unsignedMarker(value);
  if (unsigned) {
    return {
      grounded: false,
      reason: `${context}: probe record is ${unsigned}.`,
      capabilities: new Map(),
    };
  }
  const service = optionalString(value.service, `${context}.service`);
  if (service !== undefined && service !== productId) {
    return {
      grounded: false,
      reason: `${context}: probe service does not match product ${productId}.`,
      capabilities: new Map(),
    };
  }
  const endpoint = endpointFromValue(value);
  if (!endpoint) {
    return {
      grounded: false,
      reason: `${context}: probe needs a method, a path and an authentication statement.`,
      capabilities: new Map(),
    };
  }
  const observedAt = observedAtFromValue(value);
  if (!observedAt) {
    return {
      grounded: false,
      reason: `${context}: probe needs an ISO observable timestamp in observed_at.`,
      capabilities: new Map(),
    };
  }
  const capabilities = parseCapabilities(value.capabilities);
  if (!capabilities) {
    return {
      grounded: false,
      reason: `${context}: probe capabilities must be a list of identifiers or state records.`,
      capabilities: new Map(),
    };
  }
  const record = value as Record<string, unknown>;
  const optionalLimitations = Array.isArray(record.optional_limitations)
    ? record.optional_limitations
    : Array.isArray(record.optionalLimitations)
      ? record.optionalLimitations
      : [];
  for (const limitation of optionalLimitations) {
    if (typeof limitation === "string" && limitation.trim() !== "") {
      const id = limitation.trim();
      if (!capabilities.has(id)) capabilities.set(id, "degraded");
    }
  }
  const source = optionalString(record.source ?? record.probe ?? record.evidence, `${context}.source`);
  const parsed: RuntimeProbe = {
    grounded: true,
    service: productId,
    endpoint,
    observedAt,
    ...(source ? { source } : {}),
    capabilities,
  };
  if (!verification.trusted) {
    return {
      ...parsed,
      grounded: false,
      reason: verification.reason ?? "No operator trust attestation accompanies the runtime probe.",
    };
  }
  return parsed;
}

function runtimeViewFromProbe(
  state: RuntimeState,
  endpoint: RuntimeEndpoint,
  observedAt: string,
  source?: string,
): RuntimeCapabilityView {
  const grounded = state !== "unknown";
  return {
    state,
    label: RUNTIME_STATE_LABELS[state],
    grounded,
    ...(state === "unknown" ? { reason: "The capability probe reports an unknown state." } : {}),
    probe: { ...endpoint, observedAt, ...(source ? { source } : {}) },
  };
}

function unknownRuntime(reason: string): RuntimeCapabilityView {
  return { state: "unknown", label: "Unknown", grounded: false, reason };
}

function runtimeFromFeatureField(value: unknown): RuntimeCapabilityView {
  if (value === undefined) return unknownRuntime("No grounded capability probe for this feature.");
  return unknownRuntime(
    "Observed runtime availability is not inferred from producer feature fields; use an operator-trusted runtime probe.",
  );
}

export interface FeatureAxisOptions {
  readonly audience?: "customer" | "public-builder" | "private-engineering";
}

/** Parse per-feature fields without applying product-level defaults. */
export function deriveFeatureAxisFields(
  entry: Record<string, unknown>,
  context: string,
  options: FeatureAxisOptions = {},
): FeatureAxisFields {
  const publicView = options.audience === "public-builder" || options.audience === "customer";
  const lifecycleRaw = entry.lifecycle ?? entry.code_lifecycle ?? entry.codeLifecycle ?? entry.status ?? entry.state;
  const lifecycle = normalizeLifecycle(lifecycleRaw, context);
  const release = releaseFieldsFromFeature(entry, context);
  const capabilityIds = capabilityIdsFromFeature(entry, context);
  const proofRecords = publicView
    ? []
    : proofRecordsFromFeature(entry).map((record, index) =>
        classifyProofRecord(record, `${context}.proof[${index}]`),
      );
  const runtime = publicView
    ? unknownRuntime("Observed runtime availability is not published in this build.")
    : runtimeFromFeatureField(entry.runtime ?? entry.runtimeCapability ?? entry.runtime_capability);
  return {
    lifecycle,
    releaseAvailability: release.availability,
    ...(release.tag ? { releaseTag: release.tag } : {}),
    ...(release.version ? { releaseVersion: release.version } : {}),
    capabilityIds,
    proof: proofViewFromRecords(proofRecords),
    runtime,
  };
}

function featureIdsFromEvidenceRecord(raw: Record<string, unknown>, context: string): string[] {
  const rawIds = raw.features ?? raw.featureIds ?? raw.feature_ids ?? raw.feature ?? raw.featureId ?? raw.feature_id;
  if (rawIds === undefined) return [];
  const list = Array.isArray(rawIds) ? rawIds : [rawIds];
  return list.map((item) => {
    need(typeof item === "string" && item.trim() !== "", `${context}: invalid feature reference`);
    return item.trim();
  });
}

export interface EvidenceReportOptions {
  readonly audience: "customer" | "public-builder" | "private-engineering";
  readonly productId: string;
  readonly edition: string;
  readonly evidenceFile: string;
  readonly evidenceSha256: string;
  readonly trust?: EvidenceTrust;
}

const EVIDENCE_WRAPPER_KEYS = new Set([
  "feature",
  "features",
  "feature_id",
  "featureId",
  "feature_ids",
  "featureIds",
  "scope",
  "appliesTo",
  "summary",
]);

interface VerifiedBloodproofEntry {
  readonly view: ProofRecordView;
  readonly featureIds: readonly string[];
}

function unverifiedBloodproof(detail: string, featureIds: readonly string[]): VerifiedBloodproofEntry {
  return {
    view: { source: "Bloodproof record", status: "unverified", detail },
    featureIds,
  };
}

/**
 * Verify one evidence record against an operator trust input.
 *
 * The genuine exporter summary has no feature IDs. A bare direct summary is
 * therefore unverified even with matching file/subject/edition trust unless
 * the operator trust attestation explicitly binds a feature to this exact
 * summary. A wrapper may name features, but still requires those exact trust
 * bindings (file hash, subject, edition, commit, tree, sequence and tier).
 */
function verifyBloodproofEntry(
  entry: Record<string, unknown>,
  context: string,
  wrapperFeatureIds: readonly string[],
  options: EvidenceReportOptions,
): VerifiedBloodproofEntry {
  const hasSummary = Object.prototype.hasOwnProperty.call(entry, "summary");
  if (hasSummary) {
    for (const key of Object.keys(entry)) {
      if (!EVIDENCE_WRAPPER_KEYS.has(key)) {
        return unverifiedBloodproof(`Unsupported evidence record field ${key}.`, wrapperFeatureIds);
      }
    }
  } else if (
    ["feature", "features", "feature_id", "featureId", "feature_ids", "featureIds", "scope", "appliesTo"].some(
      (key) => Object.prototype.hasOwnProperty.call(entry, key),
    )
  ) {
    return unverifiedBloodproof(
      "Evidence records with a feature target must wrap the exporter summary in summary.",
      wrapperFeatureIds,
    );
  }
  const summaryRaw = hasSummary ? entry.summary : entry;
  const validation = validateBloodproofSummary(summaryRaw, context);
  if (!validation.ok) {
    return unverifiedBloodproof(`The bloodproof summary is not trusted: ${validation.reason}`, wrapperFeatureIds);
  }
  const summary = validation.summary;
  const bindingContext = {
    productId: options.productId,
    edition: options.edition,
    evidenceFile: options.evidenceFile,
    evidenceSha256: options.evidenceSha256,
    ...(wrapperFeatureIds.length > 0 ? { featureIds: wrapperFeatureIds } : {}),
    trust: options.trust,
  };
  if (summary.acceptance_verdict === "rejected") {
    const rejectedMatch = matchBloodproofTrust(summary, bindingContext);
    const rejectedFeatureIds = rejectedMatch.ok
      ? rejectedMatch.featureIds ?? wrapperFeatureIds
      : wrapperFeatureIds;
    return {
      view: {
        source: "Bloodproof record",
        status: "rejected",
        detail: "The bloodproof summary reports a rejected verdict.",
      },
      featureIds: rejectedFeatureIds,
    };
  }
  if (summary.acceptance_verdict !== "accepted") {
    const unverifiedMatch = matchBloodproofTrust(summary, bindingContext);
    const unverifiedFeatureIds = unverifiedMatch.ok
      ? unverifiedMatch.featureIds ?? wrapperFeatureIds
      : wrapperFeatureIds;
    return unverifiedBloodproof("The bloodproof summary reports an unverified verdict.", unverifiedFeatureIds);
  }
  const match = matchBloodproofTrust(summary, bindingContext);
  if (!match.ok) {
    return unverifiedBloodproof(
      match.reason ?? "The bloodproof evidence is not bound by the operator trust input.",
      wrapperFeatureIds,
    );
  }
  const boundFeatureIds = match.featureIds ?? wrapperFeatureIds;
  return {
    view: {
      source: "Bloodproof acceptance record",
      status: "verified",
      detail: `Trusted acceptance record (subject ${summary.subject}, edition ${options.edition}, features ${boundFeatureIds.join(", ")}, commit ${summary.commit_sha}, tree ${summary.tree_oid}, sequence ${summary.as_of_seq}, tier ${summary.tier}).`,
    },
    featureIds: boundFeatureIds,
  };
}

/** Parse a product-level evidence file; only private-engineering with an operator trust input can verify it. */
export function parseEvidenceReport(
  value: unknown,
  file: string,
  options?: EvidenceReportOptions,
): EvidenceReport {
  let schema: string | undefined;
  let entries: unknown[];
  if (Array.isArray(value)) entries = value;
  else if (isRecord(value)) {
    schema = typeof value.schema === "string" ? value.schema : undefined;
    if (Array.isArray(value.records)) entries = value.records;
    else if (Array.isArray(value.proofs)) entries = value.proofs;
    else if (Array.isArray(value.evidence)) entries = value.evidence;
    else if (schema && /^(?:rebel\.(?:evidence|proof)s?\/v\d+|bloodproof\.evidence-summary\/v1)$/iu.test(schema)) {
      entries = /^rebel\.(?:evidence|proof)s?\/v\d+$/iu.test(schema) ? [] : [value];
    } else entries = [value];
  } else {
    entries = [];
  }
  const effectiveOptions: EvidenceReportOptions = options ?? {
    audience: "public-builder",
    productId: "",
    edition: "",
    evidenceFile: file,
    evidenceSha256: "",
  };
  const privateEngineering = effectiveOptions.audience === "private-engineering";
  const records: EvidenceRecordView[] = entries.map((entry, index) => {
    const context = `${file}.records[${index}]`;
    need(isRecord(entry), `${context}: evidence record must be an object`);
    const featureIds = featureIdsFromEvidenceRecord(entry, context).filter(
      (id) => id !== "*" && id !== "all",
    );
    const appliesToAll =
      entry.scope === "all" ||
      entry.appliesTo === "all" ||
      featureIdsFromEvidenceRecord(entry, context).some((id) => id === "*" || id === "all");
    if (!privateEngineering) {
      return {
        featureIds,
        appliesToAll,
        view: {
          source: "Proof evidence",
          status: "unverified",
          detail: "Proof details are not published in this build.",
        },
      };
    }
    if (looksLikeBloodproof(entry)) {
      const verified = verifyBloodproofEntry(entry, context, featureIds, effectiveOptions);
      const positive = verified.view.status === "verified";
      // Rejected and unverified records keep producer scope coverage so a
      // rejection can veto an attested acceptance. Verified records never
      // gain unbound scope: only explicit trust feature bindings apply.
      return {
        featureIds: verified.featureIds,
        appliesToAll: positive ? false : appliesToAll,
        view: verified.view,
      };
    }
    return { featureIds, appliesToAll, view: classifyProofRecord(entry, context) };
  });
  return { ...(schema ? { schema } : {}), records };
}

export interface FeatureAxisExtras {
  readonly productId: string;
  readonly release?: ProductRelease;
  readonly runtimeProbe?: RuntimeProbe;
  readonly evidence?: EvidenceReport;
}

/** Apply product-level release, runtime probe and evidence defaults to one feature row. */
export function enrichFeatureAxes<T extends {
  readonly id: string;
  readonly lifecycle: string;
  readonly status: string;
  readonly releaseAvailability: ReleaseAvailability;
  readonly releaseTag?: string;
  readonly releaseVersion?: string;
  readonly capabilityIds: readonly string[];
  readonly proof: ProofView;
  readonly runtime: RuntimeCapabilityView;
}>(feature: T, extras: FeatureAxisExtras): T {
  let releaseAvailability = feature.releaseAvailability;
  let releaseTag = feature.releaseTag;
  let releaseVersion = feature.releaseVersion;
  if (releaseAvailability === "Unknown" && extras.release?.availability) {
    releaseAvailability = extras.release.availability;
  }
  if (!releaseTag && extras.release?.tag) releaseTag = extras.release.tag;
  if (!releaseVersion && extras.release?.version) releaseVersion = extras.release.version;

  let runtime = feature.runtime;
  if (!runtime.grounded && feature.capabilityIds.length > 0) {
    const probe = extras.runtimeProbe;
    if (!probe) {
      runtime = unknownRuntime("No grounded capability probe is included in this profile.");
    } else if (!probe.grounded) {
      runtime = unknownRuntime(probe.reason ?? "The capability probe is not grounded.");
    } else {
      const states = feature.capabilityIds
        .map((id) => probe.capabilities.get(id))
        .filter((state): state is RuntimeState => state !== undefined);
      if (states.length === 0) {
        runtime = unknownRuntime("The grounded capability probe does not report this feature's capability.");
      } else {
        const distinct = [...new Set(states)];
        const state =
          distinct.includes("unavailable")
            ? "unavailable"
            : distinct.includes("disabled")
              ? "disabled"
              : distinct.includes("degraded")
                ? "degraded"
                : distinct.includes("available")
                  ? "available"
                  : "unknown";
        runtime = runtimeViewFromProbe(
          state,
          probe.endpoint!,
          probe.observedAt!,
          probe.source,
        );
      }
    }
  }

  const productRecords = (extras.evidence?.records ?? [])
    .filter((record) => record.appliesToAll || record.featureIds.includes(feature.id))
    .map((record) => record.view);
  const proof = proofViewFromRecords([...feature.proof.records, ...productRecords]);

  return {
    ...feature,
    releaseAvailability,
    ...(releaseTag ? { releaseTag } : {}),
    ...(releaseVersion ? { releaseVersion } : {}),
    proof,
    runtime,
  };
}

export interface ConformanceCheckView {
  readonly name: string;
  readonly status: string;
  readonly note: string;
}

export interface ConformanceReport {
  readonly checks: readonly ConformanceCheckView[];
  readonly reportOk?: boolean;
  readonly declaredUnproven: number;
  readonly unprovenCount: number;
  readonly hasFailure: boolean;
  readonly independentProof: false;
}

/**
 * Parse a conformance report, keeping unproven and failed checks visible.
 *
 * Direct raw plugin report shapes are accepted here, including a non-negative
 * `unproven` count or an `unproven` array whose entries carry a reason or
 * message. Array entries are never silently dropped: each becomes a visible
 * unproven check, matching the normalised conformance route used by the
 * offline release-inputs adapter.
 */
export function parseConformanceReport(value: unknown, file: string): ConformanceReport {
  const checks: ConformanceCheckView[] = [];
  let reportOk: boolean | undefined;
  let declaredUnproven = 0;
  let hasFailure = false;

  const addCheck = (name: string, status: string, note: string) => {
    checks.push({ name, status, note });
    if (FAILED_STATUS.test(status)) hasFailure = true;
  };

  if (Array.isArray(value)) {
    for (const [index, entry] of value.entries()) {
      const context = `${file}[${index}]`;
      if (typeof entry === "string") {
        addCheck(entry.trim() || `Check ${index + 1}`, "performed", "Reported as executed in the attached conformance report.");
        continue;
      }
      need(isRecord(entry), `${context}: conformance check must be an object or string`);
      const name = optionalString(entry.name ?? entry.title ?? entry.id, `${context}.name`);
      if (!name) continue;
      const status = optionalString(entry.status ?? entry.result, `${context}.status`) ?? "unproven";
      const note = optionalString(entry.note ?? entry.description, `${context}.note`) ?? "";
      addCheck(name, status, note);
    }
  } else if (isRecord(value)) {
    if (value.ok !== undefined) {
      need(typeof value.ok === "boolean", `${file}: ok must be a boolean`);
      reportOk = value.ok;
      if (value.ok === false) hasFailure = true;
    }
    interface MirrorEntry {
      readonly name: string;
      readonly note: string;
      readonly explicitId?: string;
      readonly fix?: string;
      readonly path?: string;
      readonly message: string;
    }
    const mirrorKey = (entry: MirrorEntry): string =>
      JSON.stringify([entry.explicitId ?? null, entry.path ?? "", entry.message, entry.explicitId ? null : entry.fix ?? ""]);
    let unprovenEntries: MirrorEntry[] = [];
    if (value.unproven !== undefined) {
      if (typeof value.unproven === "number") {
        need(
          Number.isInteger(value.unproven) && value.unproven >= 0,
          `${file}: unproven must be a non-negative integer or an array`,
        );
        declaredUnproven = value.unproven;
      } else if (Array.isArray(value.unproven)) {
        declaredUnproven = value.unproven.length;
        unprovenEntries = value.unproven.map((entry, index) => {
          const context = `${file}.unproven[${index}]`;
          need(isRecord(entry), `${context}: unproven entry must be an object`);
          const message = optionalString(entry.reason ?? entry.message, `${context}.reason`);
          need(message !== undefined, `${context}: unproven entry needs a reason or message`);
          const explicitId = optionalString(entry.id, `${context}.id`);
          const name = explicitId ?? "Unproven check";
          const entryPath = optionalString(entry.path, `${context}.path`);
          const fix = optionalString(entry.fix, `${context}.fix`);
          const note = [entryPath ? `${entryPath}: ${message}` : message, fix ? `Fix: ${fix}` : ""]
            .filter(Boolean)
            .join(" ");
          return {
            name,
            note,
            message,
            ...(explicitId ? { explicitId } : {}),
            ...(fix ? { fix } : {}),
            ...(entryPath ? { path: entryPath } : {}),
          };
        });
      } else {
        throw new Error(`${file}: unproven must be a non-negative integer or an array`);
      }
    }
    const warningItems: MirrorEntry[] = [];
    if (value.findings !== undefined) {
      need(Array.isArray(value.findings), `${file}: findings must be an array`);
      for (const [index, finding] of value.findings.entries()) {
        const context = `${file}.findings[${index}]`;
        need(isRecord(finding), `${context}: finding must be an object`);
        const message = optionalString(finding.message, `${context}.message`) ?? "Conformance finding";
        const level = optionalString(finding.level, `${context}.level`)?.toLowerCase() ?? "";
        need(level === "warning" || level === "error", `${context}: level must be warning or error`);
        const explicitId = optionalString(finding.id, `${context}.id`);
        const id = explicitId ?? "Conformance warning";
        const findingPath = optionalString(finding.path, `${context}.path`);
        const fix = optionalString(finding.fix, `${context}.fix`);
        const note = [findingPath ? `${findingPath}: ${message}` : message, fix ? `Fix: ${fix}` : ""]
          .filter(Boolean)
          .join(" ");
        if (level === "error") {
          addCheck(id, "failed", note);
        } else {
          warningItems.push({
            name: id,
            note,
            message,
            ...(explicitId ? { explicitId } : {}),
            ...(fix ? { fix } : {}),
            ...(findingPath ? { path: findingPath } : {}),
          });
        }
      }
    }
    const matchedWarnings = new Set<number>();
    const usedEntries = new Set<number>();
    for (const [warningIndex, warning] of warningItems.entries()) {
      const key = mirrorKey(warning);
      const matchIndex = unprovenEntries.findIndex(
        (entry, entryIndex) => !usedEntries.has(entryIndex) && mirrorKey(entry) === key,
      );
      if (matchIndex >= 0) {
        usedEntries.add(matchIndex);
        matchedWarnings.add(warningIndex);
      }
    }
    for (const [warningIndex, warning] of warningItems.entries()) {
      if (!matchedWarnings.has(warningIndex)) addCheck(warning.name, "unproven", warning.note);
    }
    let entries: unknown[] | undefined;
    for (const key of ["checks", "cases", "results", "conformance"]) {
      if (Array.isArray(value[key])) {
        entries = value[key] as unknown[];
        break;
      }
    }
    if (entries) {
      for (const [index, entry] of entries.entries()) {
        const context = `${file}.checks[${index}]`;
        if (typeof entry === "string") {
          addCheck(entry.trim() || `Check ${index + 1}`, "performed", "Reported as executed in the attached conformance report.");
          continue;
        }
        need(isRecord(entry), `${context}: conformance check must be an object or string`);
        const name = optionalString(entry.name ?? entry.title ?? entry.id, `${context}.name`);
        if (!name) continue;
        const status = optionalString(entry.status ?? entry.result, `${context}.status`) ?? "unproven";
        const note = optionalString(entry.note ?? entry.description, `${context}.note`) ?? "";
        addCheck(name, status, note);
      }
    }
    for (const entry of unprovenEntries) {
      addCheck(entry.name, "unproven", entry.note);
    }
    if (declaredUnproven > 0 && !checks.some((check) => /^(?:release )?verification summary$/iu.test(check.name))) {
      const visibleUnproven = checks.filter((check) => isUnresolvedStatus(check.status)).length;
      const summaryCount = Math.max(declaredUnproven, visibleUnproven);
      addCheck(
        "Release verification summary",
        "unproven",
        `${summaryCount} item${summaryCount === 1 ? "" : "s"} remain unproven; the attached report does not establish independent proof.`,
      );
    }
    if (reportOk === false && checks.length === 0) {
      addCheck("Release verification summary", "failed", "The attached report is marked not ok.");
    }
  } else {
    throw new Error(`${file}: conformance report must be an object or array`);
  }

  const summaryChecks = checks.filter((check) => /^(?:release )?verification summary$/iu.test(check.name));
  const reportedItems = summaryChecks
    .filter((check) => isUnresolvedStatus(check.status))
    .map((check) => /(\d+) item/iu.exec(check.note)?.[1])
    .filter((value): value is string => value !== undefined)
    .map((value) => Number.parseInt(value, 10));
  const nonSummaryUnproven = checks.filter(
    (check) => isUnresolvedStatus(check.status) && !/^(?:release )?verification summary$/iu.test(check.name),
  ).length;
  const unprovenCount = Math.max(declaredUnproven, nonSummaryUnproven, ...reportedItems);
  return {
    checks,
    ...(reportOk !== undefined ? { reportOk } : {}),
    declaredUnproven,
    unprovenCount,
    hasFailure,
    independentProof: false,
  };
}

function renderBadge(label: string, className: string): string {
  return `<span class="badge ${escapeHtml(className)}">${escapeHtml(label)}</span>`;
}

function renderProofRecords(records: readonly ProofRecordView[], overallState?: ProofView["state"]): string {
  if (records.length === 0) return "";
  const items = records
    .map((record) => {
      const vetoed = overallState === "rejected" && record.status === "verified";
      const status = vetoed
        ? "not-verified"
        : record.status === "verified"
          ? "verified"
          : record.status === "rejected"
            ? "rejected"
            : "not-verified";
      const label = vetoed
        ? "Not verified"
        : record.status === "verified"
          ? "Verified"
          : record.status === "rejected"
            ? "Rejected"
            : "Not verified";
      return `<li><strong>${escapeHtml(record.source)}</strong> ${renderBadge(label, `proof-${status}`)} ${escapeHtml(record.detail)}</li>`;
    })
    .join("");
  return `<details class="proof-records"><summary>${plural(records.length, "proof record")}</summary><ul>${items}</ul></details>`;
}

function renderImplementationEvidence(feature: {
  readonly gate?: string;
  readonly witnesses: readonly unknown[];
}, showGate: boolean): string {
  const parts: string[] = [];
  if (showGate && feature.gate) parts.push(`<code class="gate">${escapeHtml(feature.gate)}</code>`);
  if (feature.witnesses.length > 0) {
    const items = feature.witnesses
      .map((witness) => {
        if (typeof witness === "string") return `<li><code>${escapeHtml(witness)}</code></li>`;
        if (isRecord(witness)) {
          const path = typeof witness.path === "string" ? witness.path : "";
          const literal =
            typeof witness.literal === "string"
              ? witness.literal
              : typeof witness.symbol === "string"
                ? witness.symbol
                : "";
          const detail = [path, literal].filter(Boolean).map((item) => escapeHtml(item)).join(": ");
          return `<li>${detail || escapeHtml(JSON.stringify(witness))}</li>`;
        }
        return `<li><code>${escapeHtml(String(witness))}</code></li>`;
      })
      .join("");
    parts.push(
      `<details class="witnesses"><summary>${plural(feature.witnesses.length, "witness", "witnesses")}</summary><ul>${items}</ul></details>`,
    );
  }
  if (parts.length === 0) return "";
  return `<div class="implementation-evidence"><div class="axis-detail muted">Implementation evidence (not independent proof)</div>${parts.join(" ")}</div>`;
}

export interface FeatureAxisRow {
  readonly id: string;
  readonly lifecycle: string;
  readonly status?: string;
  readonly releaseAvailability: string;
  readonly releaseTag?: string;
  readonly releaseVersion?: string;
  readonly proof: ProofView;
  readonly runtime: RuntimeCapabilityView;
  readonly gate?: string;
  readonly witnesses: readonly unknown[];
}

export function renderAxisLegendHtml(): string {
  return `<ul class="axis-legend">
    <li data-axis="lifecycle"><strong>Code lifecycle</strong>: Active, Skeleton, Experimental, Deprecated or Removed.</li>
    <li data-axis="release"><strong>Release availability</strong>: Released, Limited or Conditional; Unknown when no release availability is declared.</li>
    <li data-axis="proof"><strong>Independently verified proof</strong>: an operator-trusted proof record validated against the strict provenance schema. Self-attested gates, witnesses, unsigned runs, conformance reports and unverified scorecards are not proof.</li>
    <li data-axis="runtime"><strong>Live runtime capability</strong>: Unknown unless grounded by a recorded capability probe such as GET /v1/features, which may use a service-specific path and authentication.</li>
  </ul>`;
}

export function renderAxisHeaderHtml(): string {
  return `<th>Code lifecycle</th><th>Release availability</th><th>Independently verified proof</th><th>Live runtime capability</th>`;
}

export function renderFeatureAxisCells(feature: FeatureAxisRow, showGate: boolean): string {
  const lifecycle = feature.lifecycle || feature.status || "Unknown";
  const availability = feature.releaseAvailability || "Unknown";
  const releaseDetails = [
    feature.releaseTag ? `tag ${feature.releaseTag}` : "",
    feature.releaseVersion ? `version ${feature.releaseVersion}` : "",
  ].filter(Boolean);
  const releaseHtml = `${renderBadge(availability, `release-${slug(availability)}`)}${
    releaseDetails.length > 0
      ? `<div class="axis-detail">${escapeHtml(releaseDetails.join(", "))}</div>`
      : ""
  }`;

  const proof = feature.proof ?? proofViewFromRecords([]);
  const proofHtml = `${renderBadge(proof.label, proof.verified ? "proof-verified" : `proof-${proof.state}`)}${renderProofRecords(proof.records, proof.state)}${renderImplementationEvidence(feature, showGate)}`;

  const runtime = feature.runtime ?? unknownRuntime("No grounded capability probe for this feature.");
  const runtimeDetail = runtime.probe
    ? `${runtime.probe.method} ${runtime.probe.path} (auth: ${runtime.probe.auth}); observed ${runtime.probe.observedAt}`
    : runtime.reason ?? "";
  const runtimeHtml = `${renderBadge(runtime.label, `runtime-${runtime.state}`)}${
    runtimeDetail ? `<div class="axis-detail${runtime.grounded ? "" : " muted"}">${escapeHtml(runtimeDetail)}</div>` : ""
  }`;

  return `<td data-axis="lifecycle">${renderBadge(lifecycle, `status-${slug(lifecycle)}`)}</td>
  <td data-axis="release">${releaseHtml}</td>
  <td data-axis="proof">${proofHtml}</td>
  <td data-axis="runtime">${runtimeHtml}</td>`;
}

export function renderRuntimeProbePanel(probe: RuntimeProbe | undefined, productId: string): string {
  const head = `<section class="section" id="runtime">
  <div class="section-head"><h2>Live runtime capability</h2><p>Live capability is Unknown unless a recorded service capability probe grounds it for ${escapeHtml(productId)}.</p></div>`;
  if (!probe || !probe.grounded) {
    const reason = probe?.reason ?? "No grounded capability probe is included in this profile.";
    return `${head}
  <p class="notice notice-warn">Live runtime capability: <strong>Unknown</strong>. ${escapeHtml(reason)}</p>
</section>`;
  }
  const endpoint = probe.endpoint!;
  const rows = [...probe.capabilities.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(
      ([id, state]) =>
        `<tr><td><code>${escapeHtml(id)}</code></td><td>${renderBadge(RUNTIME_STATE_LABELS[state], `runtime-${state}`)}</td></tr>`,
    )
    .join("\n");
  const table = probe.capabilities.size
    ? `<div class="table-wrap"><table class="data-table runtime-table"><thead><tr><th>Capability</th><th>Probe state</th></tr></thead><tbody>${rows}</tbody></table></div>`
    : '<p class="notice">The recorded probe reports no capabilities.</p>';
  return `${head}
  <p class="notice">Capability probe <code>${escapeHtml(`${endpoint.method} ${endpoint.path}`)}</code> (auth: <code>${escapeHtml(endpoint.auth)}</code>) observed <time datetime="${escapeHtml(probe.observedAt!)}">${escapeHtml(probe.observedAt!)}</time>${probe.source ? ` from ${escapeHtml(probe.source)}` : ""}.</p>
  ${table}
</section>`;
}

export function renderProofEvidenceSection(evidence: EvidenceReport | undefined): string {
  if (!evidence || evidence.records.length === 0) return "";
  const rows = evidence.records
    .map((record) => {
      const scope = record.appliesToAll
        ? "All features"
        : record.featureIds.length > 0
          ? record.featureIds.join(", ")
          : "Product-level record";
      const statusLabel =
        record.view.status === "verified" ? "Verified" : record.view.status === "rejected" ? "Rejected" : "Not verified";
      return `<tr><td>${escapeHtml(scope)}</td><td>${escapeHtml(record.view.source)}</td><td>${renderBadge(
        statusLabel,
        `proof-${record.view.status === "not-proof" ? "unverified" : record.view.status}`,
      )}</td><td>${escapeHtml(record.view.detail)}</td></tr>`;
    })
    .join("\n");
  return `<section class="section" id="proof-records">
  <div class="section-head"><h2>Independently verified proof records</h2><p>Only an operator-trusted proof record validated against the strict provenance schema can establish independent proof. Other records remain Not verified.</p></div>
  <div class="table-wrap"><table class="data-table proof-table"><thead><tr><th>Scope</th><th>Record</th><th>Proof status</th><th>Detail</th></tr></thead><tbody>
    ${rows}
  </tbody></table></div>
</section>`;
}

export function renderConformanceSection(report: ConformanceReport | undefined): string {
  if (!report || (report.checks.length === 0 && report.reportOk === undefined && report.declaredUnproven === 0)) {
    return "";
  }
  const notices: string[] = [];
  if (report.reportOk === false) {
    notices.push("The conformance report is marked not ok.");
  }
  if (report.hasFailure) {
    notices.push("The conformance report contains failed checks.");
  }
  if (report.unprovenCount > 0) {
    notices.push(
      `${plural(report.unprovenCount, "item")} remain${report.unprovenCount === 1 ? "s" : ""} unproven; the attached report does not establish independent proof.`,
    );
  }
  const rows = report.checks
    .map(
      (check) =>
        `<tr><td>${escapeHtml(check.name)}</td><td>${renderBadge(check.status, `status-${slug(check.status)}`)}</td><td>${escapeHtml(check.note)}</td></tr>`,
    )
    .join("\n");
  return `<section class="section" id="conformance">
  <div class="section-head"><h2>Conformance report</h2></div>
  <p class="notice">A conformance report is not independent proof. Independent proof requires an operator-trusted proof record.</p>
  ${notices.length > 0 ? `<p class="notice notice-warn">${escapeHtml(notices.join(" "))}</p>` : ""}
  <div class="table-wrap"><table class="data-table"><thead><tr><th>Check</th><th>Report status</th><th>Note</th></tr></thead><tbody>
    ${rows}
  </tbody></table></div>
</section>`;
}
