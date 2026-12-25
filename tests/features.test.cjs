const test = require("node:test"),
  assert = require("node:assert/strict");
const { config } = require("../desktop/engine.cjs");
const prefs = {
  context: 8192,
  kv: "auto",
  port: 8080,
  gpu: "0",
  idleMinutes: 5,
  profiles: {
    B: {
      context: "auto",
      kv: "fp8",
      ramGuard: 0,
      apiDefaults: { temperature: 0 },
    },
  },
};
test("profiles and idle unload apply independently across lazy and direct starts", () => {
  for (const file of ["A", null]) {
    const [a, b] = config(file, prefs, ["A", "B"]).models;
    assert.equal(a["max-context"], 8192);
    assert.equal(b["max-context"], undefined);
    assert.equal(a["idle-unload"], 300);
    assert.equal(b["idle-unload"], 300);
    assert.equal(b.temperature, 0);
    assert.equal(b["ram-reserve-mib"], 0);
    assert.equal(b.kv, "fp8");
  }
  assert.throws(() => config("A", { ...prefs, idleMinutes: -1 }));
});
const { newer, transcript, portable } = require("../desktop/options.cjs");
test("compare published versions numerically", () => {
  assert.ok(newer("1.0.9", "v1.0.10"));
  assert.ok(!newer("1.0.9", "v1.0.9"));
  assert.ok(!newer("1.0.9", "v1.1.0-beta"));
  assert.ok(!newer("1.0.8-rc.1", "v1.0.7"));
  assert.ok(newer("1.0.8-rc.1", "v1.0.8"));
  assert.ok(newer("1.0.8-rc.1", "v1.0.9"));
  assert.ok(!newer("invalid", "v1.0.9"));
});
test("portable preferences omit secrets and reject malformed fields", () => {
  const input = {
    ...prefs,
    vision: false,
    theme: "light",
    accent: "#ffffff",
    maxTokens: 512,
    temperature: null,
    apiDefaults: { temperature: 0 },
    ramGuard: 2048,
    apiKey: "secret",
    prompt: "private",
    auth: "none",
  };
  const p = portable(input);
  assert.equal(p.apiDefaults.temperature, 0);
  for (const k of ["auth", "prompt", "apiKey", "profiles"])
    assert.ok(!(k in p));
  for (const patch of [
    { ramGuard: -1 },
    { accent: "oops" },
    { idleMinutes: -2 },
    { gpu: "xx" },
  ])
    assert.throws(() => portable({ ...input, ...patch }));
  assert.deepEqual(portable(p), p);
  assert.equal(
    transcript({
      title: "Test",
      messages: [
        { role: "user", image: "private", thinking: "secret", text: "hello" },
      ],
    }),
    "# Test\n\n## You\n\n[Image omitted]\n\nhello\n",
  );
});
test("0.11.0 is the recommended engine and earlier managed engines stay selectable", () => {
  const { version, versions } = require("../desktop/runtime.cjs");
  assert.equal(version, "0.11.0");
  assert.deepEqual(versions, ["0.11.0", "0.10.0", "0.9.0"]);
});
test("managed engines use separate directories, fixed archive checksums and matching extraction roots", () => {
  const { releaseFor, versions } = require("../desktop/runtime.cjs");
  assert.throws(() => releaseFor("../other"));
  for (const v of versions) {
    const spec = releaseFor(v),
      zip = spec.dependencies[0];
    assert.equal(spec.folder, "basalt-v" + v + "-windows-x64");
    assert.ok(zip.url.endsWith("/v" + v + "/" + spec.folder + ".zip"));
    assert.match(zip.sha256, /^[a-f0-9]{64}$/);
    assert.equal(
      spec.selectors[0](spec.folder + "/bin/basalt.exe"),
      "bin/basalt.exe",
    );
    assert.equal(spec.selectors[0]("other/bin/basalt.exe"), null);
  }
});
