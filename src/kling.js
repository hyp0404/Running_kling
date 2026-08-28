import { HttpError } from "./http-error.js";

export const KLING_ENDPOINTS = Object.freeze({
  std: "/openapi/v2/kling-v3.0-std/text-to-video",
  pro: "/openapi/v2/kling-v3.0-pro/text-to-video",
  "4k": "/openapi/v2/kling-v3-4k/text-to-video"
});

export const ASPECT_RATIOS = Object.freeze(["16:9", "9:16", "1:1"]);

function asBoolean(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") return ["1", "true", "yes", "on"].includes(value.toLowerCase());
  return Boolean(value);
}

function asNumber(value, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

export function resolveModel(requested, defaultModel, allowPremiumModels) {
  const model = String(requested || defaultModel || "std").toLowerCase();
  if (!KLING_ENDPOINTS[model]) throw new HttpError(400, "model必须是std、pro或4k");
  if (model !== "std" && !allowPremiumModels) {
    throw new HttpError(403, "Pro/4K模型已被费用保护锁定；确认费用后在Railway设置ALLOW_PREMIUM_MODELS=true");
  }
  return model;
}

export function buildKlingPayload(input, defaults = {}) {
  const prompt = String(input.prompt || "").trim();
  if (!prompt) throw new HttpError(400, "prompt不能为空");
  if (prompt.length > 5000) throw new HttpError(400, "prompt不能超过5000字符");

  const duration = Math.trunc(asNumber(input.duration, defaults.duration ?? 5));
  if (!Number.isFinite(duration) || duration < 3 || duration > 15) {
    throw new HttpError(400, "duration必须是3到15秒之间的整数");
  }

  const aspectRatio = String(input.aspect_ratio || input.aspectRatio || defaults.aspectRatio || "16:9");
  if (!ASPECT_RATIOS.includes(aspectRatio)) throw new HttpError(400, "aspect_ratio必须是16:9、9:16或1:1");

  const cfgScale = asNumber(input.cfg_scale ?? input.cfgScale, 0.5);
  if (!Number.isFinite(cfgScale) || cfgScale < 0 || cfgScale > 1) {
    throw new HttpError(400, "cfg_scale必须在0到1之间");
  }

  const negativePrompt = String(input.negative_prompt ?? input.negativePrompt ?? "").trim();
  if (negativePrompt.length > 2000) throw new HttpError(400, "negative_prompt不能超过2000字符");

  const payload = {
    prompt,
    duration: String(duration),
    aspectRatio,
    cfgScale,
    sound: asBoolean(input.sound, defaults.sound ?? false),
    multiShot: asBoolean(input.multi_shot ?? input.multiShot, false),
    shotType: "customize"
  };
  if (negativePrompt) payload.negativePrompt = negativePrompt;
  return payload;
}

export function normalizeTask(result) {
  const status = String(result?.status || "UNKNOWN").toUpperCase();
  const results = Array.isArray(result?.results)
    ? result.results.map((item) => ({ url: item?.url, outputType: item?.outputType })).filter((item) => item.url)
    : [];
  return {
    taskId: String(result?.taskId || ""),
    status,
    done: ["SUCCESS", "FAILED", "CANCELLED"].includes(status),
    results,
    errorCode: result?.errorCode || "",
    errorMessage: result?.errorMessage || ""
  };
}
