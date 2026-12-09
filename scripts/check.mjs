import { readdir } from "node:fs/promises";
import { spawnSync } from "node:child_process";
for (const dir of ["server", "public", "scripts", "tests"]) {
  for (const name of await readdir(dir)) {
    if (!name.endsWith(".mjs")) continue;
    const result = spawnSync(process.execPath, ["--check", `${dir}/${name}`], {
      stdio: "inherit",
    });
    if (result.status !== 0) process.exit(result.status || 1);
  }
}
console.log("Sintaxe verificada em todos os módulos.");
