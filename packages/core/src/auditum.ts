import type {
  Actor,
  Aperture,
  Claim,
  Context,
  ListeningPass,
  Mapping,
  MatterRecord,
  Measurement,
  Observation,
  OperationReceipt,
  Region,
  Relation,
  Representation,
} from "./generated/matter-record.js";
import { MASA_PROTOCOL_VERSION } from "./generated/version.js";
import { indexRecord } from "./index-record.js";
import type { JsonValue } from "./json.js";
import {
  isCredentialParameterKey,
  isNonPublicHostname,
  isSecretConfigurationKey,
  isUnsafeFilesystemLocator,
} from "./public-projection.js";
import { isJsonObject, readString } from "./traversal.js";

export const AUDITUM_LAYER_SCHEMA = "auditum.layer/1" as const;
export const AUDITUM_COLLECTION_SCHEMA = "auditum.collection/1" as const;
export const MASA_AUDITUM_PROFILE_ID = "org.sonicfieldlabs.masa/1" as const;

export type AuditumSha256Ref = `sha256:${string}`;
export type AuditumActorType = "human" | "model" | "sensor" | "ensemble";
export type AuditumTimeBasis = "media_offset_ms" | "utc_iso" | "unanchored";
export type AuditumValueStatus =
  | "known"
  | "unknown"
  | "withheld"
  | "unavailable"
  | "not_applicable";
export type AuditumClaimBasis =
  | "observed"
  | "measured"
  | "inferred"
  | "interpreted"
  | "speculative"
  | "uncertain"
  | "undetermined";
export type AuditumConfidenceKind =
  | "not_provided"
  | "uncalibrated_score"
  | "calibrated_probability";
export type AuditumAbsenceKind =
  | "refused"
  | "not_retained"
  | "unavailable"
  | "forgotten"
  | "non_audio";
export type AuditumReversibility =
  | "reversible"
  | "lossy"
  | "irreversible"
  | "unknown";
export type AuditumAnnotationType =
  | "curatorial"
  | "evaluation"
  | "relation"
  | "attestation"
  | "other";
export type AuditumCollectionKind =
  | "corpus"
  | "constellation"
  | "session_weave"
  | "listening_score";

export interface AuditumActor {
  type: AuditumActorType;
  id: string;
  label?: string;
}

export interface AuditumLegacyDigest {
  alg: string;
  digest: string;
  canonicalization: string;
}

export interface AuditumAbsenceRecord {
  absence_kind: AuditumAbsenceKind;
  subject?: string;
  attributed_to: string;
  note?: string;
}

export interface AuditumMediaBinding {
  media_id: string;
  sha256: string;
  byte_length: number;
  mime_type: string;
}

export interface AuditumClaimPermissions {
  heard_allowed?: boolean;
  measured_allowed?: boolean;
  inferred_allowed?: boolean;
  interpreted_allowed?: boolean;
  speculative_allowed?: boolean;
}

export interface AuditumPassTelemetry {
  status: "complete" | "abstained" | "failed" | "cancelled";
  latency_ms?: number;
  input_tokens?: number;
  output_tokens?: number;
  cost_usd?: number;
}

export interface AuditumTierEvent {
  label: string;
  start_ms?: number;
  end_ms?: number;
  start_utc?: string;
  end_utc?: string;
  value?: JsonValue;
  value_status?: AuditumValueStatus;
  unit?: string;
  absence_reason?: string;
  confidence?: number;
  confidence_kind?: AuditumConfidenceKind;
  uncertainty?: string;
  basis?: AuditumClaimBasis;
  notes?: string;
}

export interface AuditumTier {
  name: string;
  description?: string;
  events: AuditumTierEvent[];
}

export interface AuditumLayerBase {
  schema: typeof AUDITUM_LAYER_SCHEMA;
  parent_ids: AuditumSha256Ref[];
  created_at: string;
  disclosures?: AuditumSha256Ref[];
  legacy_digests?: AuditumLegacyDigest[];
  ext?: Record<string, Record<string, JsonValue>>;
}

export interface AuditumEncounterLayer extends AuditumLayerBase {
  kind: "encounter";
  parent_ids: [];
  subject: string;
  occurred_at?: string;
  time_zone?: string;
  media_refs?: string[];
  media_absence?: AuditumAbsenceRecord;
  capture_apparatus?: {
    device?: string;
    microphones?: string[];
    software?: string;
    sample_rate_hz?: number;
    channels?: number;
    notes?: string;
  };
  environment?: {
    coarse_region?: string;
    setting?: string;
    notes?: string;
  };
  media_bindings?: AuditumMediaBinding[];
}

export interface AuditumObservationLayer extends AuditumLayerBase {
  kind: "observation";
  listener: AuditumActor;
  time_basis: AuditumTimeBasis;
  media_ref?: string;
  apparatus?: {
    name?: string;
    version?: string;
    provider_id?: string;
    model_id?: string;
    requested_model_id?: string;
    deployment_id?: string;
    revision?: string;
    runtime_backend?: string;
    weights_sha256?: string;
    input_sha256?: string;
    prompt_sha256?: string;
    aperture_hz?: [number, number];
    notes?: string;
  };
  listening_mode?: string;
  target_kind?: "media" | "representation" | "layer";
  report_of_layer_ids?: AuditumSha256Ref[];
  context_policy?: "independent" | "informed";
  context_layer_ids?: AuditumSha256Ref[];
  claim_permissions?: AuditumClaimPermissions;
  telemetry?: AuditumPassTelemetry;
  tiers: AuditumTier[];
  summary?: string;
  limits?: string[];
}

export interface AuditumDerivationLayer extends AuditumLayerBase {
  kind: "derivation";
  operation: string;
  reversibility: AuditumReversibility;
  new_subject: boolean;
  actor?: AuditumActor;
  parameters?: Record<string, JsonValue>;
  input_media_refs?: string[];
  output_media_refs?: string[];
  source_genesis_ids?: AuditumSha256Ref[];
  conditioning_layer_ids?: AuditumSha256Ref[];
  prompt_sha256?: string;
  software?: {
    name: string;
    version?: string;
    digest?: AuditumSha256Ref;
  };
  note?: string;
}

export interface AuditumAnnotationRelation {
  relation_type: string;
  target_genesis_id?: AuditumSha256Ref;
  target_layer_id?: AuditumSha256Ref;
  target_logical_id?: string;
  source_time_range_ms?: [number, number];
  target_time_range_ms?: [number, number];
  note?: string;
}

export interface AuditumAnnotationEvaluation {
  metric: string;
  value: number | string | boolean;
  scale?: string;
  note?: string;
}

export interface AuditumAnnotationLayer extends AuditumLayerBase {
  kind: "annotation";
  target_layer_ids: AuditumSha256Ref[];
  annotation_type: AuditumAnnotationType;
  actor?: AuditumActor;
  title?: string;
  tags?: string[];
  relations?: AuditumAnnotationRelation[];
  evaluations?: AuditumAnnotationEvaluation[];
  note?: string;
}

export type AuditumLayer =
  | AuditumEncounterLayer
  | AuditumObservationLayer
  | AuditumDerivationLayer
  | AuditumAnnotationLayer;

export interface AuditumLayerEntry<T extends AuditumLayer = AuditumLayer> {
  readonly id: AuditumSha256Ref;
  readonly layer: T;
  readonly canonicalJson: string;
}

export interface AuditumCollectionMember {
  genesis_id: AuditumSha256Ref;
  status?: "present" | "forgotten" | "withheld" | "unavailable";
  absence_reason?: string;
  head_ids?: AuditumSha256Ref[];
  logical_ids?: string[];
  role?: string;
  offset_ms?: number;
  start_utc?: string;
  duration_ms?: number;
  resolver_uri?: string;
  relative_path?: string;
}

export interface AuditumCollectionTie {
  from_genesis_id: AuditumSha256Ref;
  to_genesis_id: AuditumSha256Ref;
  from_layer_id?: AuditumSha256Ref;
  to_layer_id?: AuditumSha256Ref;
  from_time_range_ms?: [number, number];
  to_time_range_ms?: [number, number];
  relation_type: string;
  note?: string;
}

export interface AuditumCollectionMove {
  move_id?: string;
  role: "listening" | "reasoning" | "sounding" | "decision" | "evaluation";
  timestamp: string;
  genesis_id?: AuditumSha256Ref;
  layer_id?: AuditumSha256Ref;
  decision_outcome?: string;
  summary?: string;
}

export interface AuditumCollection {
  schema: typeof AUDITUM_COLLECTION_SCHEMA;
  collection_id: string;
  collection_kind?: AuditumCollectionKind;
  missing_member_policy?: "surface_absence" | "fail_closed";
  title: string;
  description?: string;
  created_at: string;
  profiles?: string[];
  logical_ids?: string[];
  members: AuditumCollectionMember[];
  ties?: AuditumCollectionTie[];
  moves?: AuditumCollectionMove[];
  ext?: Record<string, Record<string, JsonValue>>;
}

export interface MasaAuditumConversionOptions {
  /** Override UTC RFC 3339 timestamp when an entity lacks one. */
  readonly createdAt?: string;
  /** Emit derivation layers for completed/partial processing, transformation, and generation receipts. Defaults to true. */
  readonly includeDerivations?: boolean;
  /** Emit annotation layers for relations, mappings, contexts, and non-performed receipts. Defaults to true. */
  readonly includeAnnotations?: boolean;
  /** External Auditum encounter genesis IDs to record on derivation layers. */
  readonly sourceGenesisIds?: readonly AuditumSha256Ref[];
}

export interface MasaAuditumRecordExport {
  readonly profile: typeof MASA_AUDITUM_PROFILE_ID;
  readonly recordId: string;
  readonly masaVersion: string;
  readonly supersedes?: string;
  readonly genesisId: AuditumSha256Ref;
  readonly headIds: readonly AuditumSha256Ref[];
  readonly encounter: AuditumLayerEntry<AuditumEncounterLayer>;
  readonly observations: readonly AuditumLayerEntry<AuditumObservationLayer>[];
  readonly derivations: readonly AuditumLayerEntry<AuditumDerivationLayer>[];
  readonly annotations: readonly AuditumLayerEntry<AuditumAnnotationLayer>[];
  readonly layers: readonly AuditumLayerEntry[];
  readonly mediaRefMap: Readonly<Record<string, string>>;
  readonly logicalIds: readonly string[];
  readonly redactedLocators: number;
}

