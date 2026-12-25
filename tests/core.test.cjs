const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { setTimeout: wait } = require("node:timers/promises");
const { download, extract } = require("../desktop/download.cjs");
const { inspect, config, stream, Engine } = require("../desktop/engine.cjs");
const { reuseCachedPack } = require("../desktop/hf-cache.cjs");
const {
  selectors,
  dependencies,
  doctor,
  bin,
} = require("../desktop/runtime.cjs");
const { execFileSync } = require("node:child_process");
const prefs = {
  port: 19287,
  context: 8192,
  kv: "auto",
  gpu: "0",
  vision: false,
};
function tmp(t) {
  fs.mkdirSync(".cache", { recursive: true });
  const dir = fs.mkdtempSync(path.resolve(".cache/test folder "));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function model(index = 0, extra = 0) {
  const header = Buffer.alloc(65536);
  header.write("BASALTMF");
  header.writeUInt32LE(extra || index ? 3 : 2, 8);
  header.writeUInt32LE(1, 12);
  header.writeBigUInt64LE(65536n, 16);
  header[24] = index;
  header[25] = extra;
  return header;
}
test("checks imported Basalt model headers, lengths and split packs", (t) => {
  const dir = tmp(t);
  const file = path.join(dir, "sample-01.basalt"),
    other = path.join(dir, "sample-02.basalt");
  fs.writeFileSync(file, model().subarray(0, 100));
  assert.throws(() => inspect(file), /Incomplete/);
  fs.writeFileSync(file, model());
  assert.equal(inspect(file).bytes, 65536);
  fs.writeFileSync(file, model(0, 1));
  assert.throws(() => inspect(file), /sample-02/);
  fs.writeFileSync(other, model(1));
  assert.equal(inspect(file).bytes, 131072);
  assert.throws(() => inspect(other), /part 01/);
  const bad = model(1);
  bad[33] = 4;
  fs.writeFileSync(other, bad);
  assert.throws(() => inspect(file), /Mismatched/);
  fs.writeFileSync(file, "GGUF");
  assert.throws(() => inspect(file), /Basalt model/);
});
test("configuration keeps model paths, loopback and valid options", () => {
  const name = "D:\\Models 1\\local.basalt";
  const cfg = config(name, prefs);
  assert.deepEqual(cfg.server, { port: prefs.port, host: "127.0.0.1" });
  assert.equal(cfg.models[0].model, name);
  assert.equal(cfg.models[0].kv, undefined);
  assert.equal(cfg.models[0]["ram-reserve-mib"], 2048);
  for (const ramGuard of [0, 1024, 3072]) {
    const lazy = config(null, { ...prefs, ramGuard }, [name, "other.basalt"]);
    assert.deepEqual(
      lazy.models.map((m) => m["ram-reserve-mib"]),
      [ramGuard, ramGuard],
    );
  }
  assert.equal(
    config(name, { ...prefs, vision: true, kv: "int8", gpu: "1,0" }).models[0]
      .vision,
    "dynamic",
  );
  for (const field of [
    { gpu: "0,0" },
    { gpu: "-1" },
    { port: 0 },
    { port: 100000 },
    { context: 0 },
    { kv: "invalid" },
    { ramGuard: -1 },
    { ramGuard: 0.1 },
    { ramGuard: "0" },
    { ramGuard: 1048577 },
  ])
    assert.throws(() => config(name, { ...prefs, ...field }));
});
test("chat stream handles split unicode, reasoning and usage, and reports errors", async () => {
  const raw = Buffer.from(
    'data: {"choices":[{"delta":{"reasoning_content":"think"}}]}\r\n\r\ndata: {"choices":[{"delta":{"content":"🤔"}}]}\n\ndata: {"usage":{"completion_tokens":2}}\n\ndata: [DONE]\n\n',
  );
  const body = new ReadableStream({
    start(c) {
      for (const byte of raw) c.enqueue(new Uint8Array([byte]));
      c.close();
    },
  });
  const parts = [];
  const result = await stream(new Response(body), (p) => parts.push(p));
  assert.equal(result.usage.completion_tokens, 2);
  assert.equal(parts[0].thinking, "think");
  assert.equal(parts[1].text, "🤔");
  await assert.rejects(
    stream(
      new Response('{"error":{"message":"context too large"}}', {
        status: 400,
      }),
      () => {},
    ),
    /context too large/,
  );
  // A limit reached mid-chat says what to do in Studio.
  for (const [text, advice] of [
    ["request exceeds the context window: prompt (9000 tokens)", /new chat/],
    ["RAM critical (965 MiB free < 1024 MiB hard floor)", /Close other apps/],
  ])
    await assert.rejects(
      stream(
        new Response(
          "data: " + JSON.stringify({ error: { message: text } }) + "\n",
        ),
        () => {},
      ),
      advice,
    );
  await assert.rejects(
    stream(new Response("data: {}\n"), () => {}),
    /unexpectedly/,
  );
});
test("catalog pack sizes and pinned revisions", () => {
  const packs = require("../desktop/packs.json");
  assert.equal(new Set(packs.map((p) => p.file)).size, 26);
  for (const pack of packs) {
    assert.match(pack.file, /^[\w.\-]+\.basalt$/);
    assert.match(pack.revision, /^[0-9a-f]{40}$/);
    assert.match(pack.sha256, /^[0-9a-f]{64}$/);
    assert.ok(pack.bytes > 2 ** 30);
  }
});
test("resumes transfers, restarts on a full response and discards bad checksums", async (t) => {
  const dir = tmp(t),
    bytes = Buffer.alloc(300000, 12);
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push(req.headers.range);
    let pos = 0;
    if (req.url === "/resume" && req.headers.range) {
      pos = Number(req.headers.range.slice(6, -1));
      res.writeHead(206, {
        "Content-Range":
          "bytes " + pos + "-" + (bytes.length - 1) + "/" + bytes.length,
      });
    }
    res.end(bytes.subarray(pos));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const signal = new AbortController().signal;
  for (const method of ["resume", "full", "bad"]) {
    const file = path.join(dir, method);
    fs.writeFileSync(file + ".part", bytes.subarray(0, 2000));
    const spec = {
      file: method,
      bytes: bytes.length,
      url: "http://127.0.0.1:" + server.address().port + "/" + method,
      sha256:
        method === "bad"
          ? "invalid"
          : createHash("sha256").update(bytes).digest("hex"),
    };
    const action = download(dir, spec, signal, () => {});
    if (method === "bad") {
      await assert.rejects(action, /Checksum/);
      assert.equal(fs.existsSync(file), false);
    } else assert.deepEqual(fs.readFileSync(await action), bytes);
    assert.equal(fs.existsSync(file + ".part"), false);
  }
  assert.deepEqual(requests, Array(3).fill("bytes=2000-"));
});
test("reuses only verified packs from Hugging Face snapshots", async (t) => {
  const dir = tmp(t);
  const hub = path.join(dir, "hub");
  const models = path.join(dir, "Basalt Models");
  const previous = process.env.HF_HUB_CACHE;
  process.env.HF_HUB_CACHE = hub;
  t.after(() => {
    if (previous === undefined) delete process.env.HF_HUB_CACHE;
    else process.env.HF_HUB_CACHE = previous;
  });

  const bytes = model();
  const spec = {
    repo: "jesdga/Mistral-5-Nano-Basalt",
    revision: "a".repeat(40),
    file: "Mistral-5-Nano-Preview-MXFP4.basalt",
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  const snapshot = (revision) =>
    path.join(
      hub,
      "models--jesdga--Mistral-5-Nano-Basalt",
      "snapshots",
      revision,
    );
  const pinned = snapshot(spec.revision);
  const other = snapshot("b".repeat(40));
  fs.mkdirSync(pinned, { recursive: true });
  fs.mkdirSync(other, { recursive: true });
  const pinnedFile = path.join(pinned, spec.file);
  const otherFile = path.join(other, spec.file);
  const reuse = (signal = new AbortController().signal) =>
    reuseCachedPack(models, spec, signal, () => {});

  const damaged = Buffer.from(bytes);
  damaged[damaged.length - 1] = 1;
  fs.writeFileSync(pinnedFile, damaged);
  fs.writeFileSync(otherFile, bytes.subarray(0, 64));
  assert.equal(await reuse(), null);
  assert.deepEqual(fs.readFileSync(pinnedFile), damaged);
  fs.writeFileSync(otherFile, bytes);
  assert.equal(await reuse(), otherFile);
  assert.equal(fs.existsSync(models), false);
  fs.writeFileSync(pinnedFile, bytes);
  assert.equal(await reuse(), pinnedFile);
  await assert.rejects(reuse(AbortSignal.abort()), { name: "AbortError" });
  fs.mkdirSync(models);
  fs.writeFileSync(path.join(models, spec.file), bytes);
  assert.equal(await reuse(), null);
});
const basalt = process.env.BASALT_TEST_ROOT;
test(
  "real Basalt config, diagnostics, authenticated server, chat and stop with upstream scripted engine",
  { skip: !basalt, timeout: 45000 },
  async (t) => {
    const profile = tmp(t);
    const engine = new Engine(basalt, profile, () => {});
    t.after(() => engine.stop());
    const file = path.join(profile, "mock pack.basalt");
    const cfg = path.join(profile, "config.json");
    fs.writeFileSync(
      cfg,
      JSON.stringify(
        config(file, { ...prefs, vision: true, kv: "int8", gpu: "0,1" }),
      ),
    );
    assert.equal(
      JSON.parse(
        execFileSync(bin(basalt), ["config", "check", cfg, "--json"], {
          cwd: basalt,
        }),
      ).ok,
      true,
    );
    const diagnostics = await doctor(basalt, profile, [
      "--mock-engine",
      "--port",
      String(prefs.port),
    ]);
    assert.equal(diagnostics.ok, true, JSON.stringify(diagnostics));
    await engine.start(file, prefs, ["--mock-engine"]);
    for (
      let i = 0;
      i < 100 && engine.state.phase !== "ready" && !engine.state.error;
      i++
    )
      await wait(100);
    assert.equal(engine.state.phase, "ready", engine.logs.join("\n"));
    const response = await fetch(engine.url + "/v1/models");
    assert.equal(response.status, 401);
    let text = "";
    const result = await engine.chat(
      { messages: [{ role: "user", content: "Hello" }], maxTokens: 150 },
      (chunk) => (text += chunk.text),
    );
    assert.ok(text);
    assert.ok(result.usage.completion_tokens > 0);
    const url = engine.url;
    engine.stop();
    await wait(500);
    await assert.rejects(
      fetch(url + "/health", { signal: AbortSignal.timeout(2000) }),
    );
  },
);
const archives = process.env.BASALT_ARCHIVES;
test(
  "pinned Windows packages extract into the expected layout",
  { skip: !archives },
  async (t) => {
    const dir = tmp(t);
    for (const [i, spec] of dependencies.entries()) {
      const source = path.join(archives, spec.file);
      const signal = new AbortController().signal;
      assert.equal(await download(archives, spec, signal, () => {}), source);
      await extract(source, dir, selectors[i], signal);
    }
    for (const file of [
      "bin/basalt.exe",
      "bin/cublas64_13.dll",
      "bin/cublasLt64_13.dll",
      "uv.exe",
      "pyproject.toml",
      "uv.lock",
      "serve/config.py",
    ])
      assert.ok(fs.existsSync(path.join(dir, file)), file);
  },
);

test("folder scans replace stale entries, retain external imports and group split packs", async (t) => {
  const { scan, preferences } = require("../desktop/library.cjs");
  const a = tmp(t),
    b = tmp(t);
  const local = path.join(a, "first.basalt"),
    nested = path.join(b, "sub");
  const external = path.join(tmp(t), "imported.basalt");
  fs.mkdirSync(nested);
  for (const file of [local, external]) fs.writeFileSync(file, model());
  const prefs = preferences({
    dir: a,
    items: [{ file: local }, { file: external }],
  });
  assert.deepEqual(prefs.imports, [external]);
  assert.deepEqual(
    (await scan(prefs)).items.map((m) => m.name),
    ["first", "imported"],
  );
  fs.writeFileSync(path.join(nested, "split-01.basalt"), model(0, 1));
  fs.writeFileSync(path.join(b, "broken.basalt"), "bad");
  fs.writeFileSync(path.join(b, "download.basalt.part"), "half");
  prefs.dir = b;
  const before = await scan(prefs);
  assert.deepEqual(
    before.items.map((m) => m.file),
    [external],
  );
  assert.equal(before.skipped, 2);
  assert.equal(before.partials["download.basalt"], 4);
  fs.writeFileSync(path.join(nested, "split-02.basalt"), model(1));
  const result = await scan(prefs);
  assert.deepEqual(
    result.items.map((m) => [m.name, m.external, m.parts]),
    [
      ["split-01", false, 2],
      ["imported", true, 1],
    ],
  );
  prefs.hidden.push(result.items[0].file);
  assert.equal((await scan(prefs)).items.length, 1);
  prefs.dir = a;
  fs.unlinkSync(local);
  assert.deepEqual(
    (await scan(prefs)).items.map((m) => m.file),
    [external],
  );
  prefs.dir = path.dirname(external);
  assert.deepEqual(
    (await scan(prefs)).items.map((m) => m.external),
    [false],
  );
  prefs.dir = path.join(a, "missing");
  assert.equal((await scan(prefs)).unavailable, true);
  await assert.rejects(scan(prefs, AbortSignal.abort()), {
    name: "AbortError",
  });
});
test("public links resolve to pinned, safe single-file download targets", () => {
  const { parseRepo, selectPacks, urlFor } = require("../desktop/catalog.cjs");
  const target = parseRepo(
    "https://huggingface.co/example/model/blob/main/Model.basalt?download=1",
  );
  assert.deepEqual(target, {
    repo: "example/model",
    rev: "main",
    selected: "Model.basalt",
  });
  const data = {
    sha: "1".repeat(40),
    siblings: [
      "Model.basalt",
      "notes.md",
      "../evil.basalt",
      "nested/test.basalt",
      "CON.basalt",
      "backup.basalt",
    ].map((rfilename) => ({
      rfilename,
      size: 65536,
      lfs: { sha256: "2".repeat(64) },
    })),
  };
  data.siblings.push({ rfilename: "unverified.basalt", size: 65536 });
  const packs = selectPacks(target, data);
  assert.equal(packs.length, 1);
  assert.equal(
    urlFor(packs[0]),
    "https://huggingface.co/example/model/resolve/" +
      data.sha +
      "/Model.basalt",
  );
  assert.equal(selectPacks(parseRepo("example/model"), data).length, 2);
  for (const invalid of [
    "https://huggingface.co.example.org/o/r",
    "http://huggingface.co/o/r",
    "../repo",
    "https://example@huggingface.co/o/r",
  ])
    assert.throws(() => parseRepo(invalid));
});
test(
  "chat shows live engine throughput and keeps per-reply timing across final usage",
  { timeout: 5000 },
  async (t) => {
    let streamResponse,
      statusHits = 0;
    const server = http.createServer((req, res) => {
      if (req.url === "/status") {
        statusHits++;
        res.end(JSON.stringify({ busy: true, tokens_per_s: 36.4 }));
      } else {
        streamResponse = res;
        res.write('data: {"choices":[{"delta":{"content":"hi"}}]}\n\n');
      }
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => {
      server.closeAllConnections();
      server.close();
    });
    const engine = new Engine("", "", () => {});
    engine.set({
      phase: "ready",
      online: true,
      modelId: "basalt",
      info: { status: "loaded" },
      port: server.address().port,
    });
    const chunks = [];
    const result = await engine.chat(
      { messages: [{ role: "user", content: "hello" }], maxTokens: 50 },
      (d) => {
        chunks.push(d);
        if (d.liveRate)
          streamResponse.end(
            'data: {"choices":[{"finish_reason":"stop"}],"timings":{"predicted_per_second":31.29}}\n\ndata: {"usage":{"completion_tokens":2}}\n\ndata: [DONE]\n\n',
          );
      },
    );
    assert.equal(chunks.map((x) => x.text).join(""), "hi");
    assert.equal(chunks.at(-1).liveRate, 36.4);
    assert.deepEqual(result, {
      reason: "stop",
      tokensPerSecond: 31.29,
      usage: { completion_tokens: 2 },
    });
    await wait(600);
    assert.equal(statusHits, 1);
  },
);

test("Auto context picks the selected KV format, honors start limits and handles a missing plan", () => {
  const { contextFor } = require("../desktop/api.cjs");
  const plan = (starts, fits) => ({
    kv: "fp8",
    largest_context: { fp16: { starts: 0, fits: 0 }, fp8: { starts, fits } },
  });
  assert.equal(contextFor(plan(256000, 98000)), 65536);
  assert.equal(contextFor(plan(65536, 0)), 32768);
  assert.equal(contextFor(plan(7000, 0)), 4096);
  assert.equal(contextFor(undefined), null);
  assert.throws(() => contextFor(plan(0, 0)), /could not fit/);
  assert.equal(contextFor(plan(1048576, 0), "mistral5"), 65536);
  assert.equal(contextFor(plan(1048576, 0), "qwen4exp"), 32768);
});
test("Mistral 5 leaves RAM for the Windows file cache only when it must use the SSD", () => {
  const { expertBudget } = require("../desktop/api.cjs");
  const gib = 2 ** 30;
  const pc = {
    arch: "mistral5",
    bytes: 55.1 * gib,
    vram: 30.3 * gib,
    guard: 2048,
  };
  assert.equal(expertBudget({ ...pc, ram: 28 * gib }), 10);
  assert.equal(expertBudget({ ...pc, ram: 28 * gib, guard: 4096 }), 8);
  assert.equal(expertBudget({ ...pc, ram: 28 * gib, guard: 0 }), 12);
  assert.equal(expertBudget({ ...pc, ram: 3 * gib }), 1);
  assert.equal(expertBudget({ ...pc, ram: 56 * gib }), null);
  assert.equal(expertBudget({ ...pc, ram: 28 * gib, vram: 0 }), null);
  assert.equal(expertBudget({ ...pc, ram: 28 * gib, arch: "qwen4exp" }), null);
});
test("API settings validate supported fields, preserve zeroes and avoid duplicate model IDs", () => {
  const files = ["D:\\Models\\Chat A.basalt", "E:\\Chat A.basalt"];
  const apiDefaults = {
    "reasoning-effort": "none",
    "reasoning-budget-tokens": 0,
    "answer-room": 256,
    temperature: 0,
    "top-k": 0,
    "top-p": 0.95,
    "min-p": 0.1,
    seed: 0,
  };
  const cfg = config(files[0], { ...prefs, apiDefaults, vision: true }, files);
  assert.deepEqual(
    cfg.models.map((m) => m.alias),
    ["Chat-A", "Chat-A-2"],
  );
  assert.equal(cfg.models[0].vision, "dynamic");
  assert.equal(cfg.models[1].vision, undefined);
  for (const entry of cfg.models)
    for (const [key, value] of Object.entries(apiDefaults))
      assert.equal(entry[key], value);
  for (const invalid of [
    { "top-p": 0 },
    { "top-k": 0.5 },
    { "reasoning-effort": "invalid" },
    { "reasoning-budget-tokens": -1 },
  ]) {
    assert.throws(() => config(files[0], { ...prefs, apiDefaults: invalid }));
  }
});
test("saved key is protected at rest, reused and replaceable", (t) => {
  const { persistentKey } = require("../desktop/api.cjs");
  const dir = tmp(t);
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: (text) =>
      Buffer.from("protected-" + Buffer.from(text).toString("base64")),
    decryptString: (data) =>
      Buffer.from(data.toString().slice(10), "base64").toString(),
  };
  const key = persistentKey(dir, storage);
  assert.ok(!fs.readFileSync(path.join(dir, "api-key.bin")).includes(key));
  assert.equal(persistentKey(dir, storage), key);
  assert.notEqual(persistentKey(dir, storage, true), key);
  assert.throws(
    () => persistentKey(dir, { isEncryptionAvailable: () => false }),
    /unavailable/,
  );
});
test(
  "Basalt lists and routes both model IDs under reusable and keyless authentication",
  { skip: !basalt, timeout: 45000 },
  async (t) => {
    const dir = tmp(t);
    const engine = new Engine(basalt, dir, () => {});
    t.after(() => engine.stop());
    const apiDefaults = {
      "reasoning-effort": "none",
      "reasoning-budget-tokens": 1200,
      "answer-room": 300,
      temperature: 0.65,
      "top-p": 0.85,
      "min-p": 0.02,
      "top-k": 30,
      "repetition-penalty": 1.02,
      seed: 42,
    };
    for (const auth of ["fixed", "fixed", "none"]) {
      await engine.start(
        path.join(dir, "Chat.basalt"),
        { ...prefs, port: 19295, auth, apiDefaults },
        ["--mock-engine"],
        [path.join(dir, "Extra.basalt")],
        "stable-test-key",
      );
      for (
        let i = 0;
        i < 125 && engine.state.phase !== "ready" && !engine.state.error;
        i++
      )
        await wait(100);
      assert.equal(engine.state.phase, "ready", engine.logs.join("\n"));
      assert.equal(fs.existsSync(path.join(dir, "session.key")), false);
      assert.ok(!JSON.stringify(engine.state).includes("stable-test-key"));
      assert.ok(
        !fs
          .readFileSync(path.join(dir, "basalt_config.json"), "utf8")
          .includes("stable-test-key"),
      );
      const url = engine.url + "/v1";
      assert.equal(
        (await fetch(url + "/models")).status,
        auth === "none" ? 200 : 401,
      );
      const headers =
        auth === "fixed" ? { Authorization: "Bearer stable-test-key" } : {};
      const listed = await (await fetch(url + "/models", { headers })).json();
      assert.deepEqual(listed.data.map((m) => m.id).sort(), ["Chat", "Extra"]);
      assert.equal(listed.data[0].reasoning.default_effort, "none");
      const result = await fetch(url + "/chat/completions", {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "Extra",
          reasoning_effort: "low",
          messages: [{ role: "user", content: "Hello" }],
        }),
      });
      assert.equal((await result.json()).model, "Extra");
      let out = "";
      await engine.chat(
        { messages: [{ role: "user", content: "Hello again" }], maxTokens: 80 },
        (delta) => (out += delta.text),
      );
      assert.ok(out);
      engine.stop();
    }
  },
);

