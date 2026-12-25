// Local additions: named launch presets, engines unpacked outside Studio,
// and keeping client configs (OpenCode, AI-Manager) in step with them.
const fs = require("node:fs");
const path = require("node:path");

const releasePattern = /^basalt-v(\d+\.\d+\.\d+)-windows-x64$/;

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch (e) {
    if (e.code === "ENOENT") return fallback;
    throw new Error("Could not read " + path.basename(file) + ": " + e.message);
  }
}
function writeJson(file, data) {
  fs.writeFileSync(file + ".new", JSON.stringify(data, null, 2) + "\n");
  fs.renameSync(file + ".new", file);
}
function backup(file) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15);
  fs.copyFileSync(file, file + ".studio-" + stamp + ".bak");
}

// A release can be unpacked as <dir>/<name> or <dir>/<name>/<name>.
function releaseRoot(dir) {
  const name = path.basename(dir);
  for (const root of [path.join(dir, name), dir])
    if (
      fs.existsSync(path.join(root, "bin", "basalt.exe")) &&
      fs.existsSync(path.join(root, "serve", "config.py")) &&
      fs.existsSync(path.join(root, ".venv", "Scripts", "python.exe"))
    )
      return root;
  return null;
}
function compare(a, b) {
  const x = a.split(".").map(Number),
    y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}
// Map version -> release root for every usable release under dir.
function localEngines(dir) {
  const found = {};
  if (!dir || !fs.existsSync(dir)) return found;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const match = entry.isDirectory() && releasePattern.exec(entry.name);
    if (!match) continue;
    const root = releaseRoot(path.join(dir, entry.name));
    if (root) found[match[1]] = root;
  }
  return found;
}

function presetConfig(preset) {
  if (!preset || !Array.isArray(preset.models) || !preset.models.length)
    throw new Error("Preset " + (preset?.name ?? "") + " has no models.");
  const port = preset.port;
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error("Preset " + preset.name + ": invalid port.");
  const aliases = new Set();
  const models = preset.models.map((m) => {
    if (!m || typeof m.model !== "string" || typeof m.alias !== "string")
      throw new Error("Preset " + preset.name + ": each model needs model and alias.");
    if (!fs.existsSync(m.model))
      throw new Error("Preset " + preset.name + ": missing " + m.model);
    if (aliases.has(m.alias))
      throw new Error("Preset " + preset.name + ": duplicate alias " + m.alias);
    aliases.add(m.alias);
    return { ...m };
  });
  const { host: _h, port: _p, ...server } = preset.server ?? {};
  return {
    version: 2,
    ...(preset.engineOptions ? { engine: { ...preset.engineOptions } } : {}),
    models,
    server: { host: "127.0.0.1", port, ...server },
  };
}

function loadPresets(file) {
  const data = readJson(file, { presets: [] });
  const presets = Array.isArray(data.presets) ? data.presets : [];
  const ids = new Set();
  for (const p of presets) {
    if (typeof p.id !== "string" || !p.id || ids.has(p.id))
      throw new Error("Each preset needs a unique id.");
    ids.add(p.id);
  }
  return presets;
}
function setAutostart(file, id) {
  const data = readJson(file, { presets: [] });
  for (const p of data.presets) {
    if (p.id === id) p.autostart = !p.autostart;
    else delete p.autostart;
  }
  writeJson(file, data);
}

// Point an OpenCode provider/model at the running preset.
function syncOpencode(file, preset, cfg) {
  const link = preset.opencode;
  if (!file || !link?.provider || !link?.model) return null;
  if (!fs.existsSync(file)) return "OpenCode config not found: " + file;
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return "OpenCode config is not plain JSON. Left unchanged.";
  }
  const before = JSON.stringify(data);
  const modern = "providers" in data || !("provider" in data);
  const providers = (data[modern ? "providers" : "provider"] ??= {});
  const provider = (providers[link.provider] ??= modern
    ? {
        name: "Basalt",
        package: "@opencode/ai/providers/openai-compatible",
        settings: {},
        models: {},
      }
    : { name: "Basalt", npm: "@ai-sdk/openai-compatible", options: {}, models: {} });
  const options = (provider[modern ? "settings" : "options"] ??= {});
  options.baseURL = "http://127.0.0.1:" + cfg.server.port + "/v1";
  const served =
    cfg.models.find((m) => m.alias === (link.alias ?? link.model)) ??
    cfg.models[0];
  const model = ((provider.models ??= {})[link.model] ??= {
    name: served.alias + " - Local",
  });
  const context = served["max-context"] ?? cfg.engine?.["max-context"];
  if (Number.isInteger(context)) {
    const output = model.limit?.output ?? (context <= 64000 ? 8192 : 16384);
    model.limit = { ...model.limit, context, input: context - output, output };
  }
  if (served.vision != null && modern) {
    const caps = (model.capabilities ??= { output: ["text"] });
    caps.input = served.vision ? ["text", "image"] : ["text"];
  }
  if (link.setDefault) {
    const id = link.provider + "/" + link.model;
    const previous = data.model;
    data.model = id;
    // Agents that followed the old default follow the new one.
    for (const agent of Object.values(data.agents ?? {}))
      if (agent && typeof agent === "object" && agent.model === previous)
        agent.model = id;
  }
  if (JSON.stringify(data) === before) return null;
  backup(file);
  writeJson(file, data);
  return "OpenCode updated: " + link.provider + "/" + link.model;
}

// Keep the AI-Manager scripts (desktop .bat files) on the active engine.
function syncAiManager(file, version, root) {
  if (!file || !fs.existsSync(file)) return null;
  const s = readJson(file, null);
  if (!s) return null;
  const next = {
    ...s,
    qwenEngine: path.join(root, "bin", "basalt.exe"),
    qwenWorkingDirectory: root,
    qwenPython: path.join(root, ".venv", "Scripts", "python.exe"),
    qwenEngineVersion: version,
    inklingEngine: path.join(root, "bin", "basalt.exe"),
  };
  if (JSON.stringify(next) === JSON.stringify(s)) return null;
  backup(file);
  writeJson(file, next);
  return "AI-Manager now uses Basalt " + version;
}

module.exports = {
  readJson,
  writeJson,
  localEngines,
  releaseRoot,
  compare,
  presetConfig,
  loadPresets,
  setAutostart,
  syncOpencode,
  syncAiManager,
};
