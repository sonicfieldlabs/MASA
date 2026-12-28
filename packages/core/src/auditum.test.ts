import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import type { ValidateFunction } from "ajv";
import type { FormatsPlugin } from "ajv-formats";
import { describe, expect, it } from "vitest";

import {
  AUDITUM_COLLECTION_SCHEMA,
  AUDITUM_LAYER_SCHEMA,
  canonicalizeAuditumJson,
  computeAuditumLayerId,
  MASA_AUDITUM_PROFILE_ID,
  masaRecordsToAuditumCollection,
  masaRecordToAuditum,
} from "./auditum.js";
import type { MatterRecord } from "./generated/index.js";
import { cloneJson } from "./json.js";
import { collectJsonStrings } from "./traversal.js";

const repoRoot = resolve(import.meta.dirname, "../../..");
const examplesDir = resolve(repoRoot, "examples/0.2.0/valid");
const siblingAuditumRoot = resolve(repoRoot, "../auditum-record");
const layerSchemaPath = resolve(siblingAuditumRoot, "schemas/v1/layer.schema.json");
const collectionSchemaPath = resolve(siblingAuditumRoot, "schemas/v1/collection.schema.json");
const jcsVectorsPath = resolve(siblingAuditumRoot, "conformance/jcs-vectors.json");

interface AuditumValidators {
  validateLayer: ValidateFunction;
  validateCollection: ValidateFunction;
}

function loadSiblingAuditumValidators(): AuditumValidators | undefined {
  if (!existsSync(layerSchemaPath) || !existsSync(collectionSchemaPath)) {
    return undefined;
  }
  const ajv = new Ajv2020({
    allErrors: true,
    allowUnionTypes: true,
    coerceTypes: false,
    strict: false,
    validateFormats: true,
  });
  const addFormats = addFormatsModule as unknown as FormatsPlugin;
  addFormats(ajv, {
    formats: ["date-time", "uri"],
    keywords: false,
  });
  const layerSchema = JSON.parse(readFileSync(layerSchemaPath, "utf8")) as object;
  const collectionSchema = JSON.parse(readFileSync(collectionSchemaPath, "utf8")) as object;
  return {
    validateLayer: ajv.compile(layerSchema),
    validateCollection: ajv.compile(collectionSchema),
  };
}

function loadExampleRecord(name: string): MatterRecord {
  return JSON.parse(readFileSync(resolve(examplesDir, name), "utf8")) as MatterRecord;
}

function assertNoLocalPathLeak(value: unknown): void {
  const strings = collectJsonStrings(value);
  for (const { instancePath, value: text } of strings) {
    expect(text, `local path leak at ${instancePath}`).not.toMatch(
      /(?:^file:\/\/|\/(?:Users|home|tmp|private|Volumes)\/|[A-Za-z]:\\Users\\|\.\.\/)/u,
    );
  }
}

function assertLayerSelfContainedInvariants(
  entry: { id: string; layer: { schema: string; kind: string; parent_ids: string[]; created_at: string; ext?: Record<string, unknown> }; canonicalJson: string },
): void {
  expect(entry.layer.schema).toBe(AUDITUM_LAYER_SCHEMA);
  expect(entry.id).toMatch(/^sha256:[0-9a-f]{64}$/);
  const nodeSha = createHash("sha256").update(entry.canonicalJson, "utf8").digest("hex");
  expect(entry.id).toBe(`sha256:${nodeSha}`);
  expect(entry.layer.created_at).toMatch(
    /^(?!0000)[0-9]{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12][0-9]|3[01])T(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](?:\.[0-9]{1,9})?Z$/,
  );
  if (entry.layer.kind === "encounter") {
    expect(entry.layer.parent_ids).toEqual([]);
  } else {
    expect(entry.layer.parent_ids.length).toBeGreaterThanOrEqual(1);
  }
  expect(entry.layer.ext).toBeDefined();
  expect(entry.layer.ext?.[MASA_AUDITUM_PROFILE_ID]).toBeDefined();
  assertNoLocalPathLeak(entry.layer);
}

