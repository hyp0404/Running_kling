import crypto from "node:crypto";
import cors from "cors";
import express from "express";
import { config, assertRuntimeConfig } from "./config.js";
import { HttpError } from "./http-error.js";
import { buildKlingPayload, KLING_ENDPOINTS, resolveModel } from "./kling.js";
import { registerMcpRoutes } from "./mcp.js";
import { RunningHubClient } from "./runninghub.js";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "2mb" }));
app.use(cors({
  origin(origin, callback) {
    if (!origin || !config.corsOrigins.length || config.corsOrigins.includes(origin)) return callback(null, true);
    return callback(new HttpError(403, "该来源不在CORS_ORIGINS白名单中"));
  }
}));

function publicUrl(req) {
  return config.publicBaseUrl || `${req.protocol}://${req.get("host")}`;
}

function authenticate(req, _res, next) {
  if (!config.serviceApiToken) {
    return next(new HttpError(503, "REST API未启用；请在Railway设置SERVICE_API_TOKEN。ChatGPT MCP不受影响。"));
  }
  const token = req.get("authorization")?.replace(/^Bearer\s+/i, "") || req.get("x-api-key") || "";
  const left = Buffer.from(token);
  const right = Buffer.from(config.serviceApiToken);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return next(new HttpError(401, "服务访问令牌无效"));
  next();
}

function client() {
  const missing = assertRuntimeConfig();
  if (missing.length) throw new HttpError(503, `服务缺少环境变量：${missing.join(", ")}`);
  return new RunningHubClient({
    baseUrl: config.runningHubBaseUrl,
    apiKey: config.runningHubApiKey,
    timeoutMs: config.requestTimeoutMs
  });
}

app.get("/health", (_req, res) => {
  const missing = assertRuntimeConfig();
  res.status(missing.length ? 503 : 200).json({
    ok: !missing.length,
    service: "kling-v3-runninghub-chatgpt-mcp",
    version: "1.0.0",
    defaultModel: config.defaultModel,
    premiumModelsEnabled: config.allowPremiumModels,
    restApiEnabled: Boolean(config.serviceApiToken),
    mcp: { endpoint: "/mcp", noAuthenticationEnabled: config.mcpAllowNoAuth },
    missing
  });
});

registerMcpRoutes(app);
app.use("/api", authenticate);

app.get("/api/kling/info", (_req, res) => {
  res.json({
    runningHubBaseUrl: config.runningHubBaseUrl,
    defaultModel: config.defaultModel,
    premiumModelsEnabled: config.allowPremiumModels,
    endpoints: KLING_ENDPOINTS,
    durationRangeSeconds: [3, 15],
    aspectRatios: ["16:9", "9:16", "1:1"],
    authenticationEnabled: Boolean(config.serviceApiToken)
  });
});

app.post("/api/kling/create", async (req, res, next) => {
  try {
    const model = resolveModel(req.body.model, config.defaultModel, config.allowPremiumModels);
    const payload = buildKlingPayload(req.body, {
      duration: config.defaultDuration,
      aspectRatio: config.defaultAspectRatio,
      sound: config.defaultSound
    });
    const task = await client().createKlingVideo(model, payload);
    res.status(202).json({
      ...task,
      model,
      request: payload,
      statusUrl: `${publicUrl(req)}/api/kling/task/${task.taskId}`
    });
  } catch (error) { next(error); }
});

app.get("/api/kling/task/:taskId", async (req, res, next) => {
  try { res.json(await client().queryTask(req.params.taskId)); } catch (error) { next(error); }
});

app.get("/api/kling/account", async (_req, res, next) => {
  try { res.json(await client().accountStatus()); } catch (error) { next(error); }
});

app.use((_req, _res, next) => next(new HttpError(404, "接口不存在")));
app.use((error, _req, res, _next) => {
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: error.message || "服务器错误", details: error.details });
});

app.listen(config.port, "0.0.0.0", () => {
  console.log(`Kling V3 RunningHub MCP listening on :${config.port}`);
});
