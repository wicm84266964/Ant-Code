// Offered only to a SuperAgent worker with an active upgrade handler.
export const ESCALATE_TASK = {
  name: "escalate_task",
  description: "Call alone only when evidence shows the current tools are insufficient. Continue the same task after the switch. Never use for retry, permission denial, routine validation or file count.",
  risk: "read", supportsAbort: false,
  inputSchema: { type: "object", required: ["evidence"], properties: {
    evidence: { type: "string", description: "Observed fact and missing capability." },
    work: { type: "string", enum: ["investigate", "extended", "impact"], description: "Switch from quick to independent full workflow." },
    delegation: { type: "string", enum: ["parallel", "review", "specialist"], description: "Only for a genuinely independent deliverable." },
    assignment: { type: "string", description: "Specific evidence or output expected of the child." }
  } }
};

function operationTool(name: "computer" | "browser", description: string) {
  return { name, description, risk: "browser", supportsAbort: true, inputSchema: {
    type: "object", required: ["action"], properties: {
      action: { type: "string" }, args: { type: "object" }
    }
  } };
}

export const BUILT_IN_TOOLS = Object.freeze([
  {
    name: "tool_result_read",
    description: "Retrieve a saved original tool result or handoff by evidenceId in this session before considering re-execution. Use item and nextOffset to page; preserved text follows session redaction and retention policy.",
    risk: "read",
    supportsAbort: false,
    inputSchema: { type: "object", required: ["evidenceId"], properties: {
      evidenceId: { type: "string" }, item: { type: "integer", minimum: 0 },
      offset: { type: "integer", minimum: 0 }, maxChars: { type: "integer", minimum: 1, maximum: 4000 }
    } }
  },
  {
    name: "read_file",
    description: "Read a UTF-8 text file inside the active workspace, or an approved/full-access local path. Model output is a bounded continuous excerpt. Continue with returned nextStartLine/nextStartColumn as startLine/startColumn; maxLines defaults to 200 for range reads. Reuse retained results unless the file changed or another range is needed.",
    risk: "read",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      required: ["path"],
      properties: {
        path: { type: "string" },
        maxBytes: { type: "number" },
        startLine: { type: "integer", minimum: 1 },
        startColumn: { type: "integer", minimum: 1, description: "1-based UTF-16 column on startLine; use the returned continuation value for long lines." },
        maxLines: { type: "integer", minimum: 1 }
      }
    }
  },
  {
    name: "read_image",
    description: "Inspect a local PNG, JPEG, GIF, or WebP file. Include what to inspect in question. A model with image input receives the pixels in its next request. A text model receives a written analysis from the active gateway's vision model. Workspace and path permissions apply.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["path"],
      properties: { path: { type: "string" }, question: { type: "string" } }
    }
  },
  {
    name: "list_files",
    description: "List direct children of a workspace directory, or an approved/full-access local directory. Defaults to 200 entries.",
    risk: "read",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        maxEntries: { type: "number" },
        offset: { type: "integer", minimum: 0, description: "Continue with the returned nextOffset. Results reflect current directory contents." }
      }
    }
  },
  {
    name: "glob",
    description: "Match workspace files with a glob pattern, or files under an approved/full-access local path. Defaults to 200 matches; pass a higher maxMatches only when a bounded extra slice is required.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["pattern"],
      properties: {
        pattern: { type: "string" },
        path: { type: "string" },
        maxMatches: { type: "number" },
        offset: { type: "integer", minimum: 0, description: "Continue with the returned nextOffset; reruns against current files." }
      }
    }
  },
  {
    name: "grep",
    description: "Search workspace text files, or text files under an approved/full-access local path. Defaults to 200 matches; pass a higher maxMatches only when a bounded extra slice is required.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["pattern"],
      properties: {
        pattern: { type: "string" },
        path: { type: "string" },
        maxMatches: { type: "number" },
        offset: { type: "integer", minimum: 0, description: "Continue with the returned nextOffset; reruns against current files." }
      }
    }
  },
  {
    name: "rg_search",
    description: "Search workspace files with local ripgrep using regex, glob filters, context lines, and bounded structured results. Falls back only by explicit caller choice; the legacy grep tool remains unchanged.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["pattern"],
      properties: {
        pattern: { type: "string" },
        path: { type: "string" },
        glob: { type: "array" },
        ignoreCase: { type: "boolean" },
        caseSensitive: { type: "boolean" },
        fixedStrings: { type: "boolean" },
        wordRegexp: { type: "boolean" },
        multiline: { type: "boolean" },
        hidden: { type: "boolean" },
        noIgnore: { type: "boolean" },
        offset: { type: "integer", minimum: 0, description: "Skip this many result rows, including context rows. Continue with nextOffset." },
        beforeContext: { type: "number" },
        afterContext: { type: "number" },
        maxResults: { type: "number", description: "Maximum returned rows, including context rows; default 100." },
        timeoutMs: { type: "number" }
      }
    }
  },
  {
    name: "rg_files",
    description: "List workspace files with local ripgrep, honoring .gitignore by default and supporting glob filters.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string" },
        offset: { type: "integer", minimum: 0, description: "Continue with nextOffset." },
        glob: { type: "array" },
        hidden: { type: "boolean" },
        noIgnore: { type: "boolean" },
        maxResults: { type: "number" },
        timeoutMs: { type: "number" }
      }
    }
  },
  {
    name: "rg_files_with_matches",
    description: "Return only workspace file paths that match a ripgrep pattern.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["pattern"],
      properties: {
        pattern: { type: "string" },
        offset: { type: "integer", minimum: 0, description: "Continue with nextOffset." },
        path: { type: "string" },
        glob: { type: "array" },
        ignoreCase: { type: "boolean" },
        fixedStrings: { type: "boolean" },
        hidden: { type: "boolean" },
        noIgnore: { type: "boolean" },
        maxResults: { type: "number" },
        timeoutMs: { type: "number" }
      }
    }
  },
  {
    name: "rg_count",
    description: "Count ripgrep matches or matching files in the workspace without returning every match.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["pattern"],
      properties: {
        pattern: { type: "string" },
        path: { type: "string" },
        mode: { type: "string", enum: ["matches", "files"] },
        glob: { type: "array" },
        ignoreCase: { type: "boolean" },
        fixedStrings: { type: "boolean" },
        hidden: { type: "boolean" },
        noIgnore: { type: "boolean" },
        timeoutMs: { type: "number" }
      }
    }
  },
  {
    name: "ts_symbols",
    description: "List TypeScript/JavaScript symbols for a workspace source file using the local TypeScript language service.",
    risk: "read",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      required: ["file"],
      properties: {
        file: { type: "string" },
        maxResults: { type: "number" }
      }
    }
  },
  {
    name: "ts_diagnostics",
    description: "Return bounded TypeScript/JavaScript syntactic and semantic diagnostics for a file or workspace.",
    risk: "read",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      properties: {
        file: { type: "string" },
        maxResults: { type: "number" },
        maxFiles: { type: "number" }
      }
    }
  },
  {
    name: "ts_find_definition",
    description: "Find the true TypeScript/JavaScript definition at a 1-based file line and column.",
    risk: "read",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      required: ["file", "line", "column"],
      properties: {
        file: { type: "string" },
        line: { type: "number" },
        column: { type: "number" },
        maxResults: { type: "number" }
      }
    }
  },
  {
    name: "ts_find_references",
    description: "Find true TypeScript/JavaScript references at a 1-based file line and column.",
    risk: "read",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      required: ["file", "line", "column"],
      properties: {
        file: { type: "string" },
        line: { type: "number" },
        column: { type: "number" },
        maxResults: { type: "number" }
      }
    }
  },
  {
    name: "git_status",
    description: "Show local git status without shell interpolation.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      properties: {
        pathspecs: { type: "array" }
      }
    }
  },
  {
    name: "git_diff",
    description: "Show local git diff or diff stat without shell interpolation.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      properties: {
        pathspecs: { type: "array" },
        stat: { type: "boolean" }
      }
    }
  },
  {
    name: "git_log",
    description: "Show bounded local git commit history without shell interpolation.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      properties: {
        maxCount: { type: "number" },
        path: { type: "string" },
        author: { type: "string" },
        grep: { type: "string" },
        since: { type: "string" }
      }
    }
  },
  {
    name: "git_show",
    description: "Show a bounded local git object, commit, tag, or file at a revision without shell interpolation.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["revision"],
      properties: {
        revision: { type: "string" },
        path: { type: "string" },
        stat: { type: "boolean" },
        maxBytes: { type: "number" }
      }
    }
  },
  {
    name: "git_branch_list",
    description: "List local and remote git branches with current/upstream metadata.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      properties: {
        all: { type: "boolean" },
        maxCount: { type: "number" }
      }
    }
  },
  {
    name: "git_stash_list",
    description: "List local git stash entries without shell interpolation.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      properties: {
        maxCount: { type: "number" }
      }
    }
  },
  {
    name: "git_tag_list",
    description: "List local git tags without shell interpolation.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      properties: {
        pattern: { type: "string" },
        maxCount: { type: "number" }
      }
    }
  },
  {
    name: "git_add",
    description: "Stage explicit workspace paths for git commit after write approval. Does not accept broad '.' staging.",
    risk: "write",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["paths"],
      properties: {
        paths: { type: "array" }
      }
    }
  },
  {
    name: "git_commit",
    description: "Create a git commit from already staged changes after write approval.",
    risk: "write",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["message"],
      properties: {
        message: { type: "string" },
        body: { type: "string" }
      }
    }
  },
  {
    name: "git_branch",
    description: "Create, switch, or delete local git branches after write approval. Delete requires explicit force=true.",
    risk: "write",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["action", "name"],
      properties: {
        action: { type: "string", enum: ["create", "switch", "delete"] },
        name: { type: "string" },
        startPoint: { type: "string" },
        force: { type: "boolean" }
      }
    }
  },
  {
    name: "git_stash",
    description: "Run explicit git stash actions after write approval. Supports push, apply, pop, drop, and show.",
    risk: "write",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["action"],
      properties: {
        action: { type: "string", enum: ["push", "apply", "pop", "drop", "show"] },
        ref: { type: "string" },
        message: { type: "string" },
        includeUntracked: { type: "boolean" },
        paths: { type: "array" }
      }
    }
  },
  {
    name: "git_tag",
    description: "Create or delete local git tags after write approval.",
    risk: "write",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["action", "name"],
      properties: {
        action: { type: "string", enum: ["create", "delete"] },
        name: { type: "string" },
        target: { type: "string" },
        message: { type: "string" }
      }
    }
  },
  {
    name: "write_file",
    description: "Create or replace a text file after policy approval; approved/full-access mode allows paths outside the workspace.",
    risk: "write",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      required: ["path", "content"],
      properties: {
        path: { type: "string" },
        content: { type: "string" }
      }
    }
  },
  {
    name: "edit_file",
    description: "Replace exact text in an existing text file after policy approval; approved/full-access mode allows paths outside the workspace.",
    risk: "write",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      required: ["path", "oldText", "newText"],
      properties: {
        path: { type: "string" },
        oldText: { type: "string" },
        newText: { type: "string" },
        expectedReplacements: { type: "number" },
        dryRun: { type: "boolean" }
      }
    }
  },
  {
    name: "powershell",
    description: "Run a PowerShell command through the permission engine.",
    risk: "execute",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["command"],
      properties: {
        command: { type: "string" },
        timeoutMs: { type: "number" }
      }
    }
  },
  {
    name: "bash",
    description: "Run a POSIX shell command through the permission engine.",
    risk: "execute",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["command"],
      properties: {
        command: { type: "string" },
        timeoutMs: { type: "number" }
      }
    }
  },
  {
    name: "background_shell",
    description: "Start a long-running terminal command as a registered background task with stdout/stderr logs, then return immediately. Use for discover, crawls, downloads, renders, servers, or other long jobs the user should be able to monitor and cancel while continuing the conversation.",
    risk: "execute",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      required: ["command"],
      properties: {
        command: { type: "string" },
        title: { type: "string" },
        taskId: { type: "string" },
        logDir: { type: "string" }
      }
    }
  },
  {
    name: "background_terminal_list",
    description: "List registered background terminal tasks for the current session/workspace before starting or restarting long-running services.",
    risk: "read",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      properties: {
        taskId: { type: "string" },
        activeOnly: { type: "boolean" },
        includeAllSessions: { type: "boolean" }
      }
    }
  },
  {
    name: "background_terminal_cancel",
    description: "Cancel a registered background terminal task by taskId through the same process-tree cleanup used by the Dashboard.",
    risk: "execute",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      required: ["taskId"],
      properties: {
        taskId: { type: "string" },
        includeAllSessions: { type: "boolean" }
      }
    }
  },
  operationTool("computer", "Desktop controls. Use help for args, windows to select, then observe. Use takeover for login. Recheck uncertain actions."),
  operationTool("browser", "Interactive browser. Use help for args, open {url}, observe, click or fill by role/name. Prefer web_fetch for static pages."),
  {
    name: "mcp_list",
    description: "List configured MCP servers, tools, prompts, resources, or read a resource from one configured MCP server.",
    risk: "mcp",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      properties: {
        server: { type: "string" },
        kind: { type: "string", enum: ["tools", "prompts", "resources", "resource"] },
        uri: { type: "string" },
        tool: { type: "string", description: "Return the complete definition of one named tool." },
        refresh: { type: "boolean" }
      }
    }
  },
  {
    name: "mcp_call",
    description: "Call a configured local or lab-approved MCP tool through the permission engine.",
    risk: "mcp",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["server", "tool"],
      properties: {
        server: { type: "string" },
        tool: { type: "string" },
        arguments: { type: "object" }
      }
    }
  },
  {
    name: "web_fetch",
    description: "Fetch an HTTP(S) URL and return text, markdown, or html through the network permission engine. Responses have a 32 MiB safety limit; an explicit maxBytes returns truncated content at that limit.",
    risk: "network",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["url"],
      properties: {
        url: { type: "string" },
        format: { type: "string", enum: ["text", "markdown", "html"] },
        pageStart: { type: "integer", minimum: 1 },
        find: { type: "string", description: "Locate a heading or text passage." },
        offset: { type: "integer", minimum: 0 },
        refresh: { type: "boolean" },
        timeoutMs: { type: "number" },
        maxBytes: { type: "number" }
      }
    }
  },
  {
    name: "web_search",
    description: "Search permitted sources, including configured search APIs and official documentation. Prefer domains for authoritative sources. Verify URLs with web_fetch and cite sources.",
    risk: "network",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["query"],
      properties: {
        query: { type: "string" },
        maxResults: { type: "number" },
        timeoutMs: { type: "number" },
        searxngUrl: { type: "string" },
        domains: { type: "array", items: { type: "string" }, description: "Restrict results to these domains and their subdomains." },
        refresh: { type: "boolean" }
      }
    }
  },
  {
    name: "document_intake",
    description: "Extract a bounded text preview from txt/md/html/xml/json/csv, Office (docx/pptx/xlsx), or searchable PDF within the workspace or with permission to read another local path. Use read_file for source code. PDFs default to a 20-page window; use pageStart/maxPages to continue. Scanned pages require separate OCR.",
    risk: "document",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      required: ["path"],
      properties: {
        path: { type: "string" },
        maxBytes: { type: "number", description: "Optional input file size limit in bytes. The text preview is bounded separately." },
        pageStart: { type: "number" },
        maxPages: { type: "number" }
      }
    }
  },
  {
    name: "skill_list",
    description: "List configured local skills and their bounded metadata.",
    risk: "read",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        includeDisabled: { type: "boolean" }
      }
    }
  },
  {
    name: "skill_read",
    description: "Read a bounded local skill instruction file before applying that workflow.",
    risk: "read",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string" }
      }
    }
  },
  {
    name: "skill_run",
    description: "Prepare a local skill instruction bundle for the current task. Scripts are not executed by this tool.",
    risk: "read",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      required: ["name"],
      properties: {
        name: { type: "string" },
        message: { type: "string" }
      }
    }
  },
  {
    name: "agent_run",
    description: "Run a configured one-shot local subagent with a focused task through the same lab gateway and local permission engine. Built-in profiles include explorer, web-researcher, planner, verifier, reviewer, browser-verifier, visual-verifier, and code-worker. Old research names resolve to web-researcher. Old junior, worker, and executor names resolve to code-worker. For broad work, split the job into bounded slices, set difficulty/modelTier deliberately, and provide writeScope plus acceptance for write tasks.",
    risk: "read",
    supportsAbort: true,
    inputSchema: {
      type: "object",
      required: ["profile", "query"],
      properties: {
        profile: { type: "string" },
        query: { type: "string" },
        taskId: { type: "string" },
        title: { type: "string" },
        parallel: { type: "boolean" },
        background: { type: "boolean" },
        groupId: { type: "string" },
        waitForGroup: { type: "string", enum: ["all", "any", "none"], description: "Group-wide wait condition. Use the same value for every task in a group. Conflicts merge as all > any > none." },
        wakeParent: { type: "boolean", description: "Group-wide parent wakeup. Use true for every task when the parent will wait for results. Joining a group cannot disable an existing wakeup request." },
        wakeReason: { type: "string" },
        purpose: { type: "string", enum: ["explore", "research", "plan", "execute", "verify", "review", "browser", "visual"] },
        difficulty: { type: "string", enum: ["quick", "standard", "deep"] },
        risk: { type: "string", enum: ["low", "medium", "high"] },
        modelTier: { type: "string" },
        writeScope: { type: "array", items: { type: "string" } },
        acceptance: { type: "array", items: { type: "string" } },
        contextPack: { type: "object" },
        evidenceIds: { type: "array", items: { type: "string" } }
      }
    }
  },
  {
    name: "todo_read",
    description: "Read the current session-local todo list.",
    risk: "read",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      properties: {}
    }
  },
  {
    name: "todo_write",
    description: "Replace the current session-local todo list. Prefer items, but todos/tasks/list are accepted aliases.",
    risk: "write",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      properties: {
        items: { type: "array" },
        todos: { type: "array" },
        tasks: { type: "array" },
        list: { type: "array" }
      }
    }
  },
  {
    name: "plan_update",
    description: "Replace the current session-local plan steps. Prefer steps, but plan/items are accepted aliases.",
    risk: "write",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      properties: {
        explanation: { type: "string" },
        steps: { type: "array" },
        plan: { type: "array" },
        items: { type: "array" }
      }
    }
  },
  {
    name: "schedule_list",
    description: "List host-owned scheduled prompts for this workspace. A schedule sends its saved prompt back into the bound session when due.",
    risk: "read",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      properties: {}
    }
  },
  {
    name: "schedule_create",
    description: "Propose a host-owned scheduled prompt. The user must confirm before it is saved. Before calling this tool, tell the user in plain language that the automatic task will run with full access and will not ask for permission again. Use cadence=once with delayMinutes for a single run, such as 5 minutes from now. Recurring cadences are daily, weekly, or interval. Do not ask the user to switch the session permission mode.",
    risk: "write",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      required: ["title", "prompt", "cadence"],
      properties: {
        title: { type: "string" },
        prompt: { type: "string" },
        cadence: { type: "string", enum: ["once", "daily", "weekly", "interval"] },
        time: { type: "string" },
        weekday: { type: ["string", "number"] },
        everyMinutes: { type: "integer" },
        delayMinutes: { type: "integer" },
        at: { type: "string" },
        permissionMode: { type: "string" }
      }
    }
  },
  {
    name: "ask_user",
    description: "Ask the local user for clarification during an interactive session. Supports plain text, single-choice, multi-choice, and custom-answer confirmation prompts.",
    risk: "read",
    supportsAbort: false,
    inputSchema: {
      type: "object",
      required: ["question"],
      properties: {
        header: { type: "string" },
        question: { type: "string" },
        choices: { type: "array" },
        multiple: { type: "boolean" },
        allowCustom: { type: "boolean" },
        confirmLabel: { type: "string" }
      }
    }
  }
]);

export function getToolDefinitions(): Array<{
  name: string; description: string; risk: string; supportsAbort: boolean;
  inputSchema: { type: string; properties: Record<string, unknown>; required?: string[]; [key: string]: unknown };
}> {
  return BUILT_IN_TOOLS.map((tool) => ({ ...tool, inputSchema: { ...tool.inputSchema } }));
}

// The order and schemas are part of the worker's cached prefix. Keep execution
// authorization separate, and avoid advertising automatic delegation.
export function getWorkerToolDefinitions() {
  const tools = getToolDefinitions();
  const agent = tools.find(tool => tool.name === "agent_run");
  if (agent) agent.description = "Collaborate mode only. Run the assigned specialist. For edits supply writeScope and acceptance. Use the same waitForGroup and wakeParent across a group.";
  return [...tools, ESCALATE_TASK];
}