export interface MasaAuditumAbsentMember {
  readonly genesisId: AuditumSha256Ref;
  readonly status: "forgotten" | "withheld" | "unavailable";
  readonly absenceReason: string;
  readonly logicalIds?: readonly string[];
  readonly role?: string;
}

export interface MasaAuditumCollectionOptions {
  readonly collectionId?: string;
  readonly collectionKind?: AuditumCollectionKind;
  readonly missingMemberPolicy?: "surface_absence" | "fail_closed";
  readonly title?: string;
  readonly description?: string;
  readonly createdAt?: string;
  readonly conversionOptions?: MasaAuditumConversionOptions;
  readonly absentMembers?: readonly MasaAuditumAbsentMember[];
  readonly extraTies?: readonly AuditumCollectionTie[];
}

const RFC3339_UTC_PATTERN =
  /^(?!0000)[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])T(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](?:\.[0-9]{1,9})?Z$/u;
const SHA256_HEX_PATTERN = /^[0-9a-f]{64}$/u;
const SHA256_REF_PATTERN = /^sha256:[0-9a-f]{64}$/u;
const INLINE_PATH_PATTERN =
  /(?:file:\/\/[^\s"'`]+|(?:^|[\s("'`])(?:\/(?:Users|home|var|tmp|etc|private|Volumes|opt|srv)\/[^\s"'`]+|[A-Za-z]:\\[^\s"'`]+|~\/[^\s"'`]+))/u;
const MAX_JCS_DEPTH = 128;

const DERIVATION_EFFECT_CLASSES = new Set([
  "derive",
  "transform",
  "generate",
  "render",
]);

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/**
 * Serialize a JSON value according to RFC 8785 (JCS) with UTF-16 code-unit key
 * ordering, finite IEEE-754 numbers, and lone-surrogate rejection.
 */
export function canonicalizeAuditumJson(value: unknown): string {
  return serializeJcs(value, new Set<object>(), 0);
}

/**
 * Compute the content-addressed Auditum Record layer identifier (`sha256:<hex>`)
 * from the UTF-8 bytes of its RFC 8785 JCS representation.
 */
export function computeAuditumLayerId(layer: AuditumLayer): AuditumSha256Ref {
  const canonical = canonicalizeAuditumJson(layer);
  return `sha256:${sha256HexUtf8(canonical)}`;
}

/**
 * Convert a MASA 0.2.0 MatterRecord into a content-addressed DAG of schema-valid
 * `auditum.layer/1` nodes carrying the `org.sonicfieldlabs.masa/1` profile.
 *
 * Portable by construction: unsafe filesystem locators, secret configuration
 * keys, and private credential URLs are excluded from exported layers.
 */
export function masaRecordToAuditum(
  record: MatterRecord,
  options: MasaAuditumConversionOptions = {},
): MasaAuditumRecordExport {
  const index = indexRecord(record);
  const sanitizer = new SanitizationTracker();
  const includeDerivations = options.includeDerivations ?? true;
  const includeAnnotations = options.includeAnnotations ?? true;

  const fallbackCreatedAt = normalizeUtcTimestamp(
    options.createdAt ?? record.createdAt,
    "1970-01-01T00:00:00Z",
  );
  const actorsById = new Map<string, Actor>(
    (record.actors ?? []).map((actor) => [actor.id, actor]),
  );
  const aperturesById = new Map<string, Aperture>(
    (record.apertures ?? []).map((aperture) => [aperture.id, aperture]),
  );
  const representations = record.representations ?? [];

  const mediaRefByRepId = new Map<string, string>();
  const mediaRefMap: Record<string, string> = {};
  representations.forEach((representation, repIndex) => {
    const mediaRef = `m${repIndex}`;
    mediaRefByRepId.set(representation.id, mediaRef);
    mediaRefMap[mediaRef] = representation.id;
  });

  // 1. Encounter (genesis) layer
  const encounterLayer = buildEncounterLayer(
    record,
    representations,
    mediaRefByRepId,
    fallbackCreatedAt,
    sanitizer,
  );
  const encounterEntry = createLayerEntry(encounterLayer);
  const genesisId = encounterEntry.id;

  const observations: AuditumLayerEntry<AuditumObservationLayer>[] = [];
  const derivations: AuditumLayerEntry<AuditumDerivationLayer>[] = [];
  const annotations: AuditumLayerEntry<AuditumAnnotationLayer>[] = [];

  // Track which layer IDs represent specific MASA entities for causal chaining.
  const layerIdByEntityId = new Map<string, AuditumSha256Ref>();
  layerIdByEntityId.set(record.id, genesisId);
  for (const rep of representations) {
    layerIdByEntityId.set(rep.id, genesisId);
  }

  // 2a. Plural listening passes -> observation layers
  const claimsByPassId = new Map<string, Claim[]>();
  const attachedClaimIds = new Set<string>();
  const claimsById = new Map<string, Claim>(
    (record.claims ?? []).map((claim) => [claim.id, claim]),
  );
  for (const pass of record.listeningPasses ?? []) {
    const passClaims: Claim[] = [];
    for (const claimRef of pass.claimRefs ?? []) {
      const claim = claimsById.get(claimRef);
      if (claim !== undefined) {
        passClaims.push(claim);
        attachedClaimIds.add(claim.id);
      }
    }
    for (const claim of record.claims ?? []) {
      if (claim.listeningPassRef === pass.id && !attachedClaimIds.has(claim.id)) {
        passClaims.push(claim);
        attachedClaimIds.add(claim.id);
      }
    }
    claimsByPassId.set(pass.id, passClaims);
  }

  for (const pass of record.listeningPasses ?? []) {
    const passClaims = claimsByPassId.get(pass.id) ?? [];
    const passLayer = buildListeningPassObservationLayer(
      record,
      pass,
      passClaims,
      actorsById,
      aperturesById,
      mediaRefByRepId,
      genesisId,
      fallbackCreatedAt,
      sanitizer,
    );
    const entry = createLayerEntry(passLayer);
    observations.push(entry);
    layerIdByEntityId.set(pass.id, entry.id);
    for (const claim of passClaims) {
      layerIdByEntityId.set(claim.id, entry.id);
    }
  }

  // 2b. Analytical measurements, regions (grains/segments), and standalone claims
  const standaloneClaims = (record.claims ?? []).filter(
    (claim) => !attachedClaimIds.has(claim.id),
  );
  const measurements = record.measurements ?? [];
  const regions = record.regions ?? [];

  if (measurements.length > 0 || regions.length > 0 || standaloneClaims.length > 0) {
    const analyticalLayers = buildAnalyticalObservationLayers(
      record,
      measurements,
      regions,
      standaloneClaims,
      actorsById,
      mediaRefByRepId,
      genesisId,
      fallbackCreatedAt,
      sanitizer,
    );
    for (const { layer, entityIds } of analyticalLayers) {
      const entry = createLayerEntry(layer);
      observations.push(entry);
      for (const entityId of entityIds) {
        layerIdByEntityId.set(entityId, entry.id);
      }
    }
  }

  // 2c. MASA Observation-profile entities (external / sensor / environmental feeds)
  if ((record.observations ?? []).length > 0) {
    const obsLayer = buildExternalObservationLayer(
      record,
      record.observations,
      actorsById,
      genesisId,
      fallbackCreatedAt,
      sanitizer,
    );
    const entry = createLayerEntry(obsLayer);
    observations.push(entry);
    for (const observation of record.observations) {
      layerIdByEntityId.set(observation.id, entry.id);
    }
  }

  // 3. Operation receipts -> derivation layers (completed/partial) or attestation annotations
  const receipts =
    record.history.mode === "embedded"
      ? [...record.history.events].sort((left, right) => left.sequence - right.sequence)
      : [];
  const nonPerformedReceipts: OperationReceipt[] = [];

  for (const receipt of receipts) {
    const producesDerivative =
      DERIVATION_EFFECT_CLASSES.has(receipt.effectClass) ||
      (receipt.effectClass === "map" && receipt.outputs.length > 0);
    const completedOrPartial =
      receipt.finalStatus === "completed" || receipt.finalStatus === "partial";

    if (includeDerivations && producesDerivative && completedOrPartial) {
      const parentIds = resolveReceiptParentIds(receipt, layerIdByEntityId, genesisId);
      const derivationLayer = buildDerivationLayer(
        record,
        receipt,
        actorsById,
        mediaRefByRepId,
        parentIds,
        genesisId,
        options.sourceGenesisIds ?? [],
        fallbackCreatedAt,
        sanitizer,
      );
      const entry = createLayerEntry(derivationLayer);
      derivations.push(entry);
      layerIdByEntityId.set(receipt.id, entry.id);
      for (const outputId of receipt.outputs) {
        layerIdByEntityId.set(outputId, entry.id);
      }
    } else if (includeAnnotations) {
      nonPerformedReceipts.push(receipt);
    }
  }

  // 4. Annotations (relations, alternative claims, mappings, contexts, non-derivation receipts)
  if (includeAnnotations) {
    if ((record.relations ?? []).length > 0 || hasAlternativeClaims(record.claims ?? [])) {
      const relationAnnotation = buildRelationsAnnotationLayer(
        record,
        record.relations ?? [],
        record.claims ?? [],
        actorsById,
        layerIdByEntityId,
        genesisId,
        fallbackCreatedAt,
        sanitizer,
      );
      if (relationAnnotation !== undefined) {
        const entry = createLayerEntry(relationAnnotation);
        annotations.push(entry);
      }
    }

    if (nonPerformedReceipts.length > 0) {
      const receiptAnnotation = buildReceiptsAttestationLayer(
        record,
        nonPerformedReceipts,
        actorsById,
        layerIdByEntityId,
        genesisId,
        fallbackCreatedAt,
        sanitizer,
      );
      const entry = createLayerEntry(receiptAnnotation);
      annotations.push(entry);
    }

    if ((record.mappings ?? []).length > 0 || (record.contexts ?? []).length > 0) {
      const curatorialAnnotation = buildMappingsAndContextsAnnotationLayer(
        record,
        record.mappings ?? [],
        record.contexts ?? [],
        actorsById,
        layerIdByEntityId,
        genesisId,
        fallbackCreatedAt,
        sanitizer,
      );
      const entry = createLayerEntry(curatorialAnnotation);
      annotations.push(entry);
    }
  }

  const layers: AuditumLayerEntry[] = [
    encounterEntry,
    ...observations,
    ...derivations,
    ...annotations,
  ];
  const headIds = computeDagHeadIds(layers);

  const logicalIds: string[] = [];
  if (isPortableLogicalId(record.id)) {
    logicalIds.push(record.id);
  }
  if (record.publication !== undefined && isPortableLogicalId(record.publication.publicRecordId)) {
    if (!logicalIds.includes(record.publication.publicRecordId)) {
      logicalIds.push(record.publication.publicRecordId);
    }
  }

  // Touch index once so callers can rely on duplicate-free indexing parity.
  void index.byId.size;

  return {
    profile: MASA_AUDITUM_PROFILE_ID,
    recordId: record.id,
    masaVersion: record.masaVersion,
    ...(record.supersedes === undefined ? {} : { supersedes: record.supersedes }),
    genesisId,
    headIds,
    encounter: encounterEntry,
    observations,
    derivations,
    annotations,
    layers,
    mediaRefMap,
    logicalIds,
    redactedLocators: sanitizer.redactions,
  };
}

/**
 * Compose one or more MASA records (or pre-converted Auditum exports) into a
 * schema-valid `auditum.collection/1` document with `org.sonicfieldlabs.masa/1`.
 */
export function masaRecordsToAuditumCollection(
  inputs: readonly (MatterRecord | MasaAuditumRecordExport)[],
  options: MasaAuditumCollectionOptions = {},
): AuditumCollection {
  const exports = inputs.map((item) =>
    isAuditumExport(item) ? item : masaRecordToAuditum(item, options.conversionOptions),
  );
  const absentMembers = options.absentMembers ?? [];

  if (exports.length === 0 && absentMembers.length === 0) {
    throw new RangeError(
      "MASA_AUDITUM_COLLECTION_EMPTY: At least one record or absent member is required.",
    );
  }

  const createdAt = normalizeUtcTimestamp(
    options.createdAt ?? exports[0]?.encounter.layer.created_at ?? "1970-01-01T00:00:00Z",
    "1970-01-01T00:00:00Z",
  );
  const collectionKind = options.collectionKind ?? "corpus";
  const members: AuditumCollectionMember[] = [];
  const logicalIds: string[] = [];
  const genesisByRecordId = new Map<string, AuditumSha256Ref>();

  for (const item of exports) {
    genesisByRecordId.set(item.recordId, item.genesisId);
    for (const logicalId of item.logicalIds) {
      if (!logicalIds.includes(logicalId)) {
        logicalIds.push(logicalId);
      }
    }
    members.push({
      genesis_id: item.genesisId,
      status: "present",
      head_ids: [...item.headIds],
      ...(item.logicalIds.length > 0 ? { logical_ids: [...item.logicalIds] } : {}),
      role: "masa:MatterRecord",
    });
  }

  for (const absent of absentMembers) {
    assertSha256Ref(absent.genesisId, "absent member genesisId");
    const safeReason = clampText(absent.absenceReason, 1024) || "Member absent.";
    members.push({
      genesis_id: absent.genesisId,
      status: absent.status,
      absence_reason: safeReason,
      ...(absent.logicalIds && absent.logicalIds.length > 0
        ? { logical_ids: absent.logicalIds.filter(isPortableLogicalId) }
        : {}),
      ...(absent.role === undefined ? {} : { role: clampText(absent.role, 128) }),
    });
  }

  const ties: AuditumCollectionTie[] = [];
  for (const item of exports) {
    if (item.supersedes !== undefined) {
      const targetGenesisId = genesisByRecordId.get(item.supersedes);
      if (targetGenesisId !== undefined) {
        ties.push({
          from_genesis_id: item.genesisId,
          to_genesis_id: targetGenesisId,
          relation_type: "masa:supersedes",
          note: "MASA record supersession relation",
        });
      }
    }
  }
  if (options.extraTies !== undefined) {
    for (const tie of options.extraTies) {
      ties.push(tie);
    }
  }

  const collectionDigest = sha256HexUtf8(
    canonicalizeAuditumJson({
      profile: MASA_AUDITUM_PROFILE_ID,
      kind: collectionKind,
      members: members.map((member) => ({
        genesis_id: member.genesis_id,
        status: member.status ?? "present",
        head_ids: member.head_ids ?? [],
      })),
    }),
  );
  const collectionId = clampText(
    options.collectionId ?? `urn:sfl:masa:collection:${collectionDigest.slice(0, 24)}`,
    256,
  );
  const title = clampText(
    options.title ??
      (exports.length === 1
        ? exports[0]!.encounter.layer.subject
        : `MASA Auditum collection (${members.length} records)`),
    512,
  );

  const collection: AuditumCollection = {
    schema: AUDITUM_COLLECTION_SCHEMA,
    collection_id: collectionId,
    collection_kind: collectionKind,
    missing_member_policy: options.missingMemberPolicy ?? "surface_absence",
    title,
    ...(options.description === undefined
      ? {}
      : { description: clampText(options.description, 4096) }),
    created_at: createdAt,
    profiles: [MASA_AUDITUM_PROFILE_ID],
    ...(logicalIds.length > 0 ? { logical_ids: logicalIds } : {}),
    members,
    ...(ties.length > 0 ? { ties } : {}),
    ext: {
      [MASA_AUDITUM_PROFILE_ID]: {
        masa_version: exports[0]?.masaVersion ?? MASA_PROTOCOL_VERSION,
        member_count: members.length,
        present_count: exports.length,
        absent_count: absentMembers.length,
        record_ids: exports.map((item) => item.recordId),
      },
    },
  };

  return collection;
}

function buildEncounterLayer(
  record: MatterRecord,
  representations: readonly Representation[],
  mediaRefByRepId: ReadonlyMap<string, string>,
  fallbackCreatedAt: string,
  sanitizer: SanitizationTracker,
): AuditumEncounterLayer {
  const primaryEncounter = record.encounters[0];
  const rawSubject =
    record.title ??
    primaryEncounter?.question ??
    record.description ??
    `MASA MatterRecord ${record.id}`;
  const subject =
    clampText(sanitizer.sanitizeString(rawSubject) || `MASA MatterRecord ${record.id}`, 2048);

  const occurredAt =
    primaryEncounter?.occurredAt === undefined
      ? undefined
      : normalizeUtcTimestamp(primaryEncounter.occurredAt, fallbackCreatedAt);

  const mediaRefs: string[] = [];
  const mediaBindings: AuditumMediaBinding[] = [];
  const repSummaries: JsonValue[] = [];

  let anyAudio = false;
  let anyAvailableAudio = false;
  let anyDeleted = false;
  let anyWithheld = false;
  let primaryAudioRep: Representation | undefined;

  for (const rep of representations) {
    const mediaRef = mediaRefByRepId.get(rep.id)!;
    const isAudio = rep.mediaType.toLowerCase().startsWith("audio/");
    if (isAudio) {
      anyAudio = true;
      if (primaryAudioRep === undefined) {
        primaryAudioRep = rep;
      }
      if (rep.availability === "available" || rep.availability === "partial") {
        anyAvailableAudio = true;
      }
    }
    if (rep.availability === "deleted") anyDeleted = true;
    if (rep.availability === "withheld") anyWithheld = true;

    mediaRefs.push(mediaRef);

    // Check locator safety so we count redactions and never leak local paths.
    if (rep.locator.state === "known" && typeof rep.locator.value === "string") {
      if (isUnsafeLocatorString(rep.locator.value)) {
        sanitizer.redactions += 1;
      }
    }

    const integrityDigest = extractVerifiedSha256(rep.integrity);
    if (
      integrityDigest !== undefined &&
      rep.availability === "available" &&
      integrityDigest.verified &&
      integrityDigest.byteLength !== undefined
    ) {
      mediaBindings.push({
        media_id: mediaRef,
        sha256: integrityDigest.sha256,
        byte_length: integrityDigest.byteLength,
        mime_type: clampText(rep.mediaType, 255),
      });
    }

    const summary: Record<string, JsonValue> = {
      media_ref: mediaRef,
      id: rep.id,
      role: rep.role,
      media_type: rep.mediaType,
      availability: rep.availability,
      integrity_state: rep.integrity.state,
    };
    if (integrityDigest !== undefined) {
      summary.sha256 = integrityDigest.sha256;
    }
    repSummaries.push(summary);
  }

  let mediaAbsence: AuditumAbsenceRecord | undefined;
  if (!anyAvailableAudio) {
    const absenceKind: AuditumAbsenceKind = anyDeleted
      ? "forgotten"
      : anyWithheld
        ? "refused"
        : !anyAudio
          ? "non_audio"
          : "unavailable";
    const note = anyDeleted
      ? "Representation bytes were deleted under MASA policy; tombstone metadata only."
      : anyWithheld
        ? "Representation media is withheld under MASA disclosure policy."
        : !anyAudio
          ? "MASA record contains non-audio representations only."
          : "Representation bytes are not bundled or available in this MASA record.";
    mediaAbsence = {
      absence_kind: absenceKind,
      attributed_to: clampText(record.createdBy || MASA_AUDITUM_PROFILE_ID, 512),
      note,
    };
  }

  const captureApparatus = buildCaptureApparatus(primaryAudioRep, sanitizer);
  const environment = buildEncounterEnvironment(record, primaryEncounter, sanitizer);
  const legacyDigests = buildLegacyDigests(record);

  const masaExt: Record<string, JsonValue> = {
    record_id: record.id,
    masa_version: record.masaVersion,
    schema: record.$schema,
    revision: record.revision,
    profiles: [...record.profiles],
    disclosure: record.disclosure,
    registers: [...record.registers],
    scales: [...record.scales],
    created_by: record.createdBy,
    integrity_state: record.integrity.state,
    representations: repSummaries,
    policy_refs: (record.policies ?? []).map((policy) => ({
      id: policy.id,
      policy_kind: policy.policyKind,
      status: policy.status,
      disclosure: policy.disclosure,
    })),
  };
  if (record.supersedes !== undefined) {
    masaExt.supersedes = record.supersedes;
  }
  if ((record.encounters ?? []).length > 0) {
    masaExt.encounter_ids = record.encounters.map((enc) => enc.id);
  }
  if (record.publication !== undefined) {
    masaExt.publication = {
      public_record_id: record.publication.publicRecordId,
      approved_at: record.publication.approvedAt,
      approved_by: record.publication.approvedBy,
    };
  }

  return {
    schema: AUDITUM_LAYER_SCHEMA,
    kind: "encounter",
    parent_ids: [],
    created_at: fallbackCreatedAt,
    subject,
    ...(occurredAt === undefined ? {} : { occurred_at: occurredAt }),
    ...(mediaRefs.length > 0 ? { media_refs: mediaRefs } : {}),
    ...(mediaAbsence === undefined ? {} : { media_absence: mediaAbsence }),
    ...(captureApparatus === undefined ? {} : { capture_apparatus: captureApparatus }),
    ...(environment === undefined ? {} : { environment }),
    ...(mediaBindings.length > 0 ? { media_bindings: mediaBindings } : {}),
    ...(legacyDigests.length > 0 ? { legacy_digests: legacyDigests } : {}),
    ext: {
      [MASA_AUDITUM_PROFILE_ID]: masaExt,
    },
  };
}

function buildListeningPassObservationLayer(
  record: MatterRecord,
  pass: ListeningPass,
  claims: readonly Claim[],
  actorsById: ReadonlyMap<string, Actor>,
  aperturesById: ReadonlyMap<string, Aperture>,
  mediaRefByRepId: ReadonlyMap<string, string>,
  genesisId: AuditumSha256Ref,
  fallbackCreatedAt: string,
  sanitizer: SanitizationTracker,
): AuditumObservationLayer {
  const passActors = pass.actors
    .map((actorId) => actorsById.get(actorId))
    .filter((actor): actor is Actor => actor !== undefined);
  const primaryActor = passActors[0];
  const listener = toAuditumActor(primaryActor, pass.actors[0] ?? record.createdBy, sanitizer);
  const allHumanActors =
    passActors.length > 0 &&
    passActors.every(
      (actor) => actor.actorKind === "human" || actor.actorKind === "community",
    );

  const aperture = aperturesById.get(pass.apertureRef);
  const primaryMediaRef = pass.representations
    .map((repId) => mediaRefByRepId.get(repId))
    .find((ref): ref is string => ref !== undefined);

  const hasTemporalClaimWindow = claims.some(
    (claim) => claim.window !== undefined && toWindowMsRange(claim.window) !== undefined,
  );
  const apertureTemporalRange = aperture?.windows
    .map(toWindowMsRange)
    .find((range): range is [number, number] => range !== undefined);

  const anchoredToMedia =
    primaryMediaRef !== undefined &&
    (hasTemporalClaimWindow || apertureTemporalRange !== undefined);
  const timeBasis: AuditumTimeBasis = anchoredToMedia ? "media_offset_ms" : "unanchored";

  const claimEvents: AuditumTierEvent[] = claims.map((claim) =>
    claimToTierEvent(claim, allHumanActors, anchoredToMedia, sanitizer),
  );
  const tiers: AuditumTier[] = [
    {
      name: "claims",
      description: `MASA listening pass claims (${pass.modes.join(", ")})`,
      events: claimEvents,
    },
  ];

  const apparatus = buildApertureApparatus(aperture, sanitizer);
  const limits: string[] = [];
  if (!allHumanActors) {
    limits.push(
      "Non-human actor pass; heard_allowed is false and machine outputs do not constitute human hearing.",
    );
  }
  if (aperture !== undefined) {
    for (const blindSpot of aperture.blindSpots) {
      const safe = clampText(sanitizer.sanitizeString(blindSpot), 1024);
      if (safe.length > 0) limits.push(safe);
    }
    for (const exclusion of aperture.exclusions) {
      const safe = clampText(sanitizer.sanitizeString(exclusion), 1024);
      if (safe.length > 0) limits.push(`Exclusion: ${safe}`);
    }
  }
  if (pass.outcome !== "claims") {
    limits.push(`Listening pass outcome was "${pass.outcome}" with no asserted claims.`);
  }

  const telemetryStatus: AuditumPassTelemetry["status"] =
    pass.outcome === "claims"
      ? "complete"
      : pass.outcome === "refuse"
        ? "cancelled"
        : "abstained";

  const listeningMode = clampText(pass.modes.join("+"), 128);
  const noteSummary =
    pass.notes === undefined
      ? undefined
      : clampText(sanitizer.sanitizeString(pass.notes), 8192) || undefined;

  return {
    schema: AUDITUM_LAYER_SCHEMA,
    kind: "observation",
    parent_ids: [genesisId],
    created_at: normalizeUtcTimestamp(pass.createdAt, fallbackCreatedAt),
    listener,
    time_basis: timeBasis,
    ...(anchoredToMedia && primaryMediaRef !== undefined ? { media_ref: primaryMediaRef } : {}),
    ...(apparatus === undefined ? {} : { apparatus }),
    ...(listeningMode.length > 0 ? { listening_mode: listeningMode } : {}),
    target_kind: "representation",
    claim_permissions: {
      heard_allowed: allHumanActors,
      measured_allowed: true,
      inferred_allowed: true,
      interpreted_allowed: true,
      speculative_allowed: true,
    },
    telemetry: { status: telemetryStatus },
    tiers,
    ...(noteSummary === undefined ? {} : { summary: noteSummary }),
    ...(limits.length > 0 ? { limits } : {}),
    ext: {
      [MASA_AUDITUM_PROFILE_ID]: {
        record_id: record.id,
        entity_kind: "listening_pass",
        listening_pass_id: pass.id,
        encounter_ref: pass.encounterRef,
        aperture_ref: pass.apertureRef,
        modes: [...pass.modes],
        outcome: pass.outcome,
        claim_ids: claims.map((claim) => claim.id),
        actor_ids: [...pass.actors],
        masa_actor_kinds: passActors.map((actor) => actor.actorKind),
        representation_ids: [...pass.representations],
      },
    },
  };
}

function buildAnalyticalObservationLayers(
  record: MatterRecord,
  measurements: readonly Measurement[],
  regions: readonly Region[],
  standaloneClaims: readonly Claim[],
  actorsById: ReadonlyMap<string, Actor>,
  mediaRefByRepId: ReadonlyMap<string, string>,
  genesisId: AuditumSha256Ref,
  fallbackCreatedAt: string,
  sanitizer: SanitizationTracker,
): Array<{ layer: AuditumObservationLayer; entityIds: string[] }> {
  // Group measurements/regions/claims by target representation so media_offset_ms
  // anchors cleanly to one media_ref whenever temporal bounds exist.
  interface Bucket {
    repId: string | undefined;
    measurements: Measurement[];
    regions: Region[];
    claims: Claim[];
  }
  const buckets = new Map<string, Bucket>();
  const ensureBucket = (repId: string | undefined): Bucket => {
    const key = repId ?? "__unanchored__";
    const existing = buckets.get(key);
    if (existing !== undefined) return existing;
    const created: Bucket = { repId, measurements: [], regions: [], claims: [] };
    buckets.set(key, created);
    return created;
  };

  for (const measurement of measurements) {
    const repId = mediaRefByRepId.has(measurement.about) ? measurement.about : undefined;
    ensureBucket(repId).measurements.push(measurement);
  }
  for (const region of regions) {
    const repId = mediaRefByRepId.has(region.representationRef)
      ? region.representationRef
      : undefined;
    ensureBucket(repId).regions.push(region);
  }
  for (const claim of standaloneClaims) {
    const repId = claim.about.find((targetId) => mediaRefByRepId.has(targetId));
    ensureBucket(repId).claims.push(claim);
  }

  const results: Array<{ layer: AuditumObservationLayer; entityIds: string[] }> = [];

  for (const bucket of buckets.values()) {
    const mediaRef = bucket.repId === undefined ? undefined : mediaRefByRepId.get(bucket.repId);
    const hasTemporalAnchor =
      mediaRef !== undefined &&
      (bucket.measurements.some((m) => toWindowMsRange(m.window) !== undefined) ||
        bucket.regions.some((r) => toRegionMsRange(r) !== undefined) ||
        bucket.claims.some((c) => c.window !== undefined && toWindowMsRange(c.window) !== undefined));
    const timeBasis: AuditumTimeBasis = hasTemporalAnchor ? "media_offset_ms" : "unanchored";

    const firstActorId =
      bucket.measurements[0]?.actor ??
      bucket.regions[0]?.createdBy ??
      bucket.claims[0]?.actor ??
      record.createdBy;
    const actor = actorsById.get(firstActorId);
    const listener = toAnalyticalAuditumActor(actor, firstActorId, sanitizer);

    const tiers: AuditumTier[] = [];
    if (bucket.measurements.length > 0) {
      tiers.push({
        name: "measurements",
        description: "MASA measurements (analytical; not human hearing claims)",
        events: bucket.measurements.map((measurement) =>
          measurementToTierEvent(measurement, hasTemporalAnchor, sanitizer),
        ),
      });
    }
    if (bucket.regions.length > 0) {
      tiers.push({
        name: "regions",
        description: "MASA regions, temporal segments, and grains",
        events: bucket.regions.map((region) =>
          regionToTierEvent(region, hasTemporalAnchor, sanitizer),
        ),
      });
    }
    if (bucket.claims.length > 0) {
      tiers.push({
        name: "claims",
        description: "MASA analytical claims",
        events: bucket.claims.map((claim) =>
          claimToTierEvent(claim, false, hasTemporalAnchor, sanitizer),
        ),
      });
    }

    const latestTimestamp =
      bucket.measurements.at(-1)?.createdAt ??
      bucket.regions.at(-1)?.createdAt ??
      bucket.claims.at(-1)?.createdAt ??
      fallbackCreatedAt;

    const entityIds = [
      ...bucket.measurements.map((m) => m.id),
      ...bucket.regions.map((r) => r.id),
      ...bucket.claims.map((c) => c.id),
    ];

    const layer: AuditumObservationLayer = {
      schema: AUDITUM_LAYER_SCHEMA,
      kind: "observation",
      parent_ids: [genesisId],
      created_at: normalizeUtcTimestamp(latestTimestamp, fallbackCreatedAt),
      listener,
      time_basis: timeBasis,
      ...(hasTemporalAnchor && mediaRef !== undefined ? { media_ref: mediaRef } : {}),
      target_kind: "representation",
      claim_permissions: {
        heard_allowed: false,
        measured_allowed: true,
        inferred_allowed: true,
        interpreted_allowed: true,
        speculative_allowed: bucket.claims.some((c) => c.kind === "speculative"),
      },
      tiers,
      limits: [
        "Analytical measurements and regions do not constitute human hearing claims (heard_allowed: false).",
      ],
      ext: {
        [MASA_AUDITUM_PROFILE_ID]: {
          record_id: record.id,
          entity_kind: "analysis",
          ...(bucket.repId === undefined ? {} : { representation_id: bucket.repId }),
          measurement_ids: bucket.measurements.map((m) => m.id),
          region_ids: bucket.regions.map((r) => r.id),
          claim_ids: bucket.claims.map((c) => c.id),
        },
      },
    };

    results.push({ layer, entityIds });
  }

  return results;
}

function buildExternalObservationLayer(
  record: MatterRecord,
  masaObservations: readonly Observation[],
  actorsById: ReadonlyMap<string, Actor>,
  genesisId: AuditumSha256Ref,
  fallbackCreatedAt: string,
  sanitizer: SanitizationTracker,
): AuditumObservationLayer {
  const softwareActor =
    [...actorsById.values()].find(
      (actor) => actor.actorKind === "instrument" || actor.actorKind === "software",
    ) ?? actorsById.get(record.createdBy);
  const listener: AuditumActor = {
    type: "sensor",
    id: clampText(softwareActor?.id ?? record.createdBy, 512),
    ...(softwareActor?.name?.state === "known" && typeof softwareActor.name.value === "string"
      ? { label: clampText(sanitizer.sanitizeString(softwareActor.name.value), 256) }
      : {}),
  };

  const events: AuditumTierEvent[] = masaObservations.map((obs) => {
    const startUtc = normalizeUtcTimestamp(obs.observedAt, fallbackCreatedAt);
    const qualified = mapQualifiedValue(obs.value, sanitizer);
    const unit =
      obs.unit.state === "known" && typeof obs.unit.value === "string"
        ? clampText(obs.unit.value, 64)
        : undefined;
    const basis = mapObservationEpistemicBasis(obs.epistemicStatus);

    const uncertaintyParts: string[] = [];
    if (obs.freshness.status !== "current") {
      uncertaintyParts.push(
        `freshness:${obs.freshness.status}${obs.freshness.reason ? ` (${sanitizer.sanitizeString(obs.freshness.reason)})` : ""}`,
      );
    }
    if (obs.health.status !== "healthy") {
      uncertaintyParts.push(
        `health:${obs.health.status}${obs.health.reason ? ` (${sanitizer.sanitizeString(obs.health.reason)})` : ""}`,
      );
    }
    const uncertainty =
      uncertaintyParts.length > 0
        ? clampText(uncertaintyParts.join("; "), 1024)
        : undefined;

    return {
      label: clampText(obs.field, 1024),
      start_utc: startUtc,
      ...(qualified.value === undefined ? {} : { value: qualified.value }),
      value_status: qualified.valueStatus,
      ...(qualified.absenceReason === undefined
        ? {}
        : { absence_reason: qualified.absenceReason }),
      ...(unit === undefined || unit.length === 0 ? {} : { unit }),
      basis,
      ...(uncertainty === undefined ? {} : { uncertainty }),
      notes: clampText(
        `source:${obs.sourceRef}; method:${sanitizer.sanitizeString(obs.method.name)}`,
        4096,
      ),
    };
  });

  const latestObservedAt = masaObservations.at(-1)?.observedAt ?? fallbackCreatedAt;

  return {
    schema: AUDITUM_LAYER_SCHEMA,
    kind: "observation",
    parent_ids: [genesisId],
    created_at: normalizeUtcTimestamp(latestObservedAt, fallbackCreatedAt),
    listener,
    time_basis: "utc_iso",
    claim_permissions: {
      heard_allowed: false,
      measured_allowed: true,
      inferred_allowed: true,
      interpreted_allowed: true,
      speculative_allowed: true,
    },
    tiers: [
      {
        name: "observations",
        description: "MASA observation-profile readings with freshness and qualified value states",
        events,
      },
    ],
    limits: [
      "External and sensor observations carry heard_allowed: false and preserve MASA freshness/health without substituting zero for absent data.",
    ],
    ext: {
      [MASA_AUDITUM_PROFILE_ID]: {
        record_id: record.id,
        entity_kind: "observations",
        observation_ids: masaObservations.map((obs) => obs.id),
        source_refs: [...new Set(masaObservations.map((obs) => obs.sourceRef))],
      },
    },
  };
}

function buildDerivationLayer(
  record: MatterRecord,
  receipt: OperationReceipt,
  actorsById: ReadonlyMap<string, Actor>,
  mediaRefByRepId: ReadonlyMap<string, string>,
  parentIds: readonly AuditumSha256Ref[],
  genesisId: AuditumSha256Ref,
  extraSourceGenesisIds: readonly AuditumSha256Ref[],
  fallbackCreatedAt: string,
  sanitizer: SanitizationTracker,
): AuditumDerivationLayer {
  const actorId = receipt.actors[0] ?? record.createdBy;
  const actor = toAuditumActor(actorsById.get(actorId), actorId, sanitizer);
  const inputMediaRefs = uniqueStrings(
    receipt.inputs
      .map((id) => mediaRefByRepId.get(id))
      .filter((ref): ref is string => ref !== undefined),
  );
  const outputMediaRefs = uniqueStrings(
    receipt.outputs
      .map((id) => mediaRefByRepId.get(id))
      .filter((ref): ref is string => ref !== undefined),
  );
  const sourceGenesisIds = uniqueStrings<AuditumSha256Ref>([
    genesisId,
    ...extraSourceGenesisIds.filter((id) => SHA256_REF_PATTERN.test(id)),
  ]);

  const sanitizedParams = sanitizer.sanitizeObject(receipt.parameters);
  const sanitizedDeterminism = sanitizer.sanitizeObject(receipt.determinism);
  const newSubject =
    receipt.effectClass === "generate" || receipt.operationType === "matter.generate";

  let promptSha256: string | undefined;
  const promptField = receipt.parameters.prompt;
  if (isJsonObject(promptField) && promptField.state === "known" && typeof promptField.value === "string") {
    promptSha256 = sha256HexUtf8(promptField.value);
  }

  let software: AuditumDerivationLayer["software"];
  if (receipt.tool.state === "known") {
    const versionVal =
      receipt.tool.value.version.state === "known" &&
      typeof receipt.tool.value.version.value === "string"
        ? clampText(sanitizer.sanitizeString(receipt.tool.value.version.value), 128)
        : undefined;
    software = {
      name: clampText(sanitizer.sanitizeString(receipt.tool.value.name) || receipt.tool.value.id, 256),
      ...(versionVal === undefined || versionVal.length === 0 ? {} : { version: versionVal }),
    };
  }

  const warningNote =
    receipt.warnings.length > 0
      ? clampText(
          receipt.warnings.map((w) => sanitizer.sanitizeString(w)).join("; "),
          4096,
        )
      : undefined;

  return {
    schema: AUDITUM_LAYER_SCHEMA,
    kind: "derivation",
    parent_ids: [...parentIds],
    created_at: normalizeUtcTimestamp(receipt.endedAt || receipt.startedAt, fallbackCreatedAt),
    operation: clampText(receipt.operationType, 256),
    reversibility: mapReversibility(receipt.reversibility),
    new_subject: newSubject,
    actor,
    parameters: sanitizedParams,
    ...(inputMediaRefs.length > 0 ? { input_media_refs: inputMediaRefs } : {}),
    ...(outputMediaRefs.length > 0 ? { output_media_refs: outputMediaRefs } : {}),
    ...(sourceGenesisIds.length > 0 ? { source_genesis_ids: sourceGenesisIds } : {}),
    ...(promptSha256 === undefined ? {} : { prompt_sha256: promptSha256 }),
    ...(software === undefined ? {} : { software }),
    ...(warningNote === undefined || warningNote.length === 0 ? {} : { note: warningNote }),
    ext: {
      [MASA_AUDITUM_PROFILE_ID]: {
        record_id: record.id,
        receipt_id: receipt.id,
        sequence: receipt.sequence,
        effect_class: receipt.effectClass,
        final_status: receipt.finalStatus,
        started_at: normalizeUtcTimestamp(receipt.startedAt, fallbackCreatedAt),
        ended_at: normalizeUtcTimestamp(receipt.endedAt, fallbackCreatedAt),
        input_ids: [...receipt.inputs],
        output_ids: [...receipt.outputs],
        determinism: sanitizedDeterminism,
        policy_evaluation: {
          action: receipt.policyEvaluation.action,
          result: receipt.policyEvaluation.result,
          policy_refs: [...receipt.policyEvaluation.policyRefs],
        },
        warnings: receipt.warnings.map((w) => sanitizer.sanitizeString(w)),
        errors: receipt.errors.map((e) => sanitizer.sanitizeString(e)),
      },
    },
  };
}

function buildRelationsAnnotationLayer(
  record: MatterRecord,
  relations: readonly Relation[],
  claims: readonly Claim[],
  actorsById: ReadonlyMap<string, Actor>,
  layerIdByEntityId: ReadonlyMap<string, AuditumSha256Ref>,
  genesisId: AuditumSha256Ref,
  fallbackCreatedAt: string,
  sanitizer: SanitizationTracker,
): AuditumAnnotationLayer | undefined {
  const mappedRelations: AuditumAnnotationRelation[] = [];
  const targetLayerIds = new Set<AuditumSha256Ref>();

  for (const relation of relations) {
    const subjectLayer = layerIdByEntityId.get(relation.subject);
    const objectLayer = layerIdByEntityId.get(relation.object);
    if (subjectLayer !== undefined) targetLayerIds.add(subjectLayer);
    if (objectLayer !== undefined) targetLayerIds.add(objectLayer);

    mappedRelations.push({
      relation_type: clampText(relation.predicate, 128),
      target_genesis_id: genesisId,
      ...(objectLayer === undefined ? {} : { target_layer_id: objectLayer }),
      ...(isPortableLogicalId(relation.object)
        ? { target_logical_id: clampText(relation.object, 512) }
        : {}),
      note: clampText(
        `subject:${relation.subject} -> object:${relation.object}${relation.operationRef ? ` (operation:${relation.operationRef})` : ""}`,
        2048,
      ),
    });
  }

  // Record explicit MASA plural alternative claims without resolving them.
  const seenPairs = new Set<string>();
  for (const claim of claims) {
    for (const altId of claim.alternativeClaimRefs ?? []) {
      const pairKey = [claim.id, altId].sort().join("|");
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      const sourceLayer = layerIdByEntityId.get(claim.id);
      const targetLayer = layerIdByEntityId.get(altId);
      if (sourceLayer !== undefined) targetLayerIds.add(sourceLayer);
      if (targetLayer !== undefined) targetLayerIds.add(targetLayer);

      mappedRelations.push({
        relation_type: "masa:alternative-claim",
        target_genesis_id: genesisId,
        ...(targetLayer === undefined ? {} : { target_layer_id: targetLayer }),
        ...(isPortableLogicalId(altId) ? { target_logical_id: clampText(altId, 512) } : {}),
        note: clampText(
          `Unresolved plural MASA claims: ${claim.id} <-> ${altId}`,
          2048,
        ),
      });
    }
  }

  if (mappedRelations.length === 0) return undefined;
  if (targetLayerIds.size === 0) targetLayerIds.add(genesisId);

  const targets = [...targetLayerIds];
  const actorId = relations[0]?.assertedBy ?? record.createdBy;
  const createdAt = relations.at(-1)?.createdAt ?? claims.at(-1)?.createdAt ?? fallbackCreatedAt;

  return {
    schema: AUDITUM_LAYER_SCHEMA,
    kind: "annotation",
    parent_ids: targets,
    target_layer_ids: targets,
    annotation_type: "relation",
    created_at: normalizeUtcTimestamp(createdAt, fallbackCreatedAt),
    actor: toAuditumActor(actorsById.get(actorId), actorId, sanitizer),
    title: "MASA lineage and claim relations",
    relations: mappedRelations,
    ext: {
      [MASA_AUDITUM_PROFILE_ID]: {
        record_id: record.id,
        entity_kind: "relations",
        relation_ids: relations.map((rel) => rel.id),
      },
    },
  };
}

function buildReceiptsAttestationLayer(
  record: MatterRecord,
  receipts: readonly OperationReceipt[],
  actorsById: ReadonlyMap<string, Actor>,
  layerIdByEntityId: ReadonlyMap<string, AuditumSha256Ref>,
  genesisId: AuditumSha256Ref,
  fallbackCreatedAt: string,
  sanitizer: SanitizationTracker,
): AuditumAnnotationLayer {
  const targetLayerIds = new Set<AuditumSha256Ref>([genesisId]);
  for (const receipt of receipts) {
    for (const inputId of receipt.inputs) {
      const layerId = layerIdByEntityId.get(inputId);
      if (layerId !== undefined) targetLayerIds.add(layerId);
    }
  }
  const targets = [...targetLayerIds];
  const actorId = receipts[0]?.actors[0] ?? record.createdBy;
  const createdAt = receipts.at(-1)?.endedAt ?? fallbackCreatedAt;

  const evaluations: AuditumAnnotationEvaluation[] = receipts.map((receipt) => ({
    metric: clampText(`${receipt.operationType}:finalStatus`, 128),
    value: receipt.finalStatus,
    scale: "masa:OperationReceipt.finalStatus",
    ...(receipt.warnings.length > 0
      ? {
          note: clampText(
            receipt.warnings.map((w) => sanitizer.sanitizeString(w)).join("; "),
            2048,
          ),
        }
      : {}),
  }));

  return {
    schema: AUDITUM_LAYER_SCHEMA,
    kind: "annotation",
    parent_ids: targets,
    target_layer_ids: targets,
    annotation_type: "attestation",
    created_at: normalizeUtcTimestamp(createdAt, fallbackCreatedAt),
    actor: toAuditumActor(actorsById.get(actorId), actorId, sanitizer),
    title: "MASA operation receipts (non-derivation / not-performed attestations)",
    evaluations,
    ext: {
      [MASA_AUDITUM_PROFILE_ID]: {
        record_id: record.id,
        entity_kind: "operation_receipts",
        receipts: receipts.map((receipt) => ({
          id: receipt.id,
          sequence: receipt.sequence,
          operation_type: receipt.operationType,
          effect_class: receipt.effectClass,
          final_status: receipt.finalStatus,
          policy_result: receipt.policyEvaluation.result,
          warnings: receipt.warnings.map((w) => sanitizer.sanitizeString(w)),
          errors: receipt.errors.map((e) => sanitizer.sanitizeString(e)),
        })),
      },
    },
  };
}

function buildMappingsAndContextsAnnotationLayer(
  record: MatterRecord,
  mappings: readonly Mapping[],
  contexts: readonly Context[],
  actorsById: ReadonlyMap<string, Actor>,
  layerIdByEntityId: ReadonlyMap<string, AuditumSha256Ref>,
  genesisId: AuditumSha256Ref,
  fallbackCreatedAt: string,
  sanitizer: SanitizationTracker,
): AuditumAnnotationLayer {
  const targetLayerIds = new Set<AuditumSha256Ref>([genesisId]);
  for (const mapping of mappings) {
    for (const obsRef of mapping.sourceObservationRefs) {
      const layerId = layerIdByEntityId.get(obsRef);
      if (layerId !== undefined) targetLayerIds.add(layerId);
    }
  }
  const targets = [...targetLayerIds];
  const actorId = mappings[0]?.actors[0] ?? record.createdBy;
  const createdAt = mappings.at(-1)?.createdAt ?? fallbackCreatedAt;

  const notes: string[] = [];
  for (const mapping of mappings) {
    notes.push(
      `Mapping ${mapping.sourceField} -> ${mapping.target} (${mapping.curve}, missingData:${mapping.missingData}): ${sanitizer.sanitizeString(mapping.epistemicNote)}`,
    );
  }
  for (const ctx of contexts) {
    notes.push(
      `Context [${ctx.contextKind}/${ctx.claimStatus}]: ${sanitizer.sanitizeString(ctx.applicability)}`,
    );
  }

  return {
    schema: AUDITUM_LAYER_SCHEMA,
    kind: "annotation",
    parent_ids: targets,
    target_layer_ids: targets,
    annotation_type: "curatorial",
    created_at: normalizeUtcTimestamp(createdAt, fallbackCreatedAt),
    actor: toAuditumActor(actorsById.get(actorId), actorId, sanitizer),
    title: "MASA mappings and situated contexts",
    ...(notes.length > 0 ? { note: clampText(notes.join("\n"), 8192) } : {}),
    ext: {
      [MASA_AUDITUM_PROFILE_ID]: {
        record_id: record.id,
        entity_kind: "mappings_and_contexts",
        mappings: mappings.map((mapping) => ({
          id: mapping.id,
          source_observation_refs: [...mapping.sourceObservationRefs],
          source_field: mapping.sourceField,
          source_unit: mapping.sourceUnit,
          target: mapping.target,
          curve: mapping.curve,
          smoothing_ms: mapping.smoothingMs,
          missing_data: mapping.missingData,
          epistemic_note: sanitizer.sanitizeString(mapping.epistemicNote),
        })),
        contexts: contexts.map((ctx) => ({
          id: ctx.id,
          context_kind: ctx.contextKind,
          claim_status: ctx.claimStatus,
          disclosure: ctx.disclosure,
          applicability: sanitizer.sanitizeString(ctx.applicability),
        })),
      },
    },
  };
}

function claimToTierEvent(
  claim: Claim,
  heardAllowed: boolean,
  anchoredToMedia: boolean,
  sanitizer: SanitizationTracker,
): AuditumTierEvent {
  const rawLabel =
    typeof claim.content === "string" && claim.content.trim().length > 0
      ? claim.content
      : `${claim.kind}:${claim.id}`;
  const label = clampText(sanitizer.sanitizeString(rawLabel) || `${claim.kind}:${claim.id}`, 1024);

  const timeRange =
    anchoredToMedia && claim.window !== undefined ? toWindowMsRange(claim.window) : undefined;

  let basis: AuditumClaimBasis;
  const uncertaintyParts = claim.uncertainty
    .map((item) => sanitizer.sanitizeString(item))
    .filter((item) => item.length > 0);

  if (claim.kind === "heard") {
    if (heardAllowed) {
      basis = "observed";
    } else {
      // Never fabricate human hearing on a machine/analytical layer.
      basis = "inferred";
      uncertaintyParts.push(
        "Source MASA claim kind 'heard' downgraded to 'inferred' because heard_allowed is false for non-human/analytical observations.",
      );
    }
  } else {
    basis = claim.kind;
  }

  let confidence: number | undefined;
  let confidenceKind: AuditumConfidenceKind = "not_provided";
  if (claim.confidence.status === "assessed") {
    if (
      typeof claim.confidence.expression === "number" &&
      Number.isFinite(claim.confidence.expression) &&
      claim.confidence.expression >= 0 &&
      claim.confidence.expression <= 1
    ) {
      confidence = claim.confidence.expression;
      confidenceKind =
        claim.confidence.calibration !== undefined && claim.confidence.calibration.trim().length > 0
          ? "calibrated_probability"
          : "uncalibrated_score";
    }
  }

  const sanitizedValue =
    claim.value !== undefined
      ? sanitizer.sanitizeValue(claim.value)
      : claim.content !== undefined
        ? sanitizer.sanitizeValue(claim.content)
        : undefined;

  return {
    label,
    ...(timeRange === undefined ? {} : { start_ms: timeRange[0], end_ms: timeRange[1] }),
    ...(sanitizedValue === undefined
      ? {}
      : { value: sanitizedValue, value_status: "known" as const }),
    ...(claim.unit === undefined || claim.unit.trim().length === 0
      ? {}
      : { unit: clampText(claim.unit, 64) }),
    ...(confidence === undefined ? {} : { confidence }),
    confidence_kind: confidenceKind,
    ...(uncertaintyParts.length > 0
      ? { uncertainty: clampText(uncertaintyParts.join("; "), 1024) }
      : {}),
    basis,
    notes: clampText(
      `masa:Claim ${claim.id}; method:${sanitizer.sanitizeString(claim.method.name)}`,
      4096,
    ),
  };
}

function measurementToTierEvent(
  measurement: Measurement,
  anchoredToMedia: boolean,
  sanitizer: SanitizationTracker,
): AuditumTierEvent {
  const timeRange = anchoredToMedia ? toWindowMsRange(measurement.window) : undefined;
  const uncertainty =
    measurement.uncertainty.length > 0
      ? clampText(
          measurement.uncertainty.map((u) => sanitizer.sanitizeString(u)).join("; "),
          1024,
        )
      : undefined;

  return {
    label: clampText(sanitizer.sanitizeString(measurement.metric) || measurement.id, 1024),
    ...(timeRange === undefined ? {} : { start_ms: timeRange[0], end_ms: timeRange[1] }),
    value: sanitizer.sanitizeValue(measurement.value),
    value_status: "known",
    ...(measurement.unit.trim().length > 0 ? { unit: clampText(measurement.unit, 64) } : {}),
    basis: "measured",
    ...(uncertainty === undefined || uncertainty.length === 0 ? {} : { uncertainty }),
    notes: clampText(
      `masa:Measurement ${measurement.id}; method:${sanitizer.sanitizeString(measurement.method.name)}`,
      4096,
    ),
  };
}

function regionToTierEvent(
  region: Region,
  anchoredToMedia: boolean,
  sanitizer: SanitizationTracker,
): AuditumTierEvent {
  const timeRange = anchoredToMedia ? toRegionMsRange(region) : undefined;
  const unit = readString(region.bounds, "unit");
  const rawLabel =
    readString(region.bounds, "label") ??
    (region.method?.name ? `${region.basis}:${region.method.name}` : `${region.basis}:${region.id}`);
  const uncertainty =
    region.uncertainty.length > 0
      ? clampText(
          region.uncertainty.map((u) => sanitizer.sanitizeString(u)).join("; "),
          1024,
        )
      : undefined;

  return {
    label: clampText(sanitizer.sanitizeString(rawLabel) || `${region.basis}:${region.id}`, 1024),
    ...(timeRange === undefined ? {} : { start_ms: timeRange[0], end_ms: timeRange[1] }),
    value: sanitizer.sanitizeObject(region.bounds),
    value_status: "known",
    ...(unit === undefined || unit.trim().length === 0 ? {} : { unit: clampText(unit, 64) }),
    basis: mapRegionBasis(region.basis),
    ...(uncertainty === undefined || uncertainty.length === 0 ? {} : { uncertainty }),
    notes: clampText(`masa:Region ${region.id} (basis:${region.basis})`, 4096),
  };
}

function buildCaptureApparatus(
  rep: Representation | undefined,
  sanitizer: SanitizationTracker,
): AuditumEncounterLayer["capture_apparatus"] | undefined {
  if (rep?.audio === undefined) return undefined;
  const audio = rep.audio;
  const sampleRateHz =
    audio.sampleRateHz.state === "known" &&
    typeof audio.sampleRateHz.value === "number" &&
    Number.isFinite(audio.sampleRateHz.value) &&
    audio.sampleRateHz.value > 0
      ? audio.sampleRateHz.value
      : undefined;
  const channels =
    audio.channels.state === "known" &&
    typeof audio.channels.value === "number" &&
    Number.isInteger(audio.channels.value) &&
    audio.channels.value >= 1
      ? audio.channels.value
      : undefined;

  const noteParts: string[] = [];
  if (audio.encoding.state === "known" && typeof audio.encoding.value === "string") {
    noteParts.push(`encoding: ${sanitizer.sanitizeString(audio.encoding.value)}`);
  }
  if (audio.spatialFormat.state === "known" && typeof audio.spatialFormat.value === "string") {
    noteParts.push(`spatial: ${sanitizer.sanitizeString(audio.spatialFormat.value)}`);
  }
  if (audio.bitDepth?.state === "known" && typeof audio.bitDepth.value === "number") {
    noteParts.push(`bitDepth: ${audio.bitDepth.value}`);
  }
  if (audio.levelContext.state !== "known") {
    noteParts.push(`levelContext: ${audio.levelContext.state}`);
  }
  const notes = noteParts.length > 0 ? clampText(noteParts.join("; "), 2048) : undefined;

  if (sampleRateHz === undefined && channels === undefined && notes === undefined) {
    return undefined;
  }

  return {
    ...(sampleRateHz === undefined ? {} : { sample_rate_hz: sampleRateHz }),
    ...(channels === undefined ? {} : { channels }),
    ...(notes === undefined ? {} : { notes }),
  };
}

function buildEncounterEnvironment(
  record: MatterRecord,
  primaryEncounter: MatterRecord["encounters"][number] | undefined,
  sanitizer: SanitizationTracker,
): AuditumEncounterLayer["environment"] | undefined {
  const positionText =
    primaryEncounter?.position.state === "known" &&
    typeof primaryEncounter.position.value === "string"
      ? clampText(sanitizer.sanitizeString(primaryEncounter.position.value), 2048)
      : undefined;
  const setting = record.registers.length > 0 ? clampText(record.registers.join(", "), 256) : undefined;
  if (positionText === undefined && setting === undefined) {
    return undefined;
  }
  return {
    ...(setting === undefined ? {} : { setting }),
    ...(positionText === undefined || positionText.length === 0 ? {} : { notes: positionText }),
  };
}

function buildApertureApparatus(
  aperture: Aperture | undefined,
  sanitizer: SanitizationTracker,
): AuditumObservationLayer["apparatus"] | undefined {
  if (aperture === undefined) return undefined;
  let apertureHz: [number, number] | undefined;
  for (const range of aperture.ranges) {
    if (range.kind !== "spectral") continue;
    const multiplier =
      range.unit.toLowerCase() === "khz"
        ? 1000
        : range.unit.toLowerCase() === "hz"
          ? 1
          : undefined;
    if (
      multiplier !== undefined &&
      Number.isFinite(range.start) &&
      Number.isFinite(range.end) &&
      range.start >= 0 &&
      range.end >= range.start
    ) {
      apertureHz = [range.start * multiplier, range.end * multiplier];
      break;
    }
  }
  const notes = clampText(sanitizer.sanitizeString(aperture.description), 2048);
  if (apertureHz === undefined && notes.length === 0) return undefined;
  return {
    ...(apertureHz === undefined ? {} : { aperture_hz: apertureHz }),
    ...(notes.length > 0 ? { notes } : {}),
  };
}

function buildLegacyDigests(record: MatterRecord): AuditumLegacyDigest[] {
  const integrity = extractVerifiedSha256(record.integrity);
  if (integrity === undefined) return [];
  return [
    {
      alg: "sha-256",
      digest: integrity.sha256,
      canonicalization: `masa-${record.masaVersion}`,
    },
  ];
}

function extractVerifiedSha256(
  qualified: Representation["integrity"] | MatterRecord["integrity"],
): { sha256: string; byteLength?: number; verified: boolean } | undefined {
  if (qualified.state !== "known" || !isJsonObject(qualified.value)) {
    return undefined;
  }
  const algorithm = readString(qualified.value, "algorithm")?.toLowerCase();
  const digest = readString(qualified.value, "digest")?.toLowerCase();
  if (
    (algorithm !== "sha-256" && algorithm !== "sha256") ||
    digest === undefined ||
    !SHA256_HEX_PATTERN.test(digest)
  ) {
    return undefined;
  }
  const rawByteLength = qualified.value.byteLength;
  const byteLength =
    typeof rawByteLength === "number" &&
    Number.isSafeInteger(rawByteLength) &&
    rawByteLength >= 0
      ? rawByteLength
      : undefined;
  const status = readString(qualified.value, "status");
  return {
    sha256: digest,
    ...(byteLength === undefined ? {} : { byteLength }),
    verified: status === "verified",
  };
}

function mapQualifiedValue(
  qualified: Observation["value"],
  sanitizer: SanitizationTracker,
): { value?: JsonValue; valueStatus: AuditumValueStatus; absenceReason?: string } {
  switch (qualified.state) {
    case "known":
      return {
        value: sanitizer.sanitizeValue(qualified.value),
        valueStatus: "known",
      };
    case "unknown":
      return {
        valueStatus: "unknown",
        absenceReason: clampText(sanitizer.sanitizeString(qualified.reason), 1024) || "Unknown value.",
      };
    case "withheld":
      return {
        valueStatus: "withheld",
        absenceReason: clampText(sanitizer.sanitizeString(qualified.reason), 1024) || "Withheld by policy.",
      };
    case "unavailable":
      return {
        valueStatus: "unavailable",
        absenceReason: clampText(sanitizer.sanitizeString(qualified.reason), 1024) || "Unavailable.",
      };
    case "deleted":
      return {
        valueStatus: "unavailable",
        absenceReason: clampText(sanitizer.sanitizeString(qualified.reason), 1024) || "Deleted.",
      };
    case "not_applicable":
      return { valueStatus: "not_applicable" };
  }
}

function mapObservationEpistemicBasis(
  status: Observation["epistemicStatus"],
): AuditumClaimBasis {
  switch (status) {
    case "measured":
      return "measured";
    case "reported":
      return "observed";
    case "derived":
    case "inferred":
      return "inferred";
    case "interpreted":
      return "interpreted";
    case "speculative":
      return "speculative";
    case "undetermined":
    case undefined:
      return "undetermined";
  }
}

function mapRegionBasis(basis: Region["basis"]): AuditumClaimBasis {
  switch (basis) {
    case "temporal":
    case "spectral":
    case "spatial":
      return "measured";
    case "causal":
      return "inferred";
    case "semantic":
    case "morphological":
      return "interpreted";
    case "custom":
      return "undetermined";
  }
}

function mapReversibility(
  reversibility: OperationReceipt["reversibility"],
): AuditumReversibility {
  switch (reversibility) {
    case "reversible":
      return "reversible";
    case "interface_reversible":
    case "compensatable":
      return "lossy";
    case "irreversible":
      return "irreversible";
    case "undetermined":
      return "unknown";
  }
}

function toAuditumActor(
  actor: Actor | undefined,
  fallbackId: string,
  sanitizer: SanitizationTracker,
): AuditumActor {
  const id = clampText(actor?.id ?? fallbackId, 512) || "urn:masa:actor:unknown";
  const label =
    actor?.name?.state === "known" && typeof actor.name.value === "string"
      ? clampText(sanitizer.sanitizeString(actor.name.value), 256)
      : undefined;
  let type: AuditumActorType = "model";
  switch (actor?.actorKind) {
    case "human":
      type = "human";
      break;
    case "community":
    case "organization":
      type = "ensemble";
      break;
    case "instrument":
      type = "sensor";
      break;
    case "model":
    case "software":
    case "agent":
    case undefined:
      type = "model";
      break;
  }
  return {
    type,
    id,
    ...(label === undefined || label.length === 0 ? {} : { label }),
  };
}

function toAnalyticalAuditumActor(
  actor: Actor | undefined,
  fallbackId: string,
  sanitizer: SanitizationTracker,
): AuditumActor {
  const mapped = toAuditumActor(actor, fallbackId, sanitizer);
  if (actor?.actorKind === "instrument") {
    return mapped;
  }
  return mapped;
}

function toWindowMsRange(
  window: { kind: string; unit: string; start: number; end: number },
): [number, number] | undefined {
  if (window.kind !== "temporal") return undefined;
  return convertTemporalBoundsToMs(window.start, window.end, window.unit);
}

function toRegionMsRange(region: Region): [number, number] | undefined {
  if (region.basis !== "temporal") return undefined;
  const start = region.bounds.start;
  const end = region.bounds.end;
  const unit = readString(region.bounds, "unit") ?? "s";
  if (typeof start !== "number" || typeof end !== "number") return undefined;
  return convertTemporalBoundsToMs(start, end, unit);
}

function convertTemporalBoundsToMs(
  start: number,
  end: number,
  unit: string,
): [number, number] | undefined {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start) {
    return undefined;
  }
  const normalizedUnit = unit.trim().toLowerCase();
  if (normalizedUnit === "ms" || normalizedUnit === "millisecond" || normalizedUnit === "milliseconds") {
    return [start, end];
  }
  if (normalizedUnit === "s" || normalizedUnit === "sec" || normalizedUnit === "second" || normalizedUnit === "seconds") {
    return [start * 1000, end * 1000];
  }
  return undefined;
}

function resolveReceiptParentIds(
  receipt: OperationReceipt,
  layerIdByEntityId: ReadonlyMap<string, AuditumSha256Ref>,
  genesisId: AuditumSha256Ref,
): AuditumSha256Ref[] {
  const resolved = new Set<AuditumSha256Ref>();
  for (const inputId of receipt.inputs) {
    const parentLayerId = layerIdByEntityId.get(inputId);
    if (parentLayerId !== undefined) {
      resolved.add(parentLayerId);
    }
  }
  if (resolved.size === 0) {
    resolved.add(genesisId);
  }
  return [...resolved];
}

function computeDagHeadIds(layers: readonly AuditumLayerEntry[]): AuditumSha256Ref[] {
  const referencedParents = new Set<AuditumSha256Ref>();
  for (const entry of layers) {
    for (const parentId of entry.layer.parent_ids) {
      referencedParents.add(parentId);
    }
  }
  const heads = layers
    .map((entry) => entry.id)
    .filter((layerId) => !referencedParents.has(layerId));
  return heads.length > 0 ? heads : [layers[0]!.id];
}

function createLayerEntry<T extends AuditumLayer>(layer: T): AuditumLayerEntry<T> {
  const canonicalJson = canonicalizeAuditumJson(layer);
  const id: AuditumSha256Ref = `sha256:${sha256HexUtf8(canonicalJson)}`;
  return { id, layer, canonicalJson };
}

function hasAlternativeClaims(claims: readonly Claim[]): boolean {
  return claims.some((claim) => (claim.alternativeClaimRefs?.length ?? 0) > 0);
}

function isAuditumExport(
  value: MatterRecord | MasaAuditumRecordExport,
): value is MasaAuditumRecordExport {
  return (
    isJsonObject(value) &&
    value.profile === MASA_AUDITUM_PROFILE_ID &&
    typeof value.genesisId === "string" &&
    Array.isArray(value.layers)
  );
}

function isPortableLogicalId(value: string): boolean {
  const trimmed = value.trim();
  return (
    trimmed.length > 0 &&
    trimmed.length <= 512 &&
    !isUnsafeLocatorString(trimmed)
  );
}

function isUnsafeLocatorString(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) return false;
  if (isUnsafeFilesystemLocator(trimmed) || INLINE_PATH_PATTERN.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol.toLowerCase() === "file:") return true;
    if (parsed.username !== "" || parsed.password !== "") return true;
    if (parsed.hostname !== "" && isNonPublicHostname(parsed.hostname)) return true;
    for (const key of parsed.searchParams.keys()) {
      if (isCredentialParameterKey(key)) return true;
    }
    return false;
  } catch {
    return false;
  }
}

