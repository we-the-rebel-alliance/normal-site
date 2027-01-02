/** Strict operator trust bindings for bloodproof evidence and runtime probes. */

import { createHash } from "node:crypto";

export interface BloodproofFeaturesSummary {
  readonly total: number;
  readonly active: number;
  readonly skeleton: number;
  readonly experimental: number;
  readonly deprecated: number;
  readonly removed: number;
}

export interface BloodproofEvidenceSummary {
  readonly schema: "bloodproof.evidence-summary/v1";
  readonly subject: string;
  readonly as_of_seq: number;
  readonly tip_hash: string;
  readonly commit_sha: string;
  readonly tree_oid: string;
  readonly catalog_sha256: string;
  readonly lock1_status: string;
  readonly acceptance_verdict: "accepted" | "rejected" | "unverified";
  readonly tier: number | null;
  readonly anchors_passed: number;
  readonly anchors_applicable: number;
  readonly features_summary?: BloodproofFeaturesSummary;
}

export interface EvidenceTrustFeatureBinding {
  readonly feature: string;
  readonly commitSha: string;
  readonly treeOid: string;
  readonly asOfSeq: number;
  readonly tier: number;
}

export interface EvidenceTrustAttestation {
  readonly product: string;
  readonly file: string;
  readonly sha256: string;
  readonly subject: string;
  readonly edition: string;
  readonly features: readonly EvidenceTrustFeatureBinding[];
}

export interface RuntimeProbeTrustAttestation {
  readonly product: string;
  readonly file: string;
  readonly sha256: string;
  readonly edition: string;
  readonly service: string;
}

export interface EvidenceTrust {
  readonly schema: "rebel.evidence-trust/v1";
  readonly attestations: readonly EvidenceTrustAttestation[];
  readonly runtimeProbes: readonly RuntimeProbeTrustAttestation[];
}

export interface BloodproofValidation {
  readonly ok: boolean;
  readonly summary?: BloodproofEvidenceSummary;
  readonly reason?: string;
}

export interface TrustMatch {
  readonly ok: boolean;
  readonly reason?: string;
  readonly attestation?: EvidenceTrustAttestation;
  readonly featureBinding?: EvidenceTrustFeatureBinding;
  readonly featureIds?: readonly string[];
}

const SUMMARY_REQUIRED = [
  "schema",
  "subject",
  "as_of_seq",
  "tip_hash",
  "commit_sha",
  "tree_oid",
  "catalog_sha256",
  "lock1_status",
  "acceptance_verdict",
  "tier",
  "anchors_passed",
  "anchors_applicable",
] as const;
const SUMMARY_ALLOWED = new Set<string>([...SUMMARY_REQUIRED, "features_summary"]);
const FEATURE_SUMMARY_KEYS = ["total", "active", "skeleton", "experimental", "deprecated", "removed"] as const;
const TRUST_KEYS = new Set(["schema", "attestations", "runtimeProbes"]);
const ATTESTATION_KEYS = new Set(["product", "file", "sha256", "subject", "edition", "features"]);
const FEATURE_BINDING_KEYS = new Set(["feature", "commit_sha", "tree_oid", "as_of_seq", "tier"]);
const RUNTIME_ATTESTATION_KEYS = new Set(["product", "file", "sha256", "edition", "service"]);
const ZERO_64 = "0".repeat(64);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isScalarString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "" && !/[\x00-\x1f\x7f]/u.test(value);
}

function isHex64(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/u.test(value);
}

function isNonZeroHex64(value: unknown): value is string {
  return isHex64(value) && value !== ZERO_64;
}

function isOidOrEmpty(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (value === "" ||
      (/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(value) && !/^0+$/u.test(value)))
  );
}

function isNonZeroOid(value: unknown): value is string {
  return typeof value === "string" && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(value) && !/^0+$/u.test(value);
}

export function sha256Hex(value: string | Uint8Array): string {
  return createHash("sha256").update(value).digest("hex");
}

