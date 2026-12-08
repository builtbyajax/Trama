# Trama artwork

`trama-aberta-transparente.svg` is the brand mark for the app interface and
documentation. The 16, 24, 32, and 64 px variants use the same transparent
artwork. `trama-aberta-master.svg` records the original artwork with its dark
tile.

`trama-aberta-windows.svg` tightens the transparent margins for the taskbar.
The 84-unit mark fills 87.5% of the 96-unit view box.

`trama-aberta-macos.svg` keeps the original Dock scale on a transparent 1024 px
canvas.

To regenerate desktop exports, run from `app/`:

```sh
npm run tauri -- icon src/assets/brand/trama-aberta-windows.svg --output /tmp/trama-icons
npm run tauri -- icon src/assets/brand/trama-aberta-macos.svg --output /tmp/trama-icons-macos
```

Copy `32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.png`, and `icon.ico`
from the first output into `src-tauri/icons/`. Copy `icon.icns` from the macOS
output. These are the desktop formats used by this project.
