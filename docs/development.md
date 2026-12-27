# Development

```
npm install
npm run editor
npm test
npm run typecheck
```

Some tests read the installed game, and are skipped without it. They never change it.

## Folders

| Folder | What is in it |
| --- | --- |
| `app` | The editor page |
| `app/scene` | Its 3D view |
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

Your levels are in `maps`, which is not part of the repository. `maps/runs` holds your best runs, and `maps/pieces` your own ready-made pieces.

Do not add files from the game. They belong to its makers.
