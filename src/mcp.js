import crypto from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import * as z from "zod/v4";
import { config, assertRuntimeConfig } from "./config.js";
import { buildKlingPayload, resolveModel } from "./kling.js";
import { RunningHubClient } from "./runninghub.js";

let lastGenerationAt = 0;

function client() {
  const missing = assertRuntimeConfig();
  if (missing.length) throw new Error(`服务缺少环境变量：${missing.join(", ")}`);
  return new RunningHubClient({
    baseUrl: config.runningHubBaseUrl,
    apiKey: config.runningHubApiKey,
    timeoutMs: config.requestTimeoutMs
  });
}

function toolResult(data, summary) {
  return { structuredContent: data, content: [{ type: "text", text: summary || JSON.stringify(data, null, 2) }] };
}

function toolError(error) {
  const message = error?.message || "未知错误";
  return {
    isError: true,
    structuredContent: { error: message, details: error?.details },
    content: [{ type: "text", text: error?.details ? `${message}\n${JSON.stringify(error.details)}` : message }]
  };
}

function enforceGenerationInterval() {
  const now = Date.now();
  const remaining = config.mcpMinGenerationIntervalMs - (now - lastGenerationAt);
  if (remaining > 0) throw new Error(`生成请求过于频繁，请等待${Math.ceil(remaining / 1000)}秒后重试`);
  lastGenerationAt = now;
}

function createKlingMcpServer() {
  const server = new McpServer(
    { name: "runninghub-kling-v3-text-to-video", version: "1.0.0" },
    {
      instructions: "这是RunningHub Kling V3文生视频工具。创建视频会消耗RH额度，必须在用户明确要求生成并确认模型、时长和镜头数量后调用。单次支持3到15秒；30到40秒成片应拆成多个短镜头分别生成。提交后使用kling_get_task查询直到SUCCESS或FAILED。"
    }
  );

  server.registerTool(
    "kling_get_config",
    {
      title: "查看 Kling V3 服务配置",
      description: "查看默认模型、时长、比例和费用保护状态；不会创建任务或消耗生成额度。",
      inputSchema: {},
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
    },
    async () => toolResult({
      defaultModel: config.defaultModel,
      premiumModelsEnabled: config.allowPremiumModels,
      defaultDuration: config.defaultDuration,
      defaultAspectRatio: config.defaultAspectRatio,
      defaultSound: config.defaultSound,
      supportedModels: ["std", "pro", "4k"],
      durationRangeSeconds: [3, 15]
    }, "已读取Kling V3服务配置；本操作不消耗RH额度。")
  );

  server.registerTool(
    "kling_create_video",
    {
      title: "创建 Kling V3 文生视频",
      description: "根据文字描述提交一个会消耗RunningHub额度的Kling V3文生视频任务。仅在用户明确要求生成时调用。",
      inputSchema: {
        prompt: z.string().min(1).max(5000).describe("场景、人物、连续动作、运镜、光线和声音要求"),
        negative_prompt: z.string().max(2000).optional().describe("需要排除的畸形、闪烁、字幕、水印等"),
        duration: z.number().int().min(3).max(15).optional().describe("单段时长，3到15秒"),
        aspect_ratio: z.enum(["16:9", "9:16", "1:1"]).optional(),
        cfg_scale: z.number().min(0).max(1).optional(),
        sound: z.boolean().optional().describe("是否生成同步声音；开启通常增加费用"),
        multi_shot: z.boolean().optional().describe("是否让模型在本段内自动进行多镜头处理"),
        model: z.enum(["std", "pro", "4k"]).optional().describe("std默认；pro和4k需Railway显式解锁")
      },
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true, idempotentHint: false }
    },
    async (input) => {
      try {
        const model = resolveModel(input.model, config.defaultModel, config.allowPremiumModels);
        const payload = buildKlingPayload(input, {
          duration: config.defaultDuration,
          aspectRatio: config.defaultAspectRatio,
          sound: config.defaultSound
        });
        enforceGenerationInterval();
        const task = await client().createKlingVideo(model, payload);
        return toolResult(
          { ...task, model, request: payload },
          `Kling V3任务已提交，taskId=${task.taskId}，model=${model}，duration=${payload.duration}秒。请稍后调用kling_get_task查询。`
        );
      } catch (error) { return toolError(error); }
    }
  );

  server.registerTool(
    "kling_get_task",
    {
      title: "查询 Kling V3 任务",
      description: "查询Kling V3任务状态；成功时返回可下载的视频URL。不会创建新任务。",
      inputSchema: { task_id: z.string().min(1).max(100) },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true }
    },
    async ({ task_id }) => {
      try {
        const task = await client().queryTask(task_id);
        const summary = task.status === "SUCCESS"
          ? `任务成功：${task.results.map((item) => item.url).join("\n")}`
          : `任务状态：${task.status}${task.errorMessage ? `；${task.errorMessage}` : ""}`;
        return toolResult(task, summary);
      } catch (error) { return toolError(error); }
    }
  );

  server.registerTool(
    "kling_account_status",
    {
      title: "查询 RunningHub 账户状态",
      description: "查询RunningHub余额和并发任务状态；不会创建任务。",
      inputSchema: {},
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: true }
    },
    async () => {
      try {
        const account = await client().accountStatus();
        return toolResult(account, "已读取RunningHub账户状态；本操作不消耗生成额度。");
      } catch (error) { return toolError(error); }
    }
  );

  return server;
}

function sameToken(candidate, expected) {
  const left = Buffer.from(candidate || "");
  const right = Buffer.from(expected || "");
  return left.length === right.length && left.length > 0 && crypto.timingSafeEqual(left, right);
}

function authorized(req) {
  if (config.mcpAllowNoAuth) return true;
  const bearer = req.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  return sameToken(bearer, config.serviceApiToken);
}

export function registerMcpRoutes(app) {
  app.post("/mcp", async (req, res) => {
    if (!authorized(req)) {
      res.status(401).set("WWW-Authenticate", "Bearer").json({
        jsonrpc: "2.0",
        error: { code: -32001, message: "MCP未授权。ChatGPT选择No Auth时，请在Railway设置MCP_ALLOW_NO_AUTH=true。" },
        id: null
      });
      return;
    }

    const server = createKlingMcpServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    try {
      res.on("close", () => {
        transport.close().catch(() => {});
        server.close().catch(() => {});
      });
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error("MCP request failed", error);
      if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "MCP服务器错误" }, id: null });
    }
  });

  for (const method of ["get", "delete"]) {
    app[method]("/mcp", (_req, res) => {
      res.status(405).json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null });
    });
  }
}
