const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFile, execFileSync } = require("node:child_process");
const { promisify } = require("node:util");
const execute = promisify(execFile);
const { download, extract, space } = require("./download.cjs");

// Engine builds come from this repository, including newer ones found later.
const repo = "jesdga95/basalt";
// The first entry is recommended and used for new installations.
const pinned = [
  {
    version: "0.11.0",
    bytes: 106434979,
    sha256: "9858b53058cb57808cb44b49049cc90360767dee3efe430eceeefa06fdb1db65",
  },
  {
    version: "0.10.0",
    bytes: 98286673,
    sha256: "4b73a23ae413702caa71bf60c27fcbc089a5cdb1756b135b4dc9d1ab848a19b6",
  },
  {
    version: "0.9.0",
    bytes: 96839802,
    sha256: "7fef245fec8d8a5e75df2b5723fc55007305eed248485e1001aec667b23b5685",
  },
];
const version = pinned[0].version;
const versions = pinned.map((release) => release.version);
const folderFor = (v) => "basalt-v" + v + "-windows-x64";
const folder = folderFor(version);
// Every engine version uses the same cuBLAS and uv builds.
const shared = [
  {
    file: "cuBLAS.zip",
    url: "https://developer.download.nvidia.com/compute/cuda/redist/libcublas/windows-x86_64/libcublas-windows-x86_64-13.1.0.3-archive.zip",
    bytes: 403672823,
    sha256: "4ac4847bbe4f7709b244956fcfc32197a2954ee70b155cb67eebd9ee26f7e339",
  },
  {
    file: "uv.zip",
    url: "https://files.pythonhosted.org/packages/bf/58/06a44d31faa6c149eb8ff52b5f8788a1a7ab49a99600d648c49c96d0f53d/uv-0.14.0-py3-none-win_amd64.whl",
    bytes: 15904029,
    sha256: "bf2aa77b0798ddc74520593c4a89f37deca603761eec08a792587a934f42ecb3",
  },
];
const sharedSelectors = [
  (s) =>
    s.endsWith("/LICENSE")
      ? "cuBLAS-LICENSE.txt"
      : /\/bin\/x64\/cublas(Lt)?64_13\.dll$/.test(s)
        ? "bin/" + path.basename(s)
        : null,
  (s) =>
    s.endsWith("/scripts/uv.exe")
      ? "uv.exe"
      : s.includes("/licenses/")
        ? "uv-" + path.basename(s)
        : null,
];
const bin = (root) =>
  path.join(
    root,
    "bin",
    process.platform === "win32" ? "basalt.exe" : "basalt",
  );
const installed = (root) =>
  [
    "bin/basalt.exe",
    "bin/cublas64_13.dll",
    "bin/cublasLt64_13.dll",
    "serve/config.py",
    ".venv/Scripts/python.exe",
    "installed.txt",
  ].every((file) => fs.existsSync(path.join(root, file)));

// Releases unpacked outside Studio ship without cuBLAS. Use the CUDA toolkit's.
function cudaBin() {
  const bases = [
    process.env.CUDA_PATH,
    path.join(
      process.env.ProgramFiles || "C:\\Program Files",
      "NVIDIA GPU Computing Toolkit",
      "CUDA",
    ),
  ].filter(Boolean);
  const candidates = [];
  for (const base of bases) {
    candidates.push(path.join(base, "bin", "x64"), path.join(base, "bin"));
    try {
      for (const v of fs.readdirSync(base).filter((n) => /^v13\./.test(n)).sort().reverse())
        candidates.push(path.join(base, v, "bin", "x64"), path.join(base, v, "bin"));
    } catch {}
  }
  return candidates.find((d) => fs.existsSync(path.join(d, "cublas64_13.dll"))) ?? null;
}
const hasCublas = (root) =>
  fs.existsSync(path.join(root, "bin", "cublas64_13.dll"));
// An external release is usable when its Python env exists and cuBLAS is found.
const usable = (root) =>
  ["bin/basalt.exe", "serve/config.py", ".venv/Scripts/python.exe"].every(
    (file) => fs.existsSync(path.join(root, file)),
  ) && (hasCublas(root) || !!cudaBin());
const childOptions = (root) => {
  const dirs = [path.join(root, "bin")];
  const cuda = hasCublas(root) ? null : cudaBin();
  if (cuda) dirs.push(cuda);
  return {
    cwd: root,
    windowsHide: true,
    env: {
      ...process.env,
      PYTHONUTF8: "1",
      PYTHONUNBUFFERED: "1",
      PYTHONNOUSERSITE: "1",
      PYTHONPATH: "",
      PYTHONHOME: "",
      VIRTUAL_ENV: "",
      PATH: [...dirs, process.env.PATH].join(path.delimiter),
    },
  };
};
function terminate(child) {
  if (!child?.pid || child.exitCode != null || child.signalCode != null) return;
  if (process.platform === "win32") {
    try {
      execFileSync(
        path.join(process.env.SystemRoot, "System32", "taskkill.exe"),
        ["/pid", String(child.pid), "/t", "/f"],
        { windowsHide: true, timeout: 6000, stdio: "ignore" },
      );
      return;
    } catch {}
  }
  child.kill();
}

