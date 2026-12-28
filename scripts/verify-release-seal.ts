#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { ROOT, collectFiles, rel } from "./audit-common.ts";

const failures: string[] = [];
const REVIEWED_RUNTIME_DEPENDENCIES = new Map([
  ["playwright-core", {
    versionSpec: "1.61.1",
    installedVersion: "1.61.1",
    license: "Apache-2.0",
    provenanceMarker: "open_source: Playwright Core browser automation, Apache-2.0 licensed, public npm package"
  }],
  ["@napi-rs/canvas", {
    versionSpec: "1.0.9",
    installedVersion: "1.0.9",
    license: "MIT",
    provenanceMarker: "open_source: napi-rs canvas PDF page rendering backend, MIT licensed, public npm package"
  }],
  ["@vscode/ripgrep", {
    versionSpec: "1.18.0",
    installedVersion: "1.18.0",
    license: "MIT",
    provenanceMarker: "open_source: vscode-ripgrep wrapper, MIT licensed, public npm package"
  }],
  ["ink", {
    versionSpec: "^8.0.0",
    installedVersion: "8.0.0",
    license: "MIT",
    provenanceMarker: "open_source: Ink terminal UI library, MIT licensed, public npm package"
  }],
  ["katex", {
    versionSpec: "0.18.10",
    installedVersion: "0.18.10",
    license: "MIT",
    provenanceMarker: "open_source: KaTeX math rendering library, MIT licensed, public npm package"
  }],
  ["mermaid", {
    versionSpec: "^12.4.1",
    installedVersion: "12.4.1",
    license: "MIT",
    provenanceMarker: "open_source: Mermaid diagram rendering library, MIT licensed, public npm package"
  }],
  ["react", {
    versionSpec: "^19.3.1",
    installedVersion: "19.3.1",
    license: "MIT",
    provenanceMarker: "open_source: React UI library, MIT licensed, public npm package"
  }],
  ["typescript", {
    versionSpec: "6.0.3",
    installedVersion: "6.0.3",
    license: "Apache-2.0",
    provenanceMarker: "open_source: TypeScript compiler and language service, Apache-2.0 licensed, public npm package"
  }],
  ["unpdf", {
    versionSpec: "^1.8.1",
    installedVersion: "1.8.1",
    license: "MIT",
    provenanceMarker: "open_source: unpdf PDF text extraction library, MIT licensed, public npm package"
  }],
  ["yaml", {
    versionSpec: "^2.9.0",
    installedVersion: "2.9.0",
    license: "ISC",
    provenanceMarker: "open_source: yaml parser library, ISC licensed, public npm package"
  }]
]);

await verifyRuntimeSourceMarkers();
await verifyPackageBoundary();
await verifyReviewedRuntimeDependencies();

if (failures.length > 0) {
  console.error("Release seal check failed:");
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  process.exitCode = 1;
} else {
  console.log("Release seal check passed.");
}

async function verifyRuntimeSourceMarkers() {
  const files = await collectFiles(["src", "scripts", "tests", "package.json"], {
    extensions: new Set([".ts", ".js", ".json"])
  });
  const allowlist = new Set([
    "scripts/verify-forbidden-endpoints.ts",
    "scripts/verify-forbidden-endpoints.js",
    "scripts/verify-release-seal.ts",
    "scripts/verify-release-seal.js"
  ]);
  const forbidden = [
    "ClaudeCode",
    "sourceMappingURL=data",
    "GrowthBook",
    "Statsig",
    "Datadog",
    "claude.ai",
    "claude_code",
    "Tengu"
  ];

  for (const filePath of files) {
    const relativePath = rel(filePath);
    if (allowlist.has(relativePath)) {
      continue;
    }
    const text = await fs.readFile(filePath, "utf8");
    for (const marker of forbidden) {
      if (text.toLowerCase().includes(marker.toLowerCase())) {
        failures.push(`${relativePath} contains prohibited runtime marker: ${marker}`);
      }
    }
  }
}