class SanitizationTracker {
  redactions = 0;

  sanitizeString(value: string): string {
    if (isUnsafeLocatorString(value)) {
      this.redactions += 1;
      return "[redacted-local-path]";
    }
    return value;
  }

  sanitizeValue(value: unknown): JsonValue {
    if (value === null || typeof value === "boolean") {
      return value;
    }
    if (typeof value === "number") {
      if (!Number.isFinite(value)) return null;
      return Object.is(value, -0) ? 0 : value;
    }
    if (typeof value === "string") {
      return this.sanitizeString(value);
    }
    if (Array.isArray(value)) {
      return value.map((item) => this.sanitizeValue(item));
    }
    if (isJsonObject(value)) {
      return this.sanitizeObject(value);
    }
    return String(value);
  }

  sanitizeObject(record: Record<string, unknown>): Record<string, JsonValue> {
    const output: Record<string, JsonValue> = {};
    for (const key of Object.keys(record).sort(compareUtf16)) {
      const child = record[key];
      if (child === undefined) continue;
      if (isSecretConfigurationKey(key) || isCredentialParameterKey(key)) {
        this.redactions += 1;
        continue;
      }
      if (typeof child === "number" && !Number.isFinite(child)) {
        this.redactions += 1;
        continue;
      }
      if (typeof child === "string" && isUnsafeLocatorString(child)) {
        this.redactions += 1;
        continue;
      }
      output[key] = this.sanitizeValue(child);
    }
    return output;
  }
}

