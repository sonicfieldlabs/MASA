import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormatsModule from "ajv-formats";
import type { ValidateFunction } from "ajv";
import type { FormatsPlugin } from "ajv-formats";
import { describe, expect, it } from "vitest";

import {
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
  type MasaAuditumRecordExport,
} from "./auditum.js";
import type { MatterRecord } from "./generated/index.js";
import { cloneJson } from "./json.js";
import { collectJsonStrings } from "./traversal.js";

const repoRoot = resolve(import.meta.dirname, "../../..");
const examplesDir = resolve(repoRoot, "examples/0.2.0/valid");
const siblingAuditumRoot = resolve(repoRoot, "../auditum-record");
const layerSchemaPath = resolve(siblingAuditumRoot, "schemas/v1/layer.schema.json");
const collectionSchemaPath = resolve(siblingAuditumRoot, "schemas/v1/collection.schema.json");
const disclosureSchemaPath = resolve(siblingAuditumRoot, "schemas/v1/disclosure.schema.json");
const jcsVectorsPath = resolve(siblingAuditumRoot, "conformance/jcs-vectors.json");
const configuredAuditumCorePath = process.env.AUDITUM_CORE_PATH;
const auditumCorePath =
  configuredAuditumCorePath ??
  resolve(siblingAuditumRoot, "packages/auditum-ts/src/index.ts");

interface AuditumValidators {
  validateLayer: ValidateFunction;
  validateCollection: ValidateFunction;
  validateDisclosure: ValidateFunction;
}

interface AuditumCoreModule {
  packAuditum: (input: Record<string, unknown>) => Promise<Uint8Array>;
  verifyAuditumBytes: (
    bytes: Uint8Array,
  ) => Promise<{ valid: boolean; errors: Array<{ code: string; message: string; path?: string }> }>;
  projectAuditum: (
    bytes: Uint8Array,
    options: Record<string, unknown>,
  ) => Promise<{ bytes: Uint8Array; strippedDisclosureIds: string[] }>;
  unpackAuditum: (
    bytes: Uint8Array,
  ) => Promise<{ entries: Map<string, Uint8Array>; disclosures: Map<string, unknown> }>;
  authorizeExport: (bytes: Uint8Array, ctx: Record<string, unknown>) => Promise<boolean>;
  validateCollection: (doc: unknown) => unknown;
}

