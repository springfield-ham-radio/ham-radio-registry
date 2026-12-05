import type {
  CatalogChannel,
  CatalogValidationResult,
  ParseModuleCatalogOptions,
  RadioModuleCatalog,
  RadioModuleCatalogEntry,
} from '../types/module-catalog.js';

const INTEGRITY_PATTERN = /^sha256:[a-fA-F0-9]{64}$/;
const CONFIG_PATH_PATTERN = /^configs\/[^/]+\.json$/;
/** `baofeng-uv5r`, `kenwood-th-d74`. Rejects retired ids such as `baofeng` and short ids such as `uv5r`. */
const MODEL_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;
const SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
/** `1.0.0-beta.1`. No leading zeros in any number; `n` starts at 1. */
const BETA_SEMVER_PATTERN = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)-beta\.([1-9]\d*)$/;
const SUPPORTED_SCHEMA_VERSION = 3;

function expectedPackage(modelId: string): string {
  return `@springfield/radio-module-${modelId}`;
}

function expectedConfig(modelId: string): string {
  return `configs/${modelId}.json`;
}

function expectedAssetName(modelId: string, version: string): string {
  return `radio-module-${modelId}-${version}.zip`;
}

function versionPatternFor(channel: CatalogChannel): RegExp {
  return channel === 'beta' ? BETA_SEMVER_PATTERN : SEMVER_PATTERN;
}

function downloadAssetName(downloadUrl: string): string | undefined {
  try {
    const segment = new URL(downloadUrl).pathname.split('/').pop();

    if (!segment) {
      return undefined;
    }

    return decodeURIComponent(segment);
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:';
  } catch {
    return false;
  }
}

function validateModuleEntry(entry: unknown, index: number, errors: string[], channel: CatalogChannel): RadioModuleCatalogEntry | undefined {
  if (!isRecord(entry)) {
    errors.push(`modules[${index}] must be an object`);
    return undefined;
  }

  const prefix = `modules[${index}]`;

  if (entry.radios !== undefined) {
    errors.push(`${prefix}.radios is not supported in schema version 3`);
  }

  if (entry.supportedRadios !== undefined) {
    errors.push(`${prefix}.supportedRadios is not supported in schema version 3`);
  }

  const modelId = isNonEmptyString(entry.id) && MODEL_ID_PATTERN.test(entry.id) ? entry.id : undefined;

  if (!isNonEmptyString(entry.id)) {
    errors.push(`${prefix}.id is required`);
  } else if (!modelId) {
    errors.push(
      `${prefix}.id must be a model id like baofeng-uv5r (lowercase segments separated by hyphens); received "${entry.id}"`,
    );
  }

  if (!isNonEmptyString(entry.package)) {
    errors.push(`${prefix}.package is required`);
  } else if (modelId && entry.package !== expectedPackage(modelId)) {
    errors.push(`${prefix}.package must be ${expectedPackage(modelId)}`);
  }

  if (!isNonEmptyString(entry.manufacturer)) {
    errors.push(`${prefix}.manufacturer is required`);
  }

  if (!isNonEmptyString(entry.name)) {
    errors.push(`${prefix}.name is required`);
  }

  if (!isNonEmptyString(entry.version)) {
    errors.push(`${prefix}.version is required`);
  } else if (channel === 'beta') {
    if (SEMVER_PATTERN.test(entry.version)) {
      errors.push(`${prefix}.version: beta catalog entries must use a -beta.n version; received "${entry.version}"`);
    } else if (!BETA_SEMVER_PATTERN.test(entry.version)) {
      errors.push(`${prefix}.version must be a major.minor.patch-beta.n semver with n a positive integer`);
    }
  } else if (!SEMVER_PATTERN.test(entry.version)) {
    errors.push(`${prefix}.version must be a major.minor.patch semver`);
  }

  if (!isNonEmptyString(entry.config) || !CONFIG_PATH_PATTERN.test(entry.config)) {
    errors.push(`${prefix}.config must be a configs/*.json path`);
  } else if (modelId && entry.config !== expectedConfig(modelId)) {
    errors.push(`${prefix}.config must be ${expectedConfig(modelId)}`);
  }

  if (!isNonEmptyString(entry.minApiVersion)) {
    errors.push(`${prefix}.minApiVersion is required`);
  } else if (!SEMVER_PATTERN.test(entry.minApiVersion)) {
    errors.push(`${prefix}.minApiVersion must be a major.minor.patch semver`);
  }

  const downloadUrl = isNonEmptyString(entry.downloadUrl) && isHttpsUrl(entry.downloadUrl) ? entry.downloadUrl : undefined;

  if (!downloadUrl) {
    errors.push(`${prefix}.downloadUrl must be an https URL`);
  } else if (modelId && isNonEmptyString(entry.version) && versionPatternFor(channel).test(entry.version)) {
    const assetName = expectedAssetName(modelId, entry.version);

    if (downloadAssetName(downloadUrl) !== assetName) {
      errors.push(`${prefix}.downloadUrl must name the asset ${assetName}`);
    }
  }

  if (!isNonEmptyString(entry.integrity) || !INTEGRITY_PATTERN.test(entry.integrity)) {
    errors.push(`${prefix}.integrity must match sha256:<64 hex chars>`);
  }

  if (entry.description !== undefined && typeof entry.description !== 'string') {
    errors.push(`${prefix}.description must be a string when present`);
  }

  if (errors.some((error) => error.startsWith(prefix))) {
    return undefined;
  }

  return {
    id: entry.id as string,
    package: entry.package as string,
    manufacturer: entry.manufacturer as string,
    name: entry.name as string,
    ...(typeof entry.description === 'string' ? { description: entry.description } : {}),
    version: entry.version as string,
    config: entry.config as string,
    minApiVersion: entry.minApiVersion as string,
    downloadUrl: entry.downloadUrl as string,
    integrity: (entry.integrity as string).toLowerCase(),
  };
}

