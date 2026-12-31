# Sidekick architecture

## Window ownership

`src/main.ts` owns preferences, tray menus, display selection and window lifetime.
It validates preferences through `src/model.ts` and replaces `preferences.json`
in Electron's user data directory via a temporary file. Position, visibility,
pause and pose are session controls. `src/preload.ts` exposes the narrow IPC
bridge. Settings, character and the lazy action panel use the same local React bundle with different URL hashes.
Build output goes to ignored `dist/`. Keep the repository assets alongside it.
The settings and chat headers load `icon.svg`; the main process sets the native
window and macOS dock image from `icon.png` and the tray image from `tray.png`.
The Swift mark is independent of companion artwork.

On Windows, macOS and X11 the frameless transparent companion is non-focusable.
The first frame triggers `showInactive`. A 16 ms timer compares the cursor
against rendered alpha, toggling mouse passthrough. The sampling interval can
miss very fast clicks at a moving edge. A drag keeps capture until release.
Hiding or closing clears the timer and mask. Shutdown also stops the helper
and tray. If either window or renderer is unexpectedly destroyed or becomes
unresponsive, Sidekick exits so a stale surface cannot block the desktop.
Closing the settings UI normally just hides or minimizes it.

### Linux and Wayland

On Wayland, ordinary `xdg_toplevel` clients cannot choose global coordinates.
Electron stays hidden for companion rendering. `linux/dock.py` reads a local
pipe: eight bytes (size, one-based monitor or zero for default, click-through,
reserved, then unsigned little-endian 32-bit right margin),
then size² RGBA pixels. Size zero hides the surface. GTK displays the pixels on
a top-layer `zwlr_layer_shell_v1` surface anchored bottom-right, with keyboard
interactivity disabled and a Cairo input region derived from alpha. Dragging
adjusts margins within that output. `travel.ts` advances the right margin
using elapsed time per frame, with acceleration, braking and a 480 ms pivot
at each edge. On other platforms it drives Electron's window position.
No exclusive space is reserved. The helper
exits on EOF. The helper assumes GTK and Electron enumerate outputs in the same
order; verify on multi-monitor systems.

The helper uses `/usr/bin/python3`, PyGObject, GTK 3, Cairo integration and
the gtk-layer-shell shared library. On Debian the relevant packages include
`python3-gi`, `python3-gi-cairo`, `gir1.2-gtk-3.0`, and `libgtk-layer-shell0`.
It binds the layer library through ctypes, without requiring a separate GIR
for gtk-layer-shell. Missing support falls back to the preview in settings
(**Window dock**). No compositor rules, input injection, global shortcuts,
screen capture permissions or privileged installation are required by the app.
On X11 use a compositing window manager for per-pixel transparency.

### Characters

Each `src/packs/<id>` contains a manifest and original SVG artwork. Register the
manifest in `model.ts`. Rig v1 (`animation.ts`) uses a
160×160 coordinate system with `head`, `eyes`, `body`, `tail`, `arm`, `foot`
groups and reusable gradients in `defs`. The animation renderer mirrors the
limbs, rotates joints, blinks eyes and layers expression details on Canvas.
It decodes each rig once. Rig v2 (`anime/rig.ts`) uses a 500×500 stage, joint
transforms, cel-shaded limbs, separate expression layers and a `costume.svg`
per character. Portraits and poses share the same art. `character.ts` selects
the renderer. Only reviewed local SVGs are bundled. Custom packs use the
[PNG-only sprite format](sprites.md); no custom scripts or SVGs are loaded.

![Six characters across nine poses](poses.png)

Columns: Idle, Walk left, Walk right, Sit, Sleep, Wave, Listen, Think, Speak.

### Rendering evidence (Debian 13)

`tests/preview.cjs` renders [the gallery](characters.gif) through the app's
animation modules. `tests/walk.cjs` captured [Kaede on Hyprland](hyprland-walk.gif)
through `grim` at 10 fps over a temporary non-interactive test strip. The GIF
contains the upper 168 px of that strip; no simulated translation is applied.
Run `node_modules/.bin/electron tests/walk.cjs` only on a dedicated single
scale-1 test output: it records the bottom 192 px to a temporary folder.
The test checks the left boundary, reversal, pause, resume and hide. It writes
timestamped `hyprctl` positions alongside the frames.

`tests/wayland-input.cjs` uses a private headless Sway compositor to exercise
the same layer-shell helper with a virtual pointer. It checks a click on a
transparent corner, a 180 px drag, the old and new hit regions and full
click-through. [Before and after](drag.png). This test needs a separate
`XDG_RUNTIME_DIR` named `sidekick-sway-*`, its own `SWAYSOCK` and
`WAYLAND_DISPLAY`, `WLR_BACKENDS=headless`, `WLR_RENDERER=pixman` and Sway
started with `-c /dev/null`. Never target an active desktop for input tests.

