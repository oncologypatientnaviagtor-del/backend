import { createRequire } from "node:module";
import * as CallbackManagerModule from "@langchain/core/callbacks/manager";
import { capture, Latitude } from "@latitude-data/telemetry";
import type { Instrumentation } from "@opentelemetry/instrumentation";
import { env } from "../config/env";
import { logger } from "../utils/logger";

const require = createRequire(__filename);
const { createLangChainInstrumentation } = require("@latitude-data/telemetry/instrumentations/langchain") as {
  createLangChainInstrumentation: (module: object) => Instrumentation;
};

let latitude: Latitude | null = null;
let starting: Promise<void> | null = null;

export function isLatitudeConfigured(input?: { apiKey: string; projectSlug: string }): boolean {
  const apiKey = (input?.apiKey ?? env.LATITUDE_API_KEY).trim();
  const projectSlug = (input?.projectSlug ?? env.LATITUDE_PROJECT_SLUG).trim();
  return apiKey.length > 0 && projectSlug.length > 0;
}

export async function startLatitude(): Promise<void> {
  if (!isLatitudeConfigured()) return;
  if (!starting) {
    starting = (async () => {
      latitude = new Latitude({
        apiKey: env.LATITUDE_API_KEY,
        project: env.LATITUDE_PROJECT_SLUG,
        instrumentations: [createLangChainInstrumentation(CallbackManagerModule)],
      });
      await latitude.ready;
      logger.info("latitude_ready");
    })().catch((error: unknown) => {
      latitude = null;
      starting = null;
      logger.warn("latitude_start_failed");
      throw error;
    });
  }
  await starting;
}

export async function captureGeminiCall<T>(sessionId: string | undefined, run: () => Promise<T>): Promise<T> {
  if (!isLatitudeConfigured()) return run();

  try {
    await startLatitude();
  } catch {
    return run();
  }

  const result = await capture("gemini-navigator-turn", run, {
    sessionId,
    tags: ["gemini"],
    metadata: { provider: "gemini", model: "gemini-3.5-flash-lite" },
  });

  try {
    await latitude?.flush();
  } catch {
    logger.warn("latitude_flush_failed");
  }

  return result;
}