describe("MASA Auditum Record bridge (org.sonicfieldlabs.masa/1)", () => {
  const validators = loadSiblingAuditumValidators();

  it("loads sibling Draft 2020-12 Auditum schemas when present and rejects invalid payloads", () => {
    if (existsSync(layerSchemaPath) && existsSync(collectionSchemaPath)) {
      expect(validators).toBeDefined();
      // Prove Ajv2020 is genuinely enforcing auditum.layer/1 constraints.
      expect(validators!.validateLayer({ schema: AUDITUM_LAYER_SCHEMA, kind: "encounter" })).toBe(
        false,
      );
      expect(validators!.validateCollection({ schema: AUDITUM_COLLECTION_SCHEMA })).toBe(false);
    }
  });

  it("matches RFC 8785 JCS and SHA-256 vectors", () => {
    // Self-contained golden assertions so tests run cleanly without sibling repos.
    expect(canonicalizeAuditumJson({ z: 1, a: 2, M: 3, "1": 5, _a: 4 })).toBe(
      '{"1":5,"M":3,"_a":4,"a":2,"z":1}',
    );
    expect(canonicalizeAuditumJson({ negZero: -0, floatOne: 1.0 })).toBe(
      '{"floatOne":1,"negZero":0}',
    );
    // UTF-16 code unit ordering: U+1F600 (0xD83D) sorts before U+FB33 (0xFB33).
    expect(canonicalizeAuditumJson({ "\uFB33": "hebrew", "😀": "emoji" })).toBe(
      '{"😀":"emoji","\uFB33":"hebrew"}',
    );
    expect(() => canonicalizeAuditumJson({ bad: Number.NaN })).toThrow(/NON_FINITE/);
    expect(() => canonicalizeAuditumJson("\uD800")).toThrow(/LONE_SURROGATE/);

    if (existsSync(jcsVectorsPath)) {
      const vectorsDoc = JSON.parse(readFileSync(jcsVectorsPath, "utf8")) as {
        vectors: Array<{ id: string; input: unknown; canonical: string; sha256: string }>;
      };
      for (const vector of vectorsDoc.vectors) {
        const canonical = canonicalizeAuditumJson(vector.input);
        expect(canonical, vector.id).toBe(vector.canonical);
        const digest = createHash("sha256").update(canonical, "utf8").digest("hex");
        expect(digest, vector.id).toBe(vector.sha256);
      }
      // Verify computeAuditumLayerId matches jcs-06 encounter vector byte-for-byte.
      const encounterVector = vectorsDoc.vectors.find((v) => v.id === "jcs-06-auditum-encounter-layer");
      expect(encounterVector).toBeDefined();
      expect(computeAuditumLayerId(encounterVector!.input as never)).toBe(
        `sha256:${encounterVector!.sha256}`,
      );
    }
  });

  it("converts every valid MASA 0.2.0 example fixture into schema-valid Auditum layers and a valid collection", () => {
    const exampleFiles = readdirSync(examplesDir)
      .filter((file) => file.endsWith(".masa.json"))
      .sort();
    expect(exampleFiles.length).toBeGreaterThanOrEqual(8);

    const exports = exampleFiles.map((file) => {
      const record = loadExampleRecord(file);
      const exported = masaRecordToAuditum(record);

      expect(exported.profile).toBe(MASA_AUDITUM_PROFILE_ID);
      expect(exported.layers.length).toBeGreaterThanOrEqual(1);
      expect(exported.headIds.length).toBeGreaterThanOrEqual(1);

      const seenLayerIds = new Set<string>();
      for (const entry of exported.layers) {
        assertLayerSelfContainedInvariants(entry);
        // Every parent_id must reference an earlier layer in the DAG.
        for (const parentId of entry.layer.parent_ids) {
          expect(seenLayerIds.has(parentId), `${file} parent ${parentId}`).toBe(true);
        }
        seenLayerIds.add(entry.id);

        if (validators !== undefined) {
          const valid = validators.validateLayer(entry.layer);
          expect(
            valid,
            `${file} ${entry.layer.kind}: ${JSON.stringify(validators.validateLayer.errors)}`,
          ).toBe(true);
        }
      }

      return exported;
    });

    const collection = masaRecordsToAuditumCollection(exports, {
      title: "MASA 0.2.0 reference examples",
      collectionKind: "corpus",
      absentMembers: [
        {
          genesisId: `sha256:${"b".repeat(64)}`,
          status: "withheld",
          absenceReason: "Withheld fixture member for collection absence testing.",
          role: "masa:MatterRecord",
        },
      ],
    });

    expect(collection.schema).toBe(AUDITUM_COLLECTION_SCHEMA);
    expect(collection.profiles).toEqual([MASA_AUDITUM_PROFILE_ID]);
    expect(collection.members).toHaveLength(exports.length + 1);
    assertNoLocalPathLeak(collection);

    if (validators !== undefined) {
      const valid = validators.validateCollection(collection);
      expect(valid, JSON.stringify(validators.validateCollection.errors)).toBe(true);
    }
  });

  it("preserves MASA epistemic distinctions honestly and never fabricates human hearing on machine/analysis observations", () => {
    const record = loadExampleRecord("listening-analysis-audio.masa.json");
    // Add a machine/model actor with a non-human listening pass attempting a "heard" claim
    // and standalone analytical claims across all epistemic modes.
    const augmented = cloneJson(record);
    const modelActorId = "urn:uuid:00000000-0000-4000-8000-000000000999";
    augmented.actors.push({
      id: modelActorId,
      type: "masa:Actor",
      actorKind: "model",
      roles: ["analyzer"],
      name: { state: "known", value: "Spectral classifier" },
      disclosure: "private",
      extensions: {},
    });
    augmented.listeningPasses.push({
      id: "urn:uuid:00000000-0000-4000-8000-000000000599",
      type: "masa:ListeningPass",
      actors: [modelActorId],
      representations: [augmented.representations[0]!.id],
      encounterRef: augmented.encounters[0]!.id,
      apertureRef: augmented.apertures[0]!.id,
      modes: ["machine-spectral"],
      createdAt: "2026-07-27T12:06:00Z",
      outcome: "claims",
      claimRefs: ["urn:uuid:00000000-0000-4000-8000-000000000598"],
      disclosure: "private",
      extensions: {},
    });
    augmented.claims.push(
      {
        id: "urn:uuid:00000000-0000-4000-8000-000000000598",
        type: "masa:Claim",
        kind: "heard",
        about: [augmented.representations[0]!.id],
        basis: [{ ref: augmented.representations[0]!.id, role: "representation" }],
        actor: modelActorId,
        createdAt: "2026-07-27T12:06:00Z",
        content: "Model pass output that must not be promoted to human hearing",
        method: {
          name: "classifier pass",
          version: { state: "known", value: "1.0.0" },
          parameters: {},
        },
        listeningPassRef: "urn:uuid:00000000-0000-4000-8000-000000000599",
        confidence: { status: "assessed", method: "softmax", expression: 0.78, scale: "0..1" },
        uncertainty: ["Uncalibrated classifier score"],
        disclosure: "private",
        extensions: {},
      },
      {
        id: "urn:uuid:00000000-0000-4000-8000-000000000597",
        type: "masa:Claim",
        kind: "interpreted",
        about: [augmented.representations[0]!.id],
        basis: [{ ref: augmented.representations[0]!.id, role: "representation" }],
        actor: modelActorId,
        createdAt: "2026-07-27T12:06:10Z",
        content: "Morphological envelope reads as granular onset",
        method: {
          name: "envelope interpreter",
          version: { state: "known", value: "1.0.0" },
          parameters: {},
        },
        confidence: { status: "not_assessed" },
        uncertainty: [],
        disclosure: "private",
        extensions: {},
      },
    );

    const exported = masaRecordToAuditum(augmented);

    const humanPasses = exported.observations.filter(
      (entry) =>
        entry.layer.ext?.[MASA_AUDITUM_PROFILE_ID]?.entity_kind === "listening_pass" &&
        entry.layer.listener.type === "human",
    );
    expect(humanPasses).toHaveLength(2);
    for (const pass of humanPasses) {
      expect(pass.layer.claim_permissions?.heard_allowed).toBe(true);
      expect(pass.layer.tiers[0]?.events[0]?.basis).toBe("observed");
    }

    const modelPass = exported.observations.find(
      (entry) =>
        entry.layer.ext?.[MASA_AUDITUM_PROFILE_ID]?.listening_pass_id ===
        "urn:uuid:00000000-0000-4000-8000-000000000599",
    );
    expect(modelPass).toBeDefined();
    expect(modelPass!.layer.listener.type).toBe("model");
    expect(modelPass!.layer.claim_permissions?.heard_allowed).toBe(false);
    // Machine claim with kind "heard" must be downgraded, never emitted as human hearing.
    expect(modelPass!.layer.tiers[0]?.events[0]?.basis).toBe("inferred");
    expect(modelPass!.layer.tiers[0]?.events[0]?.confidence).toBe(0.78);
    expect(modelPass!.layer.tiers[0]?.events[0]?.confidence_kind).toBe("uncalibrated_score");

    const analyticalObs = exported.observations.find(
      (entry) => entry.layer.ext?.[MASA_AUDITUM_PROFILE_ID]?.entity_kind === "analysis",
    );
    expect(analyticalObs).toBeDefined();
    expect(analyticalObs!.layer.claim_permissions?.heard_allowed).toBe(false);
    expect(analyticalObs!.layer.time_basis).toBe("media_offset_ms");
    expect(analyticalObs!.layer.media_ref).toBe("m0");

    const measurementTier = analyticalObs!.layer.tiers.find((t) => t.name === "measurements");
    expect(measurementTier?.events[0]).toMatchObject({
      label: "declared duration",
      start_ms: 0,
      end_ms: 1000,
      value: 1,
      value_status: "known",
      unit: "s",
      basis: "measured",
    });

    const regionTier = analyticalObs!.layer.tiers.find((t) => t.name === "regions");
    expect(regionTier?.events[0]).toMatchObject({
      start_ms: 0,
      end_ms: 1000,
      value_status: "known",
      unit: "s",
      basis: "measured",
    });

    const claimsTier = analyticalObs!.layer.tiers.find((t) => t.name === "claims");
    expect(claimsTier?.events[0]?.basis).toBe("interpreted");

    if (validators !== undefined) {
      for (const entry of exported.layers) {
        expect(
          validators.validateLayer(entry.layer),
          JSON.stringify(validators.validateLayer.errors),
        ).toBe(true);
      }
    }
  });

  it("maps temporal regions/grains with media_offset_ms and falls back to unanchored when untimed", () => {
    const processing = loadExampleRecord("processing.masa.json");
    const processingExport = masaRecordToAuditum(processing);

    const regionObs = processingExport.observations.find(
      (entry) => entry.layer.ext?.[MASA_AUDITUM_PROFILE_ID]?.entity_kind === "analysis",
    );
    expect(regionObs).toBeDefined();
    expect(regionObs!.layer.time_basis).toBe("media_offset_ms");
    expect(regionObs!.layer.media_ref).toBe("m0");
    expect(regionObs!.layer.tiers[0]?.events[0]).toMatchObject({
      start_ms: 250,
      end_ms: 750,
      value_status: "known",
      unit: "s",
      basis: "measured",
    });

    // Derivation layer from matter.granulate receipt
    expect(processingExport.derivations).toHaveLength(1);
    const granulate = processingExport.derivations[0]!.layer;
    expect(granulate.operation).toBe("matter.granulate");
    expect(granulate.reversibility).toBe("irreversible");
    expect(granulate.new_subject).toBe(false);
    expect(granulate.source_genesis_ids).toEqual([processingExport.genesisId]);
    expect(granulate.input_media_refs).toEqual(["m0"]);
    expect(granulate.output_media_refs).toEqual(["m1"]);
    expect(granulate.parameters).toHaveProperty("grain");
    expect(granulate.ext?.[MASA_AUDITUM_PROFILE_ID]).toMatchObject({
      record_id: processing.id,
      effect_class: "derive",
      final_status: "completed",
    });

    // Now test an untimed/non-temporal region -> time_basis must be "unanchored" with no media_ref.
    const untimed = cloneJson(processing);
    untimed.regions[0] = {
      ...untimed.regions[0]!,
      basis: "morphological",
      bounds: { stratum: "mid-band", density: "sparse" },
    };
    const untimedExport = masaRecordToAuditum(untimed);
    const untimedObs = untimedExport.observations.find(
      (entry) => entry.layer.ext?.[MASA_AUDITUM_PROFILE_ID]?.entity_kind === "analysis",
    );
    expect(untimedObs!.layer.time_basis).toBe("unanchored");
    expect(untimedObs!.layer.media_ref).toBeUndefined();
    expect(untimedObs!.layer.tiers[0]?.events[0]?.basis).toBe("interpreted");
    expect(untimedObs!.layer.tiers[0]?.events[0]?.start_ms).toBeUndefined();
  });

  it("maps generation receipts with new_subject: true and prompt_sha256, and never fabricates derivations for not_performed receipts", () => {
    const generation = loadExampleRecord("generation.masa.json");
    const genExport = masaRecordToAuditum(generation);
    expect(genExport.derivations).toHaveLength(1);
    const genLayer = genExport.derivations[0]!.layer;
    expect(genLayer.operation).toBe("matter.generate");
    expect(genLayer.new_subject).toBe(true);
    expect(genLayer.prompt_sha256).toBe(
      createHash("sha256").update("bounded local fixture", "utf8").digest("hex"),
    );

    const mapping = loadExampleRecord("mapping.masa.json");
    const mapExport = masaRecordToAuditum(mapping);
    // mapping.masa.json has finalStatus: "not_performed" and outputs: [] -> attestation, not derivation!
    expect(mapExport.derivations).toHaveLength(0);
    const attestation = mapExport.annotations.find(
      (entry) => entry.layer.annotation_type === "attestation",
    );
    expect(attestation).toBeDefined();
    expect(attestation!.layer.evaluations?.[0]).toMatchObject({
      metric: "matter.map:finalStatus",
      value: "not_performed",
    });

    // External observations preserve freshness staleness & heard_allowed: false
    const extObs = mapExport.observations.find(
      (entry) => entry.layer.ext?.[MASA_AUDITUM_PROFILE_ID]?.entity_kind === "observations",
    );
    expect(extObs).toBeDefined();
    expect(extObs!.layer.time_basis).toBe("utc_iso");
    expect(extObs!.layer.claim_permissions?.heard_allowed).toBe(false);
    expect(extObs!.layer.tiers[0]?.events[0]?.uncertainty).toContain("freshness:stale");
  });

  it("strips local filesystem paths, file:// URIs, private URLs, and secret keys from all exported layers", () => {
    const record = cloneJson(loadExampleRecord("transformation.masa.json"));
    record.title = "Transform of /Users/alice/private/take1.wav";
    record.representations[0]!.locator = {
      state: "known",
      value: "file:///Users/alice/private/take1.wav",
    };
    if (record.history.mode === "embedded") {
      record.history.events[0]!.parameters = {
        ...record.history.events[0]!.parameters,
        inputFile: "/Users/alice/private/take1.wav",
        windowsPath: "C:\\Users\\bob\\audio.wav",
        relativeEscape: "../secret/file.wav",
        apiKey: "sk-live-secret-value-1234567890",
        accessToken: "secret-token-value",
        localEndpoint: "https://user:pass@localhost:8888/internal",
        safeGainDb: -3,
      };
      record.history.events[0]!.warnings = [
        "Temporary scratch file at file:///tmp/render-01.wav was discarded",
      ];
    }

    const exported = masaRecordToAuditum(record);
    expect(exported.redactedLocators).toBeGreaterThanOrEqual(7);

    const serialized = JSON.stringify(exported.layers);
    expect(serialized).not.toContain("/Users/alice");
    expect(serialized).not.toContain("file://");
    expect(serialized).not.toContain("C:\\\\Users\\\\bob");
    expect(serialized).not.toContain("../secret");
    expect(serialized).not.toContain("sk-live-secret");
    expect(serialized).not.toContain("secret-token-value");
    expect(serialized).not.toContain("user:pass@localhost");
    // Safe parameters survive intact.
    expect(exported.derivations[0]?.layer.parameters?.safeGainDb).toBe(-3);

    if (validators !== undefined) {
      for (const entry of exported.layers) {
        expect(
          validators.validateLayer(entry.layer),
          JSON.stringify(validators.validateLayer.errors),
        ).toBe(true);
      }
    }
  });

  it("builds supersession ties across records in auditum.collection/1", () => {
    const first = cloneJson(loadExampleRecord("minimal-record.masa.json"));
    const second = cloneJson(first);
    second.id = "urn:uuid:00000000-0000-4000-8000-000000000099";
    second.revision = 2;
    second.supersedes = first.id;
    second.createdAt = "2026-07-27T13:00:00Z";

    const collection = masaRecordsToAuditumCollection([first, second], {
      collectionKind: "constellation",
    });

    expect(collection.collection_kind).toBe("constellation");
    expect(collection.members).toHaveLength(2);
    expect(collection.ties).toHaveLength(1);
    expect(collection.ties?.[0]?.relation_type).toBe("masa:supersedes");
    expect(collection.ties?.[0]?.from_genesis_id).toBe(collection.members[1]?.genesis_id);
    expect(collection.ties?.[0]?.to_genesis_id).toBe(collection.members[0]?.genesis_id);

    if (validators !== undefined) {
      expect(
        validators.validateCollection(collection),
        JSON.stringify(validators.validateCollection.errors),
      ).toBe(true);
    }
  });
});
