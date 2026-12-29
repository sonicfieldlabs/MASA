import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  AUDITUM_COLLECTION_SCHEMA,
  AUDITUM_GOVERNANCE_PROFILE_ID,
  AUDITUM_LAYER_SCHEMA,
  MASA_AUDITUM_PROFILE_ID,
  MASA_PROTOCOL_VERSION,
  MASA_REFERENCE_IMPLEMENTATION_VERSION,
  type MatterRecord,
} from "@sonicfield/masa";
import { afterEach, describe, expect, it } from "vitest";
import { runCli, type CliIo } from "./index.js";

const siblingAuditumCorePath = resolve(
  import.meta.dirname,
  "../../../auditum-record/packages/auditum-ts/src/index.ts",
);

interface SiblingAuditumCore {
  packAuditum: (input: Record<string, unknown>) => Promise<Uint8Array>;
  verifyAuditumBytes: (
    bytes: Uint8Array,
  ) => Promise<{ valid: boolean; errors: Array<{ code: string; message: string; path?: string }> }>;
  validateCollection: (doc: unknown) => unknown;
}

async function loadSiblingAuditumCore(): Promise<SiblingAuditumCore | undefined> {
  if (!existsSync(siblingAuditumCorePath)) return undefined;
  return (await import(pathToFileURL(siblingAuditumCorePath).href)) as SiblingAuditumCore;
}

function capture(): { io: CliIo; out: string[]; error: string[] } {
  const out: string[] = [];
  const error: string[] = [];
  return { io: { out: (value) => out.push(value), error: (value) => error.push(value) }, out, error };
}

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryRoots.splice(0).map((value) => rm(value, { recursive: true, force: true })));
});

async function temporaryRoot(): Promise<string> {
  const value = await mkdtemp(join(tmpdir(), "masa-cli-test-"));
  temporaryRoots.push(value);
  return value;
}