function loadSiblingAuditumValidators(): AuditumValidators | undefined {
  if (
    !existsSync(layerSchemaPath) ||
    !existsSync(collectionSchemaPath) ||
    !existsSync(disclosureSchemaPath)
  ) {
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
  const disclosureSchema = JSON.parse(readFileSync(disclosureSchemaPath, "utf8")) as object;
  return {
    validateLayer: ajv.compile(layerSchema),
    validateCollection: ajv.compile(collectionSchema),
    validateDisclosure: ajv.compile(disclosureSchema),
  };
}

async function loadAuditumCore(): Promise<AuditumCoreModule | undefined> {
  if (!existsSync(auditumCorePath)) {
    if (configuredAuditumCorePath !== undefined) {
      throw new Error(`Configured AUDITUM_CORE_PATH does not exist: ${configuredAuditumCorePath}`);
    }
    return undefined;
  }
  return (await import(pathToFileURL(auditumCorePath).href)) as AuditumCoreModule;
}

function loadExampleRecord(name: string): MatterRecord {
  return JSON.parse(readFileSync(resolve(examplesDir, name), "utf8")) as MatterRecord;
}

function assertNoLocalPathOrSecretLeak(value: unknown): void {
  const strings = collectJsonStrings(value);
  for (const { instancePath, value: text } of strings) {
    expect(text, `local path leak at ${instancePath}`).not.toMatch(
      /(?:^file:\/\/|\/(?:Users|home|tmp|private|Volumes)\/|[A-Za-z]:\\Users\\|\.\.\/)/u,
    );
    expect(text, `credential leak at ${instancePath}`).not.toMatch(
      /(?:user:pass@|api_key=|apiKey=|sk-live-|secret-token|TOPSECRET)/iu,
    );
  }
}

function assertLayerSelfContainedInvariants(entry: {
  id: string;
  layer: {
    schema: string;
    kind: string;
    parent_ids: string[];
    created_at: string;
    ext?: Record<string, unknown>;
  };
  canonicalJson: string;
}): void {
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
  expect(entry.layer.ext?.[MASA_AUDITUM_PROFILE_ID]).toBeDefined();
  assertNoLocalPathOrSecretLeak(entry.layer);
}

async function packAndVerifyWithAuditumCore(
  core: AuditumCoreModule,
  exported: MasaAuditumRecordExport,
): Promise<Uint8Array> {
  const bytes = await core.packAuditum({
    profiles: [...exported.profiles],
    requiredProfiles: [],
    logicalIds: [...exported.logicalIds],
    projection: "full",
    genesisId: exported.genesisId,
    headIds: [...exported.headIds],
    media: [...exported.media],
    layers: exported.layers.map((entry) => entry.layer),
    disclosures: exported.disclosures.map((entry) => entry.disclosure),
  });
  const verified = await core.verifyAuditumBytes(bytes);
  expect(verified.valid, JSON.stringify(verified.errors)).toBe(true);
  return bytes;
}

describe("MASA Auditum Record bridge (org.sonicfieldlabs.masa/1)", () => {
  const validators = loadSiblingAuditumValidators();

  it("loads sibling Draft 2020-12 Auditum schemas when present and rejects invalid payloads", () => {
    if (existsSync(layerSchemaPath) && existsSync(collectionSchemaPath)) {
      expect(validators).toBeDefined();
      expect(validators!.validateLayer({ schema: AUDITUM_LAYER_SCHEMA, kind: "encounter" })).toBe(
        false,
      );
      expect(validators!.validateCollection({ schema: AUDITUM_COLLECTION_SCHEMA })).toBe(false);
      expect(validators!.validateDisclosure({ schema: AUDITUM_DISCLOSURE_SCHEMA })).toBe(false);
    }
  });

  it("matches RFC 8785 JCS, sparse-array normalization, and SHA-256 vectors", () => {
    expect(canonicalizeAuditumJson({ z: 1, a: 2, M: 3, "1": 5, _a: 4 })).toBe(
      '{"1":5,"M":3,"_a":4,"a":2,"z":1}',
    );
    expect(canonicalizeAuditumJson({ negZero: -0, floatOne: 1.0 })).toBe(
      '{"floatOne":1,"negZero":0}',
    );
    expect(canonicalizeAuditumJson({ "\uFB33": "hebrew", "😀": "emoji" })).toBe(
      '{"😀":"emoji","\uFB33":"hebrew"}',
    );
    // eslint-disable-next-line no-sparse-arrays
    const sparse = [1, , 3];
    expect(canonicalizeAuditumJson(sparse)).toBe("[1,null,3]");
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
      const encounterVector = vectorsDoc.vectors.find(
        (v) => v.id === "jcs-06-auditum-encounter-layer",
      );
      expect(encounterVector).toBeDefined();
      expect(computeAuditumLayerId(encounterVector!.input as never)).toBe(
        `sha256:${encounterVector!.sha256}`,
      );
    }
  });

  it("converts every valid MASA 0.2.0 example fixture into schema-valid Auditum archives and a valid collection", async () => {
    const core = await loadAuditumCore();
    const exampleFiles = readdirSync(examplesDir)
      .filter((file) => file.endsWith(".masa.json"))
      .sort();
    expect(exampleFiles.length).toBeGreaterThanOrEqual(8);

    const exports: MasaAuditumRecordExport[] = [];
    for (const file of exampleFiles) {
      const record = loadExampleRecord(file);
      const exported = masaRecordToAuditum(record);
      exports.push(exported);

      expect(exported.profile).toBe(MASA_AUDITUM_PROFILE_ID);
      expect(exported.layers.length).toBeGreaterThanOrEqual(1);
      expect(exported.headIds.length).toBeGreaterThanOrEqual(1);

      const seenLayerIds = new Set<string>();
      for (const entry of exported.layers) {
        assertLayerSelfContainedInvariants(entry);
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

      for (const disc of exported.disclosures) {
        expect(disc.id).toBe(computeAuditumDisclosureId(disc.disclosure));
        if (validators !== undefined) {
          expect(
            validators.validateDisclosure(disc.disclosure),
            `${file} disclosure: ${JSON.stringify(validators.validateDisclosure.errors)}`,
          ).toBe(true);
        }
      }

      if (core !== undefined) {
        const archiveBytes = await packAndVerifyWithAuditumCore(core, exported);
        const exportCtx = {
          destination_audience: "public_archive",
          evaluation_time: "2026-12-28T00:00:00Z",
          public_fields_reviewed: true,
          reviewed_profiles: [MASA_AUDITUM_PROFILE_ID],
        };
        if (exported.disclosures.length > 0) {
          const projected = await core.projectAuditum(archiveBytes, {
            context: exportCtx,
            targetProjection: "redacted",
            authority: "urn:masa:test:steward",
            createdAt: "2026-12-28T00:00:00Z",
            stripAllDisclosures: true,
          });
          expect(projected.strippedDisclosureIds).toHaveLength(exported.disclosures.length);
          const verifiedProjected = await core.verifyAuditumBytes(projected.bytes);
          expect(verifiedProjected.valid, JSON.stringify(verifiedProjected.errors)).toBe(true);
        } else {
          expect(await core.authorizeExport(archiveBytes, exportCtx)).toBe(true);
        }
      }
    }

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
    assertNoLocalPathOrSecretLeak(collection);

    if (validators !== undefined) {
      expect(
        validators.validateCollection(collection),
        JSON.stringify(validators.validateCollection.errors),
      ).toBe(true);
    }
    if (core !== undefined) {
      expect(() => core.validateCollection(collection)).not.toThrow();
    }
  });

  it("isolates ALL private content (title, actor names, coordinates, claim methods, measurements, regions, unknown observation reasons, mapping notes, generation prompts) into Merkle disclosures and scrubs credential mapping targets", async () => {
    const core = await loadAuditumCore();
    const record = cloneJson(loadExampleRecord("listening-analysis-audio.masa.json"));
    record.disclosure = "private";
    record.title =
      "Private household capture via https://alice:s3cr3t@api.example.com/ingest?api_key=TOPSECRET123";
    record.actors[0]!.name = { state: "known", value: "Private Witness Name" };
    record.encounters[0]!.position = {
      state: "known",
      value: { latitude: 6.24421, longitude: -75.58123, site: "Private courtyard" },
    };
    record.claims[0]!.disclosure = "private";
    record.claims[0]!.content = "Private personal witness remark about neighbor identity.";
    record.claims[0]!.method.name = "Confidential household listening protocol";
    record.regions[0]!.bounds = {
      unit: "s",
      start: 0.1,
      end: 0.9,
      label: "Private whispered name segment",
    };
    record.measurements[0]!.metric = "Private household SPL";
    record.measurements[0]!.value = 83.42;

    // Add a private unknown observation carrying coordinates in value.reason and private health/freshness prose.
    const mappingExample = loadExampleRecord("mapping.masa.json");
    record.sources = cloneJson(mappingExample.sources);
    record.observations = [
      {
        ...cloneJson(mappingExample.observations[0]!),
        disclosure: "private",
        field: "private_sensor_channel",
        value: {
          state: "unknown",
          reason: "Private sensor offline at 6.24421, -75.58123 behind locked gate",
          reasonCode: "offline",
        },
        health: {
          status: "degraded",
          reason: "Private gateway rebooted in basement",
        },
        freshness: {
          status: "stale",
          reason: "Private feed delayed by owner curfew",
        },
      },
    ];
    record.mappings = [
      {
        ...cloneJson(mappingExample.mappings[0]!),
        target: "https://user:pass@synth.example.com/osc?api_key=MAPSECRET777",
        epistemicNote: "Private mapping diary note about studio setup.",
      },
    ];

    // Add a completed generation receipt with a private prompt.
    const genExample = loadExampleRecord("generation.masa.json");
    if (genExample.history.mode === "embedded") {
      const genEvent = cloneJson(genExample.history.events[0]!);
      genEvent.recordId = record.id;
      genEvent.inputs = [record.representations[0]!.id];
      genEvent.outputs = [];
      genEvent.parameters = {
        ...genEvent.parameters,
        prompt: { state: "known", value: "Private autobiographical voice prompt" },
      };
      record.history = { mode: "embedded", events: [genEvent] };
    }

    const exported = masaRecordToAuditum(record);

    expect(exported.profiles).toContain(AUDITUM_GOVERNANCE_PROFILE_ID);
    expect(exported.encounter.layer.subject).toBe("Private MASA encounter");

    // Private actor name is isolated in an identity disclosure (matching adapters/auditum-record.md).
    const identityDisclosure = exported.disclosures.find(
      (entry) => entry.disclosure.category === "identity",
    );
    expect(identityDisclosure).toBeDefined();
    expect(JSON.stringify(identityDisclosure!.disclosure.payload)).toContain(
      "Private Witness Name",
    );

    // Location disclosures exist for exact coordinates in encounter position AND unknown observation value.reason.
    const locationDisclosures = exported.disclosures.filter(
      (entry) => entry.disclosure.category === "location",
    );
    expect(locationDisclosures.length).toBeGreaterThanOrEqual(2);

    // Public layers must leak ZERO private content, ZERO coordinates, ZERO credentials.
    const publicLayersJson = JSON.stringify(exported.layers);
    for (const forbidden of [
      "Private household capture",
      "Private Witness Name",
      "6.24421",
      "-75.58123",
      "Private courtyard",
      "neighbor identity",
      "Confidential household listening protocol",
      "Private whispered name segment",
      "Private household SPL",
      "83.42",
      "locked gate",
      "basement",
      "owner curfew",
      "Private mapping diary note",
      "Private autobiographical voice prompt",
      "alice:s3cr3t",
      "TOPSECRET123",
      "MAPSECRET777",
    ]) {
      expect(publicLayersJson, `public layers leaked '${forbidden}'`).not.toContain(forbidden);
    }

    // Credentials are also scrubbed from disclosures themselves.
    const disclosuresJson = JSON.stringify(exported.disclosures);
    expect(disclosuresJson).not.toContain("TOPSECRET123");
    expect(disclosuresJson).not.toContain("alice:s3cr3t");
    expect(disclosuresJson).not.toContain("MAPSECRET777");

    // Prompt digest stays publicly verifiable even though private prompt prose is isolated.
    expect(exported.derivations[0]?.layer.prompt_sha256).toBe(
      createHash("sha256").update("Private autobiographical voice prompt", "utf8").digest("hex"),
    );
    expect(exported.derivations[0]?.layer.parameters).toBeUndefined();

    if (core !== undefined) {
      const fullBytes = await packAndVerifyWithAuditumCore(core, exported);
      const projected = await core.projectAuditum(fullBytes, {
        context: {
          destination_audience: "public_research",
          evaluation_time: "2026-12-28T00:00:00Z",
          public_fields_reviewed: true,
          reviewed_profiles: [MASA_AUDITUM_PROFILE_ID],
        },
        targetProjection: "redacted",
        authority: "urn:masa:test:steward",
        createdAt: "2026-12-28T00:00:00Z",
        stripAllDisclosures: true,
      });
      expect(projected.strippedDisclosureIds).toHaveLength(exported.disclosures.length);
      const projectedVerified = await core.verifyAuditumBytes(projected.bytes);
      expect(projectedVerified.valid, JSON.stringify(projectedVerified.errors)).toBe(true);
      const unpacked = await core.unpackAuditum(projected.bytes);
      expect(unpacked.disclosures.size).toBe(0);
      const decoder = new TextDecoder("utf-8");
      for (const [entryPath, entryBytes] of unpacked.entries) {
        const text = decoder.decode(entryBytes);
        for (const forbidden of [
          "Private household capture",
          "Private Witness Name",
          "6.24421",
          "-75.58123",
          "Private courtyard",
          "neighbor identity",
          "Confidential household listening protocol",
          "Private whispered name segment",
          "Private household SPL",
          "83.42",
          "locked gate",
          "basement",
          "owner curfew",
          "Private mapping diary note",
          "Private autobiographical voice prompt",
          "alice:s3cr3t",
          "TOPSECRET123",
          "MAPSECRET777",
        ]) {
          expect(text, `projected ${entryPath} leaked '${forbidden}'`).not.toContain(forbidden);
        }
      }
    }
  });

  it("preserves MASA epistemic distinctions honestly and never violates claim_permissions on machine/analysis/observation layers", async () => {
    const core = await loadAuditumCore();
    const record = cloneJson(loadExampleRecord("listening-analysis-audio.masa.json"));
    record.disclosure = "public";
    for (const actor of record.actors) actor.disclosure = "public";
    for (const pass of record.listeningPasses) pass.disclosure = "public";
    for (const claim of record.claims) claim.disclosure = "public";

    const modelActorId = "urn:uuid:00000000-0000-4000-8000-000000000999";
    record.actors.push({
      id: modelActorId,
      type: "masa:Actor",
      actorKind: "model",
      roles: ["analyzer"],
      name: { state: "known", value: "Spectral classifier" },
      disclosure: "public",
      extensions: {},
    });
    record.listeningPasses.push({
      id: "urn:uuid:00000000-0000-4000-8000-000000000599",
      type: "masa:ListeningPass",
      actors: [modelActorId],
      representations: [record.representations[0]!.id],
      encounterRef: record.encounters[0]!.id,
      apertureRef: record.apertures[0]!.id,
      modes: ["machine-spectral"],
      createdAt: "2026-07-27T12:06:00Z",
      outcome: "claims",
      claimRefs: ["urn:uuid:00000000-0000-4000-8000-000000000598"],
      disclosure: "public",
      extensions: {},
    });
    record.claims.push(
      {
        id: "urn:uuid:00000000-0000-4000-8000-000000000598",
        type: "masa:Claim",
        kind: "heard",
        about: [record.representations[0]!.id],
        basis: [{ ref: record.representations[0]!.id, role: "representation" }],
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
        disclosure: "public",
        extensions: {},
      },
      {
        id: "urn:uuid:00000000-0000-4000-8000-000000000597",
        type: "masa:Claim",
        kind: "interpreted",
        about: [record.representations[0]!.id],
        basis: [{ ref: record.representations[0]!.id, role: "representation" }],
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
        disclosure: "public",
        extensions: {},
      },
    );

    const exported = masaRecordToAuditum(record);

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
    expect(modelPass!.layer.tiers[0]?.events[0]?.basis).toBe("inferred");

    const analyticalObs = exported.observations.find(
      (entry) => entry.layer.ext?.[MASA_AUDITUM_PROFILE_ID]?.entity_kind === "analysis",
    );
    expect(analyticalObs).toBeDefined();
    expect(analyticalObs!.layer.claim_permissions?.heard_allowed).toBe(false);
    expect(analyticalObs!.layer.time_basis).toBe("media_offset_ms");
    expect(analyticalObs!.layer.media_ref).toBe("m0");

    if (core !== undefined) {
      await packAndVerifyWithAuditumCore(core, exported);
    }
  });

  it("handles not_applicable observations, post-capture withheld media, and unverified vs verified legacy_digests", async () => {
    const core = await loadAuditumCore();
    const mapping = cloneJson(loadExampleRecord("mapping.masa.json"));
    mapping.disclosure = "public";
    for (const actor of mapping.actors) actor.disclosure = "public";
    mapping.representations[0]!.availability = "withheld";
    mapping.observations[0]!.disclosure = "public";
    mapping.observations.push({
      ...cloneJson(mapping.observations[0]!),
      id: "urn:uuid:00000000-0000-4000-8000-000000000899",
      field: "not_applicable_metric",
      value: { state: "not_applicable" },
      epistemicStatus: "reported",
      disclosure: "public",
    });

    mapping.integrity = {
      state: "known",
      value: {
        algorithm: "sha-256",
        digest: "a".repeat(64),
        byteLength: 100,
        status: "unverified",
      },
    };

    const unverifiedExport = masaRecordToAuditum(mapping);
    expect(unverifiedExport.encounter.layer.legacy_digests).toBeUndefined();
    expect(
      unverifiedExport.encounter.layer.ext?.[MASA_AUDITUM_PROFILE_ID]?.integrity_digest,
    ).toMatchObject({ status: "unverified" });

    expect(unverifiedExport.encounter.layer.media_absence?.absence_kind).toBe("unavailable");
    expect(unverifiedExport.media[0]).toMatchObject({
      status: "withheld",
      absence_kind: "unavailable",
    });

    const extObs = unverifiedExport.observations.find(
      (entry) => entry.layer.ext?.[MASA_AUDITUM_PROFILE_ID]?.entity_kind === "observations",
    );
    expect(extObs!.layer.claim_permissions?.heard_allowed).toBe(false);
    expect(extObs!.layer.tiers[0]?.events[0]?.basis).toBe("inferred");
    const naEvent = extObs!.layer.tiers[0]?.events[1];
    expect(naEvent?.value_status).toBe("not_applicable");
    expect(naEvent?.value).toBeUndefined();
    expect(naEvent?.absence_reason).toBeTruthy();

    const verifiedRecord = cloneJson(mapping);
    verifiedRecord.integrity = {
      state: "known",
      value: {
        algorithm: "sha-256",
        digest: "b".repeat(64),
        byteLength: 100,
        status: "verified",
      },
    };
    const verifiedExport = masaRecordToAuditum(verifiedRecord);
    expect(verifiedExport.encounter.layer.legacy_digests).toEqual([
      {
        alg: "sha-256",
        digest: "b".repeat(64),
        canonicalization: "masa-0.2.0",
      },
    ]);

    if (core !== undefined) {
      const bytes = await packAndVerifyWithAuditumCore(core, unverifiedExport);
      expect(
        await core.authorizeExport(bytes, {
          destination_audience: "public_archive",
          evaluation_time: "2026-12-28T00:00:00Z",
          public_fields_reviewed: true,
          reviewed_profiles: [MASA_AUDITUM_PROFILE_ID],
        }),
      ).toBe(true);
    }
  });

  it("maps temporal regions/grains with media_offset_ms, unanchored regions cleanly, and derivations faithfully", async () => {
    const core = await loadAuditumCore();
    const processing = cloneJson(loadExampleRecord("processing.masa.json"));
    processing.disclosure = "public";
    for (const actor of processing.actors) actor.disclosure = "public";
    const processingExport = masaRecordToAuditum(processing);

    const regionObs = processingExport.observations.find(
      (entry) => entry.layer.ext?.[MASA_AUDITUM_PROFILE_ID]?.entity_kind === "analysis",
    );
    expect(regionObs!.layer.time_basis).toBe("media_offset_ms");
    expect(regionObs!.layer.media_ref).toBe("m0");
    expect(regionObs!.layer.tiers[0]?.events[0]).toMatchObject({
      start_ms: 250,
      end_ms: 750,
      value_status: "known",
      unit: "s",
      basis: "measured",
    });

    expect(processingExport.derivations).toHaveLength(1);
    const granulate = processingExport.derivations[0]!.layer;
    expect(granulate.operation).toBe("matter.granulate");
    expect(granulate.reversibility).toBe("irreversible");
    expect(granulate.new_subject).toBe(false);
    expect(granulate.source_genesis_ids).toEqual([processingExport.genesisId]);
    expect(granulate.input_media_refs).toEqual(["m0"]);
    expect(granulate.output_media_refs).toEqual(["m1"]);
    expect(granulate.parameters).toHaveProperty("grain");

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

    if (core !== undefined) {
      await packAndVerifyWithAuditumCore(core, processingExport);
      await packAndVerifyWithAuditumCore(core, untimedExport);
    }
  });

  it("maps generation receipts with new_subject: true and prompt_sha256, and emits attestation for not_performed receipts", () => {
    const generation = loadExampleRecord("generation.masa.json");
    const genExport = masaRecordToAuditum(generation);
    expect(genExport.derivations).toHaveLength(1);
    const genLayer = genExport.derivations[0]!.layer;
    expect(genLayer.operation).toBe("matter.generate");
    expect(genLayer.new_subject).toBe(true);
    expect(genLayer.prompt_sha256).toBe(
      createHash("sha256").update("bounded local fixture", "utf8").digest("hex"),
    );
    // Private generation record keeps prompt text in disclosure, not public parameters.
    expect(genLayer.parameters).toBeUndefined();

    const mapping = loadExampleRecord("mapping.masa.json");
    const mapExport = masaRecordToAuditum(mapping);
    expect(mapExport.derivations).toHaveLength(0);
    const attestation = mapExport.annotations.find(
      (entry) => entry.layer.annotation_type === "attestation",
    );
    expect(attestation?.layer.evaluations?.[0]).toMatchObject({
      metric: "matter.map:finalStatus",
      value: "not_performed",
    });
  });

  it("strips local filesystem paths, file:// URIs, private URLs, and secret keys from all exported layers", async () => {
    const core = await loadAuditumCore();
    const record = cloneJson(loadExampleRecord("transformation.masa.json"));
    record.disclosure = "public";
    for (const actor of record.actors) actor.disclosure = "public";
    const fakePosixPath = ["", "Users", "alice", "private", "take1.wav"].join("/");
    const fakeFileUri = ["file:", "", "", "Users", "alice", "private", "take1.wav"].join("/");
    const fakeWinPath = ["C:", "Users", "bob", "audio.wav"].join("\\");
    const fakeScratchUri = ["file:", "", "", "tmp", "render-01.wav"].join("/");

    record.title = `Transform of ${fakePosixPath} auth="quoted secret" key=RAWKEY123`;
    record.representations[0]!.locator = {
      state: "known",
      value: fakeFileUri,
    };
    if (record.history.mode === "embedded") {
      record.history.events[0]!.parameters = {
        ...record.history.events[0]!.parameters,
        inputFile: fakePosixPath,
        windowsPath: fakeWinPath,
        relativeEscape: "../secret/file.wav",
        apiKey: "sk-live-secret-value-1234567890",
        accessToken: "secret-token-value",
        localEndpoint: "https://user:pass@localhost:8888/internal",
        safeGainDb: -3,
      };
      record.history.events[0]!.warnings = [
        `Temporary scratch file at ${fakeScratchUri} was discarded signature=SIG999`,
      ];
    }

    const exported = masaRecordToAuditum(record);
    expect(exported.redactedLocators).toBeGreaterThanOrEqual(7);
    assertNoLocalPathOrSecretLeak(exported.layers);
    const layersJson = JSON.stringify(exported.layers);
    expect(layersJson).not.toContain("quoted secret");
    expect(layersJson).not.toContain("RAWKEY123");
    expect(layersJson).not.toContain("SIG999");
    expect(exported.derivations[0]?.layer.parameters?.safeGainDb).toBe(-3);

    if (core !== undefined) {
      const bytes = await packAndVerifyWithAuditumCore(core, exported);
      expect(
        await core.authorizeExport(bytes, {
          destination_audience: "public_archive",
          evaluation_time: "2026-12-28T00:00:00Z",
          public_fields_reviewed: true,
          reviewed_profiles: [MASA_AUDITUM_PROFILE_ID],
        }),
      ).toBe(true);
    }
  });

  it("enforces full auditum.collection/1 semantics (fail_closed, conflicting members, duplicate logical_ids, empty relation_type, undeclared ties, reversed ranges)", async () => {
    const core = await loadAuditumCore();
    const first = cloneJson(loadExampleRecord("minimal-record.masa.json"));
    const second = cloneJson(first);
    second.id = "urn:uuid:00000000-0000-4000-8000-000000000099";
    second.revision = 2;
    second.supersedes = first.id;
    second.createdAt = "2026-07-27T13:00:00Z";

    const firstExport = masaRecordToAuditum(first);
    const secondExport = masaRecordToAuditum(second);

    const collection = masaRecordsToAuditumCollection([firstExport, secondExport], {
      collectionKind: "constellation",
    });
    expect(collection.ties).toHaveLength(1);
    expect(collection.ties?.[0]?.relation_type).toBe("masa:supersedes");
    if (validators !== undefined) {
      expect(validators.validateCollection(collection)).toBe(true);
    }
    if (core !== undefined) {
      expect(() => core.validateCollection(collection)).not.toThrow();
    }

    // Reject absent member under fail_closed policy.
    expect(() =>
      masaRecordsToAuditumCollection([firstExport], {
        missingMemberPolicy: "fail_closed",
        absentMembers: [
          {
            genesisId: `sha256:${"e".repeat(64)}`,
            status: "forgotten",
            absenceReason: "Pruned by stewardship request.",
          },
        ],
      }),
    ).toThrow(/FAIL_CLOSED/);

    // Reject conflicting statuses for duplicate genesis_id.
    expect(() =>
      masaRecordsToAuditumCollection([firstExport], {
        absentMembers: [
          {
            genesisId: firstExport.genesisId,
            status: "withheld",
            absenceReason: "Conflicts with present member.",
          },
        ],
      }),
    ).toThrow(/CONFLICT/);

    // Reject duplicate logical_ids on an absent member.
    expect(() =>
      masaRecordsToAuditumCollection([firstExport], {
        absentMembers: [
          {
            genesisId: `sha256:${"c".repeat(64)}`,
            status: "unavailable",
            absenceReason: "Unavailable record.",
            logicalIds: ["urn:masa:dup:1", "urn:masa:dup:1"],
          },
        ],
      }),
    ).toThrow(/DUPLICATE_LOGICAL_ID/);

    // Reject empty or whitespace relation_type on ties.
    expect(() =>
      masaRecordsToAuditumCollection([firstExport, secondExport], {
        extraTies: [
          {
            from_genesis_id: secondExport.genesisId,
            to_genesis_id: firstExport.genesisId,
            relation_type: "   ",
          },
        ],
      }),
    ).toThrow(/RELATION_TYPE/);

    // Reject undeclared tie target.
    expect(() =>
      masaRecordsToAuditumCollection([firstExport], {
        extraTies: [
          {
            from_genesis_id: firstExport.genesisId,
            to_genesis_id: `sha256:${"f".repeat(64)}`,
            relation_type: "masa:derived-from",
          },
        ],
      }),
    ).toThrow(/UNDECLARED_TIE/);

    // Reject reversed tie time range.
    expect(() =>
      masaRecordsToAuditumCollection([firstExport, secondExport], {
        extraTies: [
          {
            from_genesis_id: secondExport.genesisId,
            to_genesis_id: firstExport.genesisId,
            from_time_range_ms: [500, 100],
            relation_type: "masa:derived-from",
          },
        ],
      }),
    ).toThrow(/TIE_RANGE/);
  });
});