test(
  "Auto runs the GPU planner with the model, KV, GPU and vision settings",
  { skip: process.platform === "win32" },
  async (t) => {
    const dir = tmp(t);
    const { prepare } = require("../desktop/api.cjs");
    const pick = async (...args) => {
      const model = { ...args[1] };
      await prepare(args[0], model, null, args[2], args[3]);
      return model["max-context"];
    };
    const file = path.join(dir, "Chat pack.basalt");
    fs.mkdirSync(path.join(dir, "bin"));
    fs.writeFileSync(
      bin(dir),
      `#!/usr/bin/env node
const args=process.argv.slice(2);
require("node:fs").writeFileSync("args.json",JSON.stringify(args));
console.log(JSON.stringify({memory:{cards:[],host:{total:0},kv:"fp8",largest_context:{fp8:{starts:60000,fits:18000}}}}));
`,
      { mode: 0o700 },
    );
    const cfg = config(file, {
      ...prefs,
      context: "auto",
      gpu: "1",
      kv: "fp8",
      vision: true,
      ramGuard: 0,
    });
    assert.equal(
      await pick(dir, cfg.models[0], new AbortController().signal, () => {}),
      16384,
    );
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, "args.json"))), [
      "--model",
      file,
      "--serve",
      "--gpu",
      "1",
      "--gpu-plan",
      "--kv",
      "fp8",
      "--vision",
      "--ram-reserve-mib",
      "0",
    ]);
    fs.unlinkSync(bin(dir));
    assert.equal(
      await pick(dir, cfg.models[0], new AbortController().signal, () => {}),
      8192,
    );
  },
);

