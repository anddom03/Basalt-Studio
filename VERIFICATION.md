# Verification notes

## Release 1.0.9

The packaged 1.0.9 builds ran on GitHub's Windows runners, which have no NVIDIA GPU. A fresh portable copy created `Basalt Models` beside the executable, saved a small synthetic download there and found it again after the whole folder was moved. A portable 1.0.8 profile with a real Basalt 0.10.0 installation, a synthetic pack and a chat kept all three after switching to portable 1.0.9. Studio then found Basalt 0.11.0 through the GitHub API, installed it beside 0.10.0 and switched to it. Portable 1.0.8 could still open that profile. The 0.11.0 installation passed the scripted engine smoke test in `tests/windows.cjs`. The 1.0.9 installer upgraded 1.0.8, kept the default model folder and an explicit choice to check for updates, and uninstalled cleanly.

A simulated later engine release, built by renaming the 0.11.0 archive, was discovered, installed and still selected after a restart. No real release after 0.11.0 exists yet, so compatibility with later engines is unknown.

On Linux, the core tests passed against the Basalt 0.10.0 and 0.11.0 releases with their scripted engine. Chromium UI journeys, the packaged Electron test and the router test on 0.11.0 also passed.

On a Windows 11 PC with an RTX 5090 and driver 621.47, a portable build of the same source downloaded the 13.4 GiB Gemma 4 12B pack into its own `Basalt Models` folder. Opened with a copy of a portable 1.0.8 profile, it kept the chosen model folder and the installed Basalt 0.10.0. It then installed 0.11.0 from Settings and kept it selected after a restart. The memory plan, loading, a chat reply and the benchmark worked on both engines, at 297 tokens per second on 0.10.0 and 299 on 0.11.0.

On the same PC, which has 32 GB of RAM, long Mistral 5 Nano chats fail in Basalt itself. Without a workaround, chats stopped at the third or fourth message on both 0.10.0 and 0.11.0, and the same failure occurred when the engine ran without Studio. Performance counters showed the Windows file cache growing to 7 GB while experts were read from the SSD, until Basalt's RAM guard refused every request.

The experimental setting **Leave more free RAM for Mistral 5 Nano** is off by default. With it on, Studio passes Basalt a smaller expert RAM budget and keeps the 2048 MiB guard. In the same scripted chat on 0.10.0, all 30 messages were answered with the setting on, including after a restart, and the third failed with it off. On 0.11.0 with the setting on, all 24 messages sent before the test's time limit were answered. Free RAM sampled after each reply stayed above 3 GB. Most replies started in under a second. Long pastes, the first message after a restart and some messages late in the chat paused for 15 to 21 seconds. The speed cost of the final budget was not measured against an unmodified run.

Muse Glimmer 1.5 and Qwen4 35B A3B each loaded with Vision on, answered chat, code and image questions, and passed regenerate, stop, reasoning effort and benchmark checks on 0.11.0. Gemma 4 and Muse were served together: a request without the key was refused, and with authentication off the OpenAI and Anthropic endpoints, a tool call, model switching and unload worked. Refresh API and switching between 0.10.0 and 0.11.0 also worked. The full-context and low-memory messages both appeared as intended. Multiple GPUs, PCs with other amounts of RAM and Claude Code itself were not tested.

## Release 1.0.8

On Windows, the core suite passed 20 tests with five optional integrations skipped because their fixtures were unavailable. Browser UI journeys and packaged Electron tests passed. The packaged app reused synthetic cache entries from the default and custom cache locations, retained the library after restart, fell back to download for a damaged entry, and blocked a download with insufficient disk space. The 1.0.8 installer upgraded a clean 1.0.7 installation in a temporary directory, and the uninstaller removed the test installation and shortcuts.

On an RTX 5090, the installed 1.0.8 app verified the actual 55.1 GiB Mistral and 18.0 GiB Muse packs from an isolated cache with no duplicate model files or model downloads. Muse passed a fit check, loaded on Basalt 0.10.0 and answered a chat request. The 1.0.8 release candidate also installed and ran Basalt 0.9.0, reused the cached Mistral pack, and loaded and chatted with Qwen4. Basalt 0.9.0 reported Muse as unsupported and could not estimate Mistral without loading it. Mistral inference and the reporter's cache have not been tested.

The Windows packaging path was corrected and tested on Windows. The existing Linux packaging path remains in use for the GitHub release workflow; it was not run locally.

## Release 1.0.7

On Linux, 23 tests passed with the optional original Windows dependency archive test skipped. Chromium tests covered a simulated memory plan, profile controls, accent changes and engine selection. Packaged Electron tests covered IPC, download queue ordering, Markdown export, settings transfer, a scripted benchmark and API model changes. Basalt 0.10.0 accepted an idle-unload configuration with two models. The legacy Windows engine archive matched its pinned digest and extraction layout.

Before public distribution, test on supported Windows hardware. Verify tray restore, sign-in startup, clean installation and upgrade, both runtime installations, model fit estimates against real allocations, idle unload and reload, a real benchmark and a Claude Code request. Check update notifications with a publicly readable release. No GPU performance claims are based on the simulated data.

## Release 1.0.5

Basalt 0.10.0 accepted two-model configs with 0, 1024, 2048 and 3072 MiB RAM guards. The Electron router test verified the tooltip on hover and keyboard focus, Escape dismissal, the default, disabled warning, reset, undo and a guard-only refresh to 1024 MiB. Both model entries retained the value through further refreshes and an external model switch. The planner test checked explicit zero forwarding. The Linux suite passed 19 tests with the Windows archive test skipped. Chromium UI journeys passed. These checks use scripted engines and do not simulate physical memory pressure on Windows.

## Release 1.0.4

