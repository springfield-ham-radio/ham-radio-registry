import { describe, expect, it } from 'vitest';
import {
  compareDriverVersions,
  isBetaDriverVersion,
  parseModuleCatalog,
  validateModuleCatalog,
} from '../../../src/catalog/module-catalog.js';

const betaIntegrity = 'sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

const betaEntry = {
  id: 'quansheng-uvk5',
  package: '@springfield/radio-module-quansheng-uvk5',
  manufacturer: 'Quansheng',
  name: 'Quansheng UV-K5',
  description: 'Read-only beta for stock firmware 2.01.x',
  version: '1.0.0-beta.1',
  config: 'configs/quansheng-uvk5.json',
  minApiVersion: '18.8.0',
  downloadUrl:
    'https://github.com/springfield-ham-radio/radio-module-quansheng/releases/download/beta-quansheng-uvk5-1.0.0-beta.1/radio-module-quansheng-uvk5-1.0.0-beta.1.zip',
  integrity: betaIntegrity,
};

const betaCatalog = { schemaVersion: 3, modules: [betaEntry] };

const stableEntry = {
  id: 'baofeng-uv5r',
  package: '@springfield/radio-module-baofeng-uv5r',
  manufacturer: 'Baofeng',
  name: 'Baofeng UV-5R',
  description: 'Baofeng UV-5R and UV-5RE Plus',
  version: '3.7.0',
  config: 'configs/baofeng-uv5r.json',
  minApiVersion: '18.0.1',
  downloadUrl:
    'https://github.com/springfield-ham-radio/radio-module-baofeng/releases/download/v3.7.2/radio-module-baofeng-uv5r-3.7.0.zip',
  integrity: 'sha256:6cacd7eeaf8922e4245c63419e7213c2453beaa0787963f31a9e0054b4c89ac7',
};

const stableCatalog = { schemaVersion: 3, modules: [stableEntry] };

function withVersion<T extends { id: string; version: string; downloadUrl: string }>(entry: T, version: string): T {
  const asset = `radio-module-${entry.id}-${version}.zip`;
  const downloadUrl = entry.downloadUrl.replace(/[^/]+\.zip$/, asset);

  return { ...entry, version, downloadUrl };
}

const driverVersionError = (input: string) =>
  `driver version must be strict major.minor.patch or major.minor.patch-beta.n: ${input}`;

