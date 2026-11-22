import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));

function read(name: string) {
  return readFileSync(join(dir, name), "utf8").trim();
}

export const askPersona = read("persona.md");
export const askInstructions = read("instructions.md");
export const askGuardrails = read("guardrails.md");

export function buildSystemPrompt(parts: {
  userContext: string;
  retrievedMemories: string;
}) {
  return [
    "# Persona",
    askPersona,
    "",
    "# Instructions",
    askInstructions,
    "",
    "# Guardrails",
    askGuardrails,
    "",
    "# User context",
    parts.userContext,
    "",
    "# Retrieved memories (vector search on this prompt)",
    parts.retrievedMemories || "(none yet)",
  ].join("\n");
}
