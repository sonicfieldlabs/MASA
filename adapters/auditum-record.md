# Auditum Record adapter (`org.sonicfieldlabs.masa/1`)

Profile identifier: `org.sonicfieldlabs.masa/1`

The Auditum Record bridge in `@sonicfield/masa` projects MASA 0.2.0 `MatterRecord` objects into content-addressed Auditum Record v1.0-draft2 (`auditum.layer/1` and `auditum.collection/1`) payloads. It is a mapping, not an equivalence claim: MASA retains its own record ontology, policy evaluation model, and disclosure boundaries.

## Supported versions and profiles

- **MASA input:** `0.2.0` (`core`, `audio`, `listening`, `analysis`, `transformation`, `generation`, `processing`, `observation`, `mapping`, `agent`, `publication`).
- **Auditum Record output:** `auditum.layer/1` (`encounter`, `observation`, `derivation`, `annotation`) and `auditum.collection/1` (`corpus`, `constellation`, `session_weave`, `listening_score`) carrying advisory profile `org.sonicfieldlabs.masa/1`.

## Core entity and epistemic mappings

1. **Encounter (`kind: "encounter"`, `parent_ids: []`):** Projects record title, encounter question, UTC timestamp, audio technical parameters (only when `state: "known"`), and verified representation digests into `media_bindings`. Representations receive portable `media_ref` aliases (`m0`, `m1`, ...) while their original MASA URNs stay in `ext["org.sonicfieldlabs.masa/1"]`. When audio bytes are absent, `media_absence` records `"forgotten"`, `"refused"`, `"non_audio"`, or `"unavailable"` explicitly.
2. **Plural listening passes (`kind: "observation"`):** Each MASA `ListeningPass` becomes its own `observation` layer carrying `aperture_hz`, `blindSpots`, `exclusions`, and claim events. `claim_permissions.heard_allowed` is `true` only when every actor in the pass is human (`human` or `community`); non-human passes set `heard_allowed: false` and never emit `"observed"` human hearing claims.
3. **Analytical measurements and regions (`kind: "observation"`):** MASA `Measurement`, `Region` (temporal segments, grains, spectral/morphological strata), and standalone analytical `Claim` entities emit analytical `observation` layers with `claim_permissions.heard_allowed: false`. Temporal windows and regions anchored to a representation use `time_basis: "media_offset_ms"` with `media_ref`, `start_ms`, `end_ms`, `value_status`, `unit`, and `basis`; unanchored records use `time_basis: "unanchored"`.
4. **Observation-profile streams (`kind: "observation"`):** MASA `Observation` entities emit `time_basis: "utc_iso"` tiers with `heard_allowed: false`, mapping qualified value states to `value_status` + `absence_reason`, preserving freshness/health caveats in `uncertainty`, and mapping `epistemicStatus` (`measured` -> `measured`, `reported` -> `observed`, `derived`/`inferred` -> `inferred`, `interpreted` -> `interpreted`, `speculative` -> `speculative`, otherwise `undetermined`).
5. **Lineage and processing (`kind: "derivation"`):** Completed or partial `derive`, `transform`, `generate`, `render`, and output-producing `map` receipts emit `derivation` layers with `operation`, `reversibility`, `new_subject` (`true` for `generate`), `source_genesis_ids`, `input_media_refs`, `output_media_refs`, and sanitized `parameters`. Non-performed, refused, failed, or read-only receipts emit `annotation` (`annotation_type: "attestation"`) layers instead of fabricating derivatives.
6. **Relations, mappings, and contexts (`kind: "annotation"`):** MASA `Relation` entries, unresolved `alternativeClaimRefs`, `Mapping` definitions, and `Context` records emit `relation` and `curatorial` annotations chained to the relevant layer IDs.

## Profile extension, identity, and portability boundaries

- `ext["org.sonicfieldlabs.masa/1"]` preserves MASA record IDs, protocol version, schema URI, revision, profiles, entity IDs, determinism metadata, and policy references without embedding private policy prose.
- Every layer ID is computed deterministically as `sha256:<hex>` over UTF-8 RFC 8785 JCS bytes (`canonicalizeAuditumJson` / `computeAuditumLayerId`), and record-level verified SHA-256 digests are carried in `legacy_digests`.
- Portable exports strip unsafe filesystem locators (`/`, `~`, `file://`, Windows paths, `..` traversals), non-public hostnames in URLs, and secret/credential configuration keys before canonicalization. Unknown or absent MASA values stay absent (`value_status` + `absence_reason`); they never become zero.
- Multi-record collections (`masaRecordsToAuditumCollection`) emit `auditum.collection/1` with `head_ids`, `supersedes` ties, and explicit absent-member records under `missing_member_policy: "surface_absence"`.

## Verification

Unit tests in `packages/core/src/auditum.test.ts` validate RFC 8785 JCS vectors, verify emitted `auditum.layer/1` and `auditum.collection/1` outputs across all MASA 0.2.0 fixtures against Draft 2020-12 Auditum schemas, and assert epistemic honesty (`heard_allowed: false` on analytical/machine layers) and zero local-path or secret leakage.
