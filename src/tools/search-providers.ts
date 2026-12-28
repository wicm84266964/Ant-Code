import type { SearchResult } from "./search-ranking.ts";

export const endpoints = {
  brave: "https://api.search.brave.com/res/v1/web/search",
  tavily: "https://api.tavily.com/search",
  exa: "https://api.exa.ai/search",
  learn: "https://learn.microsoft.com/api/search",
  crossref: "https://api.crossref.org/works",
  github: "https://api.github.com/search/repositories",
  mdn: "https://developer.mozilla.org/api/v1/search",
  rss: "https://www.bing.com/search?format=rss"
};

type Request = { headers: Record<string, string>; body?: string };
type Options = {
  query: string;
  domains: string[];
  count: number;
  env?: NodeJS.ProcessEnv;
  read: (url: string, request: Request) => Promise<string>;
};
type Row = Record<string, unknown>;
function record(x: unknown): Row {
  return x && typeof x === "object" ? x as Row : {};
}
function rows(x: unknown) {
  return Array.isArray(x) ? x.map(record) : [];
}
function first(value: unknown) {
  return Array.isArray(value) ? value[0] : value;
}
function text(value: unknown) {
  return String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export async function queryProvider(endpoint: string, options: Options) {
  const provider = Object.keys(endpoints).find(key => endpoints[key as keyof typeof endpoints] === endpoint);
  if (!provider) throw new Error("Unknown search endpoint");
  const url = new URL(endpoint);
  const { query, count, domains, read } = options;
  const env = options.env ?? process.env;
  const headers: Record<string, string> = { accept: "application/json", "user-agent": "Ant-Code" };
  const scoped = query + (domains.length ? " (" + domains.map(d => "site:" + d).join(" OR ") + ")" : "");
  const put = (key: string, value: string | number) => url.searchParams.set(key, String(value));
  const chinese = /\p{Script=Han}/u.test(query);
  let body: string | undefined;
  const repo = /(?:^|\s|github\.com\/)([\w.-]+\/[\w.-]+)(?=[/\s]|$)/i.exec(query)?.[1];
  if (provider === "github" && repo && /版本|发布|releases?|changelog/i.test(query) &&
      !repo.split("/").some(part => part === "." || part === "..")) {
    url.pathname = "/repos/" + repo + "/releases";
    put("per_page", count);
    const releases = JSON.parse(await read(url.href, { headers }));
    if (!Array.isArray(releases)) throw Object.assign(new Error("Missing releases"), { code: "INVALID_RESPONSE" });
    const results: SearchResult[] = rows(releases).filter(item => item.html_url && !item.draft).map(item => ({
      title: repo + " · " + text(item.tag_name) + (item.prerelease ? " (prerelease)" : " (release)"),
      url: String(item.html_url), published: text(item.published_at), snippet: text(item.body).slice(0, 500)
    }));
    return { provider, results, url: url.href };
  }
  if (provider === "brave" || provider === "tavily" || provider === "exa") {
    const key = provider === "brave" ? env.BRAVE_SEARCH_API_KEY || env.BRAVE_API_KEY
      : provider === "tavily" ? env.TAVILY_API_KEY : env.EXA_API_KEY;
    if (!key) throw Object.assign(new Error("Missing search credential"), { code: "MISSING_KEY" });
    if (provider === "brave") {
      headers["X-Subscription-Token"] = key;
      put("q", scoped);
      put("count", count);
      put("text_decorations", "false");
    } else {
      headers.authorization = "Bearer " + key;
      headers["content-type"] = "application/json";
      body = JSON.stringify(provider === "tavily"
        ? { query, max_results: count, search_depth: "basic", include_domains: domains.length ? domains : undefined }
        : { query, numResults: count, contents: { highlights: true }, includeDomains: domains.length ? domains : undefined });
    }
  } else if (provider === "learn") {
    const q = query.replace(/微软|官方|文档|使用|怎么|如何|microsoft|documentation/gi, " ").trim();
    put("search", /UI\s*自动化|UI automation/i.test(q) ? q.replace(/windows/ig, "").replace(/UI\s*自动化|UI automation/i, '"UI Automation"').trim() : q || query);
    put("locale", chinese ? "zh-cn" : "en-us");
    put("$top", count);
  } else if (provider === "crossref") {
    put("query.bibliographic", query.replace(/论文|文献|paper[s]?\b/gi, "").trim() || query);
    put("rows", count);
    put("select", "title,DOI,published,container-title,author,URL");
  } else if (provider === "github") {
    put("q", query.replace(/github|仓库|repositories|repo\b/ig, "").trim() || query);
    put("per_page", count);
  } else if (provider === "mdn") {
    put("q", query.replace(/\bmdn\b/ig, "").trim() || query);
    put("locale", chinese ? "zh-CN" : "en-US");
  } else {
    throw new Error("Unknown search endpoint");
  }
  const data = record(JSON.parse(await read(url.href, { headers, body })));
  const raw = provider === "brave" ? record(data.web).results
    : provider === "crossref" ? record(data.message).items
    : provider === "github" ? data.items : provider === "mdn" ? data.documents : data.results;
  if (!Array.isArray(raw)) throw Object.assign(new Error("Missing result list"), { code: "INVALID_RESPONSE" });
  const results: SearchResult[] = rows(raw).map(item => {
    const author = rows(item.author).slice(0, 3).map(a => a.family).filter(Boolean).join(", ");
    const journal = first(item["container-title"]);
    const summary = item.description ?? item.content ?? item.summary ?? item.text
      ?? (Array.isArray(item.highlights) ? item.highlights.join(" ") : undefined)
      ?? [author, journal, item.DOI].filter(Boolean).join(" · ");
    const date = item.publishedDate ?? item.published_date ?? item.datePublished ?? item.lastUpdatedDate
      ?? first(first(record(item.published)["date-parts"]));
    return {
      title: text(first(item.title) ?? item.full_name),
      url: String(item.html_url ?? item.url ?? item.URL ?? (item.mdn_url ? new URL(String(item.mdn_url), url).href : "")),
      snippet: text(summary).slice(0, 1500), published: date ? String(date) : undefined
    };
  }).filter(item => item.title && item.url);
  return { provider, results, url: url.href };
}
