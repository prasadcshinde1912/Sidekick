# Sidekick
An open-source animated AI desktop companion for Windows, Linux and macOS, powered by your choice of cloud AI models.

## Release status

Sidekick is a **Linux-tested beta**. The companion, action wheel, settings, local animation and OpenCode/OpenAI-compatible chat paths have been validated on Linux (X11 and Hyprland/Wayland). **Windows and macOS are unverified** — they may build and run, but packaging, Electron sandbox behavior and the Wayland dock helper have not been tested there. Contributions and reports for those platforms are welcome.

## Milestone 2 · desktop companion

Movement and the action wheel work offline. Left-click the companion to talk,
or right-click for eight actions. Select **Settings → AI settings** to connect
a cloud model. No local language model runs.

![All six walking styles, with moving ground marks and edge turns](docs/gaits.gif)

![Settings rendered in Electron](docs/settings.png)

Ren is a martial artist, Kaede a swordfighter, Lyra a sorcerer and Kuro a ninja.
Use the magnifier in the preview to see expressions and costume details up
close. A saved Yuna selection migrates to Lyra.

![Original character portraits](docs/portraits.png)

[Animated preview of the nine poses](docs/characters.gif) ·
[Live Hyprland walking capture](docs/hyprland-walk.gif) ·
[Wayland drag test](docs/drag.png)

**Custom → Import folder** adds a local PNG sprite sheet and manifest to a
separate library. See the [sprite pack format](docs/sprites.md). Imported
artwork retains its own license and never becomes part of the bundled packs.

## Installation

Use Node.js 22.12+ with npm and a graphical desktop. Electron needs its
standard desktop runtime libraries and a working Chromium sandbox. The first
install/launch downloads dependencies and the platform Electron binary.

```sh
npm ci
npm start
```

`npm ci` installs the exact dependency versions in `package-lock.json`.
`npm start` builds TypeScript and the UI bundle, then launches Electron.

To check a change:

```sh
npm test                 # type-check, build, validate settings and packs
npm run smoke            # launch Electron with temporary preferences; write PNGs
npm run test:lifecycle   # five launches, close/reopen, hide/show, quit and destroy
```

Run desktop tests in a graphical session. The smoke check targets X11,
Windows, macOS or Hyprland with layer-shell. See [engineering notes](docs/architecture.md)
for Wayland dependencies, test limitations and the optional isolated click test.

### Develop

