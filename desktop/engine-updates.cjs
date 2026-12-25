const fs = require("node:fs");
const { folderFor } = require("./runtime.cjs");

// Accepts 1.2.3 and named builds such as 1.2.3-ada.4, but not prereleases.
function parse(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([a-z]+)\.(\d+))?$/.exec(version);
  if (!match) return null;
  const [, major, minor, patch, variant = "", build = 0] = match;
  return { variant, parts: [major, minor, patch, build].map(Number) };
}
function compare(a, b) {
  const x = parse(a).parts,
    y = parse(b).parts;
  const i = x.findIndex((n, at) => n !== y[at]);
  return i < 0 ? 0 : x[i] - y[i];
}
const valid = (release, current) =>
  typeof release?.version === "string" &&
  parse(release.version)?.variant === parse(current).variant &&
  Number.isSafeInteger(release.bytes) &&
  release.bytes > 0 &&
  /^[a-f0-9]{64}$/.test(release.sha256);

// Keep stable releases above the recommended version that have a Windows build
// and a SHA-256 digest published by GitHub.
function newerEngines(data, current) {
  if (!Array.isArray(data)) throw Error("Unexpected GitHub response.");
  return data
    .filter((r) => !r.draft && !r.prerelease && /^v\d/.test(r.tag_name))
    .map((r) => {
      const version = r.tag_name.slice(1);
      const asset = r.assets?.find(
        (a) => a.name === folderFor(version) + ".zip" && a.state === "uploaded",
      );
      return {
        version,
        bytes: asset?.size,
        sha256: asset?.digest?.replace(/^sha256:/, ""),
      };
    })
    .filter((r) => valid(r, current) && compare(r.version, current) > 0);
}
async function findEngines(repo, current) {
  const response = await fetch(
    "https://api.github.com/repos/" + repo + "/releases?per_page=30",
    {
      signal: AbortSignal.timeout(15000),
      redirect: "error",
      headers: { "User-Agent": "Basalt-Studio" },
    },
  );
  if (!response.ok)
    throw Error(
      "Engine update check unavailable (GitHub " + response.status + ").",
    );
  return newerEngines(await response.json(), current);
}

// Forks can share this profile, so the file records the source repository.
function readFound(file, repo, current) {
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    if (saved.repo !== repo) return [];
    return saved.releases.filter((r) => valid(r, current));
  } catch {
    return [];
  }
}
// An upgraded profile keeps running the engine it already has. The recommended
// version is only the starting point when nothing is installed.
function startingEngine(selected, available, recommended, isInstalled) {
  if (available.includes(selected)) return selected;
  if (isInstalled(recommended)) return recommended;
  return available.find(isInstalled) ?? recommended;
}
module.exports = {
  compare,
  newerEngines,
  findEngines,
  readFound,
  startingEngine,
};
