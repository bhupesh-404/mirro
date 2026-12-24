import { HttpRoleChecker } from "./auth.js";
import { ConfigError, loadConfig } from "./config.js";
import { PgBoardStore } from "./pg-store.js";
import { startRealtime } from "./server.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const store = await PgBoardStore.connect(config.database);
  const realtime = await startRealtime({
    store,
    roleChecker: new HttpRoleChecker(config.apiInternalUrl, config.internalSecret),
    jwtSecret: config.jwtSecret,
    internalSecret: config.internalSecret,
    port: config.realtimePort,
    internalPort: config.internalPort,
    redisUrl: config.redisUrl,
  });
  console.log(
    `Mirro realtime engine ready: WebSocket on port ${realtime.port}, internal HTTP on port ${realtime.internalPort}` +
      (config.redisUrl ? ", synced with other copies through Redis" : ""),
  );

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal}: saving pending changes and shutting down`);
    try {
      await realtime.stop();
      await store.close();
      process.exit(0);
    } catch (error) {
      console.error("Shutdown failed:", error);
      process.exit(1);
    }
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error: unknown) => {
  console.error(error instanceof ConfigError ? `Configuration error: ${error.message}` : error);
  process.exit(1);
});
