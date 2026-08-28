import axios from "axios";
import { HttpError } from "./http-error.js";
import { KLING_ENDPOINTS, normalizeTask } from "./kling.js";

export class RunningHubClient {
  constructor({ baseUrl, apiKey, timeoutMs }) {
    this.apiKey = apiKey;
    this.http = axios.create({ baseURL: baseUrl, timeout: timeoutMs });
  }

  headers() {
    return { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" };
  }

  async request(action) {
    try {
      const response = await action();
      return response.data;
    } catch (error) {
      const status = error.response?.status || 502;
      const details = error.response?.data || error.message;
      throw new HttpError(status, "RunningHub请求失败", details);
    }
  }

  async createKlingVideo(model, payload) {
    const endpoint = KLING_ENDPOINTS[model];
    const data = await this.request(() => this.http.post(endpoint, payload, { headers: this.headers() }));
    if (!data?.taskId) throw new HttpError(502, "Kling任务提交失败", data);
    return normalizeTask(data);
  }

  async queryTask(taskId) {
    const data = await this.request(() => this.http.post(
      "/openapi/v2/query",
      { taskId: String(taskId) },
      { headers: this.headers() }
    ));
    if (!data?.taskId && !data?.status) throw new HttpError(502, "无法读取Kling任务状态", data);
    return normalizeTask({ ...data, taskId: data.taskId || taskId });
  }

  async accountStatus() {
    return this.request(() => this.http.post(
      "/uc/openapi/accountStatus",
      { apikey: this.apiKey },
      { headers: this.headers() }
    ));
  }
}
