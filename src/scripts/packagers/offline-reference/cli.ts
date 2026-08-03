import { DEFAULT_TARGET_BYTES, type PackageCliOptions } from "./types";
import { packageOfflineReference } from "./package";

const usage = [
  "Usage:",
  "  npm run package:offline-reference -- --input-dir <prepared-dir> [--output-dir <dir>] [--zip-name <name.zip>] [--target-bytes <bytes>] [--fail-on-oversize]",
  "",
  "Arguments:",
  "  --input-dir          Required. Prepared input directory to package.",
  "  --output-dir         Optional. Output root. Default: temp/offline-reference",
  "  --zip-name           Optional. ZIP file name. Default: offline-reference.zip",
  "  --target-bytes       Optional. Size target in bytes. Default: 15728640 (15 MiB)",
  "  --fail-on-oversize   Optional. Exit non-zero if compressed ZIP exceeds target.",
].join("\n");

const readValue = (args: string[], index: number, flag: string): string => {
  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`Missing value for ${flag}.`);
  }
  return value;
};

export const parseArgs = (argv: string[]): Partial<PackageCliOptions> => {
  const args = [...argv];
  const options: Partial<PackageCliOptions> = {
    targetBytes: DEFAULT_TARGET_BYTES,
    failOnOversize: false,
  };

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];

    if (arg === "--input-dir") {
      options.inputDir = readValue(args, i, arg);
      i += 1;
      continue;
    }

    if (arg === "--output-dir") {
      options.outputDir = readValue(args, i, arg);
      i += 1;
      continue;
    }

    if (arg === "--zip-name") {
      options.zipName = readValue(args, i, arg);
      i += 1;
      continue;
    }

    if (arg === "--target-bytes") {
      const raw = readValue(args, i, arg);
      const parsed = Number.parseInt(raw, 10);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        throw new Error("--target-bytes must be a positive integer.");
      }
      options.targetBytes = parsed;
      i += 1;
      continue;
    }

    if (arg === "--fail-on-oversize") {
      options.failOnOversize = true;
      continue;
    }

    if (arg === "--help" || arg === "-h") {
      console.log(usage);
      process.exit(0);
    }

    throw new Error(`Unknown argument: ${arg}`);
  }

  return options;
};

const run = async () => {
  try {
    const options = parseArgs(process.argv.slice(2));
    const { report } = await packageOfflineReference(options);
    console.log(`Created ZIP: ${report.zipPath}`);
    console.log(`Created manifest: ${report.manifestPath}`);
    console.log(`Created report: ${report.jsonReportPath}`);
    console.log(
      `Compressed size ${report.compressedBytes} bytes vs target ${report.targetBytes} bytes: ` +
      `${report.withinTarget ? "within target" : "over target"}`,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Packaging failed: ${message}`);
    console.error(usage);
    process.exit(1);
  }
};

if (import.meta.main) {
  await run();
}
