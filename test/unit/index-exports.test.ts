import { describe, expect, it } from 'vitest';
import type { CatalogChannel, ParseModuleCatalogOptions } from '../../src/index.js';
import * as registry from '../../src/index.js';

const betaCatalog = {
  schemaVersion: 3,
  modules: [
    {
      id: 'quansheng-uvk5',
      package: '@springfield/radio-module-quansheng-uvk5',
      manufacturer: 'Quansheng',
      name: 'Quansheng UV-K5',
      version: '1.0.0-beta.1',
      config: 'configs/quansheng-uvk5.json',
      minApiVersion: '18.8.0',
      downloadUrl:
        'https://github.com/springfield-ham-radio/radio-module-quansheng/releases/download/beta-quansheng-uvk5-1.0.0-beta.1/radio-module-quansheng-uvk5-1.0.0-beta.1.zip',
      integrity: 'sha256:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    },
  ],
};

describe('package entry exports', () => {
  it('should export catalog helpers including beta channel parse and driver version compare', () => {
    expect(typeof registry.isBetaDriverVersion).toBe('function');
    expect(typeof registry.compareDriverVersions).toBe('function');
    expect(typeof registry.parseModuleCatalog).toBe('function');
    expect(typeof registry.validateModuleCatalog).toBe('function');
    expect(typeof registry.compareSemver).toBe('function');

    const channel: CatalogChannel = 'beta';
    const options: ParseModuleCatalogOptions = { channel };
    const catalog = registry.parseModuleCatalog(JSON.stringify(betaCatalog), options);

    expect(catalog.modules[0]?.version).toBe('1.0.0-beta.1');
  });
});