export function normalizeRelativeFile(value: string): string {
  const posix = value.replaceAll("\\", "/");
  const normalized = posix.replace(/^\.\//u, "");
  return normalized;
}

function checkExactKeys(record: Record<string, unknown>, allowed: ReadonlySet<string>, required: readonly string[], label: string): string | undefined {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) return `${label}: unknown field ${key}`;
  }
  for (const key of required) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) return `${label}: missing field ${key}`;
  }
  return undefined;
}

/** Validate the exact exporter schema emitted by host/evidence_summary.py. */
export function validateBloodproofSummary(raw: unknown, label: string): BloodproofValidation {
  if (!isRecord(raw)) return { ok: false, reason: `${label}: evidence summary must be an object` };
  const keyError = checkExactKeys(raw, SUMMARY_ALLOWED, SUMMARY_REQUIRED, label);
  if (keyError) return { ok: false, reason: keyError };
  if (raw.schema !== "bloodproof.evidence-summary/v1") {
    return { ok: false, reason: `${label}: unsupported evidence schema` };
  }
  if (!isScalarString(raw.subject)) return { ok: false, reason: `${label}: invalid subject` };
  if (!isNonNegativeInteger(raw.as_of_seq)) return { ok: false, reason: `${label}: invalid as_of_seq` };
  if (!isHex64(raw.tip_hash)) return { ok: false, reason: `${label}: invalid tip_hash` };
  if (!isOidOrEmpty(raw.commit_sha)) return { ok: false, reason: `${label}: invalid commit_sha` };
  if (!isOidOrEmpty(raw.tree_oid)) return { ok: false, reason: `${label}: invalid tree_oid` };
  if (!(isHex64(raw.catalog_sha256) || raw.catalog_sha256 === "")) {
    return { ok: false, reason: `${label}: invalid catalog_sha256` };
  }
  if (!isScalarString(raw.lock1_status)) return { ok: false, reason: `${label}: invalid lock1_status` };
  if (
    raw.acceptance_verdict !== "accepted" &&
    raw.acceptance_verdict !== "rejected" &&
    raw.acceptance_verdict !== "unverified"
  ) {
    return { ok: false, reason: `${label}: invalid acceptance_verdict` };
  }
  if (raw.tier !== null && !(typeof raw.tier === "number" && Number.isInteger(raw.tier) && raw.tier >= 1 && raw.tier <= 3)) {
    return { ok: false, reason: `${label}: invalid tier` };
  }
  if (!isNonNegativeInteger(raw.anchors_passed) || !isNonNegativeInteger(raw.anchors_applicable)) {
    return { ok: false, reason: `${label}: invalid anchor counts` };
  }
  if (raw.anchors_passed > raw.anchors_applicable) {
    return { ok: false, reason: `${label}: anchors_passed exceeds anchors_applicable` };
  }
  let featuresSummary: BloodproofFeaturesSummary | undefined;
  if (raw.features_summary !== undefined) {
    if (!isRecord(raw.features_summary)) return { ok: false, reason: `${label}: invalid features_summary` };
    const summaryError = checkExactKeys(
      raw.features_summary,
      new Set(FEATURE_SUMMARY_KEYS),
      FEATURE_SUMMARY_KEYS,
      `${label}.features_summary`,
    );
    if (summaryError) return { ok: false, reason: summaryError };
    for (const key of FEATURE_SUMMARY_KEYS) {
      if (!isNonNegativeInteger(raw.features_summary[key])) {
        return { ok: false, reason: `${label}: invalid features_summary.${key}` };
      }
    }
    const fs = raw.features_summary;
    featuresSummary = {
      total: fs.total,
      active: fs.active,
      skeleton: fs.skeleton,
      experimental: fs.experimental,
      deprecated: fs.deprecated,
      removed: fs.removed,
    };
  }
  if (raw.acceptance_verdict === "accepted") {
    if (raw.as_of_seq <= 0) return { ok: false, reason: `${label}: accepted summary has no selected run` };
    if (raw.tip_hash === ZERO_64) return { ok: false, reason: `${label}: accepted summary has a genesis tip` };
    if (!isNonZeroOid(raw.commit_sha)) return { ok: false, reason: `${label}: accepted summary has no valid commit` };
    if (!isNonZeroOid(raw.tree_oid)) return { ok: false, reason: `${label}: accepted summary has no valid tree` };
    if (!isNonZeroHex64(raw.catalog_sha256)) return { ok: false, reason: `${label}: accepted summary has no valid catalogue hash` };
    if (raw.lock1_status !== "unknown" && raw.lock1_status !== "ready") {
      return { ok: false, reason: `${label}: accepted summary has an invalid lock1_status` };
    }
    if (raw.tier === null) return { ok: false, reason: `${label}: accepted summary has no tier` };
  }
  return {
    ok: true,
    summary: {
      schema: "bloodproof.evidence-summary/v1",
      subject: raw.subject,
      as_of_seq: raw.as_of_seq,
      tip_hash: raw.tip_hash,
      commit_sha: raw.commit_sha,
      tree_oid: raw.tree_oid,
      catalog_sha256: raw.catalog_sha256,
      lock1_status: raw.lock1_status,
      acceptance_verdict: raw.acceptance_verdict,
      tier: raw.tier as number | null,
      anchors_passed: raw.anchors_passed,
      anchors_applicable: raw.anchors_applicable,
      ...(featuresSummary ? { features_summary: featuresSummary } : {}),
    },
  };
}