test(
  "Mistral 5 gets a long context without a memory plan and a RAM budget only on Windows",
  { skip: process.platform === "win32" },
  async (t) => {
    const dir = tmp(t);
    const { prepare } = require("../desktop/api.cjs");
    fs.mkdirSync(path.join(dir, "bin"));
    fs.writeFileSync(
      bin(dir),
      `#!/usr/bin/env node
console.log(JSON.stringify({arch:"mistral5",memory_reason:"no dry run"}));
`,
      { mode: 0o700 },
    );
    const run = async (gpu, platform, context, bytes = 55.1 * 2 ** 30) => {
      const model = {
        gpu,
        model: "m.basalt",
        alias: "basalt",
        "ram-reserve-mib": 2048,
        ...(context && { "max-context": context }),
      };
      await prepare(dir, model, bytes, new AbortController().signal, () => {}, {
        platform,
        ram: () => 28 * 2 ** 30,
        gpus: async () => ({ gpus: [{ index: 0, vram: 32607, used: 1500 }] }),
      });
      return [model["max-context"], model["resident-budget-gib"]];
    };
    assert.deepEqual(await run("0", "win32"), [65536, 10]);
    assert.deepEqual(await run("0", "win32", 8192), [8192, 10]);
    // Off by default: Basalt decides.
    assert.deepEqual(await run("0", "win32", undefined, null), [
      65536,
      undefined,
    ]);
    assert.deepEqual(await run("0", "linux"), [65536, undefined]);
    assert.deepEqual(await run("0,1", "win32"), [65536, undefined]);
  },
);

