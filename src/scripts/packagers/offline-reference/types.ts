export const DEFAULT_TARGET_BYTES = 15 * 1024 * 1024;

export interface PackageCliOptions {
  inputDir: string;
  outputDir: string;
  zipName: string;
  targetBytes: number;
  failOnOversize: boolean;
  largestFilesCount: number;
}

export interface PackagedFile {
  absolutePath: string;
  relativePath: string;
  bytes: number;
}

export interface ManifestEntry {
  relativePath: string;
  bytes: number;
  sha256: string;
}

export interface OfflineReferenceManifest {
  schemaVersion: 1;
  files: ManifestEntry[];
  totalUncompressedBytes: number;
}

export interface SizeReportEntry {
  relativePath: string;
  bytes: number;
}

export interface OfflineReferenceReport {
  inputDir: string;
  outputDir: string;
  zipPath: string;
  manifestPath: string;
  jsonReportPath: string;
  textReportPath: string;
  fileCount: number;
  totalUncompressedBytes: number;
  compressedBytes: number;
  targetBytes: number;
  withinTarget: boolean;
  largestFiles: SizeReportEntry[];
}

export interface PackageOfflineReferenceResult {
  manifest: OfflineReferenceManifest;
  report: OfflineReferenceReport;
}
