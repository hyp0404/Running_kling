# Kling V3.0：GitHub、Railway 与 ChatGPT App 部署手册

版本：1.0.0  
适用目标：通过文字描述在 RunningHub 创建 Kling V3 文生视频任务，并在 ChatGPT 中用 `@WINFIGHT` 调用。

## 1. 架构与费用

```text
ChatGPT / 你的前端
        ↓ HTTPS
Railway Node.js MCP + REST 服务
        ↓ RunningHub API Key
RunningHub Kling V3.0 Standard / Pro / 4K
        ↓
任务状态与视频下载 URL
```

Railway 不运行 Kling 模型，不需要 GPU，也不保存模型权重。它只保护 RunningHub API Key、校验参数、提交任务和查询结果。模型费用从 RunningHub 的 RH 账户扣除。

与旧 WINV7 的区别：

- WINV7 使用 Wan2.2 Animate V7，需要角色图和动作视频，并依赖 WebApp ID 与节点映射。
- 本项目使用 RunningHub 标准模型 API，只需要文字提示词，不需要 `WAN_WEBAPP_ID`，也没有节点映射。
- Kling V3 单次生成 3–15 秒。30–40 秒作品应拆成 4–6 个镜头分别生成，最后剪辑。

## 2. 项目文件

```text
.
├── .dockerignore
├── .env.example
├── .gitignore
├── .github/workflows/ci.yml
├── Dockerfile
├── railway.json
├── package.json
├── package-lock.json
├── README.md
├── DEPLOYMENT_GUIDE_CN.md
├── src
│   ├── config.js
│   ├── http-error.js
│   ├── kling.js
│   ├── mcp.js
│   ├── runninghub.js
│   └── server.js
└── test/kling.test.js
```

必须保证 GitHub 仓库根目录可以直接看到 `Dockerfile`、`railway.json`、`package.json` 和 `src/server.js`。不要把整个项目再套一层目录，否则 Railway 的构建根目录会不正确。

## 3. 上传到 GitHub

### 网页上传

1. 在 GitHub 新建空仓库，例如 `kling-v3-runninghub-mcp`。
2. 选择 **Add file → Upload files**。
3. 解压本项目 ZIP，然后上传解压后的全部文件和目录；不要只上传 ZIP。
4. 提交后进入仓库确认存在 `src/server.js`。

### Git 命令

```bash
git init
git add .
git commit -m "Deploy Kling V3 RunningHub MCP"
git branch -M main
git remote add origin https://github.com/你的用户名/kling-v3-runninghub-mcp.git
git push -u origin main
```

禁止把真实 `.env` 或 RunningHub API Key 提交到 GitHub。

## 4. 新建 Railway 服务

建议为 Kling 单独创建一个 Railway Service，不要直接覆盖已经可用的 WINV7 服务。这样两个 App 可以并存，也方便回滚。

1. Railway 点击 **New Project**。
2. 选择 **Deploy from GitHub repo**。
3. 选择刚创建的 `kling-v3-runninghub-mcp` 仓库。
4. 如果仓库根目录就是本项目，Root Directory 留空。
5. 打开服务的 **Variables**，配置下一节中的变量。
6. 打开 **Settings → Networking → Public Networking**，生成 Railway 域名。
7. 等待部署成功，然后访问 `https://你的域名/health`。

## 5. Railway Variables

| 变量 | 必需 | 推荐值 | 说明 |
|---|---:|---|---|
| `RUNNINGHUB_API_KEY` | 是 | 你的 RH API Key | 只放 Railway Variables |
| `RUNNINGHUB_BASE_URL` | 是 | `https://www.runninghub.ai` | 官方标准模型 API 域名；若你的密钥只属于中国站，可测试 `https://www.runninghub.cn` |
| `DEFAULT_KLING_MODEL` | 是 | `std` | 可选 `std`、`pro`、`4k` |
| `ALLOW_PREMIUM_MODELS` | 建议 | `false` | `false` 时拒绝 Pro/4K，防止误扣高额 RH |
| `MCP_ALLOW_NO_AUTH` | ChatGPT No Auth 必需 | `true` | 允许 ChatGPT 连接 `/mcp` |
| `MCP_MIN_GENERATION_INTERVAL_SECONDS` | 建议 | `45` | 两次 MCP 生成调用的最短间隔 |
| `SERVICE_API_TOKEN` | 使用 REST 时必需 | 32 位以上随机串 | 保护 `/api/*`；未设置时 REST 被禁用，MCP 不受影响 |
| `KLING_DEFAULT_DURATION` | 否 | `5` | 默认单段秒数，范围 3–15 |
| `KLING_DEFAULT_ASPECT_RATIO` | 否 | `16:9` | 可选 `16:9`、`9:16`、`1:1` |
| `KLING_DEFAULT_SOUND` | 否 | `false` | 同步声音通常会增加模型费用 |
| `RUNNINGHUB_TIMEOUT_MS` | 否 | `180000` | 提交/查询 HTTP 超时，不是生成总时长 |
| `PUBLIC_BASE_URL` | 否 | Railway 公网域名 | 留空时服务自动识别 |
| `CORS_ORIGINS` | 否 | 你的前端域名 | 多个域名用逗号分隔；留空允许所有来源 |
| `PORT` | 不要手填 | Railway 自动注入 | 本地默认 3000 |

