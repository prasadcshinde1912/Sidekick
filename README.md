<img align="right" width="96" height="96" src="./icon.svg" alt="Sidekick Swift mark" />

# Sidekick

**An open-source animated desktop companion with AI chat, voice and approval-based tasks.**

Choose a character, let it explore your screen, and talk to it when you need a hand. Sidekick runs as a local Electron desktop app; AI requests use the provider you configure.

> **Linux-tested beta (v0.1).** Debian 13 with X11 and Hyprland/Wayland has been tested. Windows and macOS are target platforms, not verified release builds. No installer is provided yet; run from source.

![Sidekick settings in Electron, showing the companion and character controls](docs/settings.png)

## What you can do

- **Make the desktop your own.** Six original characters with distinct walking styles, nine poses, motion controls, a custom name and configurable size. Drag the companion, pause or hide it, enable click-through, and use its action wheel.
- **Chat with your chosen AI.** Connect OpenCode CLI, OpenCode Zen / Console or a compatible HTTPS API. Chat streams responses in a resizable bubble. Local character controls need no model or internet connection.
- **Speak and listen.** Chat language preferences include English, Hindi and Marathi. Local system speech voices or an approved compatible cloud speech service can read replies; cloud dictation requires a compatible API provider.
- **Generate code safely.** Use OpenCode to generate a small, new project in a selected workspace with a plan and source review before creating files.
- **Send an authorized WhatsApp Business message.** Configure consenting contacts, review the exact recipient and message, then approve the send. This is not automated access to a personal WhatsApp account.

![Six original Sidekick walking styles](docs/gaits.gif)

Original artwork: **Pip**, **Sol**, **Ren** (martial artist), **Kaede** (swordfighter), **Lyra** (sorcerer), and **Kuro** (ninja). Import your own licensed PNG sprite pack through **Character → Custom → Import folder**, using the [sprite pack format](docs/sprites.md). Imported packs retain their own licenses.

[Character gallery](docs/portraits.png) · [Nine animated poses](docs/characters.gif) · [Hyprland walking capture](docs/hyprland-walk.gif)

## Getting started

You need **Node.js 22.12 or newer**, npm, Git and a graphical desktop with Electron's runtime libraries and a working Chromium sandbox. The first installation downloads dependencies and the Electron binary.

```sh
git clone https://github.com/prasadcshinde1912/Sidekick.git
cd Sidekick
npm ci
npm start
```

`npm ci` installs the locked dependencies. `npm start` builds TypeScript and the UI bundle, then launches Electron. Quit any existing Sidekick instance before relaunching after an update.

### Linux / Hyprland

The optional Wayland layer-shell helper uses GTK 3, Cairo and Python. On Debian, the required packages are `python3-gi`, `python3-gi-cairo`, `gir1.2-gtk-3.0` and `libgtk-layer-shell0`. The app itself does not require privileged installation. Missing layer-shell support falls back to the settings preview (**Window dock**). X11 requires a compositing window manager for per-pixel transparency. See [architecture and Linux requirements](docs/architecture.md).

### Companion controls

- Left-click the companion to talk. Right-click for the eight-action wheel, or drag to move it. Choose **Walk left/right**, and it slows and reverses at screen edges.
- In **Character**, select your pack, size (80–140 logical pixels), animation speed, walk speed (30–240 logical pixels/s), and reduce-motion preference. Changes save automatically.
- In **Settings**, choose a display or enable click-through to pass pointer input to the desktop. Reopen the app from the tray.
- Drag the chat bubble edges or use its compact/expanded button; sizes are remembered independently. Scroll up to pause automatic scrolling, or return to the bottom to follow a reply.
- Keyboard navigation is supported, including tab selection and action-wheel arrows. On Wayland, focus remains compositor-controlled. Exact character placement requires a pointer.
- Closing the settings window normally keeps Sidekick running. Use the power button or the tray's **Quit Sidekick** to exit.

## AI, voice and tasks

### Cloud and task setup

Open the **AI** tab:

| Provider | Setup | Cost and limits |
| --- | --- | --- |
| OpenCode CLI | Install the official OpenCode v2 CLI on `PATH` and sign in using your existing OpenCode account. Select a listed model. | No separate Sidekick key; free models are marked Free when their ID ends in `-free`. Provider quotas still apply. |
| OpenCode Zen / Console | Enter your API key and model ID for its configured HTTPS endpoint. | Provider billing and quota apply. |
| OpenAI-compatible | Enter a trusted HTTPS API base, model ID and key. | Costs, availability and compatibility depend on your provider. |

Sidekick itself is MIT-licensed and free to run. **AI services are not universally free**: selecting a paid model can incur charges. Sidekick does not bypass quotas or provide unlimited credits. Choose **Test connection** only when you are comfortable with its short approved model request.

