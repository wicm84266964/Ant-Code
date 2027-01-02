const detailHeadings = ["## 核验明细（供回查）", "## Verification details (for reference)"];

export const WORKER_REPLY = [
  "Your answer goes directly to the user. Lead with the outcome in their language. For a status question, one or two sentences usually suffice.",
  "Include the decisive check, any blocker or uncertainty that affects the outcome, and what is needed next. Skip repeated context, routine assurances and lists of actions you did not take.",
  "Keep requested explanations, code, lists, original text, sources and deliverable paths in the answer. Respect the requested format.",
  `Only if extra diagnostic evidence is worth keeping, append it under the exact standalone heading "${detailHeadings[0]}" or "${detailHeadings[1]}". Everything from that heading is shown only in task details. Never put requested content or unresolved issues there.`
].join("\n");

// Preserve unmarked answers in full. An example heading inside a code block is part of the answer.
export function workerChatReply(output: string): string {
  const lines = output.split(/\r?\n/u);
  let fence = "";
  for (const [index, line] of lines.entries()) {
    const delimiter = /^ {0,3}(`{3,}|~{3,})/u.exec(line)?.[1];
    if (delimiter) {
      if (!fence) fence = delimiter;
      else if (delimiter.startsWith(fence) && line.trim() === delimiter) fence = "";
    }
    if (fence || !detailHeadings.includes(line.trimEnd())) continue;
    const answer = lines.slice(0, index).join("\n").trim();
    return answer && lines.slice(index + 1).some(part => part.trim()) ? answer : output;
  }
  return output;
}