function normalizeUtcTimestamp(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (RFC3339_UTC_PATTERN.test(trimmed)) {
    return trimmed;
  }
  const parsed = Date.parse(trimmed);
  if (Number.isFinite(parsed)) {
    const iso = new Date(parsed).toISOString();
    if (RFC3339_UTC_PATTERN.test(iso)) {
      return iso;
    }
  }
  return fallback;
}

function clampText(value: string, maxLength: number): string {
  const trimmed = value.trim();
  return trimmed.length <= maxLength ? trimmed : trimmed.slice(0, maxLength);
}

function uniqueStrings<T extends string = string>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

function assertSha256Ref(value: string, label: string): void {
  if (!SHA256_REF_PATTERN.test(value)) {
    throw new RangeError(`MASA_AUDITUM_INVALID_DIGEST: Invalid ${label}.`);
  }
}

function compareUtf16(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function assertNoLoneSurrogates(text: string): void {
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = index + 1 < text.length ? text.charCodeAt(index + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        index += 1;
        continue;
      }
      throw new RangeError("AUDITUM_JCS_LONE_SURROGATE: Unpaired high surrogate.");
    }
    if (unit >= 0xdc00 && unit <= 0xdfff) {
      throw new RangeError("AUDITUM_JCS_LONE_SURROGATE: Unpaired low surrogate.");
    }
  }
}

