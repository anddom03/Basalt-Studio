import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Btn, Icon, IconBtn, mark, running, modelName } from "./common";

const plugins = [remarkGfm];
const components = {
  img: ({ alt }) => <span>{alt}</span>,
  a: ({ href, children }) => (
    <span title={href}>
      {children} {href && <code>{href}</code>}
    </span>
  ),
};
function Message({ m, notice, retry, run }) {
  const user = m.role === "user";
  return (
    <article className={user ? "user" : "assistant"}>
      {!user && (
        <div className="author row">
          <img src={mark} height="21" />
          {m.model}
        </div>
      )}
      {m.thinking && (
        <details className="thought">
          <summary>Reasoning</summary>
          <div>{m.thinking}</div>
        </details>
      )}
      {m.image && <img className="attachment" src={m.image} />}
      {user ? (
        <div className="bubble">{m.text}</div>
      ) : (
        <div className="markdown">
          <Markdown remarkPlugins={plugins} components={components}>
            {m.text}
          </Markdown>
        </div>
      )}
      {m.pending && !m.text && (
        <span className="small">
          {m.thinking ? "Thinking…" : "Waiting for the first token…"}
        </span>
      )}
      {m.error && <div className="warning">{m.error}</div>}
      <div className="row meta">
        {m.text && (
          <IconBtn
            name="copy"
            size={16}
            title="Copy message"
            onClick={async () => {
              if (await run("copy", m.text)) notice("Message copied");
            }}
          />
        )}
        {retry && (
          <IconBtn
            name="refresh"
            title="Regenerate reply"
            size={16}
            onClick={retry}
          />
        )}
        {m.reason === "length"
          ? "Output limit reached"
          : m.reason === "stopped"
            ? "Stopped"
            : ""}
        {m.pending && m.liveRate > 0 && (
          <span
            className="speed"
            title="Current generation speed across the local engine"
          >
            <Icon name="activity" size={14} />
            Live · {m.liveRate.toFixed(1)} tok/s
          </span>
        )}
        {!m.pending && m.tokensPerSecond > 0 && (
          <span
            className="speed"
            title={
              m.average
                ? "Average output per second including prompt processing"
                : "Decode speed reported by Basalt for this reply"
            }
          >
            <Icon name="activity" size={14} />
            {m.tokensPerSecond.toFixed(1)} tok/s{m.average ? " overall" : ""}
          </span>
        )}
        {m.usage && (
          <span>
            {m.usage.completion_tokens} output tokens · {m.seconds}s
          </span>
        )}
      </div>
    </article>
  );
}
function toAPI(m) {
  const content = m.image
    ? [
        { type: "text", text: m.text },
        { type: "image_url", image_url: { url: m.image } },
      ]
    : m.text;
  return {
    role: m.role,
    content,
    ...(m.thinking && { reasoning_content: m.thinking }),
  };
}
// Sending reasoning back lets Basalt reuse the whole previous reply instead of
// reading it again. Models that do not want it leave it out of the prompt.
// Send only the answers once a full reply might no longer fit. Three bytes a
// token is a cautious estimate for prose, code and non-Latin text.
function toHistory(messages, context = 0, maxTokens) {
  const encoder = new TextEncoder();
  const bytes = messages.reduce(
    (n, m) => n + encoder.encode(m.text + (m.thinking || "")).length,
    0,
  );
  const keep = bytes / 3 + Math.min(maxTokens, context / 2) < context;
  return messages
    .filter((m) => m.role === "user" || m.text)
    .map((m) => toAPI(keep ? m : { ...m, thinking: "" }));
}
export function Chat({
  s,
  prefs,
  go,
  run,
  notice,
  chat,
  setChat,
  saving,
  streaming,
  setStreaming,
  incoming,
  visible,
}) {
  const [draft, setDraft] = useState(""),
    [image, setImage] = useState(null),
    [effort, setEffort] = useState("");
  const scroller = useRef(),
    box = useRef(),
    input = useRef(),
    follow = useRef(true);
  const e = s.engine,
    ready =
      !e.refreshing &&
      e.online &&
      ["loaded", "unloaded", "asleep"].includes(e.info?.status);
  const choosing = e.online && (!e.modelId || e.info?.status === "failed");
  const opts = e.info?.reasoning?.supported_efforts || [];
  useEffect(() => {
    setDraft("");
    setImage(null);
    follow.current = true;
    if (visible) box.current?.focus();
  }, [chat.id]);
  useEffect(() => {
    setEffort("");
  }, [e.file]);
  useEffect(() => {
    if (visible && follow.current && scroller.current)
      scroller.current.scrollTop = scroller.current.scrollHeight;
  }, [chat.messages, visible]);
  async function send(retry = false) {
    if (streaming || !ready || (!retry && !draft.trim())) return;
    const previous = retry
      ? chat.messages.slice(0, -1)
      : [...chat.messages, { role: "user", text: draft.trim(), image }];
    if (previous.some((m) => m.image) && !e.images) {
      notice("Load with Vision enabled or start a new chat.");
      return;
    }
    const messages = toHistory(previous, e.context, prefs.maxTokens);
    if (prefs.prompt.trim())
      messages.unshift({ role: "system", content: prefs.prompt.trim() });
    const answer = {
      role: "assistant",
      text: "",
      thinking: "",
      pending: true,
      model: modelName(e.info),
    };
    const next = {
      ...chat,
      title: chat.title || previous[0].text.slice(0, 64),
      time: Date.now(),
    };
    const render = () =>
      setChat({ ...next, messages: [...previous, { ...answer }] });
    if (!retry) {
      setDraft("");
      setImage(null);
    }
    follow.current = true;
    setStreaming(true);
    render();
    const start = performance.now();
    let frame;
    const requestId = crypto.randomUUID();
    incoming.current = (delta) => {
      if (delta.requestId !== requestId) return;
      if ("liveRate" in delta) answer.liveRate = delta.liveRate;
      answer.text += delta.text || "";
      answer.thinking += delta.thinking || "";
      if (!frame)
        frame = requestAnimationFrame(() => {
          render();
          frame = null;
        });
    };
    try {
      const result = await run(
        "chat",
        {
          requestId,
          messages,
          maxTokens: prefs.maxTokens,
          temperature: prefs.temperature,
          effort,
        },
        true,
      );
      Object.assign(answer, result);
    } catch (error) {
      answer.error = error.message;
    } finally {
      cancelAnimationFrame(frame);
      incoming.current = null;
      answer.pending = false;
      delete answer.liveRate;
      const elapsed = (performance.now() - start) / 1000;
      answer.seconds = elapsed.toFixed(1);
      if (
        !answer.tokensPerSecond &&
        answer.usage?.completion_tokens > 0 &&
        elapsed >= 0.1
      ) {
        answer.tokensPerSecond = answer.usage.completion_tokens / elapsed;
        answer.average = true;
      }
      render();
      setStreaming(false);
      saving({ ...next, messages: [...previous, answer] });
      box.current?.focus();
    }
  }
  async function attach(file) {
    if (!file) return;
    if (file.size > 8 * 2 ** 20) {
      notice("Choose an image under 8 MiB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setImage(reader.result);
    reader.readAsDataURL(file);
  }
  return (
    <div className="chat" hidden={!visible}>
      <div
        className="scroll"
        ref={scroller}
        onScroll={(ev) => {
          const el = ev.target;
          follow.current =
            el.scrollTop + el.clientHeight >= el.scrollHeight - 60;
        }}
      >
        {!chat.messages.length ? (
          <div className="empty welcome">
            <img src={mark} height="55" />
            <h1>
              {ready
                ? "What’s on your mind?"
                : choosing
                  ? "Choose a chat model"
                  : running(e)
                    ? "Connecting to your model…"
                    : s.ready
                      ? "Choose a model"
                      : "Welcome to Basalt Studio"}
            </h1>
            <p>
              {ready
                ? e.info?.status === "unloaded"
                  ? "Your first message will load " +
                    modelName(e.info) +
                    " on this PC."
                  : "Your messages stay on this PC."
                : choosing
                  ? "Pick a model above. It loads when you send a message."
                  : running(e)
                    ? "You can follow the engine log in Monitor."
                    : s.ready
                      ? "Load a Basalt model to start a local chat."
                      : "Install the engine to start a local chat."}
            </p>
            {!ready && !choosing && (
              <Btn
                variant="primary"
                icon={running(e) ? "activity" : s.ready ? "models" : "engine"}
                onClick={() =>
                  go(running(e) ? "Monitor" : s.ready ? "Models" : "Setup")
                }
              >
                {running(e)
                  ? "Open Monitor"
                  : s.ready
                    ? "Browse models"
                    : "Set up Basalt"}
              </Btn>
            )}
          </div>
        ) : (
          <div className="thread">
            {chat.messages.map((m, i) => (
              <Message
                m={m}
                run={run}
                key={i}
                notice={notice}
                retry={
                  i === chat.messages.length - 1 &&
                  m.role === "assistant" &&
                  ready &&
                  !streaming
                    ? () => send(true)
                    : null
                }
              />
            ))}
          </div>
        )}
      </div>
      <div className="composer">
        <div className="st-composer">
          {image && (
            <div className="row">
              <img className="thumb" src={image} />
              <IconBtn
                title="Remove image"
                name="x"
                onClick={() => setImage(null)}
              />
            </div>
          )}
          <textarea
            ref={box}
            placeholder={
              ready
                ? "Message Basalt…"
                : choosing
                  ? "Choose a chat model above"
                  : "Load a model to send a message"
            }
            aria-label="Message"
            value={draft}
            onChange={(ev) => setDraft(ev.target.value)}
            onKeyDown={(ev) => {
              if (
                ev.key === "Enter" &&
                !ev.shiftKey &&
                !ev.nativeEvent.isComposing
              ) {
                ev.preventDefault();
                send();
              }
            }}
          />
          <div className="st-composer__bar">
            {ready && e.images && (
              <>
                <IconBtn
                  name="image"
                  title="Add image"
                  onClick={() => input.current.click()}
                />
                <input
                  ref={input}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={(ev) => {
                    attach(ev.target.files[0]);
                    ev.target.value = "";
                  }}
                />
              </>
            )}
            <IconBtn
              title="Chat settings"
              name="sliders"
              onClick={() => go("Settings")}
            />
            <span className="small">
              {ready && e.context
                ? e.context.toLocaleString() + " context"
                : "Local chat"}
            </span>
            <div className="spacer" />
            {ready && opts.length > 0 && (
              <select
                aria-label="Reasoning effort"
                value={effort}
                onChange={(ev) => setEffort(ev.target.value)}
              >
                <option value="">
                  Reasoning · {e.info?.reasoning?.default_effort || "Auto"}
                </option>
                {opts.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            )}
            {streaming ? (
              <Btn
                icon="stop"
                variant="danger"
                onClick={() => run("cancelChat")}
              >
                Stop
              </Btn>
            ) : (
              <Btn
                icon="send"
                variant="primary"
                disabled={!ready || !draft.trim()}
                onClick={() => send()}
              >
                Send
              </Btn>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