/**
 * Validate and normalize a catalog.json document, or catalog-beta.json with `{ channel: 'beta' }`.
 */
export function validateModuleCatalog(
  value: unknown,
  options?: ParseModuleCatalogOptions,
): CatalogValidationResult & { catalog?: RadioModuleCatalog } {
  const channel: CatalogChannel = options?.channel === 'beta' ? 'beta' : 'stable';
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(value)) {
    return { isValid: false, errors: ['Catalog must be a JSON object'], warnings };
  }

  if (typeof value.schemaVersion !== 'number' || value.schemaVersion !== SUPPORTED_SCHEMA_VERSION) {
    if (value.schemaVersion === 1 || value.schemaVersion === 2) {
      errors.push(
        `Unsupported schemaVersion ${value.schemaVersion}: this registry accepts only schema version ${SUPPORTED_SCHEMA_VERSION}. Schema versions 1 and 2 are no longer supported.`,
      );
    } else {
      errors.push(`Unsupported schemaVersion: expected schema version ${SUPPORTED_SCHEMA_VERSION}`);
    }

    return { isValid: false, errors, warnings };
  }

  if (!Array.isArray(value.modules)) {
    errors.push('modules must be an array');
    return { isValid: false, errors, warnings };
  }

  const modules: RadioModuleCatalogEntry[] = [];
  const seenIds = new Set<string>();

  for (let index = 0; index < value.modules.length; index += 1) {
    const entry = validateModuleEntry(value.modules[index], index, errors, channel);

    if (!entry) {
      continue;
    }

    if (seenIds.has(entry.id)) {
      errors.push(`Duplicate module id: ${entry.id}`);
      continue;
    }

    seenIds.add(entry.id);
    modules.push(entry);
  }

  if (errors.length > 0) {
    return { isValid: false, errors, warnings };
  }

  return {
    isValid: true,
    errors,
    warnings,
    catalog: {
      schemaVersion: SUPPORTED_SCHEMA_VERSION,
      modules,
    },
  };
}

/**
 * Parse catalog JSON text and validate it, or catalog-beta.json with `{ channel: 'beta' }`.
 */
