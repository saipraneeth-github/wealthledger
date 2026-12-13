import { existsSync, readFileSync } from "node:fs";

// Do not capture stdin, conversation history, browser data or environment values.
const memory = new URL("./MEMORY.md", import.meta.url);
const notes = existsSync(memory) ? readFileSync(memory, "utf8") : "";
console.log(JSON.stringify({
  hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: notes.slice(0, 3500) }
}));
