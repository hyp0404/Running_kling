function integer(name, fallback) {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(value) ? value : fallback;
}

function boolean(name, fallback = false) {
  const value = process.env[name]?.trim().toLowerCase();
  if (!value) return fallback;
  return ["1", "true", "yes", "on"].includes(value);
}

const baseUrl = (process.env.RUNNINGHUB_BASE_URL || "https://www.runninghub.ai").replace(/\/$/, "");

export const config = {
  port: integer("PORT", 3000),
  runningHubApiKey: process.env.RUNNINGHUB_API_KEY?.trim() || "",
  runningHubBaseUrl: baseUrl,
  defaultModel: process.env.DEFAULT_KLING_MODEL?.trim().toLowerCase() || "std",
  allowPremiumModels: boolean("ALLOW_PREMIUM_MODELS", false),
  defaultDuration: integer("KLING_DEFAULT_DURATION", 5),
  defaultAspectRatio: process.env.KLING_DEFAULT_ASPECT_RATIO?.trim() || "16:9",
  defaultSound: boolean("KLING_DEFAULT_SOUND", false),
  serviceApiToken: process.env.SERVICE_API_TOKEN?.trim() || "",
  mcpAllowNoAuth: boolean("MCP_ALLOW_NO_AUTH", false),
  mcpMinGenerationIntervalMs: integer("MCP_MIN_GENERATION_INTERVAL_SECONDS", 45) * 1000,
  requestTimeoutMs: integer("RUNNINGHUB_TIMEOUT_MS", 180000),
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || "").replace(/\/$/, ""),
  corsOrigins: (process.env.CORS_ORIGINS || "").split(",").map((item) => item.trim()).filter(Boolean)
};

export function assertRuntimeConfig() {
  const missing = [];
  if (!config.runningHubApiKey) missing.push("RUNNINGHUB_API_KEY");
  return missing;
}
