import { readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { prepare, root, run } from "./sidecar.mjs";
import { developmentEnv } from "./dev-env.mjs";
const args = process.argv.slice(2);
let agentName;
if (args[0] === "beta") {
  const config = "src-tauri/tauri.beta.conf.json";
  const { bundle } = JSON.parse(readFileSync(resolve(root, config), "utf8"));
  agentName = basename(bundle.externalBin[0]);
  process.env.TRAMA_BUILD_CHANNEL = "beta";
  args.splice(0, 1, "build", "--config", config);
}
if (args[0] === "dev") {
  Object.assign(process.env, developmentEnv(), {
    TRAMA_BUILD_CHANNEL: "development",
  });
}
if (args[0] === "dev" || args[0] === "build") {
  const index = args.indexOf("--target");
  const inline = args.find((a) => a.startsWith("--target="));
  prepare({
    release: args[0] === "build",
    agentName,
    target: index >= 0 ? args[index + 1] : inline?.split("=")[1],
  });
}
run(process.execPath, [
  resolve(root, "node_modules/@tauri-apps/cli/tauri.js"),
  ...args,
]);
