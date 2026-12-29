import { describe, expect, it } from 'vitest';
import { RadioModelId } from '@springfield/ham-radio-api';
import {
  extractCatalogMetadata,
  hashRadioConfig,
  hydrateRadioConfig,
  validateConfiguration,
} from '../../../src/catalog/index.js';
import type { RegistryRadio } from '../../../src/types/radio-config.js';

const settingsSchemaDoc = {
  type: 'object',
  properties: { squelch: { type: 'integer' } },
};

const channelSchemaDoc = {
  type: 'object',
  properties: { power: { type: 'integer' } },
};

const memoryMapDoc = {
  version: '1.0.0',
  description: 'test map',
  structs: [],
};

function baofengShapedConfig(): Record<string, unknown> {
  return {
    id: {
      model: 'baofeng-uv5r',
      name: 'Baofeng UV-5R',
      manufacturer: 'Baofeng',
    },
    version: '1.0.0',
    description: 'UV-5R and UV-5RE Plus models',
    capabilities: {
      memoryRead: true,
      memoryWrite: true,
      channelProgramming: true,
      settingsProgramming: true,
    },
    metadata: {
      author: 'Springfield Ham Radio',
      license: 'MIT',
    },
    settingsSchema: {
      model: 'baofeng-uv5r',
      settingsSchema: {
        $ref: '../src/shared/schemas/settings-schema.json',
      },
      channelSchema: {
        $ref: '../src/shared/schemas/channel-schema.json',
      },
    },
    memoryMap: {
      $ref: '../src/shared/memory-maps/uv5r-settings.json',
    },
    codec: {
      type: 'shared',
      reference: '../dist/codec-factory.js',
      config: { numberChannels: 128 },
    },
    serialConfig: {
      baudRate: 9600,
      dataBits: 8,
      stopBits: 1,
      parity: 'none',
    },
    memoryConfig: {
      chunkSize: 64,
      addressSize: 2,
      addressEndianness: 'big',
      segments: {
        channels: { startAddress: 0, endAddress: 6143 },
        settings: { startAddress: 7872, endAddress: 8191 },
      },
    },
    readMemory: [{ description: 'Send magic', send: ['0x50'], expect: '0x06' }],
    writeMemory: [{ description: 'Send magic', send: ['0x50'], expect: '0x06' }],
  };
}

const documentsByRef: Record<string, unknown> = {
  '../src/shared/schemas/settings-schema.json': settingsSchemaDoc,
  '../src/shared/schemas/channel-schema.json': channelSchemaDoc,
  '../src/shared/memory-maps/uv5r-settings.json': memoryMapDoc,
};

describe('hydrateRadioConfig', () => {
  it('should inline schema and memoryMap $ref documents', () => {
    const radio = hydrateRadioConfig(baofengShapedConfig(), documentsByRef);

    expect(radio.id.model).toBe('baofeng-uv5r');
    expect(radio.settingsSchema.settingsSchema).toEqual(settingsSchemaDoc);
    expect(radio.settingsSchema.channelSchema).toEqual(channelSchemaDoc);
    expect(radio.memoryMap).toEqual(memoryMapDoc);
    expect(radio.metadata.author).toBe('Springfield Ham Radio');
    expect(radio.metadata.moduleId).toBe('');
  });

  it('should accept JSON text', () => {
    const radio = hydrateRadioConfig(JSON.stringify(baofengShapedConfig()), documentsByRef);
    expect(radio.id.name).toBe('Baofeng UV-5R');
  });

  it('should throw when a $ref document is missing', () => {
    expect(() => hydrateRadioConfig(baofengShapedConfig(), {})).toThrow(/Missing document for \$ref/);
  });

  it('should preserve readMessage and writeMessage', () => {
    const raw = baofengShapedConfig();
    raw.readMessage = {
      title: 'Before read',
      body: 'Line one\nLine two',
      severity: 'info',
    };
    raw.writeMessage = {
      title: 'Before write',
      body: 'Watch out',
      severity: 'warning',
    };
    const radio = hydrateRadioConfig(raw, documentsByRef);

    expect(radio.readMessage).toEqual({
      title: 'Before read',
      body: 'Line one\nLine two',
      severity: 'info',
    });
    expect(radio.writeMessage).toEqual({
      title: 'Before write',
      body: 'Watch out',
      severity: 'warning',
    });
  });
});

