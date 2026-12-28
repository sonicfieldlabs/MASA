export type {
  BundleManifest,
  Capability,
  CapabilitySet,
  MatterRecord,
  OperationReceipt,
} from "./generated/index.js";
export { protocolResources, referenceCapabilitySet } from "./generated/protocol-resources.js";
export {
  MASA_PROTOCOL_VERSION,
  MASA_REFERENCE_IMPLEMENTATION_VERSION,
} from "./generated/version.js";
export {
  acyclicRelationOrientations,
  acyclicRelationPredicates,
  lineageRelationDirections,
  relationRegistry,
} from "./generated/ontology.js";

export type { Diagnostic, DiagnosticSeverity, ValidationResult } from "./diagnostics.js";
export {
  compareDiagnostics,
  hasErrorDiagnostics,
  sortDiagnostics,
} from "./diagnostics.js";
export type { MasaId } from "./id.js";
export { generateId } from "./id.js";
export type {
  LineageDirection,
  LineageTrace,
  LineageTraceNode,
  LineageTraceOptions,
} from "./lineage.js";
export { LineageTraceError, traceLineage } from "./lineage.js";
export type { JsonPrimitive, JsonValue } from "./json.js";
export {
  cloneJson,
  escapeJsonPointerSegment,
  parseJsonStrict,
  stableStringify,
  StrictJsonError,
} from "./json.js";
export type {
  DuplicateIdentity,
  IndexedEntity,
  RecordEntityCollection,
  RecordIndex,
  RecordSummary,
} from "./index-record.js";
export {
  indexRecord,
  RECORD_ENTITY_COLLECTIONS,
  summarizeRecord,
} from "./index-record.js";
export type {
  ProjectionNotice,
  PublicProjectionOptions,
  PublicProjectionReport,
  PublicProjectionResult,
} from "./public-projection.js";
export {
  createPublicProjection,
  isCredentialParameterKey,
  isNonPublicHostname,
  isPrivateHostname,
  isSecretConfigurationKey,
  isUnsafeFilesystemLocator,
  PublicProjectionError,
} from "./public-projection.js";
export type { JsonVisit, JsonVisitor } from "./traversal.js";
export {
  asJsonArray,
  collectJsonStrings,
  isJsonObject,
  readString,
  readStringArray,
  walkJson,
} from "./traversal.js";
export type {
  AuditumAbsenceKind,
  AuditumAbsenceRecord,
  AuditumActor,
  AuditumActorType,
  AuditumAnnotationEvaluation,
  AuditumAnnotationLayer,
  AuditumAnnotationRelation,
  AuditumAnnotationType,
  AuditumClaimBasis,
  AuditumClaimPermissions,
  AuditumCollection,
  AuditumCollectionKind,
  AuditumCollectionMember,
  AuditumCollectionMove,
  AuditumCollectionTie,
  AuditumConfidenceKind,
  AuditumDerivationLayer,
  AuditumDisclosure,
  AuditumDisclosureCategory,
  AuditumDisclosureEntry,
  AuditumEncounterLayer,
  AuditumLayer,
  AuditumLayerBase,
  AuditumLayerEntry,
  AuditumLegacyDigest,
  AuditumMediaBinding,
  AuditumMediaEntry,
  AuditumObservationLayer,
  AuditumPassTelemetry,
  AuditumRedactionHint,
  AuditumReversibility,
  AuditumSha256Ref,
  AuditumTier,
  AuditumTierEvent,
  AuditumTimeBasis,
  AuditumValueStatus,
  MasaAuditumAbsentMember,
  MasaAuditumCollectionOptions,
  MasaAuditumConversionOptions,
  MasaAuditumRecordExport,
} from "./auditum.js";
export {
  AUDITUM_COLLECTION_SCHEMA,
  AUDITUM_DISCLOSURE_SCHEMA,
  AUDITUM_GOVERNANCE_PROFILE_ID,
  AUDITUM_LAYER_SCHEMA,
  canonicalizeAuditumJson,
  computeAuditumDisclosureId,
  computeAuditumLayerId,
  MASA_AUDITUM_PROFILE_ID,
  masaRecordsToAuditumCollection,
  masaRecordToAuditum,
} from "./auditum.js";