export function parseModuleCatalog(json: string, options?: ParseModuleCatalogOptions): RadioModuleCatalog {
  let parsed: unknown;

  try {
    parsed = JSON.parse(json);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid JSON';
    throw new Error(`Failed to parse module catalog: ${message}`);
  }

  const result = validateModuleCatalog(parsed, options);

  if (!result.isValid || !result.catalog) {
    throw new Error(`Invalid module catalog: ${result.errors.join(', ')}`);
  }

  return result.catalog;
}

/**
 * Compare dotted semver-like versions. Returns negative if left < right, 0 if equal, positive if left > right.
 * Numeric only; use compareDriverVersions for driver versions, which may carry -beta.n.
 */
export function compareSemver(left: string, right: string): number {
  const leftParts = left.split('.').map((part) => Number.parseInt(part, 10) || 0);
  const rightParts = right.split('.').map((part) => Number.parseInt(part, 10) || 0);
  const length = Math.max(leftParts.length, rightParts.length);

  for (let index = 0; index < length; index += 1) {
    const leftValue = leftParts[index] ?? 0;
    const rightValue = rightParts[index] ?? 0;

    if (leftValue !== rightValue) {
      return leftValue - rightValue;
    }
  }

  return 0;
}

/**
 * True when the installed API version satisfies the module's minimum.
 */
export function isApiVersionCompatible(installedApiVersion: string, minApiVersion: string): boolean {
  return compareSemver(installedApiVersion, minApiVersion) >= 0;
}

interface ParsedDriverVersion {
  major: number;
  minor: number;
  patch: number;
  beta?: number;
}

function parseDriverVersion(version: string): ParsedDriverVersion {
  const betaMatch = BETA_SEMVER_PATTERN.exec(version);

  if (betaMatch) {
    return {
      major: Number(betaMatch[1]),
      minor: Number(betaMatch[2]),
      patch: Number(betaMatch[3]),
      beta: Number(betaMatch[4]),
    };
  }

  const stableMatch = SEMVER_PATTERN.exec(version);

  if (stableMatch) {
    return {
      major: Number(stableMatch[1]),
      minor: Number(stableMatch[2]),
      patch: Number(stableMatch[3]),
    };
  }

  throw new Error(`driver version must be strict major.minor.patch or major.minor.patch-beta.n: ${version}`);
}

/**
 * True when `version` is a beta driver version, `major.minor.patch-beta.n` (ADR 0015), the only form
 * the beta catalog accepts.
 */
export function isBetaDriverVersion(version: string): boolean {
  return BETA_SEMVER_PATTERN.test(version);
}

/**
 * Compare driver versions, strict `major.minor.patch` or `major.minor.patch-beta.n`. Positive when `left` is newer.
 * A release is newer than a beta of the same `major.minor.patch`; beta counters compare numerically.
 * Throws on any other form (including leading zeros and surrounding whitespace). Ordering matches utils
 * `compareDriverVersions` for inputs both accept; this parser is stricter than utils `parseDriverVersion`.
 */
export function compareDriverVersions(left: string, right: string): number {
  const a = parseDriverVersion(left);
  const b = parseDriverVersion(right);

  if (a.major !== b.major) {
    return a.major - b.major;
  }

  if (a.minor !== b.minor) {
    return a.minor - b.minor;
  }

  if (a.patch !== b.patch) {
    return a.patch - b.patch;
  }

  if (a.beta === undefined && b.beta === undefined) {
    return 0;
  }

  if (a.beta === undefined) {
    return 1;
  }

  if (b.beta === undefined) {
    return -1;
  }

  return a.beta - b.beta;
}

/**
 * Normalize integrity strings for comparison (lowercase hex).
 */
export function normalizeIntegrity(integrity: string): string {
  return integrity.trim().toLowerCase();
}

/**
 * Build a sha256 integrity string from a hex digest.
 */
export function integrityFromSha256Hex(hex: string): string {
  return `sha256:${hex.trim().toLowerCase()}`;
}