describe('validateConfiguration', () => {
  it('should reject an empty configuration', () => {
    const result = validateConfiguration({} as RegistryRadio);
    expect(result.isValid).toBe(false);
    expect(result.errors).toContain('Configuration must have a valid model ID');
  });

  it('should accept a hydrated Baofeng-shaped configuration', () => {
    const radio = hydrateRadioConfig(baofengShapedConfig(), documentsByRef);
    const result = validateConfiguration(radio);
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  function hydratedBaofeng(): RegistryRadio {
    return hydrateRadioConfig(baofengShapedConfig(), documentsByRef);
  }

  describe('readMessage', () => {
    it('should accept a configuration with readMessage omitted', () => {
      const result = validateConfiguration(hydratedBaofeng());
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should accept a valid readMessage', () => {
      const radio = hydratedBaofeng();
      radio.readMessage = { title: 'Set Menu 9 to PC', body: 'Connect the cable.', severity: 'info' };
      const result = validateConfiguration(radio);
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should accept a title-only readMessage with body omitted', () => {
      const radio = hydratedBaofeng();
      radio.readMessage = { title: 'Set Menu 9 to PC' };
      const result = validateConfiguration(radio);
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject an invalid readMessage', () => {
      const radio = hydratedBaofeng();
      radio.readMessage = { title: '   ', body: 'ok' };
      const result = validateConfiguration(radio);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('readMessage.title must not be empty');
    });
  });

  describe('writeMessage', () => {
    it('should accept a configuration with writeMessage omitted', () => {
      const result = validateConfiguration(hydratedBaofeng());
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should accept a valid writeMessage', () => {
      const radio = hydratedBaofeng();
      radio.writeMessage = { title: 'Use the micro-USB port', body: 'Data cable required.', severity: 'warning' };
      const result = validateConfiguration(radio);
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should accept a title-only writeMessage with body omitted', () => {
      const radio = hydratedBaofeng();
      radio.writeMessage = { title: 'Use the micro-USB port' };
      const result = validateConfiguration(radio);
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject an invalid writeMessage', () => {
      const radio = hydratedBaofeng();
      radio.writeMessage = { title: 'ok', body: 'ok', severity: 'error' };
      const result = validateConfiguration(radio);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('writeMessage.severity must be "info" or "warning"');
    });
  });

  describe('catMessage', () => {
    it('should accept a configuration with catMessage omitted', () => {
      const result = validateConfiguration(hydratedBaofeng());
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should accept a valid catMessage with title and body', () => {
      const radio = hydratedBaofeng();
      radio.catMessage = {
        title: 'Connect the CAT cable',
        body: 'Use the 3.5 mm programming port.',
        severity: 'info',
      };
      const result = validateConfiguration(radio);
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should accept a title-only catMessage with body omitted', () => {
      const radio = hydratedBaofeng();
      radio.catMessage = { title: 'Connect to the CAT port' };
      const result = validateConfiguration(radio);
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject an invalid catMessage', () => {
      const radio = hydratedBaofeng();
      radio.catMessage = { title: '   ', body: '   ', severity: 'error' };
      const result = validateConfiguration(radio);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('catMessage.title must not be empty');
      expect(result.errors).toContain('catMessage.body must not be empty');
      expect(result.errors).toContain('catMessage.severity must be "info" or "warning"');
    });
  });

  describe('writeMemory', () => {
    function readOnlyBaofeng(): RegistryRadio {
      const radio = hydratedBaofeng();
      radio.writeMemory = [];
      radio.capabilities.memoryWrite = false;
      delete radio.memoryMap;
      delete radio.codec;
      return radio;
    }

    it('should accept an empty writeMemory array for read-only drivers', () => {
      const result = validateConfiguration(readOnlyBaofeng());
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should reject when writeMemory is missing', () => {
      const radio = readOnlyBaofeng();
      delete (radio as { writeMemory?: RegistryRadio['writeMemory'] }).writeMemory;
      const result = validateConfiguration(radio);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Configuration must have write memory protocol');
    });

    it('should reject when writeMemory is not an array', () => {
      const radio = readOnlyBaofeng();
      radio.writeMemory = {} as unknown as RegistryRadio['writeMemory'];
      const result = validateConfiguration(radio);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Configuration must have write memory protocol');
    });
  });
});

describe('RadioCatConfig in hydrated configs', () => {
  function rawWithCat(cat: Record<string, unknown>): Record<string, unknown> {
    const raw = baofengShapedConfig();
    (raw.capabilities as Record<string, boolean>).liveControl = true;
    raw.cat = cat;
    return raw;
  }

  it('should preserve TH-D74-shaped band-indexed cat block', () => {
    const cat = {
      protocol: 'kenwood',
      vfoCount: 2,
      frequencyCommands: ['FQ'],
      frequencyWidth: 10,
      modes: ['FM', 'DV', 'AM', 'LSB', 'USB', 'CW', 'NFM', 'DR', 'WFM', 'R-CW'],
      bandModes: [
        ['FM', 'DV', 'AM', 'NFM', 'DR', 'WFM'],
        ['FM', 'DV', 'AM', 'LSB', 'USB', 'CW', 'NFM', 'DR', 'WFM', 'R-CW'],
      ],
      powers: ['H', 'M', 'L', 'EL'],
      modeCommand: 'MD',
      bandControl: true,
      bandIndexed: true,
      powerBandIndex: true,
      vfoModeCommand: 'VM',
      vfoModes: ['VFO', 'Memory', 'Call', 'DV'],
    };
    const radio = hydrateRadioConfig(rawWithCat(cat), documentsByRef);

    expect(radio.cat).toEqual(cat);
    expect(radio.cat?.bandModes?.[1]?.[9]).toBe('R-CW');
    expect(radio.cat?.vfoModes?.[3]).toBe('DV');

    const result = validateConfiguration(radio);
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should preserve TM-D710A-shaped vfoChannel cat block without band-indexed keys', () => {
    const cat = {
      protocol: 'kenwood',
      vfoCount: 2,
      frequencyCommands: ['FO'],
      frequencyWidth: 10,
      vfoChannel: true,
      modes: ['FM', 'NFM', 'AM'],
      powers: ['High', 'Medium', 'Low'],
      bandControl: true,
      powerBandIndex: true,
    };
    const radio = hydrateRadioConfig(rawWithCat(cat), documentsByRef);

    expect(radio.cat).toEqual(cat);
    expect(radio.cat?.bandIndexed).toBeUndefined();
    expect(radio.cat?.bandModes).toBeUndefined();
    expect(radio.cat?.vfoModeCommand).toBeUndefined();
    expect(radio.cat?.vfoModes).toBeUndefined();

    const result = validateConfiguration(radio);
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('should accept kenwood cat with only legacy optional fields', () => {
    const cat = { protocol: 'kenwood', vfoCount: 2, powers: ['High', 'Medium', 'Low'] };
    const radio = hydrateRadioConfig(rawWithCat(cat), documentsByRef);

    expect(radio.cat).toEqual(cat);
    expect(radio.cat?.bandIndexed).toBeUndefined();

    const result = validateConfiguration(radio);
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });
});

describe('extractCatalogMetadata', () => {
  it('should extract catalog fields and content hash', () => {
    const radio = hydrateRadioConfig(baofengShapedConfig(), documentsByRef);
    const entry = extractCatalogMetadata(radio, 'bundled');

    expect(entry.modelId).toBe('baofeng-uv5r');
    expect(entry.name).toBe('Baofeng UV-5R');
    expect(entry.manufacturer).toBe('Baofeng');
    expect(entry.version).toBe('1.0.0');
    expect(entry.source).toBe('bundled');
    expect(entry.capabilities.memoryRead).toBe(true);
    expect(entry.capabilities.liveControl).toBe(false);
    expect(entry.contentHash).toBe(hashRadioConfig(radio));
    expect(entry.contentHash).toMatch(/^[0-9a-f]{8}$/);
  });

  it('should copy liveControl when the radio declares it', () => {
    const raw = baofengShapedConfig();
    (raw.capabilities as Record<string, boolean>).liveControl = true;
    raw.cat = { protocol: 'kenwood', vfoCount: 2, powers: ['High', 'Medium', 'Low'] };
    const radio = hydrateRadioConfig(raw, documentsByRef);
    const entry = extractCatalogMetadata(radio, 'bundled');

    expect(entry.capabilities.liveControl).toBe(true);
    expect(radio.cat).toEqual({ protocol: 'kenwood', vfoCount: 2, powers: ['High', 'Medium', 'Low'] });
  });

  it('should use RadioModelId-compatible model strings', () => {
    const radio = hydrateRadioConfig(baofengShapedConfig(), documentsByRef);
    expect(radio.id.model).toBe(RadioModelId('baofeng-uv5r'));
  });
});