function validateRelativeFile(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim() === "") throw new Error(`${label}: missing file`);
  if (/[\x00-\x1f\x7f]/u.test(value)) throw new Error(`${label}: invalid file`);
  if (value.startsWith("/") || /^[A-Za-z]:/u.test(value) || value.startsWith("\\\\") || value.startsWith("//")) {
    throw new Error(`${label}: file must be relative`);
  }
  const normalized = normalizeRelativeFile(value);
  if (normalized === "" || normalized === "." || normalized.startsWith("../") || normalized.includes("/../")) {
    throw new Error(`${label}: file escapes the input directory`);
  }
  return normalized;
}

function validateFeatureBinding(raw: unknown, label: string): EvidenceTrustFeatureBinding {
  if (!isRecord(raw)) throw new Error(`${label}: feature binding must be an object`);
  for (const key of Object.keys(raw)) {
    if (!FEATURE_BINDING_KEYS.has(key)) throw new Error(`${label}: unknown field ${key}`);
  }
  if (!isScalarString(raw.feature)) throw new Error(`${label}: missing feature`);
  if (!isNonZeroOid(raw.commit_sha)) throw new Error(`${label}: invalid commit_sha`);
  if (!isNonZeroOid(raw.tree_oid)) throw new Error(`${label}: invalid tree_oid`);
  if (!Object.prototype.hasOwnProperty.call(raw, "as_of_seq") || !isNonNegativeInteger(raw.as_of_seq)) {
    throw new Error(`${label}: invalid as_of_seq`);
  }
  if (
    !Object.prototype.hasOwnProperty.call(raw, "tier") ||
    !(typeof raw.tier === "number" && Number.isInteger(raw.tier) && raw.tier >= 1 && raw.tier <= 3)
  ) {
    throw new Error(`${label}: invalid tier`);
  }
  return {
    feature: raw.feature,
    commitSha: raw.commit_sha,
    treeOid: raw.tree_oid,
    asOfSeq: raw.as_of_seq,
    tier: raw.tier,
  };
}

