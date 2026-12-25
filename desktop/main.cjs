const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  Tray,
  nativeImage,
  shell,
  clipboard,
  safeStorage,
  session,
} = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const fs = require("node:fs");
const { persistentKey } = require("./api.cjs");
const { inspect, Engine } = require("./engine.cjs");
const { download, space } = require("./download.cjs");
const { cachedPacks, reuseCachedPack } = require("./hf-cache.cjs");
const {
  repo,
  version: preferred,
  versions: pinnedVersions,
  setFound,
  releaseFor,
  folderFor,
  installed,
  usable,
  install,
  doctor,
  hardware,
} = require("./runtime.cjs");
const {
  readJson,
  localEngines,
  presetConfig,
  loadPresets,
  setAutostart,
  syncOpencode,
  syncAiManager,
} = require("./presets.cjs");
const {
  compare,
  findEngines,
  readFound,
  startingEngine,
} = require("./engine-updates.cjs");
const { packs, lookup, validateRemote, urlFor } = require("./catalog.cjs");
const {
  key,
  inside,
  preferences,
  scan,
  portableRoot,
  placeModels,
} = require("./library.cjs");
let extra = [],
  locations,
  scanner;
function getPack(arg) {
  return typeof arg === "string"
    ? packs.find((p) => p.file === arg)
    : extra.find(
        (p) =>
          p.file === arg?.file &&
          p.revision === arg?.revision &&
          p.repo === arg?.repo,
      );
}
const entry = path.join(__dirname, "index.html");
// Honor explicit proxy settings for internet downloads. Keep loopback traffic local.
if (process.env.HTTPS_PROXY || process.env.https_proxy) {
  const bypass = [
    process.env.no_proxy || process.env.NO_PROXY,
    "127.0.0.1",
    "localhost",
  ]
    .filter(Boolean)
    .join(",");
  require("node:http").setGlobalProxyFromEnv?.({
    ...process.env,
    NO_PROXY: bypass,
    no_proxy: bypass,
  });
}
const profile = path.join(
  process.env.LOCALAPPDATA || app.getPath("appData"),
  "Basalt Studio",
);
const versionPath = path.join(profile, "runtime-version.json");
const enginesPath = path.join(profile, "engine-releases.json");
let versions = pinnedVersions;
// studio-extras.json: { enginesDir, opencodeConfig, aiManagerSettings }
const extrasPath = path.join(profile, "studio-extras.json");
const presetsPath = path.join(profile, "presets.json");
let extras = {},
  local = {},
  presets = [],
  presetError = null;
const allVersions = () =>
  [...new Set([...versions, ...Object.keys(local)])].sort((a, b) =>
    compare(b, a),
  );
const isLocal = (r) => Object.values(local).includes(r);
const isReady = (r) => (isLocal(r) ? usable(r) : installed(r));
const rootFor = (v) =>
  local[v] ?? path.join(profile, releaseFor(v).folder);
function reloadExtras() {
  extras = readJson(extrasPath, {});
  local = localEngines(extras.enginesDir);
  try {
    presets = loadPresets(presetsPath);
    presetError = null;
  } catch (e) {
    presets = [];
    presetError = e.message;
  }
}
function useFound(releases) {
  setFound(releases);
  // Drop an older find once Studio recommends something newer, unless in use.
  const extra = releases
    .map((r) => r.version)
    .filter(
      (v) =>
        !pinnedVersions.includes(v) &&
        (compare(v, preferred) > 0 || isReady(rootFor(v))),
    );
  versions = [...pinnedVersions, ...extra].sort((a, b) => compare(b, a));
}
let version = preferred,
  root = rootFor(version);
const chats = path.join(profile, "chats");
const settings = path.join(profile, "library.json");
app.setPath("userData", profile);
app.setAppUserModelId("local.basalt.studio");
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    win?.show();
    win?.restore();
    win?.focus();
  });
  app
    .whenReady()
    .then(boot)
    .catch((error) => {
      dialog.showErrorBox("Basalt Studio", String(error));
      app.quit();
    });
}
let win,
  engine,
  task,
  device,
  library,
  free,
  checks,
  ready,
  job,
  error,
  monitor,
  busy,
  quitting = false;
