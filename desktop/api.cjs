const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs");
const { randomBytes } = require("node:crypto");
const { promisify } = require("node:util");
const execute = promisify(require("node:child_process").execFile);
const { bin, childOptions, hardware } = require("./runtime.cjs");
const fields = require("./defaults.json");

function apiDefaults(prefs = {}) {
  const values = {};
  const level = prefs["reasoning-effort"];
  if (level && level !== "auto") {
    if (!["none", "low", "medium", "high", "xhigh", "max"].includes(level))
      throw Error("Invalid thinking level.");
    values["reasoning-effort"] = level;
  }
  for (const [key, label, min, max, step] of fields) {
    const value = prefs[key];
    if (value == null || value === "") continue;
    if (
      !Number.isFinite(value) ||
      value < min ||
      value > max ||
      (step === 1 && !Number.isInteger(value))
    )
      throw Error(
        label +
          " must be " +
          (step === 1 ? "a whole number " : "") +
          "between " +
          min +
          " and " +
          max +
          ".",
      );
    values[key] = value;
  }
  return values;
}
function aliases(files) {
  if (files.length === 1) return ["basalt"];
  const used = new Set();
  return files.map((file) => {
    const name =
      path.win32
        .basename(file)
        .replace(/\.basalt$/i, "")
        .replace(/[^a-zA-Z0-9._-]+/g, "-")
        .replace(/^[._-]+/, "") || "model";
    let id = name,
      n = 2;
    while (used.has(id.toLowerCase())) id = name + "-" + n++;
    used.add(id.toLowerCase());
    return id;
  });
}
// Mistral 5 keeps about 6.5 KB per position, so a long context costs little.
const roomy = (arch) => (arch === "mistral5" ? 65536 : null);
function contextFor(memory, arch) {
  const limit = memory?.largest_context?.[memory.kv];
  if (
    !Number.isSafeInteger(limit?.starts) ||
    !Number.isSafeInteger(limit?.fits)
  )
    return null;
  if (limit.starts < 1024)
    throw Error(
      memory.why ||
        "Basalt could not fit this model. Try another KV cache format or a smaller pack.",
    );
  // Prefer a GPU-resident context. If offloading is necessary keep room for
  // expert weights by using at most 32K, or 64K where the cache is small.
  // Round down to a standard size.
  const ceiling = Math.min(
    1048576,
    limit.starts,
    limit.fits >= 1024 ? limit.fits : (roomy(arch) ?? 32768),
  );
  return 2 ** Math.floor(Math.log2(ceiling));
}
async function planner(root, model, signal) {
  const args = [
    "--model",
    model.model,
    "--serve",
    "--gpu",
    model.gpu,
    "--gpu-plan",
  ];
  if (model.kv) args.push("--kv", model.kv);
  if (model["gpu-mode"]) args.push("--gpu-mode", model["gpu-mode"]);
  if (model.vision) args.push("--vision");
  if (model["ram-reserve-mib"] != null)
    args.push("--ram-reserve-mib", String(model["ram-reserve-mib"]));
  if (model["max-context"])
    args.push("--max-context", String(model["max-context"]));
  const { stdout } = await execute(bin(root), args, {
    ...childOptions(root),
    timeout: 30000,
    signal,
  });
  return JSON.parse(stdout);
}
function memoryOf(data) {
  if (!data.memory)
    throw Error(data.memory_reason || "Basalt returned no memory estimate.");
  if (
    !Array.isArray(data.memory.cards) ||
    !data.memory.host ||
    !Number.isFinite(data.memory.host.total)
  )
    throw Error("Incomplete plan. Try the recommended engine version.");
  return data.memory;
}
async function plan(root, model, signal) {
  const data = await planner(root, model, signal);
  return { ...memoryOf(data), arch: data.arch };
}
const GiB = 2 ** 30;
// Windows caches the expert weights Basalt reads from the SSD. Basalt counts
// that cache as used memory, so its RAM guard ends a chat after a few replies.
// This optional workaround keeps fewer Mistral 5 experts in RAM and leaves the
// difference to the cache. Returns GiB, or null to let Basalt decide.
function expertBudget({ arch, bytes, vram, ram, guard }) {
  if (arch !== "mistral5" || !(vram > 0) || !(ram > 0)) return null;
  const offCard = bytes - vram + 3 * GiB;
  if (offCard + 8 * GiB <= ram) return null;
  return Math.max(1, Math.floor(ram / 2 / GiB - 2 - guard / 1024));
}
// `bytes` is the pack size when the experimental RAM setting is on, else null.
async function prepare(root, model, bytes, signal, log, host = {}) {
  const {
    platform = process.platform,
    ram = os.freemem,
    gpus = hardware,
  } = host;
  let data, memory;
  try {
    data = await planner(root, model, signal);
    memory = memoryOf(data);
  } catch (e) {
    signal.throwIfAborted();
    if (!model["max-context"])
      log("GPU plan unavailable. " + e.message.slice(0, 200));
  }
  if (!model["max-context"]) {
    const picked = contextFor(memory, data?.arch) ?? roomy(data?.arch);
    model["max-context"] = picked ?? 8192;
    log(
      "Auto context for " +
        model.alias +
        ": " +
        (picked ?? "8192 (planner unavailable, using default)"),
    );
  }
  if (
    bytes == null ||
    platform !== "win32" ||
    data?.arch !== "mistral5" ||
    model.gpu.includes(",")
  )
    return;
  const gpu = (await gpus()).gpus.find((g) => String(g.index) === model.gpu);
  signal.throwIfAborted();
  const budget = expertBudget({
    arch: data.arch,
    bytes,
    vram: gpu ? (gpu.vram - gpu.used) * 2 ** 20 : 0,
    ram: ram(),
    guard: model["ram-reserve-mib"],
  });
  if (!budget) return;
  model["resident-budget-gib"] = budget;
  log(
    model.alias +
      " is larger than the free VRAM and RAM. Keeping " +
      budget +
      " GiB of experts in RAM and reading the rest from the SSD.",
  );
}
// Electron uses the current user's DPAPI key for safeStorage on Windows.
function persistentKey(profile, storage, replace = false) {
  const dest = path.join(profile, "api-key.bin");
  if (!storage.isEncryptionAvailable())
    throw Error(
      "Windows key storage is unavailable. Use a session key or try again.",
    );
  if (!replace && fs.existsSync(dest))
    return storage.decryptString(fs.readFileSync(dest));
  const key = randomBytes(32).toString("hex");
  fs.writeFileSync(dest + ".new", storage.encryptString(key), { mode: 0o600 });
  fs.renameSync(dest + ".new", dest);
  return key;
}
module.exports = {
  apiDefaults,
  aliases,
  prepare,
  expertBudget,
  plan,
  contextFor,
  persistentKey,
};