/** Validate an explicit operator trust file. Unknown fields and duplicate files fail closed. */
export function validateEvidenceTrust(raw: unknown, label = "evidence trust"): EvidenceTrust {
  if (!isRecord(raw)) throw new Error(`${label}: trust input must be an object`);
  for (const key of Object.keys(raw)) {
    if (!TRUST_KEYS.has(key)) throw new Error(`${label}: unknown field ${key}`);
  }
  if (raw.schema !== "rebel.evidence-trust/v1") {
    throw new Error(`${label}: schema must be rebel.evidence-trust/v1`);
  }
  if (!Array.isArray(raw.attestations)) throw new Error(`${label}: attestations must be an array`);
  if (raw.runtimeProbes !== undefined && !Array.isArray(raw.runtimeProbes)) {
    throw new Error(`${label}: runtimeProbes must be an array`);
  }
  const seenFiles = new Set<string>();
  const attestations = raw.attestations.map((entry, index): EvidenceTrustAttestation => {
    const context = `${label}.attestations[${index}]`;
    if (!isRecord(entry)) throw new Error(`${context}: attestation must be an object`);
    for (const key of Object.keys(entry)) {
      if (!ATTESTATION_KEYS.has(key)) throw new Error(`${context}: unknown field ${key}`);
    }
    if (!isScalarString(entry.product)) throw new Error(`${context}: missing product`);
    const file = validateRelativeFile(entry.file, context);
    if (!isNonZeroHex64(entry.sha256)) throw new Error(`${context}: sha256 must be a 64-character hex digest`);
    if (!isScalarString(entry.subject)) throw new Error(`${context}: missing subject`);
    if (!isScalarString(entry.edition)) throw new Error(`${context}: missing edition`);
    if (!Array.isArray(entry.features) || entry.features.length === 0) {
      throw new Error(`${context}: features must be a non-empty array`);
    }
    const seenFeatures = new Set<string>();
    const features = entry.features.map((featureRaw, featureIndex) => {
      const binding = validateFeatureBinding(featureRaw, `${context}.features[${featureIndex}]`);
      if (seenFeatures.has(binding.feature)) {
        throw new Error(`${context}: duplicate feature binding ${binding.feature}`);
      }
      seenFeatures.add(binding.feature);
      return binding;
    });
    const key = `${entry.product}\u0000${file}`;
    if (seenFiles.has(key)) throw new Error(`${context}: duplicate attestation for ${entry.product} ${file}`);
    seenFiles.add(key);
    return {
      product: entry.product,
      file,
      sha256: entry.sha256,
      subject: entry.subject,
      edition: entry.edition,
      features,
    };
  });
  const seenRuntime = new Set<string>();
  const runtimeProbes = (raw.runtimeProbes ?? []).map((entry, index): RuntimeProbeTrustAttestation => {
    const context = `${label}.runtimeProbes[${index}]`;
    if (!isRecord(entry)) throw new Error(`${context}: runtime attestation must be an object`);
    for (const key of Object.keys(entry)) {
      if (!RUNTIME_ATTESTATION_KEYS.has(key)) throw new Error(`${context}: unknown field ${key}`);
    }
    if (!isScalarString(entry.product)) throw new Error(`${context}: missing product`);
    const file = validateRelativeFile(entry.file, context);
    if (!isNonZeroHex64(entry.sha256)) throw new Error(`${context}: sha256 must be a 64-character hex digest`);
    if (!isScalarString(entry.edition)) throw new Error(`${context}: missing edition`);
    if (!isScalarString(entry.service)) throw new Error(`${context}: missing service`);
    const key = `${entry.product}\u0000${file}`;
    if (seenRuntime.has(key)) throw new Error(`${context}: duplicate runtime attestation for ${entry.product} ${file}`);
    seenRuntime.add(key);
    return {
      product: entry.product,
      file,
      sha256: entry.sha256,
      edition: entry.edition,
      service: entry.service,
    };
  });
  return { schema: "rebel.evidence-trust/v1", attestations, runtimeProbes };
}

export interface BloodproofBindingContext {
  readonly productId: string;
  readonly edition: string;
  readonly evidenceFile: string;
  readonly evidenceSha256: string;
  /** Wrapper feature IDs when present. A standalone exporter summary has none. */
  readonly featureIds?: readonly string[];
  readonly trust?: EvidenceTrust;
}

/**
 * Bind an accepted exporter summary to the exact operator trust input, file,
 * subject, edition, feature, commit, tree, sequence and tier.
 *
 * The standalone exporter schema has no feature IDs. Direct input is therefore
 * verified only when the operator trust attestation explicitly binds each
 * feature to this exact summary; producer JSON alone never verifies anything.
 */
