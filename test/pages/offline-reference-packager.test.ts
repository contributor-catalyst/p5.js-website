import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import JSZip from "jszip";
import { afterEach, describe, expect, test } from "vitest";

import { packageOfflineReference } from "../../src/scripts/packagers/offline-reference/package";

const tempRoots: string[] = [];

const createTempRoot = async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "offline-packager-test-"));
  tempRoots.push(root);
  return root;
};

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

const writeFile = async (root: string, relativePath: string, content: string) => {
  const target = path.join(root, relativePath);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, content, "utf8");
};

describe("offline reference packager", () => {
  test("packages prepared directory successfully", async () => {
    const root = await createTempRoot();
    const inputDir = path.join(root, "prepared");
    const outputDir = path.join(root, "output");

    await writeFile(inputDir, "index.html", "<h1>hello</h1>");
    await writeFile(inputDir, "assets/app.js", "console.log('ok');");

    const result = await packageOfflineReference({
      inputDir,
      outputDir,
      zipName: "demo.zip",
      targetBytes: 1024 * 1024,
    });

    expect(result.report.fileCount).toBe(2);
    expect(result.report.withinTarget).toBe(true);

    await expect(fs.stat(result.report.zipPath)).resolves.toBeTruthy();
    await expect(fs.stat(result.report.manifestPath)).resolves.toBeTruthy();
    await expect(fs.stat(result.report.jsonReportPath)).resolves.toBeTruthy();
    await expect(fs.stat(result.report.textReportPath)).resolves.toBeTruthy();
  });

  test("fails for missing input directory", async () => {
    const root = await createTempRoot();

    await expect(
      packageOfflineReference({
        inputDir: path.join(root, "missing"),
        outputDir: path.join(root, "out"),
      }),
    ).rejects.toThrow(/does not exist/i);
  });

  test("fails for empty input directory", async () => {
    const root = await createTempRoot();
    const inputDir = path.join(root, "prepared");
    await fs.mkdir(inputDir, { recursive: true });

    await expect(
      packageOfflineReference({
        inputDir,
        outputDir: path.join(root, "out"),
      }),
    ).rejects.toThrow(/empty/i);
  });

  test("rejects unsafe zip name paths", async () => {
    const root = await createTempRoot();
    const inputDir = path.join(root, "prepared");
    await writeFile(inputDir, "a.txt", "A");

    await expect(
      packageOfflineReference({
        inputDir,
        outputDir: path.join(root, "out"),
        zipName: "../escape.zip",
      }),
    ).rejects.toThrow(/zip name/i);
  });

  test("writes deterministic manifest entries with hashes and sizes", async () => {
    const root = await createTempRoot();
    const inputDir = path.join(root, "prepared");
    const outputDir = path.join(root, "out");

    await writeFile(inputDir, "b.txt", "BBBB");
    await writeFile(inputDir, "a.txt", "AAA");

    const result = await packageOfflineReference({
      inputDir,
      outputDir,
      zipName: "manifest-check.zip",
    });

    const manifestRaw = await fs.readFile(result.report.manifestPath, "utf8");
    const manifest = JSON.parse(manifestRaw) as {
      schemaVersion: number;
      files: Array<{ relativePath: string; bytes: number; sha256: string }>;
      totalUncompressedBytes: number;
      timestamp?: string;
    };

    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.timestamp).toBeUndefined();
    expect(manifest.files.map((file) => file.relativePath)).toEqual(["a.txt", "b.txt"]);
    expect(manifest.totalUncompressedBytes).toBe(7);

    const expectedHashA = createHash("sha256").update("AAA").digest("hex");
    const expectedHashB = createHash("sha256").update("BBBB").digest("hex");
    expect(manifest.files[0]).toEqual({ relativePath: "a.txt", bytes: 3, sha256: expectedHashA });
    expect(manifest.files[1]).toEqual({ relativePath: "b.txt", bytes: 4, sha256: expectedHashB });
  });

  test("creates a zip preserving relative paths", async () => {
    const root = await createTempRoot();
    const inputDir = path.join(root, "prepared");
    const outputDir = path.join(root, "out");

    await writeFile(inputDir, "root.txt", "root");
    await writeFile(inputDir, "nested/file.txt", "nested");

    const result = await packageOfflineReference({
      inputDir,
      outputDir,
      zipName: "structure.zip",
    });

    const zipBuffer = await fs.readFile(result.report.zipPath);
    const zip = await JSZip.loadAsync(zipBuffer);
    const files = Object.keys(zip.files).sort();

    expect(files).toEqual(["nested/", "nested/file.txt", "root.txt"]);
  });

  test("strict oversize mode fails only when enabled", async () => {
    const root = await createTempRoot();
    const inputDir = path.join(root, "prepared");
    const outputDir = path.join(root, "out");

    const large = "x".repeat(3000);
    await writeFile(inputDir, "large.txt", large);

    const relaxed = await packageOfflineReference({
      inputDir,
      outputDir,
      zipName: "relaxed.zip",
      targetBytes: 10,
      failOnOversize: false,
    });
    expect(relaxed.report.withinTarget).toBe(false);

    await expect(
      packageOfflineReference({
        inputDir,
        outputDir,
        zipName: "strict.zip",
        targetBytes: 10,
        failOnOversize: true,
      }),
    ).rejects.toThrow(/exceeds target size/i);
  });
});
