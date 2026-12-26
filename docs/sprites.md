# Importing a custom character

Use artwork you own or have permission to use. Choose **Character → Custom →
Import folder** and select a folder containing these two files:

`manifest.json` (UTF-8, up to 4 KiB):

```json
{
  "version": 2,
  "name": "My companion",
  "frames": 6,
  "fps": 12,
  "license": "Personal use"
}
```

`sprites.png`: one transparent truecolor **RGBA PNG**, no labels, padding
between cells or borders. For this example, six 256 px frames per row and
nine rows make a **1536 × 2304** image. Keep the feet aligned to the same
baseline. Place the character near the horizontal center of each square.

| Row, top to bottom | Animation |
|---|---|
| 1 | Idle (first frame also used in the picker) |
| 2 | Walk left |
| 3 | Walk right |
| 4 | Sit |
| 5 | Sleep |
| 6 | Wave |
| 7 | Listen |
| 8 | Think |
| 9 | Speak |

Version 1 packs still work. They have eight rows: a single right-facing Walk
row replaces both directions. Sidekick mirrors it when walking left.

`name` is the original pack name. For privately supplied, authorized art,
use the character's actual name, e.g. Goku, Tanjiro, Nezuko, Zenitsu,
Satoru Gojo, Boruto or Naruto. No franchise art is included or downloaded.
The **Companion name** field overrides the display name without changing the
pack. Clear that field to show the original name.

All rows loop left to right. Repeat frames to hold a pose. The speed slider
multiplies the pack frame rate. Reduce motion shows the first frame in each
row. Transparent pixels let clicks reach the desktop.

Use a name of 1–24 characters, 1–16 frames per row and an integer rate of
1–30 fps. Cells must be 32–512 px square. The sheet must fit within
8,388,608 pixels and 12 MiB before and after decoding and re-encoding.
The license field is optional; keep original attribution and terms with
your source files.

Sidekick assigns each import a new ID and stores a normalized copy in
`custom-packs` under Electron's user data directory (maximum eight packs).
No external paths, scripts or SVGs are accepted. The library does not track
edits to your source folder. Reimport to update the copy. Select a custom
character and choose **Remove copy** to delete just that import. Sidekick
returns to Pip after removing the active character.
