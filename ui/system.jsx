import { Preferences } from "./preferences";
import { useState } from "react";
import fields from "../desktop/defaults.json";
import { ReferenceSpark } from "./strata/chart";
import {
  Btn,
  Dialog,
  IconBtn,
  Icon,
  Status,
  gib,
  running,
  Hardware,
  Checks,
  liveModel,
  modelName,
  StartApi,
  ModelStatus,
} from "./common";
export function Settings({ s, run, prefs, setPrefs, notice }) {
  const [replace, confirm] = useState(false);
  const [target, pick] = useState("");
  const [engineStatus, setEngineStatus] = useState("");
  const api = prefs.apiDefaults;
  const setField = (key, value) =>
    setPrefs({ apiDefaults: { ...api, [key]: value } });

  const disabled = !!s.job || running(s.engine);
  return (
    <div className="page">
      <div className="content narrow">
        <h1>Settings</h1>
        <section className="st-card">
          <div className="row">
            <Icon name="engine" />
            <h2 className="grow">Basalt {s.version}</h2>
            <span className="small">
              {s.ready ? "Installed" : "Setup required"}
            </span>
          </div>
          {s.versions && (
            <>
              <div className="row wrap">
                <label className="grow">
                  Engine version{" "}
                  <select
                    disabled={disabled}
                    value={target || s.version}
                    onChange={(ev) => pick(ev.target.value)}
                  >
                    {s.versions.map((v, i) => (
                      <option key={v} value={v}>
                        {v} ·{" "}
                        {s.localVersions?.includes(v)
                          ? "Local"
                          : v === s.recommended
                          ? "Recommended"
                          : i < s.versions.indexOf(s.recommended)
                            ? "New"
                            : "Legacy"}
                        {s.installedVersions.includes(v) ? " · installed" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <Btn
                  size="sm"
                  disabled={disabled || !target || target === s.version}
                  onClick={() =>
                    run("switchRuntime", { version: target, port: prefs.port })
                  }
                >
                  {s.installedVersions.includes(target)
                    ? "Switch engine"
                    : "Install and switch"}
                </Btn>
              </div>
              <p className="small">
                Versions install side by side. Stop the API before switching.
                Legacy builds may lack support for newer packs. New builds came
                out after this Studio release and have not been tested with it.
                Allow 2 GiB free for setup.
              </p>
              <div className="row wrap">
                <p className="small grow">
                  Local engines:{" "}
                  {s.enginesDir
                    ? s.enginesDir +
                      " (unpack basalt-vX.Y.Z-windows-x64 there, then Reload)"
                    : "not set"}
                </p>
                <Btn size="sm" onClick={() => run("openPresets", "extras")}>
                  Edit paths
                </Btn>
                <Btn size="sm" onClick={() => run("reloadPresets")}>
                  Reload
                </Btn>
                <Btn
                  size="sm"
                  onClick={async () => {
                    setEngineStatus("Checking…");
                    const latest = await run("engineUpdates");
                    if (!latest) return setEngineStatus("Check unavailable");
                    if (latest === s.version)
                      return setEngineStatus("You have the newest engine");
                    pick(latest);
                    setEngineStatus("Basalt " + latest + " available");
                  }}
                >
                  Check for engine updates
                </Btn>
                <span className="small" role="status">
                  {engineStatus}
                </span>
              </div>
            </>
          )}
          <Hardware s={s} run={run} />
          <Checks checks={s.checks} />
          <div className="row wrap">
            <Btn
              icon="download"
              size="sm"
              disabled={disabled}
              onClick={() => run("setup", prefs.port)}
            >
              {s.ready ? "Repair installation" : "Install engine"}
            </Btn>
            {s.ready && (
              <Btn
                size="sm"
                icon="check"
                disabled={disabled}
                onClick={() => run("doctor", prefs.port)}
              >
                Run diagnostics
              </Btn>
            )}
            <Btn size="sm" icon="folder" onClick={() => run("dataFolder")}>
              App data
            </Btn>
          </div>
        </section>
        <section className="st-card">
          <h2>Local server</h2>
          <button className="link" onClick={() => run("docs", "claude")}>
            Connect Claude Code ↗
          </button>
          <label className="formrow">
            <div>
              <strong>Unload idle models</strong>
              <p>
                Free GPU memory after inactivity. The API stays available.
                Applies on next start.
              </p>
            </div>
            <select
              disabled={disabled}
              value={prefs.idleMinutes ?? 0}
              onChange={(e) => setPrefs({ idleMinutes: +e.target.value })}
            >
              {[0, 1, 5, 10, 15, 30, 60, 120].map((n) => (
                <option key={n} value={n}>
                  {n ? n + " min" : "Never"}
                </option>
              ))}
            </select>
          </label>
          <div className="formrow">
            <div>
              <strong>GPU IDs</strong>
              <p>
                Use NVIDIA device numbers, such as 0 or 0,1. The first is
                primary.
              </p>
            </div>
            <input
              className="st-input"
              aria-label="GPU IDs"
              value={prefs.gpu}
              disabled={disabled}
              onChange={(e) => setPrefs({ gpu: e.target.value })}
            />
          </div>
          <div className="formrow">
            <div>
              <strong>API port</strong>
              <p>
                Local connections only at 127.0.0.1. Copy the URL in Monitor.
              </p>
            </div>
            <input
              className="st-input"
              aria-label="API port"
              min="1024"
              max="65535"
              type="number"
              disabled={disabled}
              value={prefs.port || ""}
              onChange={(e) => setPrefs({ port: Number(e.target.value) })}
            />
          </div>
          <div className="formrow authRow">
            <div>
              <strong>API key</strong>
              <p>
                {prefs.auth === "session"
                  ? "A fresh key for each launch. Copy it in Monitor."
                  : prefs.auth === "fixed"
                    ? "Studio reuses a key protected by your Windows account."
                    : "Requests from this PC can connect without a key."}
              </p>
            </div>
            <select
              aria-label="API key"
              disabled={disabled}
              value={prefs.auth}
              onChange={(ev) => setPrefs({ auth: ev.target.value })}
            >
              <option value="session">New each launch</option>
              <option value="fixed">Reuse same key</option>
              <option value="none">No key required</option>
            </select>
          </div>
          {prefs.auth === "none" && (
            <div className="warning">
              Any local user or application can run requests and use model
              controls. Only use this on a trusted PC.
            </div>
          )}
          {prefs.auth === "fixed" && (
            <div className="row keyActions">
              <Btn
                size="sm"
                icon="copy"
                onClick={async () => {
                  if (await run("copyFixed")) notice("API key copied");
                }}
              >
                Copy saved key
              </Btn>
              <Btn size="sm" disabled={disabled} onClick={() => confirm(true)}>
                Replace key
              </Btn>
            </div>
          )}
          {replace && (
            <Dialog title="Replace API key?" close={() => confirm(false)}>
              <p>
                Update your API clients with the new key before reconnecting.
                The previous key will stop working.
              </p>
              <div className="row actions">
                <Btn onClick={() => confirm(false)}>Cancel</Btn>
                <div className="grow" />
                <Btn
                  variant="danger"
                  onClick={async () => {
                    if (await run("replaceKey")) notice("New key saved");
                    confirm(false);
                  }}
                >
                  Generate new key
                </Btn>
              </div>
            </Dialog>
          )}
        </section>
        <section className="st-card">
          <div className="row">
            <h2 className="grow">API defaults</h2>
            <Btn
              size="sm"
              disabled={disabled}
              onClick={() => setPrefs({ apiDefaults: {} })}
            >
              Reset defaults
            </Btn>
          </div>
          <p>
            Applies to all served models, including Studio chat. Explicit
            request values take priority.{" "}
            {disabled
              ? "Stop the server and finish any downloads to make changes."
              : "Blank fields use Basalt’s defaults."}
          </p>
          <div className="formrow">
            <div>
              <strong>Thinking level</strong>
              <p>Models map levels to their supported reasoning efforts.</p>
            </div>
            <select
              aria-label="Thinking level"
              value={api["reasoning-effort"] || "auto"}
              disabled={disabled}
              onChange={(ev) => setField("reasoning-effort", ev.target.value)}
            >
              {Object.entries({
                auto: "Auto",
                none: "Off",
                low: "Low",
                medium: "Medium",
                high: "High",
                xhigh: "Extra high",
                max: "Max",
              }).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          {fields.map(([key, label, min, max, step, help]) => (
            <div className="formrow" key={key}>
              <div>
                <strong>{label}</strong>
                <p>{help}</p>
              </div>
              <input
                aria-label={"API " + label}
                className="st-input"
                placeholder="Auto"
                disabled={disabled}
                type="number"
                step={step === 1 ? 1 : "any"}
                min={min}
                max={max}
                value={api[key] ?? ""}
                onChange={(ev) =>
                  setField(
                    key,
                    ev.target.value === "" ? null : Number(ev.target.value),
                  )
                }
              />
            </div>
          ))}
        </section>
        <section className="st-card">
          <h2>Chat</h2>
          <div className="formrow">
            <div>
              <strong>Appearance</strong>
              <p>Choose a light or dark interface.</p>
            </div>
            <select
              aria-label="Theme"
              value={prefs.theme}
              onChange={(e) => setPrefs({ theme: e.target.value })}
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>
          <div className="formrow">
            <div>
              <strong>Maximum output tokens</strong>
              <p>
                Includes reasoning. Basalt limits replies to the available
                context.
              </p>
            </div>
            <input
              aria-label="Maximum output tokens"
              className="st-input"
              type="number"
              min="1"
              value={prefs.maxTokens || ""}
              onChange={(e) => setPrefs({ maxTokens: Number(e.target.value) })}
              onBlur={() => {
                if (!prefs.maxTokens) setPrefs({ maxTokens: 16384 });
              }}
            />
          </div>
          <div className="formrow">
            <div>
              <strong>Temperature</strong>
              <p>Overrides API temperature in Studio chat only.</p>
            </div>
            <input
              aria-label="Temperature"
              className="st-input"
              placeholder="Auto"
              type="number"
              min="0"
              max="2"
              step="0.1"
              value={prefs.temperature ?? ""}
              onChange={(e) =>
                setPrefs({
                  temperature:
                    e.target.value === "" ? null : Number(e.target.value),
                })
              }
            />
          </div>
          <label className="prompt">
            System prompt
            <textarea
              rows={3}
              value={prefs.prompt}
              placeholder="Optional instructions for the model"
              onChange={(e) => setPrefs({ prompt: e.target.value })}
            />
          </label>
        </section>
        <Preferences {...{ prefs, setPrefs, s, run, notice, disabled }} />
        <div className="row small about">
          Basalt Studio 1.0.9 · Independent desktop app using{" "}
          <button className="link" onClick={() => run("docs", "basalt")}>
            Basalt
          </button>{" "}
          and{" "}
          <button className="link" onClick={() => run("docs", "strata")}>
            Strata
          </button>
        </div>
      </div>
    </div>
  );
}
function Metric({ label, unit, values, timestamps, max }) {
  const value = values.at(-1);
  return (
    <div className="st-card st-metric">
      <span className="st-metric__label">{label}</span>
      <div className="st-metric__value">
        {Number.isFinite(value) ? +value.toFixed(1) : "—"}
        <span className="st-metric__unit">{unit}</span>
      </div>
      <ReferenceSpark
        data={values}
        maximum={max}
        label={label}
        unit={unit}
        timestamps={timestamps}
      />
    </div>
  );
}
function Presets({ s, run }) {
  const e = s.engine;
  const busy = running(e) || (!!s.job && !s.job.model);
  return (
    <section className="st-card">
      <div className="row wrap">
        <Icon name="engine" />
        <h2 className="grow">Presets</h2>
        <Btn size="sm" onClick={() => run("openPresets")}>
          Edit presets
        </Btn>
        <Btn size="sm" onClick={() => run("reloadPresets")}>
          Reload
        </Btn>
      </div>
      {s.presetError && <p className="small">{s.presetError}</p>}
      {!s.presets?.length && !s.presetError && (
        <p className="small">
          No presets. Edit presets.json to add hand-tuned Basalt configs.
        </p>
      )}
      {s.presets?.map((p) => (
        <div className="row wrap" key={p.id}>
          <div className="grow">
            <strong>{p.name}</strong>
            {e.preset === p.id && running(e) ? " · running" : ""}
            <div className="small">
              {[
                p.models.join(", "),
                p.context && Math.round(p.context / 1000) + "k context",
                "port " + p.port,
                p.engine && "Basalt " + p.engine,
                p.description,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </div>
          <label className="small">
            <input
              type="checkbox"
              checked={p.autostart}
              onChange={() => run("presetAutostart", p.id)}
            />{" "}
            Start with Studio
          </label>
          <Btn
            size="sm"
            variant="primary"
            icon="play"
            disabled={busy}
            onClick={() => run("startPreset", p.id)}
          >
            Start
          </Btn>
        </div>
      ))}
    </section>
  );
}
export function Monitor({ s, run, samples, notice, prefs, go, streaming }) {
  const [unloading, setUnloading] = useState(null);
  const bench = s.benchmark;
  const shown = liveModel(s.engine);
  const count = s.library.items.filter((m) =>
    prefs.apiModels.includes(m.file),
  ).length;
  const e = s.engine,
    d = s.device,
    times = samples.map((v) => v.time);
  const card = (label, unit, get, max) => (
    <Metric
      label={label}
      unit={unit}
      values={samples.map(get)}
      timestamps={times}
      max={max}
    />
  );
  return (
    <div className="page">
      <div className="content">
        <div className="row heading">
          <h1 className="grow">Monitor</h1>
          <Status engine={e} />
          {running(e) && (
            <Btn size="sm" icon="stop" onClick={() => run("stop")}>
              Stop API
            </Btn>
          )}
        </div>
        <Presets s={s} run={run} />
        {e.online && (
          <section className="st-card">
            <div className="row wrap">
              <strong className="grow">Local benchmark</strong>
              {bench?.running ? (
                <Btn size="sm" onClick={() => run("cancelChat")}>
                  Cancel benchmark
                </Btn>
              ) : (
                <Btn
                  size="sm"
                  disabled={
                    streaming ||
                    e.busy ||
                    e.refreshing ||
                    e.info?.status !== "loaded"
                  }
                  onClick={() => run("benchmark")}
                >
                  Run benchmark
                </Btn>
              )}
            </div>
            <p className="small">
              Load the Studio chat model first. One fixed prompt, up to 128 new
              tokens, temperature 0. Stop other requests for consistent results.
            </p>
            {bench && (
              <div role="status">
                <strong>{bench.model}</strong> ·{" "}
                {bench.running ? (
                  "Measuring…"
                ) : (
                  <>
                    {bench.rate
                      ? bench.rate.toFixed(1) + " tok/s decode"
                      : bench.tokens
                        ? (bench.tokens / bench.elapsed).toFixed(1) +
                          " tok/s overall"
                        : "Speed unavailable"}{" "}
                    · {bench.tokens ?? "Unknown"} tokens ·{" "}
                    {bench.first == null
                      ? "No first token"
                      : Math.round(bench.first) + " ms to first token"}{" "}
                    · {bench.elapsed.toFixed(2)} s total
                  </>
                )}
              </div>
            )}
          </section>
        )}
        <div className="st-card">
          <div className="row">
            <Icon name="models" />
            <h2 className="crop">{modelName(shown) || "Local API"}</h2>
          </div>
          {e.online ? (
            <>
              <p>
                {e.phase === "standby"
                  ? "Models load on first request"
                  : e.phase === "loading"
                    ? "Loading weights…"
                    : e.phase === "starting"
                      ? "Checking models…"
                      : "OpenAI-compatible endpoint"}{" "}
                ·{" "}
                {e.auth === "none"
                  ? "No API key required"
                  : e.auth === "fixed"
                    ? "Saved API key"
                    : "Session API key"}
              </p>
              <div className="row wrap">
                <code>http://127.0.0.1:{e.port}/v1</code>
                <div className="grow" />
                <Btn
                  size="sm"
                  icon="copy"
                  onClick={async () => {
                    if (await run("copy", "http://127.0.0.1:" + e.port + "/v1"))
                      notice("Endpoint copied");
                  }}
                >
                  Copy URL
                </Btn>
                {e.auth !== "none" && (
                  <Btn
                    size="sm"
                    icon="shield"
                    onClick={async () => {
                      if (await run("copyKey")) notice("API key copied");
                    }}
                  >
                    Copy API key
                  </Btn>
                )}
              </div>
              <div className="apiList">
                <div className="row">
                  <strong className="grow">API model IDs</strong>
                  <code>GET /v1/models</code>
                </div>
                {e.models.map((m) => (
                  <div className="row apiEntry" key={m.id}>
                    <div className="grow">
                      <code>{m.id}</code>
                      <div className="small">
                        {[
                          m.id === e.modelId && "Selected for chat",
                          m.context && m.context.toLocaleString() + " tokens",
                          m.reasoning?.default_effort &&
                            "Thinking " + m.reasoning.default_effort,
                          m.error,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </div>
                    <ModelStatus model={m} />
                    {m.status === "loaded" && (
                      <Btn
                        size="sm"
                        disabled={!!unloading || streaming || e.refreshing}
                        title="Free memory and keep the API running"
                        onClick={async () => {
                          setUnloading(m.id);
                          try {
                            await run("unload", m.id);
                          } finally {
                            setUnloading(null);
                          }
                        }}
                      >
                        {unloading === m.id ? "Unloading…" : "Unload"}
                      </Btn>
                    )}
                    <IconBtn
                      name="copy"
                      title={"Copy model ID " + m.id}
                      onClick={async () => {
                        if (await run("copy", m.id)) notice("Model ID copied");
                      }}
                    />
                  </div>
                ))}
              </div>
            </>
          ) : running(e) ? (
            <p>
              {e.phase === "reconnecting"
                ? "Reconnecting to Basalt…"
                : "Starting the local API…"}
            </p>
          ) : (
            <div className="row wrap apiLaunch">
              <p className="grow">
                {!s.ready
                  ? "Install Basalt to start the API."
                  : count
                    ? count + " selected. Models load on their first request."
                    : "Check API beside the models you want to serve."}
              </p>
              <Btn size="sm" onClick={() => go(s.ready ? "Models" : "Setup")}>
                {s.ready ? "Choose models" : "Set up engine"}
              </Btn>
              {s.ready && count > 0 && (
                <StartApi s={s} prefs={prefs} go={go} run={run} />
              )}
            </div>
          )}
        </div>
        <h3>System · Last 60 seconds</h3>
        <div className="metrics">
          {card(
            "RAM used",
            "GiB",
            (v) => (v.total - v.free) / 2 ** 30,
            d?.total / 2 ** 30,
          )}
          {card(
            "RAM available",
            "GiB",
            (v) => v.free / 2 ** 30,
            d?.total / 2 ** 30,
          )}
          <div className="st-card st-metric">
            <span className="st-metric__label">Free model storage</span>
            <div className="st-metric__value">{gib(s.free)}</div>
            <span className="small crop" title={s.library.dir}>
              {s.library.dir}
            </span>
          </div>
        </div>
        {!d?.gpus.length && <p>No GPU readings from NVIDIA.</p>}
        {d?.gpus.map((g) => {
          const gpu = (v) => v.gpus.find((x) => x.index === g.index);
          return (
            <div key={g.index}>
              <h3>
                GPU {g.index} · {g.name}
              </h3>
              <div className="metrics">
                {card("GPU utilization", "%", (v) => gpu(v)?.load, 100)}
                {card(
                  "VRAM used",
                  "GiB",
                  (v) => gpu(v)?.used / 1024,
                  g.vram / 1024,
                )}
                {card("Temperature", "°C", (v) => gpu(v)?.temp, 100)}
              </div>
            </div>
          );
        })}
        <div className="row">
          <h3 className="grow">Engine log</h3>
          <Btn
            icon="copy"
            size="sm"
            disabled={!s.logs.length}
            onClick={async () => {
              if (await run("copy", s.logs.join("\n"))) notice("Log copied");
            }}
          >
            Copy log
          </Btn>
        </div>
        <pre className="log">
          {s.logs.join("\n") || "No server activity yet."}
        </pre>
      </div>
    </div>
  );
}