describe('module catalog beta channel', () => {
  it('should reject a -beta.1 entry on the stable channel with the stable message', () => {
    const document = { schemaVersion: 3, modules: [withVersion(stableEntry, '3.7.0-beta.1')] };

    expect(validateModuleCatalog(document).errors).toEqual(['modules[0].version must be a major.minor.patch semver']);
    expect(validateModuleCatalog(document, { channel: 'stable' }).errors).toEqual([
      'modules[0].version must be a major.minor.patch semver',
    ]);
  });

  it('should reject a beta file on the stable channel', () => {
    expect(() => parseModuleCatalog(JSON.stringify(betaCatalog))).toThrow(
      'Invalid module catalog: modules[0].version must be a major.minor.patch semver',
    );
  });

  it('should parse the stable fixture the same with or without an explicit stable channel', () => {
    const implicit = parseModuleCatalog(JSON.stringify(stableCatalog));
    const explicit = parseModuleCatalog(JSON.stringify(stableCatalog), { channel: 'stable' });

    expect(explicit).toEqual(implicit);
  });

  it('should parse a valid beta document', () => {
    const catalog = parseModuleCatalog(JSON.stringify(betaCatalog), { channel: 'beta' });

    expect(catalog).toEqual({
      schemaVersion: 3,
      modules: [{ ...betaEntry, integrity: betaIntegrity.toLowerCase() }],
    });

    const result = validateModuleCatalog(betaCatalog, { channel: 'beta' });
    expect(result.isValid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('should drop unknown fields in the beta channel', () => {
    const withExtras = {
      ...betaEntry,
      tier: 'official',
      publisher: 'x',
      deprecated: { reason: 'pulled', date: '2026-01-01' },
      extra: 1,
    };

    const catalog = parseModuleCatalog(JSON.stringify({ schemaVersion: 3, modules: [withExtras] }), { channel: 'beta' });

    expect(catalog.modules[0]).toEqual({ ...betaEntry, integrity: betaIntegrity.toLowerCase() });
    expect(catalog.modules[0]).not.toHaveProperty('tier');
  });

  it('should reject strict versions on the beta channel', () => {
    const strict = withVersion(betaEntry, '1.0.0');
    expect(validateModuleCatalog({ schemaVersion: 3, modules: [strict] }, { channel: 'beta' }).errors).toEqual([
      'modules[0].version: beta catalog entries must use a -beta.n version; received "1.0.0"',
    ]);

    expect(() => parseModuleCatalog(JSON.stringify(stableCatalog), { channel: 'beta' })).toThrow(
      'modules[0].version: beta catalog entries must use a -beta.n version; received "3.7.0"',
    );
  });

  it.each([
    '1.0.0-beta.0',
    '1.0.0-beta.01',
    '1.0.0-rc.1',
    '1.0.0+build',
    '1.0.0-beta.1+build',
    '1.0.0-BETA.1',
    '1.0.0-beta',
    'v1.0.0-beta.1',
    '01.0.0-beta.1',
    '1.01.0-beta.1',
    '1.0.01-beta.1',
  ])('should reject invalid beta version %s', (version) => {
    const entry = withVersion(betaEntry, version);
    expect(validateModuleCatalog({ schemaVersion: 3, modules: [entry] }, { channel: 'beta' }).errors).toEqual([
      'modules[0].version must be a major.minor.patch-beta.n semver with n a positive integer',
    ]);
  });

  it('should reject a mismatched beta asset name', () => {
    const wrongStableAsset = {
      ...betaEntry,
      downloadUrl:
        'https://github.com/springfield-ham-radio/radio-module-quansheng/releases/download/x/radio-module-quansheng-uvk5-1.0.0.zip',
    };
    const wrongBetaAsset = {
      ...betaEntry,
      downloadUrl:
        'https://github.com/springfield-ham-radio/radio-module-quansheng/releases/download/x/radio-module-quansheng-uvk5-1.0.0-beta.2.zip',
    };

    for (const modules of [[wrongStableAsset], [wrongBetaAsset]]) {
      const errors = validateModuleCatalog({ schemaVersion: 3, modules }, { channel: 'beta' }).errors.join(' ');
      expect(errors).toContain('modules[0].downloadUrl must name the asset radio-module-quansheng-uvk5-1.0.0-beta.1.zip');
    }
  });

  it('should reject duplicate module ids in the beta channel', () => {
    expect(
      validateModuleCatalog({ schemaVersion: 3, modules: [betaEntry, betaEntry] }, { channel: 'beta' }).errors,
    ).toEqual(['Duplicate module id: quansheng-uvk5']);
  });

  it('should keep minApiVersion strict in the beta channel', () => {
    const entry = { ...betaEntry, minApiVersion: '18.8.0-beta.1' };
    const errors = validateModuleCatalog({ schemaVersion: 3, modules: [entry] }, { channel: 'beta' }).errors.join(' ');

    expect(errors).toContain('modules[0].minApiVersion must be a major.minor.patch semver');
  });

  it('should keep schema version 3 in the beta channel', () => {
    expect(validateModuleCatalog({ schemaVersion: 4, modules: [] }, { channel: 'beta' }).errors).toEqual([
      'Unsupported schemaVersion: expected schema version 3',
    ]);

    expect(validateModuleCatalog({ schemaVersion: 3, modules: [] }, { channel: 'beta' }).isValid).toBe(true);
  });

  it('should treat an unknown channel value as stable', () => {
    expect(validateModuleCatalog(betaCatalog, { channel: 'Beta' } as never).errors).toEqual([
      'modules[0].version must be a major.minor.patch semver',
    ]);
  });
});

describe('compareDriverVersions', () => {
  const order = ['1.0.0-beta.1', '1.0.0-beta.2', '1.0.0-beta.10', '1.0.0', '1.0.1-beta.1'];

  it.each([
    ['1.0.0-beta.1', '1.0.0-beta.2'],
    ['1.0.0-beta.2', '1.0.0-beta.10'],
    ['1.0.0-beta.10', '1.0.0'],
    ['1.0.0', '1.0.1-beta.1'],
  ])('%s is older than %s', (left, right) => {
    expect(compareDriverVersions(left, right)).toBeLessThan(0);
    expect(compareDriverVersions(right, left)).toBeGreaterThan(0);
  });

  it('should order the acceptance table when sorted', () => {
    for (const version of order) {
      expect(compareDriverVersions(version, version)).toBe(0);
    }

    const shuffled = ['1.0.0', '1.0.0-beta.10', '1.0.1-beta.1', '1.0.0-beta.2', '1.0.0-beta.1'];
    const sorted = [...shuffled].sort(compareDriverVersions);

    expect(sorted).toEqual(order);
  });

  it('should compare numeric major, minor, and patch fields', () => {
    expect(compareDriverVersions('2.0.0-beta.1', '1.9.9')).toBeGreaterThan(0);
    expect(compareDriverVersions('1.10.0', '1.9.0')).toBeGreaterThan(0);
    expect(compareDriverVersions('1.0.10', '1.0.9')).toBeGreaterThan(0);
  });

  it.each(['1.0.0-rc.1', '1.0.0+build', '1.0.0-beta.0', '1.0.0-beta.01', '', 'v1.0.0', '1.0', '01.0.0-beta.1', ' 1.0.0-beta.1'])(
    'should throw on unparsable version %s',
    (bad) => {
      expect(() => compareDriverVersions(bad, '1.0.0')).toThrow(driverVersionError(bad));
      expect(() => compareDriverVersions('1.0.0', bad)).toThrow(driverVersionError(bad));
    },
  );

  it.each(['01.0.0', '1.01.0', '1.0.01', '1.01.0-beta.1', '1.0.01-beta.1', ' 1.0.0', '1.0.0 ', '1.0.0\n', '1.0.0-beta.1 '])(
    'should throw on leading zeros or surrounding whitespace in %j',
    (bad) => {
      expect(() => compareDriverVersions(bad, '1.0.0')).toThrow(driverVersionError(bad));
      expect(() => compareDriverVersions('1.0.0', bad)).toThrow(driverVersionError(bad));
    },
  );
});

describe('isBetaDriverVersion', () => {
  it.each(['1.0.0-beta.1', '0.0.0-beta.1', '10.20.30-beta.10'])('returns true for %s', (version) => {
    expect(isBetaDriverVersion(version)).toBe(true);
  });

  it.each([
    '1.0.0',
    '1.0.0-beta.0',
    '1.0.0-beta.01',
    '1.0.0-rc.1',
    '1.0.0+build',
    '1.0.0-beta.1+build',
    '1.0.0-beta',
    '',
    '01.0.0-beta.1',
    '1.01.0-beta.1',
    '1.0.01-beta.1',
    ' 1.0.0-beta.1',
    '1.0.0-beta.1 ',
  ])('returns false for %j', (version) => {
    expect(isBetaDriverVersion(version)).toBe(false);
  });
});