// Newer releases found on GitHub. See engine-updates.cjs.
let found = [];
function setFound(releases) {
  found = releases;
}
function releaseFor(selected) {
  const release = [...pinned, ...found].find((r) => r.version === selected);
  if (!release) throw Error("Unknown Basalt version.");
  const name = folderFor(selected);
  return {
    folder: name,
    dependencies: [
      {
        file: "Basalt.zip",
        url:
          "https://github.com/" +
          repo +
          "/releases/download/v" +
          selected +
          "/" +
          name +
          ".zip",
        bytes: release.bytes,
        sha256: release.sha256,
      },
      ...shared,
    ],
    selectors: [
      (s) => (s.startsWith(name + "/") ? s.slice(name.length + 1) : null),
      ...sharedSelectors,
    ],
  };
}
const { dependencies, selectors } = releaseFor(version);
async function install(root, signal, report, selected = version) {
  const { dependencies, selectors } = releaseFor(selected);
  await fs.promises.mkdir(root, { recursive: true });
  const cache = path.join(root, "downloads");
  if ((await space(root)) < 2 * 2 ** 30)
    throw new Error("Free at least 2 GiB on the Windows drive for setup.");
  await fs.promises.rm(path.join(root, "installed.txt"), { force: true });
  for (let i = 0; i < dependencies.length; i++) {
    const spec = dependencies[i];
    const archive = await download(cache, spec, signal, report);
    report("Unpacking " + spec.file);
    await extract(archive, root, selectors[i], signal);
  }
  signal.throwIfAborted();
  report("Setting up private Python and server packages");
  const options = childOptions(root);
  Object.assign(options.env, {
    UV_PYTHON_INSTALL_DIR: path.join(root, "python"),
    UV_CACHE_DIR: path.join(root, "cache"),
    UV_PROJECT_ENVIRONMENT: path.join(root, ".venv"),
    UV_PYTHON_DOWNLOADS: "automatic",
  });
  const sync = execute(
    path.join(root, "uv.exe"),
    [
      "sync",
      "--frozen",
      "--managed-python",
      "--python",
      "3.13",
      "--no-config",
      "--no-progress",
      "--link-mode",
      "copy",
    ],
    { ...options, timeout: 20 * 60 * 1000 },
  );
  const stop = () => terminate(sync.child);
  signal.addEventListener("abort", stop, { once: true });
  try {
    await sync;
  } finally {
    signal.removeEventListener("abort", stop);
  }
  signal.throwIfAborted();
  report("Finishing setup");
  await fs.promises.writeFile(path.join(root, "installed.txt"), selected);
  if (!installed(root))
    throw new Error(
      "Runtime files are missing. Check your security software and run setup again.",
    );
  for (const name of ["cache", "downloads"])
    await fs.promises
      .rm(path.join(root, name), { recursive: true, force: true })
      .catch(() => {});
}

async function doctor(root, models, args = []) {
  let stdout;
  try {
    ({ stdout } = await execute(
      bin(root),
      ["doctor", "--json", "--models-dir", models, ...args],
      { ...childOptions(root), timeout: 90000 },
    ));
  } catch (e) {
    if (!e.stdout)
      throw new Error(
        e.stderr || "Could not start Basalt. Run setup again. " + e.message,
      );
    stdout = e.stdout;
  }
  const report = JSON.parse(stdout);
  if (report.schema !== 1) throw new Error("Unknown Basalt doctor response.");
  return report;
}

async function hardware() {
  let gpus = [];
  const program =
    process.platform === "win32"
      ? path.join(process.env.SystemRoot, "System32", "nvidia-smi.exe")
      : "nvidia-smi";
  try {
    const { stdout } = await execute(
      program,
      [
        "--query-gpu=index,name,compute_cap,driver_version,memory.total,memory.used,utilization.gpu,temperature.gpu",
        "--format=csv,noheader,nounits",
      ],
      { windowsHide: true, timeout: 6000 },
    );
    gpus = stdout
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [index, name, arch, driver, vram, used, load, temp] =
          line.split(/,\s*/);
        return {
          index: +index,
          name,
          arch,
          driver,
          vram: +vram,
          used: +used,
          load: +load,
          temp: +temp,
          supported: Number(arch) === 12 && parseInt(driver) >= 580,
        };
      });
  } catch {}
  return { gpus, total: os.totalmem(), free: os.freemem(), time: Date.now() };
}
module.exports = {
  repo,
  versions,
  folderFor,
  setFound,
  releaseFor,
  version,
  folder,
  dependencies,
  selectors,
  bin,
  installed,
  usable,
  cudaBin,
  childOptions,
  terminate,
  install,
  doctor,
  hardware,
};
