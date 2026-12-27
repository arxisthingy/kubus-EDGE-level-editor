# Kubus

An unofficial map editor for EDGE. Not made or endorsed by Mobigame or Two Tribes.

Make maps for EDGE in 3D: blocks, moving platforms, buttons, bumpers, checkpoints, camera zones and shadow cubes. Play them in the editor, then add them to your own copy of the game. Official maps are never overwritten.

You need EDGE from Steam. The editor's font, tool pictures, blocks and sky are read from your installed game each time it starts. They belong to the game's makers, so there are no copies of them here, and none should be added.

## Running it

Needs [Node](https://nodejs.org) 24 or newer.

```powershell
npm install
npm run editor
```

Then open http://127.0.0.1:5317 in a browser. Only this computer can reach it. Your maps are kept in the `maps` folder.

## Starting a map

- New asks whether the map starts with a full floor or empty, with only the ground the start and exit need.
- Open lists your own maps and the game's official ones. An official map opens as a copy with a new name and level ID, so saving never touches the original.
- Import reads compiled `.bin` levels, EdgeTool `.xml` levels with their block pictures, `.edgemod` packages and shared `.kubus` maps. Imported maps get new names and IDs in `maps`, and can be installed straight away. Only maps are taken from a package, no changed textures, sounds or models.

## Views

Four buttons in the view, or a key each: `3D` (G), `Top` (T), `Front` (F) and `Side` (E). `Fit` shows the whole map. The flat views do not turn; right-drag moves them.

- Top looks straight down. With a height chosen, everything above it is hidden and the blocks below it are darker.
- Front and Side show one row at a time. Blocks nearer to you are hidden, blocks behind it are darker. Pointing sets the place and the height together, also above the map. The start, exit, buttons and other parts that stand on something go on the ground below the pointer.
- The arrow keys move things the way they point on the screen. Picking a part from the list goes to its row.

## Height

Blocks, platforms, falling platforms, prisms and new stops go on what you point at. To place them in mid-air, use the slider beside the view, hold Shift and scroll, or press Page Up or Page Down. A grid shows the chosen height, lines show what is below, and a label shows the height and size of what you are placing. `Auto` or Escape goes back to the ground. The height is that of a block's top, so the floor is 1. In Front and Side the slider goes through the rows.

- Shift-scroll while dragging with Block or Platform makes the shape taller. While dragging a platform, a stop or marked blocks with Move, it raises them.
- Blocks and platforms above the map's height make the map higher, up to 32.

## Help

A `?` button beside a tool or setting explains it. `Help`, or the ? key, lists the mouse and keys.

## Moving and playing

- Move (M): drag a block, the start, the exit, a prism or a part. It lands on the ground under the pointer. Platforms and marked areas keep their height.
- The arrows on what you selected move it along X, Y or height. The arrow keys, Page Up and Page Down do the same one block at a time.
- Shift-drag marks an area of blocks, to move them together or make a platform of them. Drag empty space to move the view.
- Play (P) runs the platforms, bumpers and shadow cubes. Click a button, a falling platform or a shadow cube's area to step on it. A platform or bumper that waits for a button starts when you click it. Escape stops.

## Playing with the cube

Playing imitates EDGE and is not exact; the view says so while it runs. Test a map in the game before you share it.

While the map plays, the arrow keys or W, A, S and D roll the cube, in the directions the game uses. It climbs, falls, takes prisms, presses buttons, rides platforms, gets pushed and crushed, and starts again when it is lost.

- Edge time: tip the cube almost halfway, then tap to keep it there, and it balances on its edge. The number above it is this balance, `edge` at the top is the total. Counting starts when you first let go; a low tip that falls back earns nothing. A cube that balances against a moving block is carried along, also over a gap.
- `Timeline` shows when each part moves. Drag the slider to go to any moment. Playing on repeats what you did, until you steer again. A part that waits for a button gets its bar once the button is pressed.
- `Can it be finished?` looks for a way to the exit, then for one past every prism, for up to 45 seconds. `Watch` plays what it found. A found way is certain within the editor's rules. Finding nothing proves nothing: with 2 seconds for each of the 117 official maps it found a way through 49.

The rules were measured from recordings of the game: rolling, climbing, falling, balancing, being carried, bumpers, the small cube, and what a checkpoint brings back. Not measured: how close the cube must be to a prism, whether prisms stay taken after losing the cube, half-height platforms, and a finish screen with edge time on it.

## Your runs

- The fastest run to the exit is kept for each map. `Race it` shows it as a see-through cube while you play, `Watch it` repeats it. After the map changes, the run may no longer reach the exit; the editor then says so.
- `Set ranks` makes your time the S+ time and spaces the other ranks as the official maps do.
- `Show where` colours the blocks from which the cube was lost, redder for more often, with the number of times. `Start over` clears them.
- `Find edge time` tries to ride every moving part and marks where that earns edge time, and for how long. The total adds up the rides it found, at most one round of each part. One route may not reach all of them.

A run's time is its level time minus its edge time. The game's finish screen has the same three lines, but it was only seen with 0 edge time.

## Sharing

`Share` saves one `.kubus` file with the map, a picture and your best run. `Import` shows the picture before you take the map in, and the other person's run becomes the one to race. Its time is worked out again from the run itself, not read from the file.

## Copying and ready-made pieces

- Mark blocks with Move and Shift-drag, or select a part, then Ctrl+C or Ctrl+X, and Ctrl+V. Parts that stand on marked blocks come along, with the links between them. While you paste, R turns the copy, F mirrors it, and Shift-scroll changes its height. A copy can be pasted into another map.
- `Turn` and `Mirror` change what is marked on the spot.
- `Ready-made` has stairs, a lift, a moving wall, a button door, an edge ride, a falling bridge and a growing bridge. They are ordinary blocks and parts once they are placed. While you hold a copy, `Keep in Ready-made` saves it there under a name of your own, for all your maps.

On a Mac, use Cmd in place of Ctrl, and the delete key to remove things.

## Moving parts

Platforms, falling platforms, buttons, bumpers, checkpoints, resizers, camera zones and shadow cubes are placed with their own tool. The Select tool (V) opens a part's settings; press Delete to remove it.

- Platform: `Add stops`, then click where it should go. It repeats until you choose `Stay there`.
  - `Wait at stop 1`: `Only before the first round` uses that wait as a delay at the start, so platforms with different delays stay in step. `In every round` adds it, and one tick, to each round, so they drift apart.
  - A stop with a travel time of 0 seconds is never reached in the game. The checks point it out.
  - Make a wall or a large platform: drag with the Platform tool, or type its width, length and height. `Add blocks` adds one on the side you click, or sticks another platform on; `Take blocks away` removes the ones you click. The whole shape moves, starts and leaves blocks as one platform. The map gets one platform per block, joined by a number the game ignores.
  - `Wait at every stop` sets the same wait for all stops. It reads `different` when they are not the same; each stop still has its own `Wait`.
  - Move one stop: select the platform, then click a stop in the view or open it in the list. Drag its X, Y and Z arrows, or drag the stop itself. The arrow keys and Page Up/Down move it one block, Delete removes it, Escape lets go. Travel times you did not change keep the same speed.
  - `On its way`: choose `Leaves blocks` and it leaves a block behind in every cell it passes, like the walls in Moving Walls. The platform then stays at its last stop. The game has no trails of its own, so the map gets one extra platform per cell; the editor shows and changes them as one part.
  - Make one from blocks: mark them with Move and Shift-drag. `Make one platform` turns any blocks into a platform.
  - `Let them build themselves` works like the opening of Moving Walls: all blocks start stacked in the first one, and each travels through the shape to its own place. Any shape works, floors and walls too. Choose the first block, the order, the time per block and how many are already there, then `Make them platforms`. Link a button to start it on a press. Checked in the game with a floor and a wall.
  - `Turn into blocks` does the reverse. Platforms that build themselves become the blocks they build.
- `Preview it` shows what a part does without pressing its button, over and over until you stop it.
- While a platform or shadow cube is selected the blocks are darker. Stops have numbers, trails of small cubes end in an arrow that shows the way, and lines show what is below each stop.
- Button: `Link to a part`, then click the platform, bumper or button it controls. The linked part then waits for the button. `Press together with` groups buttons, which then work only once all are pressed.
- Checkpoint: the order matters. The game only counts a checkpoint that comes later in the order than the last one reached, so going back never moves the cube's return place back. Drag them in the `Checkpoints` list, or select one and use `Earlier in order` and `Later in order`. While one is selected, the view shows the number of each.
- Shadow cube: `Add moves`, then click where it should roll. `Choose what starts it` sets the place the player has to reach.
- Escape leaves adding or linking first, then closes the settings.

Times are in the game's own ticks: 30 ticks are 1 second, measured in the game. A roll takes 10 ticks, and official maps commonly use 6 per block of platform travel. A bumper repeats after its `Then every` time plus 6 ticks, so 0 pushes almost without a break. A platform's rounds, a falling platform's fall, and buttons that undo their press on leaving follow the rules in the game's own program.

## Music

`Listen` plays the chosen music from your installed game until you stop it. Choosing other music while listening switches to it.

## Prisms

The game flashes at every prism. How bright depends on the block color of the map: almost nothing for White, then stronger for Light grey, Slate and Dark. The editor does not show the flash.

## Camera

The small picture shows what the game will show in the selected camera zone, or at the start after `Preview the start`. Its zooms and lenses were measured from recordings of the game in its 1066x600 window. A camera zone can change the zoom, the lens or both at once. The game's zones only do one of these, so the map then gets two zones in the same place; the editor shows and changes them as one. `Lens at the start` goes together with `Zoom at the start`; 22 is the normal lens. What a zone leaves alone is shown as at the start of the map. The game ignores a lens change that takes 0 seconds.

Not checked in the game: groups that must be pressed in order.

## Linux and macOS

Not yet tried on a real Linux or Mac computer.

- On Linux, importing `.edgemod` packages needs `bsdtar`, in the package `libarchive-tools` on Debian and Ubuntu.
- It is not known whether the Linux and Mac versions of EDGE accept the same maps and models as the Windows version. Try one map before installing more.

## Installing maps

EDGE is found in any Steam library on Windows, Linux and macOS. If it is somewhere else, set `EDGE_GAME_DIR` to the folder that holds `levels` and `models`.

`Install in EDGE` adds the open map to your Steam game, and `Remove from EDGE` takes it out again. Close EDGE first. `scripts/maps.ts` does the same for maps in `maps`.

```powershell
node scripts/maps.ts install steam custom_first_map
node scripts/maps.ts list steam
node scripts/maps.ts uninstall steam custom_first_map
```

Installing adds a level file, a model file, a line in `levels/mapping.xml`, a backup of the original list next to it, and a record of installed maps. Uninstalling removes all but the backup. If Steam restores the game files, install again.

A test copy is optional: a second copy of the game to try maps in, so the Steam game stays as it is. The editor shows its buttons only when there is one, at `..\EDGE-Modded` or the folder in `EDGE_COPY_DIR`. It shares its save data with the Steam version.

```powershell
node scripts/maps.ts copy ..\EDGE-Modded
```

## The code

- `src/level`: the level format. No file access.
- `src/model`: the 3D model format, and building a level's visible model from its blocks.
- `src/assets`: reading the game's lettering and pictures, and turning the lettering into a web font.
- `src/files`: loading and saving on disk.
- `src/game`: installing maps into the game and taking them out, and making an optional test copy. The Steam folder is only changed when `steam` is named as the target.
- `src/edgetool`: reading maps made with EdgeTool.
- `src/editor`: editing, checking, picking and undo, without any page code.
- `src/simulation`: how the parts and the player's cube move while a map is played in the editor, and the search for a way to the exit.
- `src/share`: maps packed into one `.kubus` file, with a picture and a best run.
- `src/service`: the service that lets the editor page save and install maps.
- `app`: the editor page and its 3D view.
- `maps`: your saved maps. `maps/runs` keeps your best runs and where the cube was lost, `maps/pieces` your own pieces.
- `src/system`: files and programs of the computer, in one place.
- `src/binary`: shared byte reading and writing.
- `tests`: includes a read-only check against the installed game.

Check it with `npm test` and `npm run typecheck`.

## Notes on the format

Progress is stored per level ID, so custom maps need IDs the game does not use.

The format comes from the structure notes published in [Mygod/EDGE](https://github.com/Mygod/EDGE). No code was copied from it.