test("API-only startup sets lazy and requires a pack, and Load still preloads", () => {
  const files = ["one.basalt", "two.basalt"];
  const lazy = config(null, prefs, files);
  assert.equal(lazy.server.lazy, true);
  assert.equal(lazy.server.host, "127.0.0.1");
  assert.deepEqual(
    lazy.models.map((m) => m.alias),
    ["one", "two"],
  );
  assert.equal(config(null, prefs, [files[1]]).models[0].alias, "basalt");
  assert.throws(() => config(null, prefs, []), /at least one/);
  assert.equal(config(files[0], prefs, [files[1]]).server.lazy, undefined);
});

test("Basalt status distinguishes API availability, swaps and the selected chat target", () => {
  const { serverStatus, chatTarget } = require("../desktop/status.cjs");
  const files = [
    { file: "A.basalt", id: "A" },
    { file: "B.basalt", id: "B" },
  ];
  const snapshot = {
    service: "basalt",
    model: "A",
    loaded: false,
    models: files.map(({ id }) => ({
      id,
      status: { value: "unloaded" },
      context_length: id === "A" ? 8192 : 16384,
    })),
  };
  const idle = serverStatus(files, snapshot);
  assert.equal(idle.phase, "standby");
  assert.equal(idle.residentId, null);
  assert.equal(idle.online, true);
  assert.equal(chatTarget(idle.models, null).modelId, null);
  snapshot.loaded = true;
  snapshot.models[0].status.value = "loaded";
  assert.equal(serverStatus(files, snapshot).residentId, "A");
  const switching = serverStatus(files, {
    ...snapshot,
    model: "B",
    loading: true,
    load: { percent: 42 },
    swap: { from: "A", to: "B", phase: "unloading" },
  });
  assert.equal(switching.phase, "loading");
  assert.equal(switching.loadingId, "B");
  assert.equal(switching.percent, 42);
  assert.deepEqual(
    switching.models.map((m) => m.status),
    ["unloading", "loading"],
  );
  // A stale pair of row labels must not override a completed swap.
  const changed = serverStatus(files, { ...snapshot, model: "B" });
  assert.equal(changed.residentId, "B");
  assert.deepEqual(
    changed.models.map((m) => m.status),
    ["unloaded", "loaded"],
  );
  const selected = chatTarget(changed.models, "A");
  assert.equal(selected.file, "A.basalt");
  assert.equal(selected.context, 8192);
  assert.equal(selected.info.status, "unloaded");
  assert.equal(chatTarget(changed.models, "B").context, 16384);
  const both = serverStatus(files, { ...snapshot, loaded_models: ["B", "A"] });
  assert.deepEqual(
    both.models.map((m) => m.status),
    ["loaded", "loaded"],
  );
  snapshot.models[0].status = { value: "failed", error: "Missing pack" };
  const partial = serverStatus(files, { ...snapshot, model: "B" });
  assert.equal(partial.phase, "ready");
  assert.equal(partial.models[0].error, "Missing pack");
  assert.equal(partial.models[0].status, "failed");
});

