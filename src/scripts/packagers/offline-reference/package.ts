import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import JSZip from "jszip";

import {
  DEFAULT_TARGET_BYTES,
  type ManifestEntry,
  type OfflineReferenceManifest,
  type OfflineReferenceReport,
  type PackageCliOptions,
  type PackageOfflineReferenceResult,
  type SizeReportEntry,
} from "./types";
import {
  resolveOutputDir,
  validatePreparedInputDirectory,
  validateZipName,
} from "./validate";

const DEFAULT_OUTPUT_DIR = "temp/offline-reference";
const DEFAULT_ZIP_NAME = "offline-reference.zip";
const DEFAULT_LARGEST_FILES_COUNT = 10;

const humanBytes = (bytes: number): string => {
  const units = ["B", "KiB", "MiB", "GiB"];
  let value = bytes;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value.toFixed(index === 0 ? 0 : 2)} ${units[index]}`;
};

const writeTextReport = async (report: OfflineReferenceReport): Promise<void> => {
  const lines = [
    "Offline Reference Packaging Report",
    "",
    `Input directory: ${report.inputDir}`,
    `Output directory: ${report.outputDir}`,
    `ZIP path: ${report.zipPath}`,
    `Manifest path: ${report.manifestPath}`,
    `JSON report path: ${report.jsonReportPath}`,
    `Files packaged: ${report.fileCount}`,
    `Uncompressed bytes: ${report.totalUncompressedBytes} (${humanBytes(report.totalUncompressedBytes)})`,
    `Compressed bytes: ${report.compressedBytes} (${humanBytes(report.compressedBytes)})`,
    `Target bytes: ${report.targetBytes} (${humanBytes(report.targetBytes)})`,
    `Within target: ${report.withinTarget ? "yes" : "no"}`,
    "",
    "Largest files:",
  ];

  for (const file of report.largestFiles) {
    lines.push(`- ${file.relativePath} | ${file.bytes} bytes (${humanBytes(file.bytes)})`);
  }

  lines.push("");
  await fs.writeFile(report.textReportPath, `${lines.join("\n")}\n`, "utf8");
};

export const packageOfflineReference = async (
  options: Partial<PackageCliOptions>,
): Promise<PackageOfflineReferenceResult> => {
  if (!options.inputDir) {
    throw new Error("Missing required argument: --input-dir");
  }

  const outputDir = resolveOutputDir(options.outputDir ?? DEFAULT_OUTPUT_DIR);
  const zipName = validateZipName(options.zipName ?? DEFAULT_ZIP_NAME);
  const targetBytes = options.targetBytes ?? DEFAULT_TARGET_BYTES;
  const failOnOversize = Boolean(options.failOnOversize);
  const largestFilesCount = options.largestFilesCount ?? DEFAULT_LARGEST_FILES_COUNT;

  if (!Number.isFinite(targetBytes) || targetBytes <= 0) {
    throw new Error("target bytes must be a positive number.");
  }

  const { inputDirAbsolutePath, files } = await validatePreparedInputDirectory(options.inputDir);
  const sortedFiles = [...files].sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  const zipsDir = path.join(outputDir, "zips");
  const manifestsDir = path.join(outputDir, "manifests");
  const reportsDir = path.join(outputDir, "reports");
  await fs.mkdir(zipsDir, { recursive: true });
  await fs.mkdir(manifestsDir, { recursive: true });
  await fs.mkdir(reportsDir, { recursive: true });

  const baseName = zipName.slice(0, -4);
  const zipPath = path.join(zipsDir, zipName);
  const manifestPath = path.join(manifestsDir, `${baseName}.manifest.json`);
  const jsonReportPath = path.join(reportsDir, `${baseName}.report.json`);
  const textReportPath = path.join(reportsDir, `${baseName}.report.txt`);

  const zip = new JSZip();
  const manifestEntries: ManifestEntry[] = [];

  for (const file of sortedFiles) {
    const content = await fs.readFile(file.absolutePath);
    const sha256 = createHash("sha256").update(content).digest("hex");

    zip.file(file.relativePath, content, {
      date: new Date(0),
      unixPermissions: 0o100644,
    });

    manifestEntries.push({
      relativePath: file.relativePath,
      bytes: file.bytes,
      sha256,
    });
  }

  const totalUncompressedBytes = manifestEntries.reduce((total, entry) => total + entry.bytes, 0);

  const manifest: OfflineReferenceManifest = {
    schemaVersion: 1,
    files: manifestEntries,
    totalUncompressedBytes,
  };

  const zipBuffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
    platform: "UNIX",
  });

  await fs.writeFile(zipPath, zipBuffer);
  await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  const compressedBytes = zipBuffer.byteLength;
  const largestFiles: SizeReportEntry[] = [...manifestEntries]
    .sort((a, b) => b.bytes - a.bytes || a.relativePath.localeCompare(b.relativePath))
    .slice(0, largestFilesCount)
    .map((entry) => ({
      relativePath: entry.relativePath,
      bytes: entry.bytes,
    }));

  const report: OfflineReferenceReport = {
    inputDir: inputDirAbsolutePath,
    outputDir,
    zipPath,
    manifestPath,
    jsonReportPath,
    textReportPath,
    fileCount: manifestEntries.length,
    totalUncompressedBytes,
    compressedBytes,
    targetBytes,
    withinTarget: compressedBytes <= targetBytes,
    largestFiles,
  };

  await fs.writeFile(jsonReportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  await writeTextReport(report);

  if (failOnOversize && !report.withinTarget) {
    throw new Error(
      `Packaged ZIP exceeds target size (${compressedBytes} > ${targetBytes}). ` +
      `See report: ${jsonReportPath}`,
    );
  }

  return { manifest, report };
};
