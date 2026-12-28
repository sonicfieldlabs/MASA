# Auditum Record adapter (`org.sonicfieldlabs.masa/1`)

Profile identifier: `org.sonicfieldlabs.masa/1`

The Auditum Record bridge in `@sonicfield/masa` projects MASA 0.2.0 `MatterRecord` objects into content-addressed Auditum Record v1.0-draft2 (`auditum.layer/1`, `auditum.disclosure/1`, and `auditum.collection/1`) payloads. It is a mapping, not an equivalence claim: MASA retains its own record ontology, policy evaluation model, and disclosure boundaries.

## Supported versions and profiles

- **MASA input:** `0.2.0` (`core`, `audio`, `listening`, `analysis`, `transformation`, `generation`, `processing`, `observation`, `mapping`, `agent`, `publication`).
- **Auditum Record output:** `auditum.layer/1` (`encounter`, `observation`, `derivation`, `annotation`), `auditum.disclosure/1` (Merkle-isolated private payloads), and `auditum.collection/1` (`corpus`, `constellation`, `session_weave`, `listening_score`) carrying advisory profile `org.sonicfieldlabs.masa/1` (plus `auditum.governance/1` whenever disclosures are emitted).

## Core entity and epistemic mappings

1. **Encounter (`kind: "encounter"`, `parent_ids: []`):** Projects record title, UTC timestamp, audio technical parameters (only when `state: "known"`), and verified representation digests into `media_bindings`. Representations receive portable `media_ref` aliases (`m0`, `m1`, ...) with matching clean manifest `media` descriptors while original MASA URNs stay in `ext["org.sonicfieldlabs.masa/1"]`. When audio bytes are absent, `media_absence` records `"forgotten"`, `"non_audio"`, or `"unavailable"` explicitly; post-capture policy withholding uses `"unavailable"`, reserving `"refused"` strictly for pre-capture refusal.
2. **Disclosure boundaries (`auditum.disclosure/1`):** Non-public claims, private listening pass notes, private actor names, non-public observation values, non-public contexts, and non-public or coordinate-bearing encounter positions are isolated into Merkle-isolated `disclosures` referenced by `sha256:<hex>` on the relevant layer. Public tier events for isolated claims or observations emit `value_status: "withheld"` with an explicit `absence_reason` and omit `value`.
3. **Plural listening passes (`kind: "observation"`):** Each MASA `ListeningPass` becomes its own `observation` layer carrying `aperture_hz`, `blindSpots`, `exclusions`, and claim events. `claim_permissions.heard_allowed` is `true` only when every actor in the pass is human (`human` or `community`); non-human passes set `heard_allowed: false` and never emit `basis: "observed"`.
4. **Analytical measurements and regions (`kind: "observation"`):** MASA `Measurement`, `Region` (temporal segments, grains, spectral/morphological strata), and standalone analytical `Claim` entities emit analytical `observation` layers with `claim_permissions.heard_allowed: false`. Temporal windows and regions anchored to a representation use `time_basis: "media_offset_ms"` with `media_ref`, `start_ms`, `end_ms`, `value_status`, `unit`, and `basis`; unanchored records use `time_basis: "unanchored"`.
5. **Observation-profile streams (`kind: "observation"`):** MASA `Observation` entities emit `time_basis: "utc_iso"` tiers with `heard_allowed: false`. Every non-`known` `value_status` (`unknown`, `withheld`, `unavailable`, `not_applicable`) omits `value` and carries a non-empty `absence_reason`. `epistemicStatus` maps to an admissible basis under `heard_allowed: false` (`measured` -> `measured`, `reported`/`derived`/`inferred` -> `inferred`, `interpreted` -> `interpreted`, `speculative` -> `speculative`, otherwise `undetermined`), preserving exact MASA epistemic labels in `ext["org.sonicfieldlabs.masa/1"]`.
6. **Lineage and processing (`kind: "derivation"`):** Completed or partial `derive`, `transform`, `generate`, `render`, and output-producing `map` receipts emit `derivation` layers with `operation`, `reversibility`, `new_subject` (`true` for `generate`), `source_genesis_ids`, `input_media_refs`, `output_media_refs`, and sanitized `parameters`. Non-performed, refused, failed, or read-only receipts emit `annotation` (`annotation_type: "attestation"`) layers instead of fabricating derivatives.
7. **Relations, mappings, and contexts (`kind: "annotation"`):** MASA `Relation` entries, unresolved `alternativeClaimRefs`, `Mapping` definitions, and `Context` records emit `relation` and `curatorial` annotations chained to the relevant layer IDs.

## Profile extension, identity, and portability boundaries

- `ext["org.sonicfieldlabs.masa/1"]` preserves MASA record IDs, protocol version, schema URI, revision, profiles, entity IDs, determinism metadata, integrity status qualifications, and policy references without embedding private policy prose.
- Every layer and disclosure ID is computed deterministically as `sha256:<hex>` over UTF-8 RFC 8785 JCS bytes (`canonicalizeAuditumJson` / `computeAuditumLayerId` / `computeAuditumDisclosureId`). Record-level `legacy_digests` are emitted only when record integrity is cryptographically verified (`status: "verified"`).
- Portable exports scrub unsafe filesystem locators (`/`, `~`, `file://`, Windows paths, `..` traversals), non-https or non-public host URLs, credential-bearing URLs (`user:pass@`, `?api_key=...`, `?token=...`, etc.), and secret configuration keys across all text fields, parameters, and extensions. Unknown or absent MASA values stay absent; they never become zero.
- Multi-record collections (`masaRecordsToAuditumCollection`) enforce `auditum.collection/1` semantics before return (rejecting absent members under `fail_closed`, conflicting member statuses or reasons, undeclared tie targets, and reversed tie intervals).

## Verification

Unit tests in `packages/core/src/auditum.test.ts` validate RFC 8785 JCS vectors (including sparse arrays), verify emitted layers, disclosures, and collections across all MASA 0.2.0 fixtures against Draft 2020-12 Auditum schemas and `@auditum/core` (`packAuditum`, `verifyAuditumBytes`, `projectAuditum`, `authorizeExport`, `validateCollection`) when available, and assert disclosure isolation, epistemic admissibility, and zero credential or local-path leakage.