最小可用配置：

```text
RUNNINGHUB_API_KEY=你的密钥
RUNNINGHUB_BASE_URL=https://www.runninghub.ai
DEFAULT_KLING_MODEL=std
ALLOW_PREMIUM_MODELS=false
MCP_ALLOW_NO_AUTH=true
MCP_MIN_GENERATION_INTERVAL_SECONDS=45
KLING_DEFAULT_DURATION=5
KLING_DEFAULT_ASPECT_RATIO=16:9
KLING_DEFAULT_SOUND=false
```

设置变量后 Railway 会自动重新部署。

## 6. 健康检查

打开：

```text
https://你的Railway域名/health
```

正确响应：

```json
{
  "ok": true,
  "service": "kling-v3-runninghub-chatgpt-mcp",
  "version": "1.0.0",
  "defaultModel": "std",
  "premiumModelsEnabled": false,
  "restApiEnabled": false,
  "mcp": {
    "endpoint": "/mcp",
    "noAuthenticationEnabled": true
  },
  "missing": []
}
```

如果 `ok=false` 或 HTTP 503，查看 `missing`，通常是没有设置 `RUNNINGHUB_API_KEY`。

## 7. 在 ChatGPT 创建 App

在 ChatGPT 的 Apps/Connectors 开发者页面创建：

```text
Name: WINFIGHT
Description: RunningHub Kling V3 文生视频、任务查询和余额检查
Connection: Server URL
Server URL: https://你的Railway域名/mcp
Authentication: No Auth
```

确认自定义 MCP 风险提示后创建。成功时应发现四个工具：

| 工具 | 作用 | 消耗生成额度 |
|---|---|---:|
| `kling_get_config` | 查看模型和费用保护 | 否 |
| `kling_account_status` | 查询 RH 余额 | 否 |
| `kling_create_video` | 提交文生视频任务 | 是 |
| `kling_get_task` | 查询状态和视频 URL | 否 |

先执行无费用测试：

```text
@WINFIGHT 检查服务配置和RunningHub余额，不要创建视频
```

然后执行 5 秒 Standard 测试：

```text
@WINFIGHT 使用std模型生成5秒16:9视频：两名原创古装剑客在月夜宫殿屋脊相隔十步对峙，衣摆随风，镜头缓慢横移；不要对白，不要字幕。生成前告诉我将消耗RH额度。
```

## 8. REST API 测试

使用下面的 REST 示例前，必须先在 Railway 设置 `SERVICE_API_TOKEN`。如果只通过 ChatGPT MCP 使用，可以不设置它。

### 查看服务信息

```bash
curl "https://你的域名/api/kling/info" \
  -H "Authorization: Bearer 你的SERVICE_API_TOKEN"
```

### 创建 5 秒视频

```bash
curl -X POST "https://你的域名/api/kling/create" \
  -H "Authorization: Bearer 你的SERVICE_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "std",
    "prompt": "Original cinematic wuxia duel on an imperial rooftop at night. Two adult swordsmen remain visually distinct. They exchange exactly three readable sword strikes, then separate. Stable lateral tracking shot, realistic cloth physics, no dialogue, synchronized wind and sword-clash effects.",
    "negative_prompt": "subtitles, watermark, extra people, duplicated bodies, fused swords, distorted hands, flicker, jump cuts",
    "duration": 5,
    "aspect_ratio": "16:9",
    "cfg_scale": 0.5,
    "sound": true,
    "multi_shot": false
  }'
```

返回 HTTP 202：

```json
{
  "taskId": "1234567890",
  "status": "RUNNING",
  "model": "std",
  "statusUrl": "https://你的域名/api/kling/task/1234567890"
}
```

### 查询任务