Build and test commands assume [Installation](#installation) has been run.

```sh
npm test                 # type-check, build, validate settings and packs
npm run smoke            # launch Electron with temporary preferences; write PNGs
npm run test:lifecycle   # five launches, close/reopen, hide/show, quit and destroy
node tests/opencode.cjs  # optional: real OpenCode v2 CLI against localhost fixture
```

Run desktop tests in a graphical session. The smoke check targets X11,
Windows, macOS or Hyprland with layer-shell. See [engineering notes](docs/architecture.md)
for Wayland dependencies, test limitations and the optional isolated click test.

### Controls

- Choose **Walk left** or **Walk right** to cross the current screen. Adjust
  **Walk speed** (30–240 logical pixels/s) independently of animation speed.
  The companion slows, rests briefly and reverses at the edges. Pick Idle to stop.
- Drag the character to reposition it. Right-click for the action wheel.
  Use arrows to cycle, Enter to choose and Escape to dismiss. On Wayland,
  keyboard focus is compositor-controlled; click the input to focus it.
- Left-click to chat. Drag an edge or corner to resize, or use the diagonal
  arrows to switch between compact and expanded views. Each view remembers
  its size. Scroll up to pause automatic scrolling while an answer arrives;
  return to the bottom to follow it again. Fenced code scrolls horizontally.
- The display selector moves the companion between screens. **Click through**
  passes all clicks to the desktop and disables dragging and right-click.
  Use the tray to switch it off.
- Change size (80–140 logical pixels), speed, name or motion preferences.
  Clear the name to use the current pack's default. Preferences save automatically.
- Pause from the preview or tray. Hide leaves the preview available. Closing
  settings keeps the companion running; the power button or **Quit Sidekick**
  in the tray exits. Launching again opens chat.
- Keyboard: Tab through controls, Space on buttons/switches, arrows on ranges
  and menus. Reduce motion or the OS preference freezes each pose. All primary
  settings work without dragging. Exact placement still requires a pointer.

### Cloud and task setup

- Choose **OpenCode Zen / Console** (paid model), **OpenAI compatible**, or
  **OpenCode CLI**. Zen and compatible require a trusted HTTPS API base, a
  model ID and your key; keys use Electron `safeStorage` with an OS key store
  or stay in memory for this session. **Forget** removes the saved key. Keep
  credentials out of messages.
- **OpenCode CLI** uses the official OpenCode v2 CLI with your existing
  OpenCode login — no separate API key is stored by Sidekick. Choose from the
  searchable list of available models (free models are marked Free). Provider
  quotas and usage limits still apply; Sidekick never bypasses them. Chat and
  coding each require explicit approval before any request is sent. Voice
  transcription and cloud speech are not available in CLI mode; choose an
  API-key provider for those features.
- Chat requires `chat/completions` streaming with SSE `[DONE]`. Approving
  sends the new message and up to 12 previous chat messages. Clear resets
  this in-memory history. Local commands include `walk left`, `stop walking`
  and `open calculator` (separate confirmation).
- Choose English, Hindi or Marathi. Hold the mic for up to 30 seconds,
  approve transcription and review the draft before sending. Enable
  **Speak replies** for local system voices or separately approved cloud
  speech. The provider must support `audio/transcriptions` (WebM) and/or
  `audio/speech` (MP3) with the configured model and language. Chat access
  alone does not guarantee audio support. Text remains available.
- For `build a website` or `/code DESCRIPTION`, install OpenCode v2 on
  `PATH`. Choose a workspace, review the plan and approve generation. With an
  API-key provider, OpenCode runs standalone with a temporary home, tools
  denied and the selected provider. With **OpenCode CLI**, the official CLI
  uses your existing OpenCode login in an isolated config directory that denies
  tools, MCP servers, plugins and skills. It may make multiple model requests.
  Review the returned source before creating up to 12 new flat files under a
  fresh `sidekick-*` folder. No existing project context, overwrite, delete,
  install, execution or deploy operations are supported. Inspect generated
  code before running it. The CLI is trusted software, not an OS sandbox.
- **WhatsApp** uses Meta's WhatsApp Business Cloud API. Supply the sender
  phone number ID, supported Graph version, authorized messaging token and
  consenting contacts, one `Name = +internationalNumber` per line. These
  contacts are local plaintext. `Open WhatsApp, find Ada, send Hello` requires
  one exact name match and confirmation of sender, number and message.
  This sends through the API, without driving a personal desktop account.
  Meta's customer service window and account restrictions apply. A returned
  message ID means accepted; delivery is unverified. Check uncertain sends
  before retrying.

## Permissions

Sidekick requires no compositor rules, input injection, global shortcuts, screen
capture permissions or privileged installation. On Linux the optional Wayland dock
helper (`linux/dock.py`) uses GTK 3, Cairo and gtk-layer-shell to draw an
alpha-shaped layer surface; on Debian it needs `python3-gi`,
`python3-gi-cairo`, `gir1.2-gtk-3.0` and `libgtk-layer-shell0`. Missing support
falls back to the settings preview.

- **Microphone:** a short permission window appears only after you request
  transcription, and you review the draft before sending.
- **Cloud speech:** local system voices or separately approved cloud speech; never
  enabled without your approval.
- **OpenCode CLI:** uses your existing OpenCode login in an isolated config
  directory that denies tools, MCP servers, plugins, skills and websearch. No API
  key is stored by Sidekick.
- **API-key providers:** keys use Electron `safeStorage` with the OS key store, or
  stay in memory for this session. **Forget** removes the saved key.
- **WhatsApp:** contacts are local plaintext; messages go through Meta's WhatsApp
  Business Cloud API, not a personal desktop account.

Keep credentials out of chat messages.

## Known provider timeouts

All timeouts are approximate and depend on your connection and provider quota:

| Path | Timeout |
|------|---------|
| OpenAI-compatible / Zen chat streaming | 120 s |
| OpenCode CLI chat | 120 s (default) |
| OpenCode model list | 20 s |
| Coding (`/code`, `build a website`) | 180 s |
| WhatsApp send | 30 s |

A timeout surfaces as a clear provider error (`provider.no-route` → unavailable
model, `provider.free-limit`/429 → quota reached). Provider quotas and usage
limits still apply; Sidekick never bypasses them. Approval is required before
any chat or coding request is sent.

Original artwork and source are distributed under the existing [MIT license](LICENSE).
