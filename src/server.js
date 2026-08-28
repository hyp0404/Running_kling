import crypto from "node:crypto";
import axios from "axios";
import cors from "cors";
import express from "express";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import * as z from "zod/v4";

const SERVICE_NAME = "smooth-mix-wan22-rh-only-mcp";
const SERVICE_VERSION = "2.0.0";
const DEFAULT_WEBAPP_ID = "1979717870722650114";

function intEnv(name, fallback) {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(value) ? value : fallback;
}

function boolEnv(name, fallback = false) {
  const value = process.env[name]?.trim().toLowerCase();
  if (!value) return fallback;
  return ["1", "true", "yes", "on"].includes(value);
}

const config = {
  port: intEnv("PORT", 3000),
  runningHubBaseUrl: (
    process.env.RUNNINGHUB_BASE_URL || "https://www.runninghub.cn"
  ).replace(/\/$/, ""),
  runningHubApiKey: process.env.RUNNINGHUB_API_KEY?.trim() || "",
  webappId: process.env.WAN_WEBAPP_ID?.trim() || DEFAULT_WEBAPP_ID,
  instanceType: process.env.WAN_INSTANCE_TYPE?.trim() || "default",
  serviceApiToken: process.env.SERVICE_API_TOKEN?.trim() || "",
  mcpAllowNoAuth: boolEnv("MCP_ALLOW_NO_AUTH", false),
  minGenerationIntervalMs:
    intEnv("MCP_MIN_GENERATION_INTERVAL_SECONDS", 45) * 1000,
  requestTimeoutMs: intEnv("RUNNINGHUB_TIMEOUT_MS", 180000),
  corsOrigins: (process.env.CORS_ORIGINS || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
};

class AppError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.details = details;
  }
}

function missingConfig() {
  const missing = [];

  if (!config.runningHubApiKey) {
    missing.push("RUNNINGHUB_API_KEY");
  }

  if (!config.webappId) {
    missing.push("WAN_WEBAPP_ID");
  }

  return missing;
}

class RunningHubClient {
  constructor() {
    this.http = axios.create({
      baseURL: config.runningHubBaseUrl,
      timeout: config.requestTimeoutMs,
      maxBodyLength: Infinity,
      maxContentLength: Infinity
    });
  }

  headers(extra = {}) {
    return {
      Authorization: `Bearer ${config.runningHubApiKey}`,
      ...extra
    };
  }

  async request(action) {
    try {
      const response = await action();
      return response.data;
    } catch (error) {
      const status = error.response?.status || 502;
      const details = error.response?.data || error.message;

      throw new AppError(
        status,
        "RunningHub请求失败",
        details
      );
    }
  }

  async appDemo() {
    const data = await this.request(() =>
      this.http.get("/api/webapp/apiCallDemo", {
        params: {
          apiKey: config.runningHubApiKey,
          webappId: config.webappId
        },
        headers: this.headers()
      })
    );

    if (data?.code !== 0 || !Array.isArray(data?.data?.nodeInfoList)) {
      throw new AppError(
        502,
        "无法读取Smooth Mix Wan 2.2应用节点",
        data
      );
    }

    return data.data;
  }

  async createTask(nodeInfoList, instanceType = config.instanceType) {
    const payload = {
      webappId: Number(config.webappId),
      apiKey: config.runningHubApiKey,
      nodeInfoList,
      instanceType
    };

    const data = await this.request(() =>
      this.http.post(
        "/task/openapi/ai-app/run",
        payload,
        {
          headers: this.headers({
            "Content-Type": "application/json"
          })
        }
      )
    );

    if (data?.code !== 0 || !data?.data?.taskId) {
      throw new AppError(
        502,
        "Wan 2.2任务提交失败",
        data
      );
    }

    return data.data;
  }

  async outputs(taskId) {
    return this.request(() =>
      this.http.post(
        "/task/openapi/outputs",
        {
          apiKey: config.runningHubApiKey,
          taskId: String(taskId)
        },
        {
          headers: this.headers({
            "Content-Type": "application/json"
          })
        }
      )
    );
  }

  async accountStatus() {
    return this.request(() =>
      this.http.post(
        "/uc/openapi/accountStatus",
        {
          apikey: config.runningHubApiKey
        },
        {
          headers: this.headers({
            "Content-Type": "application/json"
          })
        }
      )
    );
  }
}

