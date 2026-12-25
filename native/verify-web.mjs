import { execFileSync } from "node:child_process";

function run(...args) {
  execFileSync(process.execPath, args, { stdio: "inherit" });
}

run("native/version.mjs", "check");
run("--test", "tests/*.test.mjs");
run("node_modules/typescript/bin/tsc", "--noEmit");
run("native/bundle.mjs", "--web");
run("native/smoke-web.mjs");
