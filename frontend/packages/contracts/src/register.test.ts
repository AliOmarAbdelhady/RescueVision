import { readFileSync } from "node:fs";
import { z } from "zod";
import { expect, test } from "vitest";

const source = readFileSync(new URL("../../../../contracts/openapi.json", import.meta.url), "utf8");
const register = readFileSync(new URL("../../../../docs/frontend-plan/01-operations.md", import.meta.url), "utf8");
const methods = new Set(["get", "put", "post", "delete", "options", "head", "patch", "trace"]);
const operationSchema = z.object({ parameters: z.array(z.object({ name: z.string(), in: z.string() })).optional() });
const spec = z.object({ paths: z.record(z.string(), z.record(z.string(), operationSchema)) }).parse(JSON.parse(source));
const operations = Object.entries(spec.paths).flatMap(([path, record]) =>
  Object.entries(record).filter(([method]) => methods.has(method)).map(([method, definition]) => ({
    name: method.toUpperCase() + " " + path,
    keyed: definition.parameters?.some(parameter => parameter.in === "header" && parameter.name === "Idempotency-Key") ?? false,
  })));
const entries = register.split("\n").filter(line => line.startsWith("| ") && line.includes("`")).map(line => {
  const [, id, target, status, operation, header] = line.split("|").map(cell => cell.trim());
  const [method, path] = (target ?? "").replaceAll("`", "").split(" ");
  return { id, status, operation, header, name: String(method) + " /api/v1" + String(path), keyed: header !== "–" };
});

test("FR-08 register matches merged methods, paths, header presence and totals", () => {
  expect(new Set(entries.map(row => row.id)).size).toBe(entries.length);
  expect(entries.map(({ name, keyed }) => ({ name, keyed })).sort(byName)).toEqual([...operations].sort(byName));
  expect(entries.every(row => row.status?.startsWith("Merged"))).toBe(true);
  expect(register).toContain(`${String(operations.length)} operations across ${String(Object.keys(spec.paths).length)} paths`);
  expect(register).toContain(`${String(operations.filter(row => row.keyed).length)} operations declare an Idempotency-Key header`);
});
function byName(a: { name: string }, b: { name: string }) {
  return a.name.localeCompare(b.name);
}

test("FR-08 source links point inside the corresponding operation", () => {
  const lines = source.split("\n");
  let path = "";
  let current = "";
  const locations = new Map<string, { operation: string; header: string }>();
  for (const [index, line] of lines.entries()) {
    const route = /^    "(\/api\/v1\/[^"]+)": \{/.exec(line)?.[1];
    if (route) path = route;
    const verb = /^      "([a-z]+)": \{/.exec(line)?.[1];
    if (verb && methods.has(verb)) {
      current = verb.toUpperCase() + " " + path;
      locations.set(current, { operation: String(index + 1), header: "–" });
    }
    const position = locations.get(current);
    if (position && line.trim() === '"name": "Idempotency-Key",') position.header = String(index + 1);
  }
  for (const { name, operation, header } of entries) expect(locations.get(name), name).toEqual({ operation, header });
});