function serializeJcs(value: unknown, ancestors: Set<object>, depth: number): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new RangeError("AUDITUM_JCS_NON_FINITE: Non-finite numbers are prohibited in JCS.");
    }
    return JSON.stringify(Object.is(value, -0) ? 0 : value);
  }
  if (typeof value === "string") {
    assertNoLoneSurrogates(value);
    return JSON.stringify(value);
  }
  if (typeof value !== "object") {
    throw new TypeError(`AUDITUM_JCS_UNSUPPORTED_TYPE: Cannot canonicalize ${typeof value}.`);
  }
  if (depth >= MAX_JCS_DEPTH) {
    throw new RangeError(`AUDITUM_JCS_DEPTH: Exceeded max nesting depth ${MAX_JCS_DEPTH}.`);
  }
  if (ancestors.has(value)) {
    throw new TypeError("AUDITUM_JCS_CYCLE: Circular reference detected.");
  }
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      const items = value.map((item) => serializeJcs(item, ancestors, depth + 1));
      return `[${items.join(",")}]`;
    }
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).filter((key) => obj[key] !== undefined).sort(compareUtf16);
    const members: string[] = [];
    for (const key of keys) {
      assertNoLoneSurrogates(key);
      members.push(`${JSON.stringify(key)}:${serializeJcs(obj[key], ancestors, depth + 1)}`);
    }
    return `{${members.join(",")}}`;
  } finally {
    ancestors.delete(value);
  }
}