function runningHub() {
  const missing = missingConfig();

  if (missing.length) {
    throw new AppError(
      503,
      `服务缺少环境变量：${missing.join(", ")}`
    );
  }

  return new RunningHubClient();
}

const ROLE_SPECS = {
  width: [
    "设置视频宽度",
    "视频宽度",
    "video width",
    "width"
  ],
  height: [
    "设置视频高度",
    "视频高度",
    "video height",
    "height"
  ],
  prompt: [
    "输入提示词",
    "正向提示词",
    "text prompt",
    "positive prompt"
  ],
  fps: [
    "帧率设置",
    "视频帧率",
    "frame rate",
    "fps"
  ],
  duration: [
    "视频时长",
    "生成时长",
    "video duration",
    "duration"
  ],
  prompt_mode: [
    "提示词切换",
    "手写1",
    "扩写2",
    "prompt mode",
    "prompt switch"
  ],
  emotion: [
    "人物情绪",
    "character emotion",
    "emotion"
  ],
  light_source: [
    "光源类型",
    "light source"
  ],
  lighting: [
    "光线类型",
    "lighting type",
    "lighting"
  ],
  scene_type: [
    "场景类型",
    "scene type"
  ],
  focal_length: [
    "焦距",
    "focal length",
    "lens"
  ],
  special_effect: [
    "特效镜头",
    "special effect"
  ],
  color_tone: [
    "色调",
    "color tone"
  ],
  visual_style: [
    "视觉风格",
    "visual style"
  ],
  movement_scene: [
    "运动场景",
    "movement scene",
    "motion scene"
  ],
  camera_motion: [
    "运镜方式",
    "镜头运动",
    "camera motion"
  ],
  shot_type: [
    "镜头类型",
    "shot type"
  ]
};

