# Basalt Studio changelog

## 1.0.9 custom

- Presets have their own page with the active preset on top, agent and context
  details, notes on hover and one-step switching.
- Named launch presets from `presets.json`, with optional autostart.
- Engines unpacked outside Studio (`studio-extras.json`) appear as Local versions.
- Starting a preset updates OpenCode, and switching engines updates AI-Manager.

## 1.0.9

- The portable ZIP now keeps downloaded models in a `Basalt Models` folder beside **Basalt Studio.exe**. A folder you chose, or a default folder that already holds models, stays in use. The installed app is unchanged.
- Install Basalt 0.11.0, now the recommended engine. After updating Studio, your current engine stays selected until you switch in Settings.
- Choose **Settings → Check for engine updates** to find and install later Basalt releases without waiting for a new Studio version.
- New experimental setting, off by default: **Settings → Leave more free RAM for Mistral 5 Nano**. It may help with a Basalt engine problem where chats stop with a low RAM error after a few replies on PCs where the model does not fit in memory.
- Replies can use up to 16384 tokens by default, up from 2048, which reasoning models could spend before answering. If you still had 2048, it is raised once. Other values are kept.
- **Auto** context gives Mistral 5 Nano up to 64K. With Basalt 0.10.0 it was limited to 8K.
- Replies start faster in long chats with models that think before answering. Studio sends earlier reasoning back, so the model usually does not have to read its last reply again.
- Clearer messages when a chat is full or Windows runs low on memory.
- Automatic Studio update checks are now off by default. If you never changed this setting, they turn off after updating. Turn them on under **Settings → Studio updates**.

## 1.0.8

- Reuse verified matching model packs from the Hugging Face Hub cache without another download.
- Recognize stable updates after running a test release.

## 1.0.7

- Check RAM and per-GPU VRAM estimates, inspect compatibility and save settings for each local model.
- Queue and reorder downloads, unload idle models automatically and switch between two pinned engine versions.
- Measure local generation speed in Monitor and open the Claude Code guide from Settings.
- Export chats as Markdown, transfer shared preferences as JSON and customize accent colors.
- Enable the Windows tray icon, minimize to tray and startup at sign-in. Studio can notify you of newer published releases.

## 1.0.6

- Windows packages include the Basalt Studio MIT license alongside the original third-party notices.
- The bundled guide links to the current repository, setup instructions and troubleshooting resources.
- The project now includes a screenshot gallery, a Claude Code guide, security guidance and automated Windows packaging.

The inference engine remains Basalt 0.10.0. No changes to model formats, settings or API behavior.

## 1.0.5

### Adjustable RAM guard

Hover over **RAM guard** or focus the field to see how the threshold works. Open **Models → Library → RAM guard** and enter the system RAM to keep free in MiB. The default is **2048**. Choose **Refresh API** after active requests finish, or start the API as usual. The value is saved and applies to all served models.

For example, with 1506 MiB free, a 1024 MiB guard would be below the available memory. Lowering the threshold leaves less headroom for Windows and may cause slowdowns. **0 disables protection** and can cause the computer to freeze under memory pressure. Use **Reset to 2048 MiB** to restore the default.

This controls Basalt’s `ram-reserve-mib` setting for system memory. GPU memory (VRAM) is separate. Refresh briefly restarts the server on the same port with the same key.

## 1.0.4

On the **Models** page, change **Context**, **KV cache** or **Vision** while the API is running, then click **Refresh API** next to Vision. **Undo changes** returns the controls to their running values. When the API is off, use Load or Start API as usual.

Basalt reads these options at startup. Studio restarts the server for you on the same port, with the same API key, model IDs and chat selection. If a model was loaded, Studio starts loading it again. An idle server remains on demand. Context and KV apply across the served models. Vision stays assigned to the original primary pack, even if an external client has switched models.

Finish active requests before refreshing. Clients may need to retry during the restart, and in-memory engine caches are cleared. Saved chats and model files remain in place. If Basalt exits during startup with the new options, Studio tries the previous settings. Check Monitor for any model-specific errors.

## 1.0.3

- **Start the API without loading a model.** In Models, check API beside one or more local packs and choose **Start API**. Monitor shows the URL, key and IDs as soon as the server is available. You can also start the API from Monitor after choosing packs. Basalt checks the files at startup and loads weights on the first inference request. Auto context still runs the GPU memory planner. When Vision is enabled, it applies to the first checked model in library order.
- **See what is loaded.** Monitor, the sidebar and the library follow the live Basalt server, including switches triggered by external clients. On demand means the pack is registered and currently unloaded. The first request or a switch can take time.
- **Keep chat independent.** For example, when Studio chat uses A and an Anthropic client requests B, Studio shows B loaded and A on demand. The next Studio message still goes to A unless you select B in the chat dropdown. Selecting a model for chat does not load it.
- **Free GPU memory.** In Monitor choose Unload beside the loaded model to keep serving requests. Stop API shuts down the whole server. Wait for active requests to finish before unloading.
- Very fast streamed replies now keep their complete text even when the last tokens reach the interface late.

## 1.0.2

Close Studio and run the installer to upgrade. Existing chat and model files stay in place. Stop the local server to change the set of models, port, authentication or API defaults.

- **Models → Context → Auto** runs Basalt's GPU memory planner for each selected pack and KV format. It rounds down to a power of two that fits on GPU, up to 1M tokens. If experts must be offloaded it caps the planned size at 32K. If the planner is unavailable Studio uses 8K and records this in Monitor. A plan estimates what can fit at launch. Other GPU activity can change the result. New profiles start on Auto. Existing profiles keep their context selection.
- **Models → API** lets you check additional packs, or choose Select all. Click Load on the model you want in Studio chat. Monitor lists the IDs and current load states. The server lists multiple models and switches weights on demand on the same GPU. Allow time for loading when switching. The models share your GPU and KV settings. When using Load, Vision applies to that model. For multiple GPU IDs Studio uses Basalt's peer mode.
- **Settings → Local server → API key** offers a fresh session key (default), a generated reusable key with copy and replace actions, or no key. The saved key is protected by Windows for your user account. Studio passes keys through a temporary file during startup. No-key mode still listens only on 127.0.0.1. Anyone running software on the PC could use the server and model controls in this mode.
- **Settings → API defaults** controls thinking level, thinking token budget, answer reserve, temperature, Top P, Top K, Min P, repetition penalty and seed. Basalt applies these when a request omits them. Each model determines its supported reasoning levels. Studio chat can override temperature and effort separately.
- Copy buttons in chat and Monitor now use the native desktop clipboard. Message copying preserves the original Markdown.

## 1.0.1

- Close Studio and run the new installer to update. The engine, chat history and preferences use the same locations as 1.0.0.
- Chat shows live engine speed in tokens per second. Completed replies show Basalt’s reported decode speed. When only token counts are available, “overall” includes the time spent processing the prompt.
- Choose **Models → Change folder**. Studio rescans the folder and subfolders at startup and when you switch folders. Use the refresh button after adding files outside Studio. External imports stay listed as Imported. When upgrading, old entries outside the last selected folder count as imports. Removing an entry hides it until you import it again.
- Choose **Download models** to browse the catalog or paste a public Hugging Face model link and select **Find packs**. You can also enter an owner/repository name. Link downloads support single-file .basalt packs at the repository root with a published SHA-256 checksum. Confirm the size and destination to start. Downloaded packs appear in the library automatically.
