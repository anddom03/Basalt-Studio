const fs = require("node:fs/promises");
const { existsSync, mkdirSync, readdirSync } = require("node:fs");
const path = require("node:path");
const { inspect } = require("./engine.cjs");
const key = (file) =>
  process.platform === "win32"
    ? path.resolve(file).toLowerCase()
    : path.resolve(file);
function inside(dir, file) {
  const relative = path.relative(dir, file);
  return (
    relative !== ".." &&
    !relative.startsWith(".." + path.sep) &&
    !path.isAbsolute(relative)
  );
}

// In 1.0.0 the list was both a cache and a list of imports. Keep external
// imports, and rebuild the active folder from disk each time.
function preferences(saved) {
  return {
    dir: saved.dir,
    imports:
      saved.imports ??
      saved.items.filter((m) => !inside(saved.dir, m.file)).map((m) => m.file),
    hidden: saved.hidden ?? [],
    portable: saved.portable ?? false,
  };
}
// The installer writes Uninstall.exe beside the app. The ZIP does not have it.
function portableRoot(exe) {
  const dir = path.dirname(exe);
  return existsSync(path.join(dir, "Uninstall.exe")) ? null : dir;
}
function hasPacks(dir) {
  try {
    return readdirSync(dir, { recursive: true }).some((name) =>
      /\.basalt(\.part)?$/i.test(name),
    );
  } catch (e) {
    // Leave a folder alone if it exists and cannot be read.
    return e.code !== "ENOENT";
  }
}
// The portable app (root is its folder) keeps models beside itself. A folder the
// user picked, or a default folder that already holds models, stays put.
function placeModels(locations, home, root) {
  const name = "Basalt Models";
  const { dir, portable } = locations;
  const standard = path.join(home, name);
  // The portable folder was moved or deleted since the last run.
  const gone = portable && !existsSync(dir);
  const unused = root && key(dir) === key(standard) && !hasPacks(dir);
  if (!gone && !unused) return locations;
  try {
    const next = path.join(root ?? home, name);
    mkdirSync(next, { recursive: true });
    return { ...locations, dir: next, portable: !!root };
  } catch {
    return locations; // For example a write-protected folder.
  }
}
async function scan(settings, signal) {
  const { dir, imports, hidden } = settings;
  const excluded = new Set(hidden.map(key)),
    seen = new Set(),
    items = [],
    partials = {};
  const folders = [dir];
  let skipped = 0,
    unavailable = false;
  function read(file, external) {
    const id = key(file);
    if (seen.has(id) || excluded.has(id)) return;
    seen.add(id);
    try {
      items.push({ ...inspect(file), external });
    } catch (e) {
      if (!e.message.startsWith("Select part 01")) skipped++;
    }
  }
  for (const folder of folders) {
    signal?.throwIfAborted();
    let entries;
    try {
      entries = await fs.readdir(folder, { withFileTypes: true });
    } catch {
      if (folder === dir) unavailable = true;
      else skipped++;
      continue;
    }
    for (const entry of entries) {
      signal?.throwIfAborted();
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) folders.push(file);
      if (!entry.isFile()) continue;
      if (/\.basalt$/i.test(entry.name)) read(file, false);
      if (folder === dir && /\.basalt\.part$/i.test(entry.name)) {
        const stat = await fs.stat(file).catch(() => null);
        if (stat) partials[entry.name.slice(0, -5)] = stat.size;
      }
    }
  }
  for (const file of imports) read(file, !inside(dir, file));
  items.sort(
    (a, b) =>
      Number(a.external) - Number(b.external) ||
      a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
  return { dir, items, skipped, partials, unavailable };
}
module.exports = {
  key,
  inside,
  scan,
  preferences,
  portableRoot,
  placeModels,
};