### Movement and actions

`src/gait.ts` consumes the accumulated rounded desktop displacement divided
by sprite size. Each planted boot travels backwards by exactly the window
displacement. During recovery the foot moves forward one full cycle. Anime
legs solve knee position between hip and ankle, with separately drawn boots.
The robot feet use the same contact constraint and distinct recovery curves.
The six profiles also control weight, arms, posture and trailing accessories.
During the 480 ms turn, the rigs project shoulder width, torso, facial
features and trailing parts through a forward-facing pose. The desktop
distance only advances outside the pivot.
Imported sprites retain their authored frames and FPS. `tests/gaits.cjs`
renders the [comparison](gaits.gif) on moving reference marks; this is a
deterministic render, separate from the live compositor checks.

Wayland frame marker 255 carries the offscreen panel as premultiplied BGRA
with mode and dimensions. A second layer uses alpha-shaped input and
on-demand keyboard focus. It forwards events to that renderer only. The
isolated Sway test also needs `wtype` for virtual keyboard input.

The wheel ignores focus loss. While it is open, the overlay holds its last
frame and the helper keeps the character centered in the clamped panel.
Escape while focused, a second right-click, an action, or a click delivered
to settings dismisses it. Wayland does not report clicks delivered to other
applications to Sidekick. The transparent gaps pass those clicks through.

`electron --ozone-platform=wayland tests/hypr-wheel.cjs` exercises real
focus changes, a 5–10 second dwell, slow traversal to Settings at all four
edges, frozen movement, toggle, Escape and click-through. Run only inside
a disposable nested Hyprland with a dedicated runtime directory under
`/tmp/opencode`, one `WAYLAND-*` output, `input:follow_mouse=1`, `hyprctl`,
`wayland-info` and `wtype`. The test checks the compositor and socket before
creating its virtual pointer.

`electron --ozone-platform=wayland tests/hypr-chat.cjs` uses the same
isolated setup (at least 400 × 480 logical pixels). It checks a real edge
and corner drag, saved sizes, compact/expanded switching, text and code
overflow, scroll position during streaming and both directions for all six
characters. The main process stores panel dimensions in `chat-size.json`
under user data, separately from character preferences. The wheel stays
352 × 414. The GTK helper sends resize requests in logical pixels and
updates the input region from each new panel frame.

### Security and providers

The renderer CSP blocks connections. Only the visible conversation panel
has a short microphone permission window after a mic request. `src/agent.ts`
coordinates approvals and activity. `src/provider.ts` handles streaming,
audio and OS-backed storage in the main process. The settings form sends
entered keys over scoped IPC and only receives storage state. Provider
errors omit response bodies. See [setup and limitations](../README.md#cloud-and-task-setup).

#### OpenCode CLI provider

`src/opencode.ts` implements the `opencode` provider mode, which shells out to
the official OpenCode v2 CLI (`opencode run --standalone --format json --archived`)
using the user's existing OpenCode authentication. No API key or base URL is
stored by Sidekick. Configuration is isolated in a temp `OPENCODE_CONFIG_DIR`
containing a deny-all policy for tools, MCP servers, plugins, skills and
websearch; the user's shared auth database (`~/.local/share/opencode`) is still
used for login and model listing. `opencode models --standalone` feeds the
searchable model picker in settings; free models are marked `-free`.

CLI mode enforces provider quotas and approval boundaries: every chat and coding
request requires explicit user approval, JSON-line error events are parsed and
mapped to clear user-visible messages (`provider.no-route` → unavailable model,
`provider.free-limit`/429 → quota reached), response bodies are never echoed to
the UI, and `OPENCODE_DISABLE_CLAUDE_CODE` / `OPENCODE_DISABLE_AUTOUPDATE` are
set to prevent side effects. Voice transcription and cloud speech return a clear
error in CLI mode; local text chat remains available.

### Isolated pointer test

Only use on a disposable nested X11 server. Check that `:89` is unused,
start `Xephyr :89 -screen 1100x800 -nolisten tcp -noreset`, then in another terminal:

```sh
env -u WAYLAND_DISPLAY -u HYPRLAND_INSTANCE_SIGNATURE XDG_SESSION_TYPE=x11 \
  DISPLAY=:89 SIDEKICK_NESTED_TEST=1 node_modules/.bin/electron \
  --disable-gpu --ozone-platform=x11 tests/smoke.cjs
```

The test uses Python and libXtst to click through the corner onto a settings
window, then click and drag the character. Xephyr has no window manager, so
the test explicitly raises the overlay. It does not verify real compositor
stacking or final alpha blending. Close Xephyr afterwards.
