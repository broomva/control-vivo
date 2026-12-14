import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

// La matriz de selección del medidor de linaje vive en Python, junto al medidor.
test("medir_uso.py: una regla de selección para Claude, Codex y Gemini", () => {
  const r = spawnSync(
    "python3",
    ["-I", "-B", join(import.meta.dir, "test_medir_uso.py")],
    { encoding: "utf8" },
  );
  expect(r.error).toBeUndefined();
  expect(`${r.stderr}`).toContain("OK");
  expect(r.status).toBe(0);
});