function encodeUtf8(text: string): Uint8Array {
  assertNoLoneSurrogates(text);
  const bytes: number[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const codePoint = text.codePointAt(index)!;
    if (codePoint > 0xffff) {
      index += 1;
    }
    if (codePoint <= 0x7f) {
      bytes.push(codePoint);
    } else if (codePoint <= 0x7ff) {
      bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
    } else if (codePoint <= 0xffff) {
      bytes.push(
        0xe0 | (codePoint >> 12),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    } else {
      bytes.push(
        0xf0 | (codePoint >> 18),
        0x80 | ((codePoint >> 12) & 0x3f),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

/** Pure FIPS 180-4 SHA-256 over UTF-8 bytes so `@sonicfield/masa` remains browser-safe. */
function sha256HexUtf8(text: string): string {
  const input = encodeUtf8(text);
  const paddedLength = Math.ceil((input.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(input);
  padded[input.length] = 0x80;

  const view = new DataView(padded.buffer);
  const bitLenHigh = Math.floor(input.length / 0x20000000);
  const bitLenLow = (input.length << 3) >>> 0;
  view.setUint32(paddedLength - 8, bitLenHigh, false);
  view.setUint32(paddedLength - 4, bitLenLow, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3);
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + s1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((word) => word.toString(16).padStart(8, "0"))
    .join("");
}

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}