function nodeText(node) {
  return [
    node.nodeId,
    node.nodeName,
    node.fieldName,
    node.description,
    node.descriptionEn
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function roleScore(node, role) {
  const text = nodeText(node);
  let score = 0;

  for (const keyword of ROLE_SPECS[role]) {
    const lower = keyword.toLowerCase();

    if (text.includes(lower)) {
      score += lower.length >= 4 ? 10 : 5;
    }
  }

  if (
    role === "prompt" &&
    /切换|模式|switch|mode/.test(text)
  ) {
    score -= 30;
  }

  if (
    role === "prompt_mode" &&
    !/切换|模式|switch|mode|手写1|扩写2/.test(text)
  ) {
    score -= 30;
  }

  return score;
}

function resolveMapping(nodes) {
  const mappings = {};
  const candidates = {};

  for (const role of Object.keys(ROLE_SPECS)) {
    const ranked = nodes
      .map((node) => ({
        node,
        score: roleScore(node, role)
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);

    candidates[role] = ranked
      .slice(0, 3)
      .map(({ node, score }) => ({
        nodeId: String(node.nodeId),
        nodeName: node.nodeName,
        fieldName: node.fieldName,
        fieldType: node.fieldType,
        description: node.description,
        score
      }));

    if (
      ranked.length &&
      (!ranked[1] || ranked[0].score > ranked[1].score)
    ) {
      const node = ranked[0].node;

      mappings[role] = {
        nodeId: String(node.nodeId),
        fieldName: String(node.fieldName)
      };
    }
  }

  const warnings = [];

  if (!mappings.prompt) {
    warnings.push("无法唯一识别“输入提示词”节点");
  }

  if (!mappings.prompt_mode) {
    warnings.push(
      "无法唯一识别“提示词切换”节点；为防止扣钱包，禁止提交任务"
    );
  }

  return {
    valid: Boolean(
      mappings.prompt &&
      mappings.prompt_mode
    ),
    pureRhModeReady: Boolean(mappings.prompt_mode),
    mappings,
    candidates,
    warnings
  };
}

function nodeKey(nodeId, fieldName) {
  return `${String(nodeId)}::${String(fieldName)}`;
}

function applyInputs(nodes, mapping, input) {
  const roleByNode = new Map(
    Object.entries(mapping).map(([role, target]) => [
      nodeKey(target.nodeId, target.fieldName),
      role
    ])
  );

  const values = {
    prompt: input.negative_prompt
      ? `${input.prompt}\n\nNegative constraints / 必须避免：${input.negative_prompt}`
      : input.prompt,

    prompt_mode: "1",
    width: input.width,
    height: input.height,
    fps: input.fps,
    duration: input.duration,
    emotion: input.emotion,
    light_source: input.light_source,
    lighting: input.lighting,
    scene_type: input.scene_type,
    focal_length: input.focal_length,
    special_effect: input.special_effect,
    color_tone: input.color_tone,
    visual_style: input.visual_style,
    movement_scene: input.movement_scene,
    camera_motion: input.camera_motion,
    shot_type: input.shot_type
  };

  return nodes.map((node) => {
    const role = roleByNode.get(
      nodeKey(node.nodeId, node.fieldName)
    );

    const value = role
      ? values[role]
      : undefined;

    if (
      value === undefined ||
      value === null ||
      value === ""
    ) {
      return { ...node };
    }

    return {
      ...node,
      fieldValue: String(value)
    };
  });
}

function normalizeOutputs(result) {
  if (
    result?.code === 0 &&
    Array.isArray(result.data) &&
    result.data.length
  ) {
    const files = result.data
      .map((item) => ({
        fileUrl: item.fileUrl,
        fileType: item.fileType,
        nodeId: item.nodeId,
        taskCostTime: item.taskCostTime
      }))
      .filter((item) => item.fileUrl);

    return {
      status: "SUCCESS",
      done: true,
      files,
      raw: result.data
    };
  }

  if (result?.code === 804) {
    return {
      status: "RUNNING",
      done: false,
      files: []
    };
  }

  if (result?.code === 813) {
    return {
      status: "QUEUED",
      done: false,
      files: []
    };
  }

  if (result?.code === 805) {
    return {
      status: "FAILED",
      done: true,
      files: [],
      error:
        result.data?.failedReason ||
        result.msg ||
        result.data
    };
  }

  return {
    status: "PENDING",
    done: false,
    files: [],
    code: result?.code,
    message: result?.msg,
    raw: result?.data
  };
}

function toolResult(data, summary) {
  return {
    structuredContent: data,
    content: [
      {
        type: "text",
        text:
          summary ||
          JSON.stringify(data, null, 2)
      }
    ]
  };
}

function toolError(error) {
  const message =
    error?.message ||
    "未知错误";

  return {
    isError: true,
    structuredContent: {
      error: message,
      details: error?.details
    },
    content: [
      {
        type: "text",
        text: error?.details
          ? `${message}\n${JSON.stringify(error.details)}`
          : message
      }
    ]
  };
}

let lastGenerationAt = 0;

function enforceGenerationInterval() {
  const now = Date.now();

  const remaining =
    config.minGenerationIntervalMs -
    (now - lastGenerationAt);

  if (remaining > 0) {
    throw new AppError(
      429,
      `生成请求过于频繁，请等待${Math.ceil(
        remaining / 1000
      )}秒后重试`
    );
  }

  lastGenerationAt = now;
}

function createMcpServer() {
  const server = new McpServer(
    {
      name: SERVICE_NAME,
      version: SERVICE_VERSION
    },
    {
      instructions:
        "这是RunningHub Smooth Mix Wan 2.2纯文字文生视频工具，主要消耗RH币。" +
        "创建前先调用wan_check_mapping，服务器会强制手写提示词模式1，禁止扩写API。" +
        "打斗视频建议每段5到8秒，30到40秒成片应拆成多段，并在每段提示词中写明起始与结束姿势。"
    }
  );

  server.registerTool(
    "wan_get_config",
    {
      title: "查看 Wan 2.2 RH 服务配置",
      description:
        "读取应用ID、默认参数和RH计费保护状态；不会创建任务。",
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false
      }
    },
    async () =>
      toolResult(
        {
          service: SERVICE_NAME,
          version: SERVICE_VERSION,
          webappId: config.webappId,
          billingProtection:
            "强制提示词手写模式=1；无法识别该节点时拒绝生成",
          expectedBilling:
            "RunningHub Standard GPU运行时按RH币结算",
          defaults: {
            width: 1280,
            height: 720,
            fps: 16,
            duration: 5,
            instanceType: config.instanceType
          },
          recommendedFightSegmentSeconds: [5, 8]
        },
        "已读取Wan 2.2 RH服务配置；未创建任务。"
      )
  );

  server.registerTool(
    "wan_check_mapping",
    {
      title: "检查 Wan 2.2 应用节点",
      description:
        "读取AI应用节点并检查提示词及纯RH手写模式映射；不会生成视频。",
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true
      }
    },
    async () => {
      try {
        const demo =
          await runningHub().appDemo();

        const mapping =
          resolveMapping(demo.nodeInfoList);

        return toolResult(
          {
            webappId: config.webappId,
            webappName: demo.webappName,
            ...mapping
          },
          mapping.valid
            ? "节点映射有效：已找到提示词和手写模式节点，可以仅按RH算力模式提交。"
            : `节点映射无效：${mapping.warnings.join("；")}`
        );
      } catch (error) {
        return toolError(error);
      }
    }
  );

  server.registerTool(
    "wan_create_text_video",
    {
      title: "创建 Wan 2.2 文生动作视频",
      description:
        "根据文字描述生成动作或打斗视频，强制使用手写模式1并消耗RunningHub RH算力。仅在用户明确要求生成时调用。",
      inputSchema: {
        prompt: z
          .string()
          .min(1)
          .max(6000)
          .describe(
            "人物、场景、逐秒连续动作、运镜和光线的完整描述"
          ),

        negative_prompt: z
          .string()
          .max(2000)
          .optional()
          .describe(
            "字幕、水印、变脸、瞬移、肢体畸形等排除项"
          ),

        width: z
          .number()
          .int()
          .min(512)
          .max(1280)
          .optional()
          .default(1280),

        height: z
          .number()
          .int()
          .min(512)
          .max(720)
          .optional()
          .default(720),

        fps: z
          .number()
          .int()
          .min(8)
          .max(24)
          .optional()
          .default(16),

        duration: z
          .number()
          .int()
          .min(2)
          .max(10)
          .optional()
          .default(5),

        emotion: z
          .string()
          .max(100)
          .optional(),

        light_source: z
          .string()
          .max(100)
          .optional(),

        lighting: z
          .string()
          .max(100)
          .optional(),

        scene_type: z
          .string()
          .max(100)
          .optional(),

        focal_length: z
          .string()
          .max(100)
          .optional(),

        special_effect: z
          .string()
          .max(100)
          .optional(),

        color_tone: z
          .string()
          .max(100)
          .optional(),

        visual_style: z
          .string()
          .max(100)
          .optional(),

        movement_scene: z
          .string()
          .max(100)
          .optional(),

        camera_motion: z
          .string()
          .max(100)
          .optional(),

        shot_type: z
          .string()
          .max(100)
          .optional(),

        instance_type: z
          .enum(["default", "plus"])
          .optional()
          .describe(
            "default=Standard算力；plus消耗更多RH币"
          )
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: true,
        idempotentHint: false
      }
    },
    async (input) => {
      try {
        enforceGenerationInterval();

        const demo =
          await runningHub().appDemo();

        const resolved =
          resolveMapping(demo.nodeInfoList);

        if (!resolved.valid) {
          throw new AppError(
            422,
            "应用节点映射不安全，已阻止生成以避免误扣钱包",
            resolved
          );
        }

        const nodeInfoList =
          applyInputs(
            demo.nodeInfoList,
            resolved.mappings,
            input
          );

        const created =
          await runningHub().createTask(
            nodeInfoList,
            input.instance_type ||
              config.instanceType
          );

        const data = {
          taskId: String(created.taskId),
          status: "QUEUED",
          webappId: config.webappId,
          webappName: demo.webappName,
          billingMode:
            "manual-prompt-rh-runtime",
          request: {
            prompt: input.prompt,
            width: input.width,
            height: input.height,
            fps: input.fps,
            duration: input.duration,
            promptMode: 1,
            instanceType:
              input.instance_type ||
              config.instanceType
          }
        };

        return toolResult(
          data,
          `Wan 2.2任务已提交，taskId=${data.taskId}，时长=${input.duration}秒，提示词模式=1。请稍后调用wan_get_task查询。`
        );
      } catch (error) {
        return toolError(error);
      }
    }
  );

  server.registerTool(
    "wan_get_task",
    {
      title: "查询 Wan 2.2 视频任务",
      description:
        "查询排队、运行、成功或失败状态；成功时返回可下载的视频链接。",
      inputSchema: {
        task_id: z
          .string()
          .min(1)
          .max(100)
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true
      }
    },
    async ({ task_id }) => {
      try {
        const result =
          await runningHub().outputs(task_id);

        const normalized =
          normalizeOutputs(result);

        const data = {
          taskId: task_id,
          ...normalized
        };

        const summary =
          normalized.status === "SUCCESS"
            ? `任务成功：${normalized.files
                .map((file) => file.fileUrl)
                .join("\n")}`
            : `任务状态：${normalized.status}${
                normalized.error
                  ? `；${JSON.stringify(
                      normalized.error
                    )}`
                  : ""
              }`;

        return toolResult(data, summary);
      } catch (error) {
        return toolError(error);
      }
    }
  );

  server.registerTool(
    "wan_account_status",
    {
      title: "查询 RunningHub 余额",
      description:
        "查询RH币、钱包余额和并发任务数；不会创建任务。",
      inputSchema: {},
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: true
      }
    },
    async () => {
      try {
        const status =
          await runningHub().accountStatus();

        return toolResult(
          status,
          "已读取RunningHub账户状态；未创建任务。"
        );
      } catch (error) {
        return toolError(error);
      }
    }
  );

  return server;
}

function sameToken(candidate, expected) {
  const left =
    Buffer.from(candidate || "");

  const right =
    Buffer.from(expected || "");

  return (
    left.length === right.length &&
    left.length > 0 &&
    crypto.timingSafeEqual(left, right)
  );
}

function mcpAuthorized(req) {
  if (config.mcpAllowNoAuth) {
    return true;
  }

  const bearer =
    req
      .get("authorization")
      ?.replace(/^Bearer\s+/i, "") || "";

  return sameToken(
    bearer,
    config.serviceApiToken
  );
}

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use(
  express.json({
    limit: "2mb"
  })
);

app.use(
  cors({
    origin(origin, callback) {
      if (
        !origin ||
        !config.corsOrigins.length ||
        config.corsOrigins.includes(origin)
      ) {
        callback(null, true);
        return;
      }

      callback(
        new AppError(
          403,
          "该来源不在CORS_ORIGINS白名单中"
        )
      );
    }
  })
);

app.get("/health", (_req, res) => {
  const missing = missingConfig();

  res
    .status(missing.length ? 503 : 200)
    .json({
      ok: !missing.length,
      service: SERVICE_NAME,
      version: SERVICE_VERSION,
      runningHubBaseUrl:
        config.runningHubBaseUrl,
      webappId: config.webappId,
      instanceType: config.instanceType,
      billingProtection:
        "force-manual-prompt-mode-1",
      mcp: {
        endpoint: "/mcp",
        noAuthenticationEnabled:
          config.mcpAllowNoAuth
      },
      missing
    });
});

app.post("/mcp", async (req, res) => {
  if (!mcpAuthorized(req)) {
    res
      .status(401)
      .set("WWW-Authenticate", "Bearer")
      .json({
        jsonrpc: "2.0",
        error: {
          code: -32001,
          message:
            "MCP未授权。ChatGPT选择No Auth时，请在Railway设置MCP_ALLOW_NO_AUTH=true。"
        },
        id: null
      });

    return;
  }

  const server = createMcpServer();

  const transport =
    new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined
    });

  try {
    res.on("close", () => {
      transport.close().catch(() => {});
      server.close().catch(() => {});
    });

    await server.connect(transport);

    await transport.handleRequest(
      req,
      res,
      req.body
    );
  } catch (error) {
    console.error(
      "MCP request failed",
      error
    );

    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: {
          code: -32603,
          message: "MCP服务器错误"
        },
        id: null
      });
    }
  }
});

for (const method of ["get", "delete"]) {
  app[method]("/mcp", (_req, res) => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed"
      },
      id: null
    });
  });
}

app.use((_req, _res, next) => {
  next(
    new AppError(
      404,
      "接口不存在"
    )
  );
});

app.use((error, _req, res, _next) => {
  const status =
    error.status || 500;

  if (status >= 500) {
    console.error(error);
  }

  res.status(status).json({
    error:
      error.message ||
      "服务器错误",
    details: error.details
  });
});

app.listen(
  config.port,
  "0.0.0.0",
  () => {
    console.log(
      `${SERVICE_NAME} v${SERVICE_VERSION} listening on :${config.port}`
    );
  }
);