const send = (event) => {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed())
    win.webContents.send("update", event);
};
let tray,
  minimizeToTray = false;
const windows = process.platform === "win32";
function setupTray(enabled, minimize) {
  if (!windows) return;
  if (enabled && !tray) {
    const icon = nativeImage.createFromPath(path.join(__dirname, "tray.png"));
    if (icon.isEmpty()) throw Error("Tray icon unavailable.");
    tray = new Tray(icon);
    const show = () => {
      win.show();
      win.restore();
      win.focus();
    };
    tray.setToolTip("Basalt Studio");
    tray.on("click", show);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "Show Basalt Studio", click: show },
        {
          label: "Quit",
          click: () => {
            show();
            win.close();
          },
        },
      ]),
    );
  } else if (!enabled && tray) {
    tray.destroy();
    tray = null;
  }
  minimizeToTray = !!tray && !!minimize;
}
const { portable, newer, transcript } = require("./options.cjs");
let benchmark = null;
const snapshot = () => ({
  queue: queue.map((p) => p.file),
  paused,
  benchmark,
  windows,
  startup: windows && app.getLoginItemSettings().openAtLogin,
  device,
  checks,
  ready,
  version,
  versions: allVersions(),
  installedVersions: allVersions().filter((v) => isReady(rootFor(v))),
  localVersions: Object.keys(local),
  presets: presets.map((p) => ({
    id: p.id,
    name: p.name ?? p.id,
    description: p.description ?? "",
    engine: p.engine ?? null,
    port: p.port,
    autostart: !!p.autostart,
    models: (p.models ?? []).map((m) => m.alias),
    context:
      p.models?.[0]?.["max-context"] ?? p.engineOptions?.["max-context"] ?? null,
    agents:
      p.models?.[0]?.["max-running"] ?? p.engineOptions?.["max-running"] ?? null,
    images: !!p.models?.[0]?.vision,
  })),
  presetError,
  enginesDir: extras.enginesDir ?? null,
  recommended: preferred,
  library,
  engine: engine.state,
  logs: engine.logs.slice(-50),
  free,
  job,
  error,
});
const update = () => send({ state: snapshot() });
function save(file, data) {
  fs.writeFileSync(file + ".new", JSON.stringify(data), { mode: 0o600 });
  fs.renameSync(file + ".new", file);
}
async function rescan() {
  scanner?.abort();
  const current = (scanner = new AbortController());
  const dir = locations.dir;
  library = { ...library, dir, scanning: true };
  update();
  try {
    const result = await scan(locations, current.signal);
    const remaining = await space(dir).catch(() => null);
    if (current !== scanner) return;
    library = result;
    free = remaining;
  } catch (e) {
    if (!current.signal.aborted) throw e;
  } finally {
    if (current === scanner) {
      library.scanning = false;
      update();
    }
  }
}
async function add(files, source) {
  for (const file of files) inspect(file);
  const ids = new Set(files.map(key));
  locations.hidden = locations.hidden.filter((f) => !ids.has(key(f)));
  if (source !== "download")
    for (const file of files) {
      if (
        (source === "cache" || !inside(locations.dir, file)) &&
        !locations.imports.some((f) => key(f) === key(file))
      )
        locations.imports.push(file);
    }
  save(settings, locations);
  await rescan();
}
async function refresh() {
  if (busy) return;
  busy = true;
  try {
    device = await hardware();
    const dir = library.dir;
    const remaining = await space(dir).catch(() => null);
    if (dir === library.dir) free = remaining;
    update();
  } finally {
    busy = false;
  }
}
const queue = [];
let paused = false,
  currentPack = null;
