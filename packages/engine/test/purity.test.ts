import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const sourceDir = fileURLToPath(new URL("../src", import.meta.url));

function sourceFiles(): string[] {
  return readdirSync(sourceDir)
    .filter((name) => name.endsWith(".ts"))
    .map((name) => `${sourceDir}/${name}`);
}

describe("Engine purity", () => {
  it("imports nothing except its own source files", () => {
    const files = sourceFiles();
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const source = readFileSync(file, "utf8");
      const specifiers = [
        ...source.matchAll(/(?:import|export)[^"']*from\s+["']([^"']+)["']/g),
      ].map((match) => match[1]);
      for (const specifier of specifiers) {
        expect(specifier?.startsWith("./"), `${file} imports ${specifier}`).toBe(true);
      }
      expect(source).not.toMatch(/\brequire\s*\(/);
      expect(source).not.toMatch(/\bimport\s*\(/);
    }
  });

  it("has no clock, crypto, socket, filesystem, or ambient randomness", () => {
    const forbidden = [
      /\bDate\b/,
      /\bperformance\b/,
      /\bsetTimeout\b/,
      /\bsetInterval\b/,
      /\bqueueMicrotask\b/,
      /\bcrypto\b/,
      /\bglobalThis\b/,
      /\bprocess\b/,
      /\bfetch\b/,
      /\bMath\.random\b/,
      /\bnode:/,
      /\bfrom\s+["'](?:fs|net|http|https|crypto|os|worker_threads)["']/,
    ];
    for (const file of sourceFiles()) {
      const source = readFileSync(file, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      for (const pattern of forbidden) {
        expect(source, `${file} matches ${pattern}`).not.toMatch(pattern);
      }
    }
  });
});