```bash
curl "https://你的域名/api/kling/task/1234567890" \
  -H "Authorization: Bearer 你的SERVICE_API_TOKEN"
```

成功后 `status` 为 `SUCCESS`，视频地址位于 `results[].url`。

## 9. 30–40 秒武侠打斗建议

不要一次生成 40 秒。建议使用相同的角色描述、服装、场景、月光方向和色彩块，分别生成：

1. 6 秒：屋脊远景对峙。
2. 7 秒：第一次三招试探。
3. 7 秒：屋脊追击与腾跃。
4. 8 秒：近距离高速交锋。
5. 6 秒：决胜一剑与定格收尾。

先用 `std + 5秒 + sound=false` 做低成本动作测试；构图和动作正确后，再启用 Pro/4K 或同步声音。纯文字生成仍可能出现人物或武器漂移，要求每段只完成一个明确动作，不要在一个提示词里堆叠十几个招式。

## 10. Pro/4K 解锁

默认设置：

```text
ALLOW_PREMIUM_MODELS=false
```

此时即使工具请求 `pro` 或 `4k`，服务也会拒绝，不会提交任务。确认 RunningHub 页面价格后，才改成：

```text
ALLOW_PREMIUM_MODELS=true
```

然后重新部署。默认模型仍建议保持：

```text
DEFAULT_KLING_MODEL=std
```

## 11. 常见错误

### `Cannot find module '/app/src/server.js'`

GitHub 仓库缺少 `src/server.js`，或 Railway Root Directory 指错。确认项目文件位于部署根目录，不要只上传 ZIP。

### Docker `COPY ... not found`

确认仓库根目录存在 `package.json`、`package-lock.json`、`Dockerfile`。本项目 Dockerfile 使用 `COPY . .`，不依赖额外 `config/` 目录。

### `/health` 返回 503

缺少 `RUNNINGHUB_API_KEY`。添加变量并等待重新部署。

### ChatGPT 创建 App 报错

依次检查：

1. `/health` 是否 `ok=true`。
2. `MCP_ALLOW_NO_AUTH=true` 是否已经触发重新部署。
3. Server URL 是否准确为 `https://域名/mcp`。
4. ChatGPT Authentication 是否选择 `No Auth`。
5. 直接用浏览器打开 `/mcp` 返回 405 是正常的，因为 MCP 使用 POST。

### RunningHub 返回 401/403

API Key 无效、过期，或 `RUNNINGHUB_BASE_URL` 与密钥所属站点不一致。先试官方文档域名 `https://www.runninghub.ai`；中国站账号必要时改为 `https://www.runninghub.cn`。

### RunningHub 返回 404

当前账号或区域可能未开放对应标准模型端点。先保持 `DEFAULT_KLING_MODEL=std`，并在 RunningHub 控制台确认 `kling-v3.0-std/text-to-video` 可运行。

### 任务一直 RUNNING

视频生成是异步任务。Railway 请求完成不代表模型已经生成完毕，等待后继续调用 `kling_get_task` 或 `/api/kling/task/:taskId`。不要重复创建同一个任务。

### No Auth 的费用风险

`MCP_ALLOW_NO_AUTH=true` 表示知道 `/mcp` 地址的人理论上可能调用生成工具。项目用最短生成间隔和 Premium 锁降低风险，但不等于完整认证。不要公开 Railway 域名；公开发布时应升级 OAuth，而不是长期使用 No Auth。

## 12. 官方接口依据

- Kling V3.0 Standard：`POST /openapi/v2/kling-v3.0-std/text-to-video`
- Kling V3.0 Pro：`POST /openapi/v2/kling-v3.0-pro/text-to-video`
- Kling V3 4K：`POST /openapi/v2/kling-v3-4k/text-to-video`
- 查询结果：`POST /openapi/v2/query`，请求体为 `{ "taskId": "..." }`

官方页面：

- [RunningHub Kling V3.0 Standard 文生视频](https://www.runninghub.ai/runninghub-api-doc-en/api-448184415)
- [RunningHub Kling V3.0 Pro 文生视频](https://www.runninghub.ai/call-api/api-detail/2019246066681319426)
- [RunningHub Kling V3 4K 文生视频](https://www.runninghub.ai/call-api/api-detail/2047563851324841987)
- [RunningHub V2 任务查询](https://www.runninghub.ai/runninghub-api-doc-en/api-425767807)

RunningHub 接口可能更新。部署后先做余额检查和 5 秒 Standard 测试，再开启批量生成或 Premium 模型。