The packaged Electron router test changed context, KV cache and Vision from the Models page while the API was live. It checked the undo action and applied settings in the generated config. The idle API stayed unloaded. With B loaded by an external request and A selected for Studio chat, refresh reloaded B and retained A for chat. The previous session key authenticated requests on the original port after each restart. A simulated startup refusal verified recovery to the previous settings.

Tests against the Linux Basalt scripted engine also verified refresh with a reusable key and with authentication disabled. The offline checks verified that invalid input, busy requests and a paused API block refresh before the server is stopped. The optional Windows dependency archive test was skipped. Windows setup, physical GPU memory use and vision inference were not exercised in this environment.

## Release 1.0.3

The packaged Electron app on Linux started the API with both test models listed on demand. An external request with an Anthropic version header and API key called POST /v1/messages and loaded B. The test unloaded B from Monitor and requested A through the same endpoint. It also started with A preloaded, requested B externally, verified the B status in Monitor, the library and the sidebar, then sent a Studio chat message to A and verified the complete reply. Picking a different chat model did not trigger an immediate load.

The test used Basalt 0.10.0's HTTP handler and router with the upstream SwapEngine test doubles. These simulate the GPU processes. Separately, Basalt's Linux release accepted the lazy configuration with its own scripted engine. The default tests cover load transitions, errors, stale row labels and single-model unload/reload. The offline Windows dependency archive test was skipped. Windows setup, real weights, GPU memory release and Claude Code itself were not tested.

To repeat the router test on Linux after a build, set ELECTRON to a Linux Electron executable, BASALT_SOURCE to the Basalt v0.10.0 source tree and BASALT_TEST_ROOT to the Linux release containing its Python environment. Run `node tests/router.mjs`. Its launcher and temporary test profile are outside the packaged application.

## Release 1.0.2

The upstream Linux Basalt scripted engine accepted the new API defaults and returned both configured IDs at /v1/models. Integration tests made a request for the second model with an explicit reasoning override and a Studio request for the first. They restarted the server with the same test key, verified that missing credentials returned HTTP 401, then verified unauthenticated access in local no-key mode. The test also checks that the key is absent from the model config and renderer state.

Packaged Electron tests on Linux clicked both message copy icons and read the native clipboard, including Markdown, line breaks and emoji. They covered saving model selections, reasoning settings and Auto context, copying a reusable key and replacing it. The isolated test profile used Electron’s Linux test storage fallback since the headless system lacks a desktop keyring. Windows uses Electron safeStorage with the user's Windows credentials. No test fallback is enabled by Studio.

Additional tests exercised GPU planner invocation with a simulated plan, context sizing, missing-plan fallback, model ID collisions, optional values and invalid settings. Chromium UI tests exercised Monitor, model IDs and the API controls. The optional offline Windows dependency archive test was skipped. Native Windows setup, Windows credential storage, real GPU memory sizing and switching real model weights still need testing on supported hardware.

## Release 1.0.1

Chromium tests exercised the catalog, link lookup, live and final throughput display, and chat history. Packaged Linux Electron tests checked startup scans, switching between folders with a search active, nested files, refreshing after a rename, and the download flow from a model link to a verified file in the library. Small synthetic packs and controlled HTTP responses were used for that transfer. Tests also covered imports from 1.0.0, partial files, missing folders, split packs and the live status endpoint.

All 26 real catalog headers were checked again, alongside a public Hugging Face model link. The upstream Linux scripted engine passed the chat integration test. The optional offline Windows dependency archive test was skipped. No full model weights were downloaded. Native Windows installation and real GPU throughput remain untested.

## Earlier desktop tests on 1.0.0

The Windows x64 executable opened in Wine 11 on an isolated Linux test display with Chromium GPU acceleration disabled. Using a cache of the three verified dependency archives, the desktop setup flow unpacked them, installed private Python 3.13 and the locked server dependencies, and displayed the hardware checks. This test computer has no NVIDIA GPU or driver. Basalt reported those failures. It found cuBLAS and the private Python environment.

The app’s downloader separately fetched and verified each runtime archive with Node.js. The catalog check requested the first 64 bytes of each of the 26 remote packs, verified the reported size, Basalt signature and version, and confirmed range responses. These tests did not download the full model weights.

The Windows process controller ran against the installed upstream Basalt executable with its scripted engine. It completed authenticated streaming and stopped the server. An equivalent integration check passed against the Linux x64 release. These checks cover protocol compatibility. A Blackwell GPU is required to test the CUDA kernels, memory fit, image inference or actual model quality and speed.

Scripted Chromium tests used fixture hardware and replies to exercise onboarding, model browsing, search, import, loading, chat, history, deletion, theme switching and the monitor. The packaged Linux Electron test used real desktop IPC and verified chat saving, loading and removal. The fixture data and test engine are outside the production interface.

## Windows distribution

The NSIS installer uses a standard 32-bit setup program to install the 64-bit app. This test machine’s Wine environment could run 64-bit apps but failed to initialize its 32-bit subsystem. Interactive installation, shortcuts, registry changes and uninstall still need a native Windows check. Neither package has an Authenticode signature.

## Repeat the additional checks

- After installing the engine on Windows, close Studio and run `node tests/windows.cjs` from the source folder. The integration test uses a temporary profile, port 19469 and the upstream scripted engine.
- Run `node tests/catalog.mjs` with internet access to check the pinned catalog. Node 24 supports `--use-env-proxy` and `--use-system-ca` when needed.
- Run `node tools/portable.mjs` after packaging to produce and test the standalone ZIP.
- On a supported Windows PC, confirm installation and shortcuts, install the engine, import a pack that fits the PC, load it and wait for Ready. Send a prompt, confirm the answer streams, check the API and monitor, stop the model and verify that the port closes. Reopen Studio and check the history. Uninstall and verify that user files remain.
