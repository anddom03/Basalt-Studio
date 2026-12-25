import { useState } from "react";
import { Btn } from "./common";
export function Preferences({ prefs, setPrefs, s, run, notice, disabled }) {
  const [status, setStatus] = useState("");
  const toggle = (label, checked, change, off = false) => (
    <label className="row">
      <input
        type="checkbox"
        checked={!!checked}
        disabled={off}
        onChange={(ev) => change(ev.target.checked)}
      />
      {label}
    </label>
  );
  return (
    <>
      <section className="st-card">
        <h2>Appearance and Windows</h2>
        <div className="row wrap">
          <label className="row">
            Accent color{" "}
            <input
              type="color"
              value={prefs.accent || "#079b70"}
              onChange={(e) => setPrefs({ accent: e.target.value })}
            />
          </label>
          {["#2463d7", "#7c42cb", "#cc541a", "#c7296b"].map((c) => (
            <button
              key={c}
              className="swatch"
              aria-label={"Accent " + c}
              style={{ backgroundColor: c }}
              onClick={() => setPrefs({ accent: c })}
            />
          ))}
          <button className="link" onClick={() => setPrefs({ accent: "" })}>
            Reset accent
          </button>
        </div>
        {s.windows && (
          <>
            {toggle("Show system tray icon", prefs.tray, (tray) =>
              setPrefs({ tray, minimize: tray && prefs.minimize }),
            )}
            {toggle(
              "Hide in tray when minimized",
              prefs.minimize,
              (minimize) => setPrefs({ minimize }),
              !prefs.tray,
            )}
            {toggle(
              "Start Studio when I sign in to Windows",
              s.startup,
              (start) => run("startup", start),
            )}
            <div className="small">
              Minimizing keeps the API running. Closing Studio quits the app.
            </div>
          </>
        )}
      </section>
      <section className="st-card">
        <h2>Transfer settings</h2>
        <div className="small">
          Import replaces shared model, server port, GPU, generation and
          appearance settings. Keys, authentication mode, prompts, chats, file
          paths, model profiles and Windows preferences stay local.
        </div>
        <div className="row wrap">
          <Btn
            size="sm"
            onClick={async () => {
              if (await run("exportSettings", prefs))
                notice("Settings exported");
            }}
          >
            Export settings
          </Btn>
          <Btn
            size="sm"
            disabled={disabled}
            onClick={async () => {
              const p = await run("importSettings");
              if (p) {
                setPrefs(p);
                notice("Settings imported");
              }
            }}
          >
            Import settings
          </Btn>
        </div>
      </section>
      <section className="st-card">
        <h2>Experimental</h2>
        {toggle(
          "Leave more free RAM for Mistral 5 Nano",
          prefs.spareRam,
          (spareRam) => setPrefs({ spareRam }),
        )}
        <div className="small">
          May help if Mistral 5 Nano stops with a low RAM error after a few
          replies. This is a Basalt engine problem on PCs where the model does
          not fit in memory. Replies can be slower. Other models are not
          affected. Applies the next time you load the model.
        </div>
      </section>
      <section className="st-card">
        <h2>Studio updates</h2>
        {toggle(
          "Check GitHub at startup and once a day",
          prefs.autoUpdates,
          (autoUpdates) => setPrefs({ autoUpdates }),
        )}
        <div className="small">
          Only checks published releases. Updates are installed manually.
        </div>
        <div className="row wrap">
          <Btn
            size="sm"
            onClick={async () => {
              setStatus("Checking…");
              const r = await run("updates");
              setStatus(
                r
                  ? r.newer
                    ? r.tag + " available"
                    : "No newer release found"
                  : "Check unavailable",
              );
            }}
          >
            Check now
          </Btn>
          <button className="link" onClick={() => run("docs", "releases")}>
            View releases
          </button>
          <span className="small" role="status">
            {status}
          </span>
        </div>
      </section>
    </>
  );
}
