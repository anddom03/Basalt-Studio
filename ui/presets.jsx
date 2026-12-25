import { useState } from "react";
import {
  Btn,
  Dialog,
  Icon,
  Status,
  liveModel,
  modelName,
  running,
} from "./common";
const size = (n) =>
  (n % 1024 ? Math.round(n / 1000) : n / 1024).toLocaleString("en") + "K";
const family = (p) =>
  p.models.some((m) => /qwen/i.test(m)) ? "family-qwen" : "models";
function Info({ preset }) {
  const [hidden, hide] = useState(false);
  const id = "presetInfo-" + preset.id;
  if (!preset.description) return null;
  return (
    <span
      className="presetInfo"
      onMouseEnter={() => hide(false)}
      onFocus={() => hide(false)}
      onKeyDown={(e) => e.key === "Escape" && hide(true)}
    >
      <button
        type="button"
        aria-label={"About " + preset.name}
        aria-describedby={id}
      >
        <Icon name="info" size={16} />
      </button>
      <span role="tooltip" id={id} hidden={hidden}>
        {preset.description}
      </span>
    </span>
  );
}
function Facts({ preset: p, full }) {
  return (
    <>
      {p.agents && (
        <span className="presetFact" title="Requests handled at the same time">
          <Icon name="branch" size={14} />
          {p.agents + (p.agents > 1 ? " agents" : " agent")}
        </span>
      )}
      {full && (
        <span className="presetFact">
          <Icon name="image" size={14} />
          {p.images ? "Images" : "No images"}
        </span>
      )}
      {p.context && (
        <span
          className="presetFact"
          title={p.agents > 1 ? "Shared by all agents" : undefined}
        >
          <Icon name="memory" size={14} />
          {size(p.context) + (p.agents > 1 ? " shared" : " context")}
        </span>
      )}
    </>
  );
}
function Autostart({ preset, run }) {
  return (
    <label className="row small presetAuto">
      <button
        type="button"
        role="switch"
        className="st-toggle"
        aria-checked={preset.autostart}
        aria-label={"Start " + preset.name + " with Studio"}
        onClick={() => run("presetAutostart", preset.id)}
      />
      Start with Studio
    </label>
  );
}
export function Presets({ s, run, streaming }) {
  const [target, ask] = useState(null);
  const e = s.engine,
    presets = s.presets ?? [],
    on = running(e);
  const active = on ? presets.find((p) => p.id === e.preset) : null;
  const rest = presets.filter((p) => p !== active);
  const busy =
    streaming ||
    !s.ready ||
    e.phase === "starting" ||
    !!e.refreshing ||
    (!!s.job && !s.job.model);
  return (
    <div className="page">
      <div className="content">
        <div className="row wrap heading">
          <h1 className="grow">Presets</h1>
          <Btn size="sm" icon="pencil" onClick={() => run("openPresets")}>
            Edit
          </Btn>
          <Btn size="sm" icon="refresh" onClick={() => run("reloadPresets")}>
            Reload
          </Btn>
        </div>
        {s.presetError && (
          <div className="warning" role="alert">
            {s.presetError}
          </div>
        )}
        {active && (
          <section className="st-card presetActive" aria-label="Active preset">
            <div className="row wrap">
              <Icon name={family(active)} size={26} />
              <div className="grow">
                <div className="row presetName">
                  <h2>{active.name}</h2>
                  <Info preset={active} />
                </div>
                <div className="small">
                  {active.models.join(", ")} · port {active.port}
                </div>
              </div>
              <Status engine={e} />
              <Btn size="sm" icon="stop" onClick={() => run("stop")}>
                Stop
              </Btn>
            </div>
            <div className="row wrap presetFacts">
              <Facts preset={active} full />
              <div className="grow" />
              <Autostart preset={active} run={run} />
            </div>
          </section>
        )}
        {on && !active && (
          <section className="st-card row wrap">
            <div className="grow">
              <strong>{modelName(liveModel(e)) || "Local API"}</strong>
              <div className="small">Running without a preset</div>
            </div>
            <Status engine={e} />
            <Btn size="sm" icon="stop" onClick={() => run("stop")}>
              Stop
            </Btn>
          </section>
        )}
        {!presets.length && !s.presetError && (
          <p>No presets yet. Select Edit to add them to presets.json.</p>
        )}
        {rest.length > 0 && (
          <section className="st-card presetList">
            <h2>{on ? "Switch to" : "Choose a preset"}</h2>
            {rest.map((p) => (
              <div className="row wrap presetRow" key={p.id}>
                <Icon name={family(p)} size={20} />
                <div className="grow">
                  <div className="row presetName">
                    <strong>{p.name}</strong>
                    <Info preset={p} />
                  </div>
                  <div className="small">
                    {p.models.join(", ")}
                    {p.engine && " · Basalt " + p.engine}
                  </div>
                </div>
                <Facts preset={p} />
                <Autostart preset={p} run={run} />
                <Btn
                  size="sm"
                  icon={on ? "refresh" : "play"}
                  disabled={busy}
                  aria-label={(on ? "Switch to " : "Start ") + p.name}
                  onClick={() => (on ? ask(p) : run("startPreset", p.id))}
                >
                  {on ? "Switch" : "Start"}
                </Btn>
              </div>
            ))}
          </section>
        )}
      </div>
      {target && (
        <Dialog title="Switch preset?" close={() => ask(null)}>
          <p>
            {active?.name || "The current model"} will stop, and unfinished
            replies will be cut off. Then {target.name} will start.
          </p>
          <div className="row actions">
            <Btn onClick={() => ask(null)}>Cancel</Btn>
            <div className="grow" />
            <Btn
              variant="primary"
              onClick={() => {
                ask(null);
                run("startPreset", { id: target.id, replace: true });
              }}
            >
              Switch preset
            </Btn>
          </div>
        </Dialog>
      )}
    </div>
  );
}