describe("MASA CLI", () => {
  it("prints help without side effects", async () => {
    const result = capture();
    await expect(runCli(["help"], result.io)).resolves.toBe(0);
    const help = result.out.join("\n");
    expect(help).toContain(
      `MASA local CLI ${MASA_REFERENCE_IMPLEMENTATION_VERSION} (protocol ${MASA_PROTOCOL_VERSION})`,
    );
    expect(help).toContain("masa export-auditum");
    expect(result.error).toEqual([]);
  });

  it("uses exit code 2 for incomplete commands", async () => {
    const result = capture();
    await expect(runCli(["pack", "input"], result.io)).resolves.toBe(2);
    expect(result.error[0]).toContain("--out");
  });

  it("reports a structured failure for a record without profiles", async () => {
    const root = await temporaryRoot();
    const recordPath = join(root, "empty.masa.json");
    await writeFile(recordPath, "{}\n", "utf8");

    const result = capture();
    await expect(runCli(["conformance", "reader", recordPath, "--json"], result.io)).resolves.toBe(1);
    expect(result.out.join("\n")).toContain("MASA_SCHEMA_INVALID");
    expect(result.error).toEqual([]);
  });

  it("applies the public-safety audit to publisher conformance", async () => {
    const recordPath = join(
      import.meta.dirname,
      "../../examples/0.2.0/invalid/public-local-path.masa.json",
    );
    const result = capture();

    await expect(
      runCli(["conformance", "publisher", recordPath, "--json"], result.io),
    ).resolves.toBe(1);
    expect(result.out.join("\n")).toContain("MASA_PUBLIC_PATH");
    expect(result.error).toEqual([]);
  });

  it("emits bundle diagnostics and exit code 1 when verify fails", async () => {
    const root = await temporaryRoot();
    const bundle = join(root, "broken.masa");
    await mkdir(bundle);
    await writeFile(join(bundle, "manifest.json"), "{}\n", "utf8");

    const result = capture();
    await expect(runCli(["verify", bundle, "--json"], result.io)).resolves.toBe(1);
    expect(result.out.join("\n")).toContain('"valid": false');
    expect(result.out.join("\n")).toContain("MASA_SCHEMA_INVALID");
  });

  it("emits processing templates that pass their own validation", async () => {
    const root = await temporaryRoot();
    for (const operation of ["granulate", "extract", "reduce", "fragment", "timestretch", "pitchshift"]) {
      const requestPath = join(root, `${operation}.masa-process.json`);
      const template = capture();
      await expect(
        runCli(["process", "template", operation, "--out", requestPath], template.io),
      ).resolves.toBe(0);

      const check = capture();
      await expect(runCli(["process", "check", requestPath, "--json"], check.io)).resolves.toBe(0);
      expect(check.out.join("\n")).toContain('"valid": true');
    }

    const unknown = capture();
    await expect(runCli(["process", "template", "liquefy"], unknown.io)).resolves.toBe(2);
  });

  it("serves schemas and capabilities from package-embedded resources", async () => {
    const listed = capture();
    await expect(runCli(["schema", "list", "--json"], listed.io)).resolves.toBe(0);
    expect(listed.out.join("\n")).toContain("matter-record.schema.json");

    const shown = capture();
    await expect(runCli(["schema", "show", "tools/trace-lineage-input"], shown.io)).resolves.toBe(0);
    expect(shown.out.join("\n")).toContain("matter.trace_lineage input");

    const capabilities = capture();
    await expect(runCli(["capabilities"], capabilities.io)).resolves.toBe(0);
    expect(capabilities.out.join("\n")).toContain("matter.audit_public_export");
  });

  it("exports valid MASA records as Auditum bundle JSON across full, redacted, and absent projections", async () => {
    const core = await loadSiblingAuditumCore();
    const examplesDir = join(import.meta.dirname, "../../examples/0.2.0/valid");
    const minimalPath = join(examplesDir, "minimal-record.masa.json");
    const listeningPath = join(examplesDir, "listening-analysis-audio.masa.json");

    // 1. Default full export to stdout
    const fullCapture = capture();
    await expect(runCli(["export-auditum", listeningPath], fullCapture.io)).resolves.toBe(0);
    expect(fullCapture.error).toEqual([]);
    const fullBundle = JSON.parse(fullCapture.out.join("\n")) as {
      profiles: string[];
      requiredProfiles: string[];
      logicalIds: string[];
      projection: string;
      genesisId: string;
      headIds: string[];
      media: unknown[];
      layers: Array<{ schema: string; kind: string; subtype?: string }>;
      disclosures: unknown[];
    };
    expect(fullBundle.projection).toBe("full");
    expect(fullBundle.profiles).toContain(MASA_AUDITUM_PROFILE_ID);
    expect(fullBundle.genesisId).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(fullBundle.layers.length).toBeGreaterThanOrEqual(2);
    expect(fullBundle.layers.every((layer) => layer.schema === AUDITUM_LAYER_SCHEMA)).toBe(true);

    // 2. Private record -> full isolates disclosures, redacted & absent strip disclosures with projection_receipt
    const root = await temporaryRoot();
    const listeningRecord = JSON.parse(await readFile(listeningPath, "utf8")) as MatterRecord;
    listeningRecord.disclosure = "private";
    listeningRecord.title = "Private studio recording session";
    const privatePath = join(root, "private-listening.masa.json");
    await writeFile(privatePath, `${JSON.stringify(listeningRecord, null, 2)}\n`, "utf8");

    const privateFull = capture();
    await expect(runCli(["export-auditum", privatePath], privateFull.io)).resolves.toBe(0);
    const privateFullBundle = JSON.parse(privateFull.out.join("\n")) as typeof fullBundle;
    expect(privateFullBundle.disclosures.length).toBeGreaterThan(0);
    expect(privateFullBundle.profiles).toContain(AUDITUM_GOVERNANCE_PROFILE_ID);
    expect(JSON.stringify(privateFullBundle.layers)).not.toContain("Private studio recording session");

    const redactedOutPath = join(root, "redacted.auditum.json");
    const redactedCapture = capture();
    await expect(
      runCli(
        ["export-auditum", privatePath, "--projection", "redacted", "--out", redactedOutPath, "--json"],
        redactedCapture.io,
      ),
    ).resolves.toBe(0);
    expect(redactedCapture.error).toEqual([]);
    const redactedSummary = JSON.parse(redactedCapture.out.join("\n")) as {
      valid: boolean;
      projection: string;
      disclosureCount: number;
    };
    expect(redactedSummary).toMatchObject({
      valid: true,
      projection: "redacted",
      disclosureCount: 0,
    });
    const redactedBundle = JSON.parse(await readFile(redactedOutPath, "utf8")) as typeof fullBundle;
    expect(redactedBundle.projection).toBe("redacted");
    expect(redactedBundle.disclosures).toEqual([]);
    expect(redactedBundle.profiles).toContain(AUDITUM_GOVERNANCE_PROFILE_ID);
    expect(redactedBundle.headIds).toHaveLength(1);
    expect(
      redactedBundle.layers.some(
        (layer) => layer.kind === "governance" && layer.subtype === "projection_receipt",
      ),
    ).toBe(true);
    expect(JSON.stringify(redactedBundle)).not.toContain("Private studio recording session");

    // 3. Absent projection on both disclosure-bearing and disclosure-free records
    const privateAbsent = capture();
    await expect(
      runCli(["export-auditum", privatePath, "--projection", "absent"], privateAbsent.io),
    ).resolves.toBe(0);
    const privateAbsentBundle = JSON.parse(privateAbsent.out.join("\n")) as typeof fullBundle;
    expect(privateAbsentBundle.projection).toBe("absent");
    expect(privateAbsentBundle.disclosures).toEqual([]);
    expect(
      privateAbsentBundle.layers.some(
        (layer) => layer.kind === "governance" && layer.subtype === "projection_receipt",
      ),
    ).toBe(true);

    const minimalAbsent = capture();
    await expect(
      runCli(["export-auditum", minimalPath, "--projection", "absent"], minimalAbsent.io),
    ).resolves.toBe(0);
    const minimalAbsentBundle = JSON.parse(minimalAbsent.out.join("\n")) as typeof fullBundle;
    expect(minimalAbsentBundle.projection).toBe("absent");
    expect(minimalAbsentBundle.disclosures).toEqual([]);

    // Refuses to overwrite an existing --out target
    const overwriteAttempt = capture();
    await expect(
      runCli(["export-auditum", minimalPath, "--out", redactedOutPath], overwriteAttempt.io),
    ).resolves.toBe(3);
    expect(overwriteAttempt.error.join("\n")).toContain("Refusing to overwrite");

    // Verify end-to-end packing when sibling @auditum/core is available
    if (core !== undefined) {
      for (const candidate of [
        fullBundle,
        privateFullBundle,
        redactedBundle,
        privateAbsentBundle,
        minimalAbsentBundle,
      ]) {
        const packed = await core.packAuditum(candidate as unknown as Record<string, unknown>);
        const verified = await core.verifyAuditumBytes(packed);
        expect(verified.valid, JSON.stringify(verified.errors)).toBe(true);
      }
    }
  });

  it("exports MASA example collections via --collection and enforces CLI validation and usage errors", async () => {
    const core = await loadSiblingAuditumCore();
    const examplesDir = join(import.meta.dirname, "../../examples/0.2.0/valid");
    const minimalPath = join(examplesDir, "minimal-record.masa.json");
    const processingPath = join(examplesDir, "processing.masa.json");
    const mappingPath = join(examplesDir, "mapping.masa.json");

    // Multiple record paths -> auditum.collection/1 to stdout
    const multi = capture();
    await expect(
      runCli(["export-auditum", minimalPath, processingPath, mappingPath, "--collection"], multi.io),
    ).resolves.toBe(0);
    expect(multi.error).toEqual([]);
    const collection = JSON.parse(multi.out.join("\n")) as {
      schema: string;
      profiles: string[];
      members: Array<{ genesis_id: string; status: string }>;
    };
    expect(collection.schema).toBe(AUDITUM_COLLECTION_SCHEMA);
    expect(collection.profiles).toEqual([MASA_AUDITUM_PROFILE_ID]);
    expect(collection.members).toHaveLength(3);
    if (core !== undefined) {
      expect(() => core.validateCollection(collection)).not.toThrow();
    }

    // Single JSON array input file -> --out collection file
    const root = await temporaryRoot();
    const arrayInputPath = join(root, "records.json");
    const collectionOutPath = join(root, "corpus.auditum-collection.json");
    const minimalDoc = JSON.parse(await readFile(minimalPath, "utf8")) as MatterRecord;
    const processingDoc = JSON.parse(await readFile(processingPath, "utf8")) as MatterRecord;
    await writeFile(arrayInputPath, `${JSON.stringify([minimalDoc, processingDoc], null, 2)}\n`, "utf8");

    const fromArray = capture();
    await expect(
      runCli(["export-auditum", arrayInputPath, "--collection", "--out", collectionOutPath], fromArray.io),
    ).resolves.toBe(0);
    const writtenCollection = JSON.parse(await readFile(collectionOutPath, "utf8")) as typeof collection;
    expect(writtenCollection.schema).toBe(AUDITUM_COLLECTION_SCHEMA);
    expect(writtenCollection.members).toHaveLength(2);

    // Invalid record -> exit code 1 with MASA diagnostics
    const invalidPath = join(root, "invalid.masa.json");
    await writeFile(invalidPath, "{}\n", "utf8");
    const invalidRun = capture();
    await expect(runCli(["export-auditum", invalidPath, "--json"], invalidRun.io)).resolves.toBe(1);
    expect(invalidRun.out.join("\n")).toContain("MASA_SCHEMA_INVALID");

    // Usage errors -> exit code 2
    const badProjection = capture();
    await expect(
      runCli(["export-auditum", minimalPath, "--projection", "thin"], badProjection.io),
    ).resolves.toBe(2);
    expect(badProjection.error[0]).toContain("--projection");

    const combinedFlag = capture();
    await expect(
      runCli(["export-auditum", minimalPath, "--collection", "--projection", "redacted"], combinedFlag.io),
    ).resolves.toBe(2);
    expect(combinedFlag.error[0]).toContain("--collection");

    const missingInput = capture();
    await expect(runCli(["export-auditum"], missingInput.io)).resolves.toBe(2);
  });
});
