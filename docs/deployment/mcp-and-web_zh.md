# Ant Code 联网检索、网页读取与 MCP 配置

TUI 和 Dashboard 使用同一套工具。以下是 `lab-agent.config.json` 的局部配置，按需合并到已有字段，保留原有服务器和权限。更改环境变量后重新启动应用。

## 搜索

**免密钥模式**无需新配置。系统按问题选择 Microsoft Learn、MDN、GitHub、Crossref、部分文档站点的站点地图或百科，结合 Bing RSS 检索。Bing 与 DuckDuckGo 网页解析作为补充。查具体仓库的版本可写 `microsoft/playwright releases`。查询论文时可用物种名加 `papers`，搜索结果中的 DOI 和题录可用于追溯原文。

**通用搜索 API**需要显式选择。下面的配置先查 Brave，没有有效结果时再尝试 Tavily。两者都可能产生费用。只配置环境变量不会启用付费接口。

```json
{
  "web": {
    "searchProviders": ["brave", "tavily"],
    "fetchProvider": "auto"
  }
}
```

| 配置值 | 接口 | 密钥环境变量 |
| --- | --- | --- |
| `brave` | [Brave Web Search](https://api-dashboard.search.brave.com/documentation/services/web-search) | `BRAVE_SEARCH_API_KEY` 或 `BRAVE_API_KEY` |
| `tavily` | [Tavily Search](https://docs.tavily.com/documentation/api-reference/endpoint/search) | `TAVILY_API_KEY` |
| `exa` | [Exa Search](https://exa.ai/docs/reference/search) | `EXA_API_KEY` |

`web.searchProviders` 会替换自动选择的来源列表。还支持 `learn`、`mdn`、`github`、`crossref`、`rss`、`searxng`、`bing`、`duckduckgo`、`wikipedia`。自动模式和非付费来源最多同时查两路，共用 `timeoutMs`。指定 `domains` 会过滤结果域名和子域名，查询仍会发送给选定的搜索服务。实际请求受现有网络策略和授权控制，未自动添加白名单。

**私有搜索**可选择以下任一配置。

- 在 `web.searxngUrl` 或 `LAB_AGENT_SEARXNG_URL` 中指定启用了 JSON 格式的 SearXNG 地址。仅配置此地址时只使用该站点，失败也不会转发给公共搜索。需要混合检索时，在 `web.searchProviders` 显式列出 `searxng` 和其他允许来源。
- 将 `web.searchMcp` 设置为 `{"server":"catalog","tool":"search","queryParam":"query"}`，替换成现有服务名、工具名及查询参数名。这条路径优先级最高，只调用该 MCP。模型需有对应服务和 `mcp_call` 权限。工具需返回结构化内容或 JSON 文本，包含结果数组、`results` 或 `sources`，每项提供标题、网址及可选摘要。其他格式仍可通过 `mcp_call` 直接使用。

常见状态有 `ok`、`partial`（部分来源不可用）、`no_match`（无相关结果）。全部失败时查看来源错误，例如 `MISSING_KEY`、`HTTP_429`、`CHALLENGE`。限时、限流、缺少授权或搜索网站的人机验证都可能影响免密钥检索。可用 `refresh: true` 跳过当前工具实例的短时缓存。

## 读取网页

| `web.fetchProvider` | 行为 |
| --- | --- |
| `mcp-first`（原有默认值） | 优先 Fetch MCP，缺少服务或启动不可用时可用内置读取。权限拒绝、站点规则和 HTTP 错误直接返回 |
| `mcp-only` | 仅使用 Fetch MCP |
| `builtin` | 内置读取，支持静态网页、文本和 PDF 文本层 |
| `auto` | 先用内置读取。识别出脚本空页后，在有浏览器工具及交互授权渠道或完全访问权限时尝试用临时页面渲染 |

使用 `find` 定位小节、`offset` 从指定位置读取，内置 PDF 可用 `pageStart` 选起始页。Fetch MCP 的单次字符数和客户端的字节上限分别计算。返回 `nextOffset` 时，可作为下一次的 `offset`。服务未提供的最终地址和状态标为未知。遇到 `WEB_RENDER_REQUIRED` 表示页面需要脚本渲染。`auto` 渲染完成后关闭临时页面并恢复原页面选择。普通静态页不会启动浏览器。浏览器依赖和控制方式见[电脑操控指南](computer-control_zh.md)。

## MCP 连接与排查

原有 stdio 配置继续有效。按需在 `mcp.servers` 中追加远程服务条目，以下域名仅供示例。

```json
{
  "name": "catalog",
  "transport": "streamable-http",
  "url": "https://catalog.example/mcp",
  "authRef": "CATALOG",
  "startupTimeoutMs": 30000,
  "requestTimeoutMs": 10000,
  "toolRisks": { "search": "network" }
}
```

无需鉴权时省略 `authRef`。启用后，环境变量 `ANT_CODE_MCP_CATALOG_URL` 必须与配置的 URL 完全一致，`ANT_CODE_MCP_CATALOG_TOKEN` 存放 Bearer 令牌。连接使用 HTTP POST 的 JSON 或 SSE 响应，不自动发现远端服务。HTTP MCP 使用运行环境的 fetch，未单独接入内置检索的代理适配器。

- `/mcp doctor` 只检查配置及启动命令。`/mcp doctor --live` 启动已启用服务做工具发现，显示发现数、模型视图可见数与耗时。
- `mcp_list` 指定 `server` 后可用 `tool` 查单个工具参数，`refresh: true` 强制刷新。返回 `MCP_TOOL_FAILED` 时需检查服务报告的具体错误。
- SuperAgent 与 Dashboard 在同一个执行会话和权限范围内复用连接，空闲两分钟后释放。切换工作区或权限不会继续使用旧连接。
