# Security and privacy

## Report a security issue

Please check the latest release first if you can do so safely. Include the affected version, what happened, the potential impact and a minimal example using dummy data.

Use **Security → Report a vulnerability** on GitHub if available. If GitHub does not offer that option, open an issue titled **Private reporting channel requested** with no technical details. Wait for the maintainer to arrange a private channel before sharing sensitive information.

Never post API keys, unedited configuration files, chats, model weights, personal file paths or complete logs. If a key has been shared, replace a reusable key in Settings or restart the API for a new session key. Check any clients that stored the old key.

## Update checks and exports

Automatic update checks are off by default. If you turn them on under Settings → Studio updates, Studio checks the GitHub releases API on Windows at app startup and daily. **Check now** and **Check for engine updates** contact GitHub once each time. GitHub receives normal request metadata including your IP address. These requests contain no chats, keys or model inventory. Download Studio updates manually from the project release page.

Studio pins the size and SHA-256 digest of the engine versions it ships with. For engines released later, it uses the size and digest that GitHub reports for the Basalt release. That detects a damaged download but relies on GitHub and the Basalt project, with no review by Studio.

Settings exports contain hardware and generation preferences. Chat exports contain readable conversation text. Neither file is encrypted. Review them before sharing.

## Protect your PC

- Download Studio from [GitHub Releases](https://github.com/ProteusFR/Basalt-Studio/releases). Releases are unsigned. Compare the SHA-256 hash with the file listed in the same release. A matching hash helps detect corruption but does not authenticate the publisher.
- Only import packs from publishers you trust. A valid header or checksum does not guarantee a safe model. Review the model card and license.
- Keep API authentication enabled. The server listens on 127.0.0.1. Without a key, other programs on your PC can send requests and control models. Avoid exposing the port through a tunnel or proxy.
- Setup and downloads contact external package and model hosts. Studio runs inference locally. External clients have their own network and privacy settings.
- Chats and attached images are saved unencrypted under `%LOCALAPPDATA%\Basalt Studio`. Uninstalling Studio leaves local data and models in place. Back up what you need before removing these files.
