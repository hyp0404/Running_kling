# Kling V3 × RunningHub × ChatGPT MCP

这是一个可以直接部署到 Railway 的 Node.js 中转服务。它让 ChatGPT App 通过 MCP 调用 RunningHub 的 Kling V3 文生视频标准模型 API，也提供普通 REST API。

核心能力：

- `POST /mcp`：ChatGPT 自定义 App 的 Streamable HTTP MCP 入口。
- `POST /api/kling/create`：提交 3–15 秒 Kling V3 文生视频任务。
- `GET /api/kling/task/:taskId`：查询任务并取得视频 URL。
- `GET /api/kling/account`：查询 RunningHub 账户状态。
- 支持 `std`、`pro`、`4k`，默认只开放 `std`，避免误用高价模型。

Railway 只承担 API/MCP 中转，不运行模型，也不需要 GPU。视频生成费用由 RunningHub 从 RH 账户扣除。

完整步骤请阅读 [DEPLOYMENT_GUIDE_CN.md](DEPLOYMENT_GUIDE_CN.md)。

## 本地运行

```bash
cp .env.example .env
npm install
npm test
set -a && . ./.env && set +a
npm start
```

访问：

```text
http://localhost:3000/health
```

## 最小 Railway 变量

```text
RUNNINGHUB_API_KEY=你的RunningHub密钥
RUNNINGHUB_BASE_URL=https://www.runninghub.ai
DEFAULT_KLING_MODEL=std
ALLOW_PREMIUM_MODELS=false
MCP_ALLOW_NO_AUTH=true
MCP_MIN_GENERATION_INTERVAL_SECONDS=45
```

ChatGPT App Server URL：

```text
https://你的Railway域名/mcp
```
