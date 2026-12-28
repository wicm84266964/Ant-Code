---
module: src/mcp
owner: lab-tooling
implementation_status: independent
implementer_old_source_exposure: limited-audit-context
references:
  - lab_spec: docs/specs/mvp-product-spec.md
  - public_protocol: Model Context Protocol
design_notes:
  - Supports configured local stdio servers and explicitly selected Streamable HTTP endpoints.
  - Does not auto-discover, auto-install, or contact remote MCP marketplaces.
  - Uses JSON-RPC over stdio or HTTP with JSON and SSE responses for initialize, tools/list, tools/call, prompts/list, resources/list, and resources/read.
  - Maintains persistent per-server clients with tool caches, status records, reconnect/disconnect controls, timeout handling, and bounded stderr summaries.
  - Provides configured server/tool/prompt/resource listing through slash commands and the mcp_list model tool.
  - Normalizes Windows `npx` stdio launches through `cmd /c` so configured npm MCP servers run from PowerShell environments.
  - Reuses transports within one managed session and policy scope. Releases idle connections after two minutes and closes one-shot callers on completion.
  - MCP tool risk comes from local config and unknown risk defaults to ask.
  - MCP tool calls pass through the permission engine before invocation.
  - Server enablement comes from local configuration and recommendations. Discovery respects role scope and remote network policy.
prohibited_sources_checked:
  - old source code was not copied
  - old inline source maps were not used
---

# MCP Provenance

The MCP module uses only configured servers. Named HTTP credentials are bound to the configured endpoint. The built-in tool adapter preserves discovery data for the model and treats server-reported tool errors as failures.
