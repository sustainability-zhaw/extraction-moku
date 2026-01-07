import { defu } from "defu";
import { pathToFileURL } from "node:url";

const configPromises = ["/etc/app/config.json", "/etc/app/secrets.json"].map((path) =>
  import(pathToFileURL(path).toString(), { with: { type: "json" } }).then((mod) => mod.default)
);

const configs = (await Promise.allSettled(configPromises))
  .filter((p) => p.status === "fulfilled")
  .map((p) => p.value);

export default defu(...configs, {
  logLevel: "error",
  dbHost: "localhost:8080",
  mokuApiHost: "moku-api-ext-test.azurewebsites.net",
  mokuApiKey: "",
  importInterval: 86400, // 24h
  mqHost: "mq",
  mqUser: "extraction-moku",
  mqPass: "guest",
  mqExchange: "zhaw-km",
});
