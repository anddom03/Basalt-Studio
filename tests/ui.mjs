import { chromium } from "playwright-core";
import { resolve } from "node:path";
import fs from "node:fs";
import assert from "node:assert/strict";
const packs = JSON.parse(fs.readFileSync("desktop/packs.json"));
const errors = [];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  headless: true,
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 840 },
  });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.addInitScript((packs) => {
    const state = {
      version: "0.11.0",
      versions: ["0.11.0", "0.10.0", "0.9.0"],
      recommended: "0.11.0",
      installedVersions: ["0.11.0"],
      windows: true,
      ready: false,
      library: { dir: "C:\\Users\\Test\\Basalt Models", items: [] },
      engine: { phase: "idle" },
      presets: [
        {
          id: "android",
          name: "Android Dev",
          description: "For Android work",
          port: 8081,
          autostart: false,
          models: ["Qwen4-35B-A3B"],
          context: 230000,
          agents: 2,
          images: true,
        },
        {
          id: "glimmer",
          name: "Glimmer 1.5 - 1 agent",
          description: "Close Android emulators first",
          port: 8081,
          autostart: false,
          models: ["Muse-Glimmer-1.5-30B"],
          context: 131072,
          agents: 1,
          images: true,
        },
      ],
      logs: [],
      device: { gpus: [], time: Date.now(), total: 2 ** 36, free: 2 ** 35 },
      free: 2 ** 39,
    };
    const history = new Map();
    const update = () => window.listener({ state: structuredClone(state) });
    window.studio = {
      listen(fn) {
        window.listener = fn;
      },
      async run(key, arg) {
        switch (key) {
          case "load":
            return {
              data: { state: structuredClone(state), packs, history: [] },
            };
          case "estimate":
            return {
              data: {
                parts: 1,
                guard: 2048,
                memory: {
                  kv: "fp8",
                  verdict: "ram",
                  context: 16384,
                  cards: [
                    { device: 0, used: 14 * 2 ** 30, free: 15 * 2 ** 30 },
                  ],
                  host: { total: 20 * 2 ** 30, available: 32 * 2 ** 30 },
                },
              },
            };
          case "updates":
            window.updateChecks = (window.updateChecks || 0) + 1;
            return { data: { tag: "v9.9.9", newer: true } };
          case "presetAutostart":
            for (const p of state.presets)
              p.autostart = p.id === arg && !p.autostart;
            break;
          case "startPreset":
            (window.presetStarts ??= []).push(arg);
            state.engine = {
              phase: "ready",
              online: true,
              preset: arg.id ?? arg,
              models: [],
            };
            break;
          case "engineUpdates":
            state.versions = ["0.12.0", ...state.versions];
            update();
            return { data: "0.12.0" };
          case "copy":
            window.copied = arg;
            return { data: true };
          case "setup":
            state.device.gpus = [
              {
                name: "NVIDIA GeForce RTX 5090",
                index: 0,
                arch: "12.0",
                vram: 32607,
                driver: "591.44",
                supported: true,
                load: 12,
                temp: 52,
                used: 17000,
              },
            ];
            state.device.time++;
            state.ready = true;
            state.checks = {
              ok: true,
              checks: [{ status: "ok", message: "Setup complete" }],
            };
            break;
          case "lookup":
            return {
              data: [{ ...packs[0], file: "Sample.basalt", repo: arg }],
            };
          case "import":
            state.library.items = [
              {
                name: "Qwen4-35B-A3B-NVFP4",
                file: "D:\\Models\\Qwen4-35B-A3B-NVFP4.basalt",
                bytes: 34384266513,
              },
            ];
            update();
            return { data: state.library.items[0].file };
          case "start":
            state.engine = {
              phase: "ready",
              online: true,
              residentId: "Qwen4-35B-A3B-NVFP4",
              modelId: "Qwen4-35B-A3B-NVFP4",
              auth: arg.prefs.auth,
              models: [
                {
                  id: "Qwen4-35B-A3B-NVFP4",
                  file: arg.file,
                  status: "loaded",
                  context: 8192,
                  reasoning: { default_effort: "low" },
                },
                {
                  id: "Gemma-4-12B-it-F8",
                  file: "Gemma.basalt",
                  status: "unloaded",
                  context: 16384,
                },
              ],
              file: arg.file,
              context: 8192,
              port: 8080,
              info: {
                file: arg.file,
                status: "loaded",
                reasoning: { supported_efforts: ["none", "low"] },
              },
            };
            break;
          case "stop":
            state.engine = { phase: "idle" };
            break;
          case "chat":
            window.sent = arg.messages;
            window.listener({
              delta: {
                requestId: arg.requestId,
                text: "**Test reply** with a code block.\n\n```js\nconst x = 1;\n```",
                thinking: "Sample reasoning.",
              },
            });
            window.listener({
              delta: { requestId: arg.requestId, liveRate: 44.2 },
            });
            await new Promise((resolve) => (window.finishReply = resolve));
            return {
              data: {
                reason: "stop",
                tokensPerSecond: 32.56,
                usage: { completion_tokens: 13 },
              },
            };
          case "save":
            history.set(arg.id, arg);
            break;
          case "read":
            return { data: history.get(arg) };
        }
        update();
        return {};
      },
    };
  }, packs);
  await page.route("http://localhost/**", (route) =>
    route.fulfill({
      path: resolve("dist", new URL(route.request().url()).pathname.slice(1)),
    }),
  );
  await page.goto("http://localhost/index.html");
  const button = (name) =>
    page.getByRole("button", { name, exact: true }).first();
  const click = (name) => button(name).click();
  const shot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    await page.screenshot({ path: ".cache/" + name + ".png" });
    assert.equal(
      await page.evaluate(
        () =>
          document.querySelector(".main").scrollWidth <=
          document.querySelector(".main").clientWidth,
      ),
      true,
    );
  };
  await button("Install engine").waitFor();
  await shot("first");
  await page.setViewportSize({ width: 920, height: 660 });
  await shot("small");
  await click("Install engine");
  await click("Open library");
  await shot("list");
  assert.equal(await page.locator(".pack").count(), 26);
  await page.getByLabel("Find models").fill("qwen4");
  assert.equal(await page.locator(".pack").count(), 2);
  await click("Download");
  await page.getByRole("dialog").waitFor();
  await click("Cancel");
  await click("Models");
  await click("Download models");
  await page.getByLabel("Hugging Face model link").fill("demo/model");
  await click("Find packs");
  await page.getByRole("dialog").getByText("Sample.basalt").waitFor();
  await click("Cancel");
  await click("Show catalog");
  assert.equal(await page.locator(".pack").count(), 26);
  await click("Import .basalt");
  await click("Settings");
  await page.getByLabel("API key", { exact: true }).selectOption("none");
  await page.getByLabel("Thinking level").selectOption("low");
  await page.getByLabel("API Thinking budget").fill("1024");
  await page
    .getByRole("heading", { name: "API defaults" })
    .evaluate((el) => el.scrollIntoView());
  await shot("defaults");
  await click("Accent #2463d7");
  await page.waitForFunction(
    () =>
      document.documentElement.style.getPropertyValue("--st-accent") ===
      "#2463d7",
  );
  await click("Reset accent");
  await page.getByLabel("Engine version").selectOption("0.9.0");
  await button("Install and switch").waitFor();
  await page.getByLabel("Engine version").selectOption("0.11.0");
  const options = () =>
    page.getByLabel("Engine version").locator("option").allTextContents();
  assert.deepEqual(await options(), [
    "0.11.0 · Recommended · installed",
    "0.10.0 · Legacy",
    "0.9.0 · Legacy",
  ]);
  await click("Check for engine updates");
  await page.getByText("Basalt 0.12.0 available").waitFor();
  assert.equal((await options())[0], "0.12.0 · New");
  assert.equal(await page.getByLabel("Engine version").inputValue(), "0.12.0");
  await button("Install and switch").waitFor();
  await shot("engine");
  await page.getByLabel("Engine version").selectOption("0.11.0");
  // Studio must not contact GitHub until the user turns this on.
  const auto = page.getByLabel("Check GitHub at startup and once a day");
  assert.equal(await auto.isChecked(), false);
  assert.equal(await page.evaluate(() => window.updateChecks), undefined);
  await auto.check();
  await page.getByText(/v9\.9\.9 available/).waitFor();
  assert.equal(await page.evaluate(() => window.updateChecks), 1);
  await click("Dismiss");
  await auto.uncheck();
  // The Mistral 5 workaround changes nothing until the user turns it on.
  const spare = page.getByLabel("Leave more free RAM for Mistral 5 Nano");
  const saved = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("prefs")).spareRam);
  assert.equal(await spare.isChecked(), false);
  await spare.check();
  assert.equal(await saved(), true);
  await shot("experimental");
  await spare.uncheck();
  assert.equal(await saved(), false);
  await click("Models");
  await click("Check fit");
  await click("Estimate RAM and VRAM");
  await page.getByText(/Needs system RAM/).waitFor();
  await shot("plan");
  await click("Save current settings");
  await click("Remove profile");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  await click("Load");
  await page
    .getByLabel("Message", { exact: true })
    .fill("Explain this function");
  await click("Send");
  await page.getByText("Test reply", { exact: true }).waitFor();
  await page.getByText("Live · 44.2 tok/s").waitFor();
  await page.evaluate(() => window.finishReply());
  await page.getByText("32.6 tok/s").waitFor();
  assert.equal(await page.locator(".speed").count(), 1);
  await page.setViewportSize({ width: 1280, height: 820 });
  await shot("chat");
  await click("New chat");
  await click("Explain this function");
  await page.getByText("Test reply", { exact: true }).waitFor();
  await page.getByText("32.6 tok/s").waitFor();
  await page.getByLabel("Copy message").last().click();
  assert.match(await page.evaluate(() => window.copied), /Test reply/);
  // Reasoning goes back with short chats and is left out once it could crowd
  // the context (8192 tokens here).
  const reasoningSent = async (text) => {
    await page.getByLabel("Message", { exact: true }).fill(text);
    await click("Send");
    await button("Stop").waitFor();
    const sent = await page.evaluate(() => {
      window.finishReply();
      return window.sent;
    });
    await button("Send").waitFor();
    return sent.map((m) => m.reasoning_content);
  };
  assert.deepEqual(await reasoningSent("Continue"), [
    undefined,
    "Sample reasoning.",
    undefined,
  ]);
  assert.ok((await reasoningSent("x".repeat(13000))).every((r) => !r));
  await click("Monitor");
  await page.getByText("On demand").waitFor();
  assert.equal(await button("Copy API key").count(), 0);
  await click("Copy model ID Gemma-4-12B-it-F8");
  assert.equal(await page.evaluate(() => window.copied), "Gemma-4-12B-it-F8");
  await click("Switch theme");
  await shot("monitor");
  await click("Stop API");
  await click("Presets");
  const tip = page.getByText("Close Android emulators first");
  assert.equal(await tip.isVisible(), false);
  await button("About Glimmer 1.5 - 1 agent").hover();
  assert.equal(await tip.isVisible(), true);
  await shot("presets-idle");
  await click("Start Android Dev");
  await page.getByText("230K shared").waitFor();
  await page.getByText("128K context").waitFor();
  await page
    .getByRole("switch", { name: "Start Android Dev with Studio" })
    .click();
  await page.locator('.presetActive [aria-checked="true"]').waitFor();
  await click("Switch to Glimmer 1.5 - 1 agent");
  await click("Cancel");
  await button("About Android Dev").hover();
  await shot("presets");
  await click("Switch theme");
  await shot("presets-other-theme");
  await click("Switch theme");
  await click("Switch to Glimmer 1.5 - 1 agent");
  await click("Switch preset");
  await page.locator(".presetActive").getByText("Glimmer").first().waitFor();
  assert.deepEqual(await page.evaluate(() => window.presetStarts), [
    "android",
    { id: "glimmer", replace: true },
  ]);
  await click("Stop");
  await click("Settings");
  await shot("settings");
  await click("Models");
  await shot("library");
  await click("Hide sidebar");
  await click("Show sidebar");
  await click("Delete chat");
  await page
    .getByRole("dialog")
    .getByText("Delete chat", { exact: true })
    .click();
  assert.equal(await page.getByText("No chats yet").count(), 1);
  // The old 2048-token default is raised once. Values people chose are kept.
  const limitAfter = async (prefs) => {
    await page.evaluate(
      (p) => localStorage.setItem("prefs", JSON.stringify(p)),
      prefs,
    );
    await page.reload();
    await click("Settings");
    return page.getByLabel("Maximum output tokens").inputValue();
  };
  assert.equal(await limitAfter({ maxTokens: 2048 }), "16384");
  assert.equal(await limitAfter({ maxTokens: 4096 }), "4096");
  assert.equal(await limitAfter({ maxTokens: 2048, revision: 1 }), "2048");
  await page.getByLabel("Maximum output tokens").fill("");
  await page.getByLabel("Temperature", { exact: true }).focus();
  assert.equal(
    await page.getByLabel("Maximum output tokens").inputValue(),
    "16384",
  );
  assert.deepEqual(errors, []);
  console.log("UI journeys passed");
} finally {
  await browser.close();
  if (errors.length) console.error(errors);
}