async function verifyPackageBoundary() {
  const pkg = JSON.parse(await fs.readFile(path.join(ROOT, "package.json"), "utf8")) as {
    private?: boolean;
    name?: string;
    dependencies?: Record<string, string>;
  };
  if (pkg.private !== true) {
    failures.push("package.json must remain private until a reviewed distribution channel is approved");
  }
  if (pkg.name !== "@ant-code/cli") {
    failures.push("package.json name must remain @ant-code/cli for the Ant Code public identity");
  }
}

async function verifyReviewedRuntimeDependencies() {
  const pkg = JSON.parse(await fs.readFile(path.join(ROOT, "package.json"), "utf8")) as {
    dependencies?: Record<string, string>;
  };
  const runtimeDependencies = pkg.dependencies ?? {};
  for (const [name, versionSpec] of Object.entries(runtimeDependencies)) {
    const reviewed = REVIEWED_RUNTIME_DEPENDENCIES.get(name);
    if (!reviewed) {
      failures.push(`runtime dependency ${name} is not in the reviewed dependency allowlist`);
      continue;
    }
    if (versionSpec !== reviewed.versionSpec) {
      failures.push(`runtime dependency ${name} uses ${versionSpec}; reviewed spec is ${reviewed.versionSpec}`);
    }
  }

  for (const [name, reviewed] of REVIEWED_RUNTIME_DEPENDENCIES) {
    if (!Object.hasOwn(runtimeDependencies, name)) {
      continue;
    }
    await verifyRuntimeDependencyEvidence(name, reviewed);
  }
}

/**
 * @param {string} name
 * @param {{ versionSpec: string; installedVersion: string; license: string; provenanceMarker: string }} reviewed
 */
type LockFileJson = {
  packages?: Record<string, {
    version?: string;
    license?: string;
    integrity?: string;
  } | undefined>;
};

type SbomJson = {
  components?: Array<{
    name?: string;
    scope?: string;
    installedVersion?: string;
    license?: string;
  }>;
};

async function verifyRuntimeDependencyEvidence(name: string, reviewed: { versionSpec: string; installedVersion: string; license: string; provenanceMarker: string }) {
  const lock = await readJson<LockFileJson>("package-lock.json");
  const locked = lock?.packages?.[`node_modules/${name}`];
  if (!locked) {
    failures.push(`package-lock.json is missing reviewed runtime dependency ${name}`);
  } else {
    if (locked.version !== reviewed.installedVersion) {
      failures.push(`package-lock.json records ${name}@${locked.version}; reviewed version is ${reviewed.installedVersion}`);
    }
    if (locked.license !== reviewed.license) {
      failures.push(`package-lock.json records ${name} license ${locked.license ?? "missing"}; reviewed license is ${reviewed.license}`);
    }
    if (!locked.integrity) {
      failures.push(`package-lock.json records ${name} without an integrity hash`);
    }
  }

  await requireDocMarkers("THIRD_PARTY_NOTICES.md", [name, reviewed.license]);
}

/**
 * @param {string} relativePath
 */
async function readJson<T>(relativePath: string): Promise<T | null> {
  const fullPath = path.join(ROOT, relativePath);
  const text = await fs.readFile(fullPath, "utf8").catch(() => null);
  if (text === null) {
    failures.push(`${relativePath} is missing`);
    return null;
  }
  try {
    return JSON.parse(text) as T;
  } catch (error) {
    failures.push(`${relativePath} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}

/**
 * @param {string} relativePath
 * @param {string[]} markers
 */
async function requireDocMarkers(relativePath: string, markers: string[]) {
  const fullPath = path.join(ROOT, relativePath);
  const text = await fs.readFile(fullPath, "utf8").catch(() => null);
  if (text === null) {
    failures.push(`${relativePath} is missing`);
    return;
  }
  for (const marker of markers) {
    if (!text.includes(marker)) {
      failures.push(`${relativePath} is missing marker: ${marker}`);
    }
  }
}
