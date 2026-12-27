# Development

## Run it from the source

You need [Node](https://nodejs.org) 24 or newer. In the project's folder:

```
npm install
npm run editor
```

Then open http://127.0.0.1:5317 in a browser. This version keeps your levels in the project's `maps` folder.

If EDGE is not found, set `EDGE_GAME_DIR` to the folder that holds its `levels` and `models`.

## Check it

```
npm test
npm run typecheck
```

Some tests read the installed game, and are skipped without it. They never change it.

## Build the app

You also need [Rust](https://rustup.rs) and, on Windows, the C++ build tools of Visual Studio.

```
npm run desktop
```

This makes `desktop/target/release/kubus.exe`.

## Folders

| Folder | What is in it |
| --- | --- |
| `app` | The editor page |
| `app/scene` | Its 3D view |
| `app/desktop` | What the page uses in the desktop app |
| `desktop` | The desktop app's window, in Rust |
| `src/editor` | Editing, checking, picking and undo |
| `src/simulation` | How parts and the cube move, and the search for a way to the exit |
| `src/level` | The level format |
| `src/model` | The 3D model format, and building a level's model |
| `src/assets` | The game's lettering and pictures |
| `src/edgetool` | Reading EdgeTool levels |
| `src/share` | The `.kubus` format |
| `src/game` | Finding EDGE, installing and removing levels |
| `src/files` | Loading and saving levels |
| `src/service` | What the page can ask of the computer |
| `src/system` | Files and programs of the computer |
| `scripts` | Installing levels from a terminal |
| `tests` | The tests |

Next to your levels, `runs` holds your best runs and `pieces` your own ready-made pieces.

Do not add files from the game. They belong to its makers.