test("single-model API polls reflect unloading, recovery and subsequent reload", () => {
  const { serverStatus } = require("../desktop/status.cjs");
  const configured = [{ file: "Chat.basalt", id: "basalt" }];
  const status = (value) =>
    serverStatus(configured, {
      service: "basalt",
      model: "basalt",
      loaded: value === "loaded",
      models: [{ id: "basalt", status: { value } }],
    });
  assert.equal(status("starting").phase, "starting");
  assert.equal(status("loaded").residentId, "basalt");
  assert.equal(status("unloaded").phase, "standby");
  assert.equal(status("unloaded").residentId, null);
  assert.equal(status("loading").loadingId, "basalt");
  assert.equal(status("loaded").phase, "ready");
});

test("Refresh API leaves the current session alone when options are invalid, busy or paused", async (t) => {
  const dir = tmp(t),
    file = path.join(dir, "Chat.basalt");
  fs.writeFileSync(file, model());
  let mode = "busy";
  const routes = [];
  const server = http.createServer((req, res) => {
    routes.push(req.url);
    res.end(
      JSON.stringify({
        service: "basalt",
        model: "basalt",
        paused: mode === "paused",
        loaded: true,
        activity: { in_flight: mode === "busy" ? 1 : 0 },
        models: [{ id: "basalt", status: { value: "loaded" } }],
      }),
    );
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const engine = new Engine(dir, dir, () => {});
  const child = (engine.child = {});
  engine.state = {
    online: true,
    phase: "ready",
    port: server.address().port,
    models: [{ id: "basalt", file }],
  };
  engine.launch = { file, prefs, additional: [] };
  const next = { context: 16384, kv: "int8", vision: true };
  await assert.rejects(
    engine.refreshApi({ ...next, ramGuard: -1 }),
    /RAM guard/,
  );
  await assert.rejects(engine.refreshApi({ ...next, kv: "bad" }), /Invalid KV/);
  engine.request = {};
  await assert.rejects(engine.refreshApi(next), /reply/);
  engine.request = null;
  await assert.rejects(engine.refreshApi(next), /active requests/);
  mode = "paused";
  await assert.rejects(engine.refreshApi(next), /paused API/);
  assert.deepEqual(routes, ["/v1/status", "/v1/status"]);
  assert.equal(engine.state.refreshing, false);
  assert.equal(child, engine.child);
});

test(
  "Refresh API keeps fixed or disabled authentication on the original Basalt port",
  { skip: !basalt, timeout: 45000 },
  async (t) => {
    const dir = tmp(t);
    const file = path.join(dir, "Original.basalt");
    fs.writeFileSync(file, model());
    const engine = new Engine(basalt, dir, () => {});
    t.after(() => engine.stop());
    for (const auth of ["fixed", "none"]) {
      await engine.start(
        file,
        { ...prefs, port: 19297, auth },
        ["--mock-engine"],
        [],
        "saved-key-for-test",
      );
      for (
        let i = 0;
        i < 100 && !engine.state.online && !engine.state.error;
        i++
      )
        await wait(100);
      assert.equal(engine.state.phase, "ready", engine.logs.join("\n"));
      const url = engine.url;
      const settings = {
        context: 16384,
        kv: "int8",
        vision: false,
        ramGuard: 1024,
      };
      assert.equal(await engine.refreshApi(settings), true);
      assert.equal(engine.url, url);
      assert.equal(engine.state.modelId, "basalt");
      assert.deepEqual(engine.state.applied, settings);
      assert.equal(
        (await fetch(url + "/v1/models")).status,
        auth === "none" ? 200 : 401,
      );
      assert.equal(
        (
          await fetch(url + "/v1/models", {
            headers: { Authorization: "Bearer saved-key-for-test" },
          })
        ).status,
        200,
      );
      assert.ok(!JSON.stringify(engine.state).includes("saved-key-for-test"));
      engine.stop();
    }
  },
);