function nextPack() {
  if (task || paused || !queue.length || quitting) return;
  const spec = (currentPack = queue.shift());
  const dir = library.dir;
  return work(
    spec.file,
    async (signal, report) => {
      try {
        const cached = await reuseCachedPack(dir, spec, signal, report);
        signal.throwIfAborted();
        let file = cached;
        if (!file) {
          if (!packs.includes(spec)) await validateRemote(spec, signal);
          file = await download(
            dir,
            { ...spec, url: urlFor(spec) },
            signal,
            report,
          );
        }
        await add([file], cached ? "cache" : "download");
        if (!queue.length) send({ modelAdded: { cached: !!cached } });
      } catch (e) {
        await rescan();
        throw e;
      }
    },
    true,
  );
}

function work(label, fn, model = false) {
  if (task) throw new Error("Another download or check is active.");
  if (!model && (engine.child || engine.starting))
    throw new Error(
      "Stop the server before running setup or downloading a pack.",
    );
  error = null;
  const controller = (task = new AbortController());
  let previous = 0,
    failed = false;
  function report(step, done, total) {
    const now = Date.now();
    if (step === job?.step && now - previous < 225 && done !== total) return;
    previous = now;
    job = { label, step, done, total, model };
    update();
  }
  report("Preparing");
  Promise.resolve()
    .then(() => fn(controller.signal, report))
    .catch((e) => {
      failed = true;
      if (!controller.signal.aborted) error = String(e.message).slice(-1800);
    })
    .finally(() => {
      if (model && currentPack) {
        if (failed) {
          queue.unshift(currentPack);
          paused = true;
        }
        currentPack = null;
      }
      task = null;
      job = null;
      ready = isReady(root);
      nextPack();
      update();
      void refresh();
    });
}
// Make target the active engine and keep the AI-Manager scripts on it.
function useEngine(target) {
  save(versionPath, target);
  version = target;
  root = rootFor(target);
  engine = new Engine(root, profile, update);
  ready = isReady(root);
  try {
    const note = syncAiManager(extras.aiManagerSettings, target, root);
    if (note) engine.log(note + "\n");
  } catch (e) {
    engine.log("AI-Manager sync failed: " + e.message + "\n");
  }
}
async function startPreset(arg) {
  const { id, replace = false } = typeof arg === "string" ? { id: arg } : arg;
  const preset = presets.find((p) => p.id === id);
  if (!preset) throw Error("Unknown preset.");
  if (task && !job?.model) throw Error("Wait for the current task to finish.");
  if (engine.starting) throw Error("Wait until the current start finishes.");
  if (engine.child && !replace) throw Error("Stop the current server first.");
  // Validate everything before the running server is stopped.
  const cfg = presetConfig(preset);
  if (preset.engine && preset.engine !== version) {
    if (
      !allVersions().includes(preset.engine) ||
      !isReady(rootFor(preset.engine))
    )
      throw Error(
        "Preset " + preset.name + " needs Basalt " + preset.engine + ".",
      );
  }
  if (!ready) throw Error("Set up the Basalt engine first.");
  if (engine.child) engine.stop();
  if (preset.engine && preset.engine !== version) {
    if (engine.closing) await engine.closing;
    useEngine(preset.engine);
  }
  if (!ready) throw Error("Set up the Basalt engine first.");
  const first = cfg.models[0];
  const prefs = {
    preset,
    port: cfg.server.port,
    auth: preset.auth ?? "none",
    context: first["max-context"] ?? cfg.engine?.["max-context"] ?? "auto",
    kv: first.kv ?? "auto",
    vision: !!first.vision,
    ramGuard: first["ram-reserve-mib"],
  };
  const savedKey =
    prefs.auth === "fixed" ? persistentKey(profile, safeStorage) : null;
  const started = engine.start(first.model, prefs, [], [], savedKey);
  try {
    const note = syncOpencode(extras.opencodeConfig, preset, cfg);
    if (note) engine.log(note + "\n");
  } catch (e) {
    engine.log("OpenCode sync failed: " + e.message + "\n");
  }
  return started;
}
function chatPath(id) {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error("Invalid chat ID");
  return path.join(chats, id + ".json");
}
async function run(name, arg) {
  switch (name) {
    case "startup":
      if (!windows) throw Error("Windows only.");
      app.setLoginItemSettings({ openAtLogin: arg === true });
      update();
      return;
    case "tray":
      setupTray(arg.enabled, arg.minimize);
      return;
    case "updates": {
      const response = await fetch(
        "https://api.github.com/repos/ProteusFR/Basalt-Studio/releases/latest",
        {
          signal: AbortSignal.timeout(9000),
          redirect: "error",
          headers: { "User-Agent": "Basalt-Studio" },
        },
      );
      if (!response.ok)
        throw Error(
          "Update check unavailable (GitHub " + response.status + ").",
        );
      const { tag_name } = await response.json();
      return { tag: tag_name, newer: newer(app.getVersion(), tag_name) };
    }
    case "engineUpdates": {
      const latest = await findEngines(repo, preferred);
      // Keep an installed engine usable if its release is later withdrawn.
      const kept = readFound(enginesPath, repo, preferred).filter(
        (old) =>
          !latest.some((r) => r.version === old.version) &&
          installed(path.join(profile, folderFor(old.version))),
      );
      const releases = [...latest, ...kept];
      save(enginesPath, { repo, releases });
      useFound(releases);
      update();
      return versions[0];
    }
    case "exportSettings":
    case "exportChat": {
      const chat = name === "exportChat";
      const text = chat
        ? transcript(arg)
        : JSON.stringify(
            { format: "Basalt-Studio-1", settings: portable(arg) },
            null,
            2,
          );
      const ext = chat ? "md" : "json";
      const result = await dialog.showSaveDialog(win, {
        defaultPath: chat ? "Studio-chat.md" : "Studio-settings.json",
        filters: [{ name: chat ? "Markdown" : "JSON", extensions: [ext] }],
      });
      if (result.canceled) return false;
      await fs.promises.writeFile(result.filePath, text, "utf8");
      return true;
    }
    case "importSettings": {
      const pick = await dialog.showOpenDialog(win, {
        properties: ["openFile"],
        filters: [{ name: "Studio settings", extensions: ["json"] }],
      });
      if (pick.canceled) return false;
      const file = pick.filePaths[0];
      if (fs.statSync(file).size > 65536)
        throw Error("Settings file too large.");
      const data = JSON.parse(await fs.promises.readFile(file, "utf8"));
      if (data?.format !== "Basalt-Studio-1")
        throw Error("Choose an exported Studio settings file.");
      return portable(data.settings);
    }
    case "load": {
      const history = [];
      for (const file of fs
        .readdirSync(chats)
        .filter((n) => n.endsWith(".json"))) {
        try {
          const { title, id, time } = JSON.parse(
            fs.readFileSync(path.join(chats, file), "utf8"),
          );
          history.push({ title, id, time });
        } catch {
          error =
            "Could not read " + file + ". Original kept in the chats folder.";
        }
      }
      return { state: snapshot(), history, packs };
    }
    case "save":
      save(chatPath(arg.id), arg);
      return;
    case "read":
      return JSON.parse(fs.readFileSync(chatPath(arg), "utf8"));
    case "delete":
      fs.unlinkSync(chatPath(arg));
      return;
    case "refresh":
      return refresh();
    case "dismiss":
      error = null;
      update();
      return;
    case "switchRuntime": {
      const target = arg.version,
        dest = rootFor(target);
      if (engine.refreshOp || (engine.closing && engine.child))
        throw Error("Wait for the engine to stop.");
      return work("Basalt " + target, async (signal, report) => {
        if (engine.closing) await engine.closing;
        signal.throwIfAborted();
        if (!isReady(dest)) await install(dest, signal, report, target);
        signal.throwIfAborted();
        report("Checking Basalt " + target);
        const result = await doctor(dest, library.dir, [
          "--port",
          String(arg.port),
        ]);
        signal.throwIfAborted();
        useEngine(target);
        checks = result;
      });
    }
    case "setup":
    case "doctor":
      return work("Basalt " + version, async (signal, report) => {
        checks = null;
        if (name === "setup") {
          if (isLocal(root))
            throw Error(
              "This engine lives in " + root + ". Update it there, not here.",
            );
          await install(root, signal, report, version);
        }
        signal.throwIfAborted();
        ready = isReady(root);
        report("Checking the driver, GPU and server");
        checks = await doctor(root, library.dir, ["--port", String(arg)]);
      });
    case "cancel":
      task?.abort();
      return;
    case "scan":
      return rescan();
    case "directory": {
      if (queue.length)
        throw Error(
          "Finish or clear the download queue before changing folders.",
        );
      if (task) return;
      const result = await dialog.showOpenDialog(win, {
        title: "Choose a Basalt model folder",
        properties: ["openDirectory", "createDirectory"],
      });
      if (!result.canceled && !task && !queue.length) {
        locations.dir = result.filePaths[0];
        locations.portable = false;
        save(settings, locations);
        free = null;
        library = { dir: locations.dir, items: [] };
        await rescan();
        return true;
      }
      return;
    }
    case "import": {
      const result = await dialog.showOpenDialog(win, {
        title: "Choose a .basalt model or its first part",
        properties: ["openFile", "multiSelections"],
        filters: [{ name: "Basalt model", extensions: ["basalt"] }],
      });
      if (result.filePaths.length) await add(result.filePaths, "import");
      return result.filePaths[0];
    }
    case "lookup":
      extra = await lookup(arg);
      return extra;
    case "checkCache": {
      const spec = getPack(arg);
      if (!spec) return false;
      for await (const _file of cachedPacks(library.dir, spec)) return true;
      return false;
    }
    case "download": {
      const spec = getPack(arg);
      if (!spec) throw Error("Select the pack again.");
      if (task && !job?.model) throw Error("Wait for setup to finish.");
      if (job?.label === spec.file || queue.some((q) => q.file === spec.file))
        throw Error("Pack already queued.");
      queue.push(spec);
      nextPack();
      update();
      return;
    }
    case "queue": {
      const i = queue.findIndex((q) => q.file === arg.file);
      if (arg.action === "resume") paused = false;
      if (arg.action === "clear") {
        queue.length = 0;
        paused = false;
      }
      if (i >= 0 && arg.action === "remove") queue.splice(i, 1);
      if (i > 0 && arg.action === "first") queue.unshift(...queue.splice(i, 1));
      if (!queue.length) paused = false;
      nextPack();
      update();
      return;
    }
    case "forget":
      if (
        engine.state.models?.some((m) => m.file === arg) &&
        (engine.child || engine.starting)
      )
        throw new Error("Stop the model before removing it.");
      if (!library.items.some((m) => m.file === arg)) return;
      locations.imports = locations.imports.filter((f) => key(f) !== key(arg));
      if (inside(locations.dir, arg)) locations.hidden.push(arg);
      save(settings, locations);
      await rescan();
      return;
    case "estimate": {
      const file = library.items.find((m) => m.file === arg.file)?.file;
      if (!file || !ready || (task && !job?.model))
        throw Error("Install Basalt and select a local pack first.");
      const pack = inspect(file);
      const model = require("./engine.cjs").config(file, arg.prefs).models[0];
      const { plan, contextFor } = require("./api.cjs");
      const signal = AbortSignal.timeout(60000);
      let memory = await plan(root, model, signal);
      if (!model["max-context"]) {
        model["max-context"] = contextFor(memory, memory.arch) ?? 8192;
        memory = await plan(root, model, signal);
      }
      return { memory, parts: pack.parts, guard: model["ram-reserve-mib"] };
    }
    case "startApi":
    case "start": {
      if (task && !job?.model)
        throw new Error("Wait for the current task to finish.");
      if (!ready) throw new Error("Set up the Basalt engine first.");
      const primary =
        name === "startApi"
          ? null
          : library.items.find((m) => m.file === arg.file)?.file;
      if (primary === undefined)
        throw new Error("Import a Basalt model first.");
      const selected = new Set(arg.prefs.apiModels || []);
      const extras = library.items
        .filter((m) => m.file !== primary && selected.has(m.file))
        .map((m) => m.file);
      if (!primary && !extras.length)
        throw Error("Check at least one API model in Models.");
      if (primary) inspect(primary);
      for (const file of extras) inspect(file);
      const savedKey =
        arg.prefs.auth === "fixed" ? persistentKey(profile, safeStorage) : null;
      return engine.start(primary, arg.prefs, [], extras, savedKey);
    }
    case "startPreset":
      return startPreset(arg);
    case "reloadPresets":
      reloadExtras();
      if (!engine.child && !engine.starting) {
        const v = allVersions().includes(version) ? version : preferred;
        if (rootFor(v) !== root) useEngine(v);
      }
      update();
      return;
    case "presetAutostart":
      setAutostart(presetsPath, arg);
      reloadExtras();
      update();
      return;
    case "openPresets": {
      const file = arg === "extras" ? extrasPath : presetsPath;
      if (!fs.existsSync(file))
        fs.writeFileSync(
          file,
          JSON.stringify(arg === "extras" ? {} : { presets: [] }, null, 2),
        );
      const failure = await shell.openPath(file);
      if (failure) throw Error(failure);
      return;
    }
    case "refreshApi":
      return engine.refreshApi(arg);
    case "selectChat":
      return engine.selectChat(arg);
    case "unload":
      return engine.unload(arg);
    case "stop":
      engine.stop();
      return;
    case "benchmark": {
      if (
        engine.state.busy ||
        engine.request ||
        !engine.state.online ||
        engine.state.info?.status !== "loaded"
      )
        throw Error("Load a chat model and wait until it is idle.");
      const model = engine.state.modelId;
      const start = performance.now();
      let first = null;
      benchmark = { model, running: true };
      update();
      try {
        const result = await engine.chat(
          {
            messages: [
              {
                role: "user",
                content:
                  "Write a detailed numbered list of 50 facts about the solar system, one sentence each.",
              },
            ],
            maxTokens: 128,
            temperature: 0,
          },
          (delta) => {
            if (first == null && (delta.text || delta.thinking))
              first = performance.now() - start;
          },
        );
        const elapsed = (performance.now() - start) / 1000;
        benchmark = {
          model,
          elapsed,
          first,
          tokens: result.usage?.completion_tokens,
          rate: result.tokensPerSecond,
        };
        return true;
      } catch (e) {
        benchmark = null;
        throw e;
      } finally {
        update();
      }
    }
    case "chat": {
      // The final IPC reply can overtake queued streaming events. Always
      // return the full answer so the saved turn includes its last tokens.
      let text = "",
        thinking = "";
      const result = await engine.chat(arg, (delta) => {
        text += delta.text || "";
        thinking += delta.thinking || "";
        send({ delta: { ...delta, requestId: arg.requestId } });
      });
      return { ...result, text, thinking };
    }
    case "cancelChat":
      engine.cancel();
      return;
    case "copyKey":
      if (!engine.key) throw Error("No API key is active.");
      clipboard.writeText(engine.key);
      return true;
    case "copyFixed":
      clipboard.writeText(persistentKey(profile, safeStorage));
      return true;
    case "replaceKey":
      if (engine.child || engine.starting)
        throw Error("Stop the server to replace the key.");
      persistentKey(profile, safeStorage, true);
      return true;
    case "copy":
      if (typeof arg !== "string" || !arg.length)
        throw Error("Nothing to copy.");
      clipboard.writeText(arg);
      return true;
    case "modelsFolder":
      return shell.openPath(library.dir);
    case "dataFolder":
      return shell.openPath(profile);
    case "card": {
      const pack = getPack(arg);
      if (pack)
        return shell.openExternal("https://huggingface.co/" + pack.repo);
      return;
    }
    case "docs": {
      const urls = {
        releases: "https://github.com/ProteusFR/Basalt-Studio/releases/latest",
        claude:
          "https://github.com/ProteusFR/Basalt-Studio/blob/main/docs/claude-code.md",
        basalt: "https://github.com/jesdga95/basalt/tree/v" + version,
        strata: "https://github.com/Niko1221/Strata",
        driver: "https://www.nvidia.com/en-us/drivers/",
        cuda: "https://docs.nvidia.com/cuda/eula/index.html",
        models:
          "https://github.com/jesdga95/basalt/blob/v0.11.0/docs/models/index.md",
      };
      if (Object.hasOwn(urls, arg)) return shell.openExternal(urls[arg]);
      return;
    }
    default:
      throw new Error("Unsupported request.");
  }
}
async function boot() {
  fs.mkdirSync(chats, { recursive: true });
  reloadExtras();
  useFound(readFound(enginesPath, repo, preferred));
  const selected = fs.existsSync(versionPath)
    ? JSON.parse(fs.readFileSync(versionPath, "utf8"))
    : null;
  version = startingEngine(selected, allVersions(), preferred, (v) =>
    isReady(rootFor(v)),
  );
  root = rootFor(version);
  const stored = fs.existsSync(settings)
    ? JSON.parse(fs.readFileSync(settings, "utf8"))
    : { dir: path.join(app.getPath("home"), "Basalt Models"), items: [] };
  locations = placeModels(
    preferences(stored),
    app.getPath("home"),
    windows && app.isPackaged ? portableRoot(process.execPath) : null,
  );
  library = { dir: locations.dir, items: [] };
  if (!fs.existsSync(settings)) fs.mkdirSync(library.dir, { recursive: true });
  ready = isReady(root);
  engine = new Engine(root, profile, update);
  engine.removeKeyFile();
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler(
    (_contents, _permission, callback) => callback(false),
  );
  win = new BrowserWindow({
    width: 1320,
    height: 875,
    minWidth: 920,
    minHeight: 660,
    backgroundColor: "#f9fafb",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  ipcMain.handle("studio", async (e, name, arg) => {
    if (
      e.sender !== win.webContents ||
      e.senderFrame?.url !== pathToFileURL(entry).href
    )
      throw new Error("Untrusted page");
    try {
      return { data: await run(name, arg) };
    } catch (e) {
      return { error: e.message };
    }
  });
  win.on("minimize", () => {
    if (minimizeToTray && tray) win.hide();
  });
  win.on("closed", () => {
    tray?.destroy();
    tray = null;
  });
  win.on("close", (event) => {
    if (!quitting && (task || engine.child)) {
      const answer = dialog.showMessageBoxSync(win, {
        type: "question",
        buttons: ["Keep open", "Quit Studio"],
        defaultId: 0,
        cancelId: 0,
        message: "Quit Basalt Studio?",
        detail:
          "The local server will stop. You can resume partial downloads later.",
      });
      if (answer !== 1) {
        event.preventDefault();
        return;
      }
    }
    quitting = true;
    clearInterval(monitor);
    task?.abort();
    engine.stop();
  });
  win.once("ready-to-show", () => win.show());
  void rescan().catch((e) => {
    error = e.message;
    update();
  });
  void refresh();
  monitor = setInterval(refresh, 3000);
  await win.loadFile(entry);
  const auto = presets.find((p) => p.autostart);
  if (auto)
    startPreset(auto.id).catch((e) => {
      error = "Autostart " + (auto.name ?? auto.id) + ": " + e.message;
      update();
    });
}
