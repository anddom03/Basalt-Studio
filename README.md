# Basalt Studio

![Windows x64](https://img.shields.io/badge/Windows-x64-2266aa) ![NVIDIA Blackwell](https://img.shields.io/badge/NVIDIA-Blackwell-527700) ![Basalt 0.11.0](https://img.shields.io/badge/Basalt-0.11.0-006857) [![MIT](https://img.shields.io/badge/license-MIT-555555)](LICENSE)

**Basalt Studio** is a Windows desktop app for running large language models on your own PC. You can install the engine, download a model and start chatting without using the command line.

**[Download for Windows · Installer, portable ZIP and checksums](https://github.com/ProteusFR/Basalt-Studio/releases/latest)** · [Installation guide](#install) · [Changelog](CHANGELOG.md)

## Before you download

Tested so far on RTX 5090; reports from other compatible GPUs are welcome.

| Requirement | What you need |
| --- | --- |
| Windows | Windows 10 version 1903 or later, or Windows 11, x64 |
| GPU | NVIDIA Blackwell with compute capability 12.0, such as a desktop RTX 50 series |
| Driver | NVIDIA branch 580 or newer |
| Disk space | 2 GiB for engine setup, plus at least 13.4 GiB for the smallest catalog model |

RTX 30 and 40 series, AMD, Intel and CPU-only systems cannot run this engine. Check the model card for RAM and VRAM requirements.

## Inside Studio

![Local chat with a JavaScript example and generation speed](docs/screenshots/chat.png)

| Find and configure models | Run a local server |
| --- | --- |
| [![Download catalog](docs/screenshots/list.png)](docs/screenshots/list.png) | [![Monitor with two API models](docs/screenshots/monitor.png)](docs/screenshots/monitor.png) |
| [![Library with context and RAM controls](docs/screenshots/library.png)](docs/screenshots/library.png) | [![API defaults](docs/screenshots/defaults.png)](docs/screenshots/defaults.png) |

These screenshots use sample conversations and simulated hardware readings. Click a thumbnail to enlarge it.

## How it works

[Basalt](https://github.com/jesdga95/basalt) is the inference engine that runs the models and generates replies. Studio uses Basalt 0.11.0, optimized for NVIDIA Blackwell GPUs. It supports quantized models, which use less memory, and can offload parts of supported models to system RAM when they don’t fit entirely in GPU memory.

Basalt Studio adapts the interface from [Strata](https://github.com/Niko1221/Strata). You can adjust context length and memory settings, track generation speed in tokens per second, and monitor GPU usage as you chat.

The built-in server offers OpenAI- and Anthropic-compatible APIs. You can connect tools such as Claude Code to a local model, or make several models available through one address and let Basalt load them on demand.

This independent project is unaffiliated with the Basalt and Strata teams.

## Install

1. Download the file ending in **-Setup.exe** from the latest release and run it. It installs for your account and creates Start menu and desktop shortcuts. Alternatively, extract the entire app ZIP and run **Basalt Studio.exe** inside the extracted folder. Keep the adjacent files together. Both builds are unsigned. Windows may show an unknown-publisher warning.
2. Open Studio and choose **Install engine**. Allow about 600 MB of downloads and 2 GiB free for setup. Studio installs Basalt, CUDA 13 cuBLAS and uv locally, then uv sets up Python 3.13 and Basalt’s locked packages. No separate developer tools, CUDA toolkit or Python installation is needed. The NVIDIA graphics driver must already be installed. The app shows Basalt’s diagnostics after setup.
3. Choose **Models → Import .basalt** or use **Models → Discover**. Check the model card and hardware requirements before choosing Download. The smallest listed pack uses about 13.4 GiB on disk. A pack’s file size does not tell you how much memory it needs. With a split pack, put every part in the same folder and import part 01. Strata packs and raw GGUF files require separate conversion to a Basalt pack.
4. In **Library**, start with Auto context, automatic KV cache and Vision off. For chat, click **Load** and wait for Model loaded. For API use, check the packs and choose **Start API**. Press Enter to send a message or Shift+Enter for a line break. Use New chat or Ctrl+N for another conversation. Search with Ctrl+F.

## Using Studio 1.0.9

### Check a model before loading

In **Models → Library**, select **Check fit** beside a local pack. After installing Basalt, choose **Estimate RAM and VRAM**. Studio checks the pack headers, driver and selected GPUs, then asks Basalt to plan the load. With Auto context it plans again at the selected context size. Allow up to a minute.

![Example memory plan with simulated data](docs/screenshots/plan.png)

The estimates show planned host allocations and memory per GPU. Close other GPU workloads before checking. Memory conditions can change, and an estimate does not guarantee a successful load. Vision assumes the pack will be the primary model.

To keep different settings for each pack, adjust Context, KV cache, RAM guard and API defaults, then choose **Check fit → Save current settings**. The button changes to **Profile**. A profile follows the local file path and overrides the shared values on load, API startup and refresh. Stop the API to replace or remove a profile. Vision, GPU selection and the idle timer are shared.

If Mistral 5 Nano stops with a low RAM error after a few replies, try **Settings → Experimental → Leave more free RAM for Mistral 5 Nano**, then load the model again. It is off by default and only affects Mistral 5 Nano on a single GPU when the model does not fit in memory. Replies can be slower.

### Manage resources

- **Downloads** — Confirm another download while one runs to queue it. Move a waiting item first or remove it. A pause or failure keeps the unfinished item at the front for retry. Closing Studio clears the waiting list. Partial files remain on disk.
- **Idle unloading** — In Settings, set **Unload idle models** before starting the API. The default is Never. When the timer expires, Basalt releases the model and keeps the API available. The next request can take longer.
- **Engine versions** — In Settings, stop the API and choose an engine. Basalt 0.11.0 is recommended. After updating Studio, your installed engine stays selected until you switch. The optional 0.10.0 and 0.9.0 legacy builds install separately and may lack newer model support. Choose **Check for engine updates** to look for later Basalt releases on GitHub. They are marked New because they came out after your Studio release and have not been tested with it. Switch back by selecting the installed version.
- **Benchmark** — Load the Studio chat model and open Monitor. Run the fixed prompt with no other requests active. Compare results with the same model, engine and context. Each run requests up to 128 tokens at temperature zero. Overall speed includes prompt processing when decode timings are unavailable. The test does not save a chat.

### Personalize and export

- Choose a light or dark theme and a custom accent in Settings. On Windows, enable the tray icon before turning on minimize to tray. Closing the window quits Studio. Startup at sign-in is optional.
- Export shared settings to JSON and import them while the server is stopped. This excludes credentials, authentication mode, system prompts, chats, model paths, per-file profiles and Windows startup options.
- Open a conversation and select **Export** for a Markdown transcript. Images and separate reasoning fields are omitted. Review the text before sharing.
- Automatic update checks are off by default. Turn them on under **Settings → Studio updates** to check GitHub for a newer published release when the Windows app starts and every 24 hours while running, or use **Check now**. No update is installed automatically. Private repositories may return a 404 for anonymous checks.

## Using the local API

[Connect Claude Code on Windows](docs/claude-code.md) · [API security and privacy](SECURITY.md)

Copy the base URL and key in Monitor. Send the key as a bearer token in the Authorization header unless you disabled authentication. GET /v1/models returns IDs, context lengths and supported reasoning efforts. Use the exact ID as the model field for POST /v1/chat/completions. With one model the ID remains basalt. With several, Studio derives IDs from filenames. For example, with a model named Example.basalt among several packs, a request body could be

    {"model":"Example","messages":[{"role":"user","content":"Hello"}],"reasoning_effort":"low","reasoning_budget_tokens":1024,"temperature":0.5}

## Local data and the server

- Studio listens only on 127.0.0.1. While the API runs, **Monitor** shows the OpenAI API URL and lets you copy the active key and model IDs. The default base URL is `http://127.0.0.1:8080/v1`. Basalt also provides its native Anthropic endpoint. Keep the key private. Stop the server to end the session.
- With the installer, the model folder defaults to `%USERPROFILE%\Basalt Models`. The portable ZIP uses a `Basalt Models` folder beside **Basalt Studio.exe**, unless you already chose a folder or have models in the default one. If you move to a new portable folder, move `Basalt Models` along with it before deleting the old one. Change the folder under Models or Download models. Existing files stay where they are. Paused downloads resume by choosing the same pack and folder again. A server that does not honor ranges may restart a transfer. The app verifies the full SHA-256 digest before making a download available. Local imports check the pack header, length and split parts. Import only files you trust.
- Studio checks the Hugging Face Hub cache when you choose a pack to download. If a cached `.basalt` file matches the pack's size and SHA-256 digest, Studio adds it to the library at its existing path. It checks `HF_HUB_CACHE` or the cache under `HF_HOME` when configured. The default on Windows is `%USERPROFILE%\.cache\huggingface\hub`. Clearing an imported pack from the Hugging Face cache makes it unavailable in Studio.
- Settings, runtime files, the current server configuration and chats live in `%LOCALAPPDATA%\Basalt Studio`, including with the portable ZIP. Chats and attached images are saved as plain JSON on this PC. Select the trash icon by a chat to delete it. Removing a library entry leaves the model on disk.
- At installation and model download time Studio contacts package hosts including GitHub, NVIDIA, PyPI and Hugging Face. Internet is required for these steps. No hosted inference service or account is required.
- To remove the desktop program, use Windows Installed apps or delete the extracted ZIP folder. Models in the ZIP folder are deleted with it, so move them first if you want to keep them. Other model files, runtime and chats stay on disk. To reclaim that space, back up anything you want to keep, close Studio and remove the relevant data folders separately.

## Troubleshooting

- If the compatibility check is inconclusive, update the NVIDIA driver and run **Settings → Run diagnostics**. An unavailable port can be changed under Settings while the server is stopped. Use **Repair installation** to re-fetch missing engine files.
- If a load fails, check **Monitor → Engine log**. Stop the model, reduce context, disable vision or select a smaller compatible pack. Optional KV formats, vision and multiple GPUs depend on the exact model. For multiple GPUs enter comma-separated NVIDIA device numbers, primary first.
- See the [Basalt model guides](https://github.com/jesdga95/basalt/blob/v0.11.0/docs/models/index.md) and [platform documentation](https://github.com/jesdga95/basalt/blob/v0.11.0/docs/platforms.md).

## Build and verification

Use Node.js 24.12 or newer and npm. From this source directory run `npm ci`, `npm test` and `npm run package`. The packaging script uses curl and downloads checksum-pinned Electron and NSIS archives. The tested build host is Linux x64. Output goes in release/. This app does not depend on either upstream git checkout to build.

For the scripted user interface tests run `npm run test:ui` with CHROMIUM set to the Chromium executable. Tests use controlled device and response data. To check the actual desktop bridge, first run `npm run build` then `ELECTRON=/path/to/electron node tests/electron.mjs` on Linux. For optional integration tests set BASALT_TEST_ROOT to an unpacked Linux x64 Basalt 0.11.0 release with its uv environment, and BASALT_ARCHIVES to a folder containing the three original Windows archives named Basalt.zip, cuBLAS.zip and uv.zip. The service test runs the upstream scripted engine without weights. With those variables unset the two integration tests are skipped.

## Contributors

[Contributing guide](CONTRIBUTING.md) · [Verification notes](VERIFICATION.md)

- **ProteusFR** directed the project and tested Basalt Studio on Windows.
- **[OpenAI Codex](https://github.com/codex)** helped implement the desktop app, integrate Basalt, write tests and package Windows releases.

## Credits and licenses

Basalt Studio is licensed under the [MIT License](LICENSE). Third-party components retain their own licenses.

- [Strata](https://github.com/Niko1221/Strata) by Niko1221 and contributors provides the original interface components. [MIT license](licenses/Strata.txt)
- [Basalt](https://github.com/jesdga95/basalt) by Jesús Gulfo provides the inference engine. [MIT license](licenses/Basalt.txt)

See the [version and attribution notices](licenses/NOTICE.txt) and [dependency licenses](licenses/Dependencies.txt). Each model has its own terms.
