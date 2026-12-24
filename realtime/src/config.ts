/** Environment variables used by the realtime engine (contract section 1). */

export interface DatabaseConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

export interface Config {
  database: DatabaseConfig;
  jwtSecret: string;
  internalSecret: string;
  apiInternalUrl: string;
  realtimePort: number;
  internalPort: number;
  /** Optional: links several realtime copies through Redis. */
  redisUrl: string | undefined;
}

export class ConfigError extends Error {}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const jwtSecret = required(env, "JWT_SECRET");
  if (jwtSecret.length < 32) {
    throw new ConfigError("JWT_SECRET must be at least 32 characters (HS256 key shared with the API)");
  }
  return {
    database: {
      host: optional(env, "DATABASE_HOST") ?? "localhost",
      port: port(env, "DATABASE_PORT", 5432),
      database: optional(env, "DATABASE_NAME") ?? "mirro",
      user: optional(env, "DATABASE_USER") ?? "mirro",
      password: optional(env, "DATABASE_PASSWORD") ?? "",
    },
    jwtSecret,
    internalSecret: required(env, "INTERNAL_SECRET"),
    apiInternalUrl: (optional(env, "API_INTERNAL_URL") ?? "http://localhost:8080").replace(/\/+$/, ""),
    realtimePort: port(env, "REALTIME_PORT", 1234),
    internalPort: port(env, "REALTIME_INTERNAL_PORT", 1235),
    redisUrl: optional(env, "REDIS_URL"),
  };
}

/** Empty values count as unset, so `REDIS_URL=` in a .env file disables Redis. Values are used as given. */
function optional(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name];
  return value === undefined || value.trim() === "" ? undefined : value;
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = optional(env, name);
  if (value === undefined) throw new ConfigError(`Missing required environment variable ${name}`);
  return value;
}

function port(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const value = optional(env, name);
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new ConfigError(`${name} must be a port number, got "${value}"`);
  }
  return parsed;
}
