import fs from "node:fs/promises";
import path from "node:path";

import type { PackagedFile } from "./types";

const NULL_BYTE = "\0";

const assertNoNullByte = (value: string, fieldName: string) => {
  if (value.includes(NULL_BYTE)) {
    throw new Error(`${fieldName} must not contain null bytes.`);
  }
};

export const validateZipName = (zipName: string): string => {
  assertNoNullByte(zipName, "zip name");

  if (!zipName.trim()) {
    throw new Error("zip name must not be empty.");
  }

  if (zipName.includes("/") || zipName.includes("\\")) {
    throw new Error("zip name must be a file name, not a path.");
  }

  if (zipName.includes("..")) {
    throw new Error("zip name must not include '..'.");
  }

  return zipName.toLowerCase().endsWith(".zip") ? zipName : `${zipName}.zip`;
};

export const resolveOutputDir = (outputDir: string): string => {
  assertNoNullByte(outputDir, "output directory");
  return path.resolve(outputDir);
};

const toSafeRelativePath = (inputDir: string, filePath: string): string => {
  const relative = path.relative(inputDir, filePath);

  if (!relative || relative === ".") {
    throw new Error(`Unable to derive a relative path for ${filePath}.`);
  }

  if (path.isAbsolute(relative) || relative.startsWith("..")) {
    throw new Error(`Unsafe path detected while packaging: ${filePath}`);
  }

  const normalized = relative.split(path.sep).join("/");
  const segments = normalized.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    throw new Error(`Unsafe relative path detected while packaging: ${normalized}`);
  }

  return normalized;
};

const collectFilesRecursively = async (
  rootDir: string,
  currentDir: string,
): Promise<PackagedFile[]> => {
  const entries = await fs.readdir(currentDir, { withFileTypes: true });
  const files: PackagedFile[] = [];

  for (const entry of entries) {
    const absolutePath = path.join(currentDir, entry.name);
    const stats = await fs.lstat(absolutePath);

    if (stats.isSymbolicLink()) {
      throw new Error(`Symbolic links are not allowed in prepared input: ${absolutePath}`);
    }

    if (stats.isDirectory()) {
      files.push(...(await collectFilesRecursively(rootDir, absolutePath)));
      continue;
    }

    if (!stats.isFile()) {
      continue;
    }

    const relativePath = toSafeRelativePath(rootDir, absolutePath);
    files.push({
      absolutePath,
      relativePath,
      bytes: stats.size,
    });
  }

  return files;
};

export const validatePreparedInputDirectory = async (
  inputDir: string,
): Promise<{ inputDirAbsolutePath: string; files: PackagedFile[] }> => {
  assertNoNullByte(inputDir, "input directory");

  const inputDirAbsolutePath = path.resolve(inputDir);
  let stats;

  try {
    stats = await fs.stat(inputDirAbsolutePath);
  } catch {
    throw new Error(`Input directory does not exist: ${inputDirAbsolutePath}`);
  }

  if (!stats.isDirectory()) {
    throw new Error(`Input path must be a directory: ${inputDirAbsolutePath}`);
  }

  const files = await collectFilesRecursively(inputDirAbsolutePath, inputDirAbsolutePath);
  if (files.length === 0) {
    throw new Error(`Input directory is empty: ${inputDirAbsolutePath}`);
  }

  return {
    inputDirAbsolutePath,
    files,
  };
};
