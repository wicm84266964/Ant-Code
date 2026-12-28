export type SearchResult = {
  title: string;
  url: string;
  snippet: string;
  engine?: unknown;
  source?: string;
  published?: string;
};

export function searchDomains(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some(v => typeof v !== "string" || !/^[\p{L}\d.-]+$/u.test(v) || !URL.canParse("https://" + v))) {
    throw Object.assign(new Error("domains must contain host names"), { code: "WEB_SEARCH_INVALID_DOMAINS" });
  }
  return value.map(host => new URL("https://" + host).hostname);
}

function termsOf(query: string) {
  const text = query.toLowerCase().replace(/官方|文档|搜索|使用|请问|最新|介绍|查询|教程|怎么|如何|百科|是什么/g, " ");
  const terms = text.match(/[a-z0-9][a-z0-9_+#.-]*|[\p{Script=Han}]+/gu) ?? [];
  const words = terms.filter(word => !/^(the|and|for|how|to|what|is|official|documentation|docs?|latest|a|on|of|in|from|with|api|site)$/i.test(word));
  return [...new Set((words.length ? words : terms).flatMap(w => {
    if (!/^\p{Script=Han}{3,}$/u.test(w)) return [w];
    return Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2));
  }))];
}

export function rankResults(query: string, rows: SearchResult[], domains: string[]) {
  const terms = termsOf(query);
  const docs = /官方|文档|官网|手册|\b(?:official|docs?|documentation|api)\b/i.test(query);
  const releases = /版本|发布|release|changelog/i.test(query);
  const academic = /论文|文献|doi\b|pubmed|paper\b/i.test(query);
  const recent = /最新|今天|近期|latest|today/i.test(query);
  const candidates = [];
  for (const row of rows) {
    if (!URL.canParse(row.url)) continue;
    const url = new URL(row.url);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) continue;
    const host = url.hostname;
    if (domains.length && !domains.some(d => host === d || host.endsWith("." + d))) continue;
    const title = (host + " " + row.title + " " + url.pathname).toLowerCase();
    const text = title + " " + row.snippet.toLowerCase();
    const matches = terms.filter(term => text.includes(term));
    const strongSource = ["learn", "mdn", "crossref", "github", "sitemap", "brave", "exa", "tavily", "searxng"].includes(row.source ?? "");
    if (terms.length && matches.length < Math.ceil(terms.length / (strongSource ? 3 : 2))) continue;
    let score = matches.length * 5 + matches.filter(term => title.includes(term)).length * 4;
    if (strongSource) score += 4;
    if (docs) {
      if (/^(docs?|developer[s]?|learn|support)\./.test(host) || /\/(docs?|reference|guide|api)\b/.test(url.pathname)) score += 9;
      if (terms.some(t => t.length > 2 && host.split(".").includes(t))) score += 8;
      if (host.endsWith(".wikipedia.org")) score -= 20;
      if (row.source === "learn" || row.source === "mdn" || row.source === "sitemap") score += 10;
      if (row.source === "sitemap" && /\/docs\/[^/]+$/.test(url.pathname)) score += 4;
    }
    if (academic && /(^|\.)(doi.org|ncbi.nlm.nih.gov|openalex.org|crossref.org)$/.test(host)) score += 10;
    if (releases && /\/(releases|changelog)\b/i.test(url.pathname)) score += 10;
    if (recent && row.published) {
      const days = (Date.now() - Date.parse(row.published)) / 86400000;
      if (days >= 0 && days <= 30) score += 6;
    }
    if (url.pathname !== "/") score++;
    if (domains.length && matches.length) score += 20;
    if (score < 0) continue;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) if (/^(utm_|gclid$|fbclid$)/i.test(key)) url.searchParams.delete(key);
    url.searchParams.sort();
    const doi = text.match(/\b10\.\d{4,9}\/[-._;()/:a-z0-9]+/i)?.[0];
    candidates.push({ score, key: doi ?? url.href, row });
  }
  const seen = new Set<string>();
  return candidates.sort((a, b) => b.score - a.score).filter(({ key }) => {
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(({ row }) => row);
}
