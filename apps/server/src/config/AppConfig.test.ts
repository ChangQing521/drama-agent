import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadAppConfig, parseAppConfig, writeAppConfig } from './AppConfig';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('AppConfig', () => {
  it('creates secure local-only defaults when no config exists', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drama-config-'));
    tempDirs.push(dir);
    const configPath = path.join(dir, 'data', 'app-config.json');

    expect(loadAppConfig(configPath)).toEqual({
      server: { host: '127.0.0.1', port: 5679, serveFrontend: false },
      security: { allowedOrigins: ['http://localhost:3013', 'http://127.0.0.1:3013'] },
    });
    expect(JSON.parse(fs.readFileSync(configPath, 'utf8'))).toMatchObject({ server: { host: '127.0.0.1' } });
  });

  it('rejects public listeners and non-local browser origins', () => {
    expect(() => parseAppConfig({
      server: { host: '0.0.0.0', port: 5679, serveFrontend: false },
      security: { allowedOrigins: ['https://example.com'] },
    })).toThrow('server.host');
  });

  it('writes validated config atomically and loads configured local values', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drama-config-'));
    tempDirs.push(dir);
    const configPath = path.join(dir, 'app-config.json');
    writeAppConfig(configPath, {
      server: { host: 'localhost', port: 6688, serveFrontend: true },
      security: { allowedOrigins: ['http://localhost:6688'] },
    });
    expect(loadAppConfig(configPath)).toMatchObject({ server: { host: 'localhost', port: 6688, serveFrontend: true } });
  });

  it('accepts optional local database and object-storage settings from the config file', () => {
    expect(parseAppConfig({
      server: { host: '127.0.0.1', port: 5679, serveFrontend: false },
      security: { allowedOrigins: ['http://localhost:3013'] },
      storage: {
        databasePath: 'D:/drama-data/drama.db',
        tos: {
          accessKeyId: 'id', accessKeySecret: 'secret', endpoint: 'tos.example.test', region: 'cn-test',
          bucket: 'assets', publicBaseUrl: 'https://cdn.example.test', resultPrefix: 'drama',
        },
      },
    })).toMatchObject({ storage: { databasePath: 'D:/drama-data/drama.db', tos: { bucket: 'assets', resultPrefix: 'drama' } } });
  });
});