Chat with an API-key provider requires streaming `chat/completions` (SSE). Approved requests include the new message and up to 12 prior messages. Clear resets Sidekick's in-memory conversation. CLI chat uses the official OpenCode adapter instead. Chat and code requests wait for your approval.

Open the **Voice** tab for English, Hindi or Marathi, speech settings and the reply toggle. Hold the chat mic for up to 30 seconds, approve transcription, then edit/review the transcript before sending. Speech uses a suitable local system voice if available or separately approved cloud speech. The API provider must support `audio/transcriptions` (WebM) and/or `audio/speech` (MP3). OpenCode CLI mode does not support cloud audio; text chat works without it. Language preferences do not guarantee that a provider or system voice supports that language.

Local commands include `walk left`, `stop walking` and `open calculator` (the calculator launch asks for confirmation).

### Code generation

For `build a website` or `/code DESCRIPTION`, install OpenCode v2 on `PATH`. Choose a workspace, approve the plan and generation, then review the returned source. Sidekick can create up to 12 new flat files in a new `sidekick-*` directory. It does not read or overwrite existing projects, install dependencies, execute generated code, delete files or deploy websites.

OpenCode runs with an isolated configuration denying tools, MCP servers, plugins and skills. CLI mode uses your existing OpenCode login; API-key mode uses the configured provider and a temporary home. Coding can trigger multiple model requests. OpenCode is trusted software, **not an OS sandbox**. Inspect generated code before running it.

### WhatsApp Business

In the **Settings** tab, supply the Cloud API sender phone-number ID, supported Graph version, authorized messaging token and consenting contacts (one `Name = +internationalNumber` per line). The command `Open WhatsApp, find Ada, send Hello` requires an exact name match and explicit confirmation of the sender, number and message.

Meta's account rules and customer service window apply. A returned message ID means accepted by the API, not confirmed delivery. Check an uncertain send before retrying.

## Privacy and permissions

- No screen capture, global shortcuts, compositor rules or input injection are required by the app. The optional Wayland helper uses a local pipe and alpha-shaped layer surface.
- API keys and WhatsApp tokens use Electron `safeStorage` with a supported OS-backed key store, or remain in memory for the session. They are not stored as plaintext. **Forget** removes the saved credential.
- Your OpenCode login is managed by OpenCode; Sidekick does not store a separate key in CLI mode. AI requests are sent to the selected provider only after approval.
- Character preferences and chat dimensions are stored locally. The WhatsApp contacts file is local **plaintext**; only add consenting contacts. The chat history in Sidekick is in memory. External providers or OpenCode may have separate data retention policies.
- Microphone access is scoped to requested transcription; the transcript is reviewed before sending. Cloud speech requests are separately approved.
- The renderer disables network connections with its content security policy; provider calls and credential storage run in the main process through a scoped IPC bridge.

Never share real keys, tokens or private contacts in chat, screenshots, logs, issues or commits. See [security and provider architecture](docs/architecture.md#security-and-providers).

## Known limitations

- Windows/macOS packaging, final compositor behavior and multi-monitor enumeration need further validation. Unsupported Wayland compositors use the preview fallback.
- Model availability, inference speed, speech support and quotas depend on the selected provider. Errors are reported instead of bypassing quotas.
- Coding is limited to proposed new files, and WhatsApp is limited to the Business Cloud API. Sidekick is not an unrestricted desktop automation agent.

Approximate provider request timeouts:

| Path | Timeout |
| --- | --- |
| API/Zen chat or OpenCode CLI chat | 120 s |
| OpenCode model listing | 20 s |
| Code generation | 180 s |
| WhatsApp send | 30 s |

## Development and contributions

React + TypeScript + Electron, bundled with esbuild; animated artwork is rendered with Canvas. See the [architecture](docs/architecture.md) and [sprite format](docs/sprites.md).

After installation:

```sh
npm test                 # build and run automated regression tests
npm run smoke            # graphical desktop smoke check with temporary preferences
npm run test:lifecycle   # isolated app lifecycle tests
```

A focused renderer test uses a synthetic profile and makes no external AI requests:

```sh
npm run build
node_modules/.bin/electron --ozone-platform=headless tests/settings-redesign.cjs
```

Run graphical input/compositor checks only in the dedicated test environments documented in [architecture.md](docs/architecture.md). The optional `node tests/opencode.cjs` uses the real CLI with a localhost fixture. Never point virtual input tests at an active personal desktop.

Bug reports and pull requests are welcome. Include your OS, compositor, Node/Electron versions, reproduction steps and redacted error output; keep dependency and behavioral changes focused. Use original or appropriately licensed artwork only.

## License

Source code and original included artwork are distributed under the [MIT License](LICENSE). Third-party dependencies and imported sprites retain their own licenses.
