import { readFileSync } from "fs";
import { resolve } from "path";
import { fileURLToPath } from "url";
import { dirname } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

interface WhitelistConfig {
  allowedPatterns: string[];
}

let config: WhitelistConfig = { allowedPatterns: [] };

export function loadWhitelist(): void {
  const configPath = resolve(__dirname, "..", "whitelist.json");
  try {
    const raw = readFileSync(configPath, "utf-8");
    config = JSON.parse(raw) as WhitelistConfig;
    console.error(
      `[whitelist] Loaded ${config.allowedPatterns.length} patterns`
    );
  } catch (err) {
    console.error(`[whitelist] Failed to load whitelist.json: ${err}`);
    config = { allowedPatterns: [] };
  }
}

export function isUrlAllowed(url: string): boolean {
  if (config.allowedPatterns.length === 0) return false;
  return config.allowedPatterns.some((pattern) => matchPattern(pattern, url));
}

function matchPattern(pattern: string, url: string): boolean {
  // Convert glob pattern to regex: escape special chars, replace * with .*
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  const regex = new RegExp(`^${escaped}$`);
  return regex.test(url);
}

export function getAllowedPatterns(): string[] {
  return [...config.allowedPatterns];
}

/** Set patterns directly (for testing). */
export function setPatterns(patterns: string[]): void {
  config = { allowedPatterns: patterns };
}
