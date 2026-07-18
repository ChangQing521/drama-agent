import fs from 'fs';
import path from 'path';

export interface AppConfig {
  server: {
    host: '127.0.0.1' | '::1' | 'localhost';
    port: number;
    serveFrontend: boolean;
  };
  security: {
    allowedOrigins: string[];
  };
  providers?: {
    findcg?: {
      apiKey: string;
      baseUrl?: string;
      model?: string;
    };
  };
  storage?: {
    databasePath?: string;
    tos?: {
      accessKeyId: string;
      accessKeySecret: string;
      endpoint: string;
      region: string;
      bucket: string;
      publicBaseUrl: string;
      resultPrefix?: string;
    };
  };
}

const LOCAL_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);
const DEFAULT_CONFIG: AppConfig = {
  server: { host: '127.0.0.1', port: 5679, serveFrontend: false },
  security: {
    allowedOrigins: ['http://localhost:3013', 'http://127.0.0.1:3013'],
  },
};

export function getDefaultConfigPath(): string {
  return path.join(process.cwd(), 'data', 'app-config.json');
}

export function loadAppConfig(configPath = getDefaultConfigPath()): AppConfig {
  if (!fs.existsSync(configPath)) {
    writeAppConfig(configPath, DEFAULT_CONFIG);
    return cloneConfig(DEFAULT_CONFIG);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  } catch (error) {
    throw new Error(`Unable to read local app config at ${configPath}: ${toMessage(error)}`);
  }
  return parseAppConfig(raw);
}

export function writeAppConfig(configPath: string, config: AppConfig): void {
  const parsed = parseAppConfig(config);
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  const tempPath = `${configPath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(parsed, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tempPath, configPath);
}

export function parseAppConfig(value: unknown): AppConfig {
  if (!isRecord(value) || !isRecord(value.server) || !isRecord(value.security)) {
    throw new Error('App config must contain server and security objects');
  }
  const host = value.server.host;
  const port = value.server.port;
  const serveFrontend = value.server.serveFrontend;
  const allowedOrigins = value.security.allowedOrigins;

  if (typeof host !== 'string' || !LOCAL_HOSTS.has(host)) {
    throw new Error('server.host must be one of 127.0.0.1, ::1, or localhost');
  }
  if (typeof port !== 'number' || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('server.port must be an integer between 1 and 65535');
  }
  if (typeof serveFrontend !== 'boolean') {
    throw new Error('server.serveFrontend must be a boolean');
  }
  if (!Array.isArray(allowedOrigins) || allowedOrigins.length === 0 || !allowedOrigins.every(isLocalOrigin)) {
    throw new Error('security.allowedOrigins must contain only local HTTP(S) origins');
  }

  const config: AppConfig = {
    server: { host: host as AppConfig['server']['host'], port, serveFrontend },
    security: { allowedOrigins: [...new Set(allowedOrigins)] },
  };
  if (value.providers !== undefined) config.providers = parseProviderBootstrap(value.providers);
  if (value.storage !== undefined) config.storage = parseStorageConfig(value.storage);
  return config;
}

function parseStorageConfig(value: unknown): AppConfig['storage'] {
  if (!isRecord(value)) throw new Error('storage must be an object');
  const storage: NonNullable<AppConfig['storage']> = {};
  if (value.databasePath !== undefined) {
    if (typeof value.databasePath !== 'string' || !value.databasePath.trim()) {
      throw new Error('storage.databasePath must be a non-empty string');
    }
    storage.databasePath = value.databasePath;
  }
  if (value.tos !== undefined) {
    if (!isRecord(value.tos)) throw new Error('storage.tos must be an object');
    const tos = value.tos;
    const required = ['accessKeyId', 'accessKeySecret', 'endpoint', 'region', 'bucket', 'publicBaseUrl'] as const;
    for (const key of required) {
      if (typeof tos[key] !== 'string' || !tos[key].trim()) {
        throw new Error(`storage.tos.${key} must be a non-empty string`);
      }
    }
    if (tos.resultPrefix !== undefined && typeof tos.resultPrefix !== 'string') {
      throw new Error('storage.tos.resultPrefix must be a string');
    }
    storage.tos = {
      accessKeyId: tos.accessKeyId as string, accessKeySecret: tos.accessKeySecret as string,
      endpoint: tos.endpoint as string, region: tos.region as string, bucket: tos.bucket as string,
      publicBaseUrl: tos.publicBaseUrl as string, resultPrefix: tos.resultPrefix as string | undefined,
    };
  }
  return storage;
}

export function isAllowedOrigin(origin: string | undefined, config: AppConfig): boolean {
  return origin === undefined || origin === '' || config.security.allowedOrigins.includes(origin);
}

function parseProviderBootstrap(value: unknown): AppConfig['providers'] {
  if (!isRecord(value)) throw new Error('providers must be an object');
  if (value.findcg === undefined) return {};
  if (!isRecord(value.findcg) || typeof value.findcg.apiKey !== 'string' || !value.findcg.apiKey.trim()) {
    throw new Error('providers.findcg.apiKey must be a non-empty string');
  }
  const findcg: NonNullable<AppConfig['providers']>['findcg'] = { apiKey: value.findcg.apiKey };
  if (value.findcg.baseUrl !== undefined) {
    if (typeof value.findcg.baseUrl !== 'string') throw new Error('providers.findcg.baseUrl must be a string');
    findcg.baseUrl = value.findcg.baseUrl;
  }
  if (value.findcg.model !== undefined) {
    if (typeof value.findcg.model !== 'string') throw new Error('providers.findcg.model must be a string');
    findcg.model = value.findcg.model;
  }
  return { findcg };
}

function isLocalOrigin(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value);
    return ['http:', 'https:'].includes(parsed.protocol) && LOCAL_HOSTS.has(parsed.hostname) && parsed.origin === value;
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cloneConfig(config: AppConfig): AppConfig {
  return JSON.parse(JSON.stringify(config)) as AppConfig;
}

function toMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
