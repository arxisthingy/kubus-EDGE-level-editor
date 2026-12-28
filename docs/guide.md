# Guide

[Levels](#levels) · [Views and height](#views-and-height) · [Moving and copying](#moving-and-copying) · [Moving parts](#moving-parts) · [Playing](#playing) · [Runs and ranks](#runs-and-ranks) · [Camera, music and prisms](#camera-music-and-prisms)

On a Mac, use Cmd in place of Ctrl, and the delete key to remove things.

## Levels

| Button | What it does |
| --- | --- |
| New | Starts with a full floor, or with only the ground under the start and exit. |
| Open | Lists your levels and the official ones. An official level opens as a copy. |
| Import | Reads `.kubus`, `.bin` and `.edgemod` files, and EdgeTool `.xml` levels together with their `.png` images. |
| Share | Saves one `.kubus` file with the level, a picture and your best run. |

A level you already have is not ticked when you import it again. Tick it if you want a second copy.

From an `.edgemod` package only the levels are taken, not its textures, sounds or models.

## Views and height

| View | Key | What it shows |
| --- | --- | --- |
| 3D | G | The level as in the game. Right-drag turns it. |
| Top | T | Straight down. Everything above the chosen height is hidden. |
| Front | F | One row at a time, from the front. |
| Side | E | One row at a time, from the side. |

In the flat views, right-drag moves the view. `Fit` shows the whole level.

New things go on what you point at. To place them in mid-air, choose a height:

- Use the slider beside the view, Shift and scroll, or Page Up and Page Down.
- `Auto` or Escape goes back to the ground.
- The height is that of a block's top, so the floor is 1.

Shift and scroll while you drag makes a shape taller. Building above the level makes it higher, up to 32.

## Moving and copying

With **Move** (M):

- Drag a block, a part, the start or the exit.
- Use the arrows on what you selected, or the arrow keys and Page Up and Page Down.
- Shift-drag marks an area of blocks. Move it, copy it, or turn it into a platform.

| Keys | What they do |
| --- | --- |
| Ctrl+C, Ctrl+X, Ctrl+V | Copy, cut, paste, also into another level |
| R, F | Turn or mirror the copy you are placing |
| Ctrl+Z, Ctrl+Y | Undo, redo |

**Ready-made** has stairs, a lift, a door with a button and more. While you hold a copy, `Keep in Ready-made` adds it there for all your levels.

## Moving parts

Each part has its own tool. **Select** (V) opens a part's settings, and Delete removes it. `Preview it` shows what a part does without its button.

### Platforms

- `Add stops`, then click where it should go. It repeats until you choose `Stay there`.
- Click a stop to move it, or drag its arrows.
- `Wait at every stop` sets all waits at once.
- `Wait at stop 1` can count only before the first round, which keeps platforms with different delays in step.
- `Add blocks` and `Take blocks away` change the shape. It moves as one platform.
- `Leaves blocks` makes it leave a block in every cell it passes, like the walls in Moving Walls.

To make a platform from blocks, mark them first:

- `Make one platform` turns them into one platform.
- `Let them build themselves` starts them all in one place, and each travels to its own spot.
- `Turn into blocks` does the reverse.

### Other parts

- **Button:** `Choose what it controls`, then click the part. That part then waits for the button. `Press together with` makes a group that only works once all are pressed.
- **Checkpoint:** the order matters. The game ignores a checkpoint that comes earlier than the last one reached. Drag them in the list to change it.
- **Shadow cube:** `Draw its path`, then click where it should roll. `Choose what starts it` sets the place the player has to reach.

### Times

The game counts 30 ticks per second.

- A roll takes 10 ticks.
- Official platforms often take 6 ticks per block.
- A bumper repeats after its `Then every` time plus 6 ticks.
- A stop with a travel time of 0 is never reached. The level check points it out.

## Playing

**Play** (P) runs the level. Roll the cube with the arrow keys or W, A, S and D. Escape stops.

You can also click a button, a falling platform or a shadow cube's area to set it off.

- **Edge time:** tip the cube almost halfway, then tap to keep it balanced on its edge.
- **Timeline** shows when each part moves. Drag its slider to go to any moment.
- **Can it be finished?** looks for a way to the exit, then for one past every prism. It can miss a way that exists.

The rules were measured from recordings of the game. Three things were not: how close the cube must be to a prism, whether prisms stay taken after losing the cube, and half-height platforms.

## Runs and ranks

- Your fastest run is kept for each level. `Race it` shows it as a see-through cube, `Watch it` plays it again.
- `Set ranks` makes your time the S+ time and spaces the other ranks as the official levels do.
- `Show where` colors the blocks where the cube was lost.
- `Find edge time` tries every moving part and marks where riding it earns edge time.

A run's time is its level time minus its edge time.

## Camera, music and prisms

- **Camera:** a zone can change the zoom, the lens or both. The small picture shows what the game will show. 22 is the normal lens.
- **Music:** `Listen` plays the chosen music from your installed game.
- **Prisms:** EDGE flashes at every prism, more strongly on dark blocks. The editor does not show this.
