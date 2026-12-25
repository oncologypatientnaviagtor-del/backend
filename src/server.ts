import "dotenv/config";
import { createApp } from "./app";
import { env } from "./config/env";
import { connectDatabase } from "./db/connect";
import { linkStoredVisitMaps } from "./services/care-graph.service";
import { startLatitude } from "./services/telemetry.service";
import { logger } from "./utils/logger";

const app = createApp();

void startLatitude().catch(() => {
  logger.warn("latitude_start_failed");
});

app.listen(env.PORT, () => {
  logger.info("server_listening", { port: env.PORT });
});

connectDatabase()
  .then(() => linkStoredVisitMaps())
  .catch(() => {
    logger.error("database_connection_failed");
  });
