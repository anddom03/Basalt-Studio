import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createPackage } from "@electron/asar";
import { NtExecutable, NtExecutableResource, Resource, Data } from "resedit";
import sharp from "sharp";
import seven from "7zip-bin";

const cache = ".cache",
  target = cache + "/windows";
for (const dir of [cache, "release"]) fs.mkdirSync(dir, { recursive: true });
const hash = (file) =>
  createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { stdio: "inherit", ...opts });
if (process.platform !== "win32") fs.chmodSync(seven.path7za, 0o755);
function unpack(file, dir, url, digest) {
  file = cache + "/" + file;
  if (!fs.existsSync(file))
    run("curl", ["--fail", "-L", "--retry", "3", url, "-o", file]);
  if (hash(file) !== digest) throw Error("Incorrect checksum: " + file);
  fs.rmSync(dir, { recursive: true, force: true });
  run(seven.path7za, ["x", "-y", file, "-o" + dir]);
}
unpack(
  "electron.zip",
  target,
  "https://github.com/electron/electron/releases/download/v45.8.2/electron-v45.8.2-win32-x64.zip",
  "995589212d0daceb6e37e828dcc565765c343aba9bf2b7acbc4f912c8b1be3b3",
);
unpack(
  "nsis.7z",
  cache + "/nsis",
  "https://github.com/electron-userland/electron-builder-binaries/releases/download/nsis-3.0.4.1/nsis-3.0.4.1.7z",
  "9877df902530f96357d13a7a31ae2b9df67f48b11ffc9a1700a7c961574ec5fa",
);

// Encode the vector app mark at each shell icon size.
const sizes = [16, 24, 32, 48, 64, 128, 256];
const header = Buffer.alloc(6 + 16 * sizes.length);
header[2] = 1;
header[4] = sizes.length;
let offset = header.length;
const icons = [header];
for (const [i, size] of sizes.entries()) {
  const png = await sharp("build/mark.svg", { density: 384 })
    .resize(size)
    .png()
    .toBuffer();
  const at = 6 + 16 * i;
  header[at] = header[at + 1] = size % 256;
  header[at + 4] = 1;
  header[at + 6] = 32;
  header.writeUInt32LE(png.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  icons.push(png);
  offset += png.length;
}
const ico = Buffer.concat(icons);
fs.writeFileSync(cache + "/mark.ico", ico);
const exe = NtExecutable.from(fs.readFileSync(target + "/electron.exe"), {
  ignoreCert: true,
});
const res = NtExecutableResource.from(exe);
const group = Resource.IconGroupEntry.fromEntries(res.entries)[0];
Resource.IconGroupEntry.replaceIconsForResource(
  res.entries,
  group.id,
  group.lang,
  Data.IconFile.from(ico).icons.map((item) => item.data),
);
const v = Resource.VersionInfo.fromEntries(res.entries)[0];
v.setFileVersion(1, 0, 9, 0, 1033);
v.setProductVersion(1, 0, 9, 0, 1033);
v.setStringValues(
  { lang: 1033, codepage: 1200 },
  {
    FileDescription: "Basalt Studio",
    ProductName: "Basalt Studio",
    OriginalFilename: "Basalt Studio.exe",
    InternalName: "Basalt Studio",
    CompanyName: "Basalt Studio contributors",
    LegalCopyright: "Basalt Studio contributors",
  },
);
v.outputToResourceEntries(res.entries);
res.outputResource(exe);
fs.writeFileSync(target + "/Basalt Studio.exe", Buffer.from(exe.generate()));
fs.unlinkSync(target + "/electron.exe");
fs.unlinkSync(target + "/resources/default_app.asar");
await createPackage("dist", target + "/resources/app.asar");
fs.cpSync("licenses", target + "/licenses", { recursive: true });
// The top-level LICENSE in the Electron distribution belongs to Electron.
fs.copyFileSync("LICENSE", target + "/licenses/Basalt-Studio.txt");
const docs = "https://github.com/ProteusFR/Basalt-Studio";
const guide = fs
  .readFileSync("README.md", "utf8")
  .replace(/\]\(#/g, "](" + docs + "#")
  .replace(
    /\]\((?=(?:docs|licenses)\/|(?:LICENSE|[A-Z_]+\.md)\))/g,
    "](" + docs + "/blob/main/",
  );
fs.writeFileSync(target + "/README.txt", guide);
const uninstall = fs
  .readdirSync(target, { recursive: true })
  .sort()
  .reverse()
  .map(
    (file) =>
      (fs.statSync(path.join(target, file)).isDirectory()
        ? "RMDir"
        : "Delete") +
      ' "$INSTDIR\\' +
      file.replaceAll("/", "\\") +
      '"',
  );
fs.writeFileSync(cache + "/uninstall.nsh", uninstall.join("\n") + "\n");
const nsis = path.resolve(cache, "nsis");
const compiler = path.join(
  nsis,
  { linux: "linux/makensis", win32: "makensis.exe", darwin: "mac/makensis" }[
    process.platform
  ],
);
if (process.platform !== "win32") fs.chmodSync(compiler, 0o755);
run(compiler, [process.platform === "win32" ? "setup.nsi" : "build/setup.nsi"], {
  ...(process.platform === "win32" && { cwd: "build" }),
  env: { ...process.env, NSISDIR: nsis },
});
const name = "Basalt-Studio-1.0.9-Setup.exe";
fs.writeFileSync(
  "release/SHA256SUMS.txt",
  hash("release/" + name) + "  " + name + "\n",
);
