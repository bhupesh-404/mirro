import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config.js";

const SECRETS = { JWT_SECRET: "x".repeat(32), INTERNAL_SECRET: "internal" };

describe("loadConfig", () => {
  it("uses the contract's defaults when only the secrets are set", () => {
    expect(loadConfig(SECRETS)).toEqual({
      database: { host: "localhost", port: 5432, database: "mirro", user: "mirro", password: "" },
      jwtSecret: SECRETS.JWT_SECRET,
      internalSecret: "internal",
      apiInternalUrl: "http://localhost:8080",
      realtimePort: 1234,
      internalPort: 1235,
      redisUrl: undefined,
    });
  });

  it("reads every variable and treats empty values as unset", () => {
    const config = loadConfig({
      ...SECRETS,
      DATABASE_HOST: "db",
      DATABASE_PORT: "6543",
      API_INTERNAL_URL: "http://api:8080/",
      REALTIME_PORT: "4000",
      REALTIME_INTERNAL_PORT: "4001",
      REDIS_URL: "",
    });
    expect(config).toMatchObject({
      database: { host: "db", port: 6543 },
      apiInternalUrl: "http://api:8080",
      realtimePort: 4000,
      internalPort: 4001,
      redisUrl: undefined,
    });
  });

  it("fails fast on missing or weak secrets and bad ports", () => {
    expect(() => loadConfig({ INTERNAL_SECRET: "x" })).toThrow(/JWT_SECRET/);
    expect(() => loadConfig({ JWT_SECRET: "x".repeat(32) })).toThrow(/INTERNAL_SECRET/);
    expect(() => loadConfig({ ...SECRETS, JWT_SECRET: "short" })).toThrow(/at least 32/);
    expect(() => loadConfig({ ...SECRETS, REALTIME_PORT: "abc" })).toThrow(ConfigError);
  });
});