export function matchBloodproofTrust(
  summary: BloodproofEvidenceSummary,
  context: BloodproofBindingContext,
): TrustMatch {
  if (!context.trust) {
    return { ok: false, reason: "Accepted bloodproof evidence requires an operator trust attestation." };
  }
  const file = normalizeRelativeFile(context.evidenceFile);
  const attestation = context.trust.attestations.find(
    (entry) => entry.product === context.productId && entry.file === file,
  );
  if (!attestation) return { ok: false, reason: `No operator trust attestation binds ${context.productId} ${file}.` };
  if (attestation.sha256 !== context.evidenceSha256) {
    return { ok: false, reason: "The evidence file hash does not match the operator trust attestation." };
  }
  if (attestation.subject !== summary.subject) {
    return { ok: false, reason: "The evidence subject does not match the operator trust attestation." };
  }
  if (attestation.edition !== context.edition) {
    return { ok: false, reason: "The selected product edition does not match the operator trust attestation." };
  }
  const exactBinding = (binding: EvidenceTrustFeatureBinding, featureId: string): string | undefined => {
    if (binding.commitSha !== summary.commit_sha) {
      return `The evidence commit does not match the operator trust binding for ${featureId}.`;
    }
    if (binding.treeOid !== summary.tree_oid) {
      return `The evidence tree does not match the operator trust binding for ${featureId}.`;
    }
    if (binding.asOfSeq !== summary.as_of_seq) {
      return `The evidence sequence does not match the operator trust binding for ${featureId}.`;
    }
    if (binding.tier !== summary.tier) {
      return `The evidence tier does not match the operator trust binding for ${featureId}.`;
    }
    return undefined;
  };
  const wrapperFeatureIds = context.featureIds ?? [];
  if (wrapperFeatureIds.length > 0) {
    let matchedBinding: EvidenceTrustFeatureBinding | undefined;
    for (const featureId of wrapperFeatureIds) {
      const binding = attestation.features.find((entry) => entry.feature === featureId);
      if (!binding) {
        return { ok: false, reason: `No operator trust feature binding exists for ${featureId}.` };
      }
      const mismatch = exactBinding(binding, featureId);
      if (mismatch) return { ok: false, reason: mismatch };
      matchedBinding = binding;
    }
    return {
      ok: true,
      attestation,
      ...(matchedBinding ? { featureBinding: matchedBinding } : {}),
      featureIds: wrapperFeatureIds,
    };
  }
  const matchedBindings = attestation.features.filter((binding) => exactBinding(binding, binding.feature) === undefined);
  if (matchedBindings.length === 0) {
    return {
      ok: false,
      reason: "No operator trust feature binding explicitly matches this standalone exporter summary.",
    };
  }
  return {
    ok: true,
    attestation,
    featureBinding: matchedBindings[0]!,
    featureIds: matchedBindings.map((binding) => binding.feature),
  };
}

/** Return whether an operator trust attestation pins the exact runtime probe file. */
export function matchRuntimeProbeTrust(context: {
  readonly productId: string;
  readonly edition: string;
  readonly runtimeFile: string;
  readonly runtimeSha256: string;
  readonly service: string;
  readonly trust?: EvidenceTrust;
}): TrustMatch {
  if (!context.trust) {
    return { ok: false, reason: "Runtime probe is not bound by an operator trust attestation." };
  }
  const file = normalizeRelativeFile(context.runtimeFile);
  const attestation = context.trust.runtimeProbes.find(
    (entry) => entry.product === context.productId && entry.file === file,
  );
  if (!attestation) {
    return { ok: false, reason: `No operator runtime attestation binds ${context.productId} ${file}.` };
  }
  if (attestation.sha256 !== context.runtimeSha256) {
    return { ok: false, reason: "The runtime probe file hash does not match the operator trust attestation." };
  }
  if (attestation.edition !== context.edition) {
    return { ok: false, reason: "The selected product edition does not match the runtime trust attestation." };
  }
  if (attestation.service !== context.service) {
    return { ok: false, reason: "The runtime service does not match the operator trust attestation." };
  }
  return { ok: true };
}
