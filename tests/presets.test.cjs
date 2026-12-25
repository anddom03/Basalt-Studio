const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {
  localEngines,
  presetConfig,
  loadPresets,
  setAutostart,
  syncOpencode,
  syncAiManager,
} = require("../desktop/presets.cjs");
const { config } = require("../desktop/engine.cjs");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "studio-presets-"));
function release(dir, version, nested) {
  const name = "basalt-v" + version + "-windows-x64";
  const root = nested ? path.join(dir, name, name) : path.join(dir, name);
  for (const f of ["bin/basalt.exe", "serve/config.py", ".venv/Scripts/python.exe"]) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), "");
  }
  return root;
}
function preset(dir, extra = {}) {
  const model = path.join(dir, "Qwen.basalt");
  fs.writeFileSync(model, "");
  return {
    id: "android",
    name: "Android",
    port: 8081,
    server: { "allowed-host": ["pc.example"] },
    models: [{ alias: "Qwen", model, "max-context": 230000, vision: "dynamic", spec: 8 }],
    opencode: { provider: "basalt-qwen4", model: "Qwen", setDefault: true },
    ...extra,
  };
}

test("finds flat and nested releases, skips incomplete ones", () => {
  const dir = tmp();
  const flat = release(dir, "0.10.0", false);
  const nested = release(dir, "0.9.0", true);
  fs.mkdirSync(path.join(dir, "basalt-v0.6.1-windows-x64"));
  fs.mkdirSync(path.join(dir, "downloads"));
  assert.deepStrictEqual(localEngines(dir), { "0.10.0": flat, "0.9.0": nested });
  assert.deepStrictEqual(localEngines(path.join(dir, "missing")), {});
});

test("preset config keeps tuned keys and forces loopback host", () => {
  const dir = tmp();
  const p = preset(dir, {
    server: { host: "0.0.0.0", "allowed-host": ["pc.example"] },
    engineOptions: { "pool-workers": 16 },
  });
  const cfg = presetConfig(p);
  assert.strictEqual(cfg.server.host, "127.0.0.1");
  assert.strictEqual(cfg.server.port, 8081);
  assert.deepStrictEqual(cfg.server["allowed-host"], ["pc.example"]);
  assert.strictEqual(cfg.models[0].spec, 8);
  assert.deepStrictEqual(cfg.engine, { "pool-workers": 16 });
  assert.deepStrictEqual(config(null, { preset: p }), cfg);
});

test("preset config rejects missing models, bad ports and duplicate aliases", () => {
  const dir = tmp();
  const p = preset(dir);
  assert.throws(() => presetConfig({ ...p, port: 80 }), /port/);
  assert.throws(
    () => presetConfig({ ...p, models: [{ ...p.models[0], model: path.join(dir, "x.basalt") }] }),
    /missing/,
  );
  assert.throws(() => presetConfig({ ...p, models: [p.models[0], p.models[0]] }), /duplicate/);
  assert.throws(() => presetConfig({ ...p, models: [] }), /no models/);
});

test("autostart is exclusive and toggles", () => {
  const dir = tmp();
  const file = path.join(dir, "presets.json");
  fs.writeFileSync(file, JSON.stringify({ presets: [{ id: "a", autostart: true }, { id: "b" }] }));
  setAutostart(file, "b");
  assert.deepStrictEqual(loadPresets(file).map((p) => !!p.autostart), [false, true]);
  setAutostart(file, "b");
  assert.deepStrictEqual(loadPresets(file).map((p) => !!p.autostart), [false, false]);
  fs.writeFileSync(file, JSON.stringify({ presets: [{ id: "a" }, { id: "a" }] }));
  assert.throws(() => loadPresets(file), /unique/);
});

test("opencode sync updates port, limits, default model and agents", () => {
  const dir = tmp();
  const file = path.join(dir, "opencode.json");
  fs.writeFileSync(
    file,
    JSON.stringify({
      model: "basalt-qwen4/Old",
      agents: { title: { model: "basalt-qwen4/Old" }, other: { model: "x/y" } },
      providers: {
        "basalt-qwen4": {
          settings: { baseURL: "http://127.0.0.1:9999/v1" },
          models: { Qwen: { name: "Q", limit: { context: 1, input: 1, output: 16384 } } },
        },
      },
    }),
  );
  const p = preset(dir);
  const note = syncOpencode(file, p, presetConfig(p));
  assert.match(note, /OpenCode updated/);
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  const provider = data.providers["basalt-qwen4"];
  assert.strictEqual(provider.settings.baseURL, "http://127.0.0.1:8081/v1");
  assert.deepStrictEqual(provider.models.Qwen.limit, {
    context: 230000,
    input: 213616,
    output: 16384,
  });
  assert.deepStrictEqual(provider.models.Qwen.capabilities.input, ["text", "image"]);
  assert.strictEqual(data.model, "basalt-qwen4/Qwen");
  assert.strictEqual(data.agents.title.model, "basalt-qwen4/Qwen");
  assert.strictEqual(data.agents.other.model, "x/y");
  assert.strictEqual(fs.readdirSync(dir).filter((f) => f.endsWith(".bak")).length, 1);
  // Nothing changes on a second run, so no second backup.
  assert.strictEqual(syncOpencode(file, p, presetConfig(p)), null);
  assert.strictEqual(fs.readdirSync(dir).filter((f) => f.endsWith(".bak")).length, 1);
});

test("opencode sync leaves JSONC alone", () => {
  const dir = tmp();
  const file = path.join(dir, "opencode.jsonc");
  fs.writeFileSync(file, "{ // comment\n}");
  const p = preset(dir);
  assert.match(syncOpencode(file, p, presetConfig(p)), /not plain JSON/);
  assert.strictEqual(fs.readFileSync(file, "utf8"), "{ // comment\n}");
});

test("AI-Manager sync points scripts at the active engine", () => {
  const dir = tmp();
  const file = path.join(dir, "settings.json");
  fs.writeFileSync(file, "\uFEFF" + JSON.stringify({ port: 8081, qwenEngineVersion: "0.8.0" }));
  const root = release(dir, "0.9.0", true);
  assert.match(syncAiManager(file, "0.9.0", root), /0\.9\.0/);
  const s = JSON.parse(fs.readFileSync(file, "utf8"));
  assert.strictEqual(s.port, 8081);
  assert.strictEqual(s.qwenWorkingDirectory, root);
  assert.strictEqual(s.qwenPython, path.join(root, ".venv", "Scripts", "python.exe"));
  assert.strictEqual(syncAiManager(file, "0.9.0", root), null);
});
