# Kubus

An unofficial level editor for [EDGE](https://store.steampowered.com/app/38740). Build a level in 3D, play it in the editor, then add it to your own copy of the game.

Not made or endorsed by Mobigame or Two Tribes.

## What you can do

- **Build** with blocks, moving platforms, buttons, bumpers, checkpoints, camera zones and shadow cubes.
- **Play** the level in the editor, and let it look for a way to the exit.
- **Start from** an empty level, a copy of an official one, or a level made with EdgeTool.
- **Share** a level as one `.kubus` file, with a picture and your best run.
- **Install** it in EDGE and take it out again. The game's own levels are never changed.

## Get started

You need EDGE from Steam and [Node](https://nodejs.org) 24 or newer.

1. Download this project: **Code > Download ZIP**, then unpack it.
2. Open a terminal in its folder and run:

   ```
   npm install
   npm run editor
   ```

3. Open http://127.0.0.1:5317 in your browser.

Kubus finds EDGE in your Steam libraries. If it does not, set `EDGE_GAME_DIR` to the folder that holds EDGE's `levels` and `models`.

## Your first level

1. Choose **New**, and give the level a title.
2. Pick **Block** and drag to build. Put the **Exit** somewhere the cube can reach.
3. Press **P** to play. Roll the cube with the arrow keys.
4. Choose **Save**.
5. Close EDGE, then choose **Install in EDGE**. Your level is at the end of the bonus levels.

The `?` buttons in the editor explain each tool, and **Help** lists the mouse and keys.

## Good to know

- Playing in the editor is close to EDGE, but not exact. Try your level in the game before you share it.
- Kubus is made and tested on Windows. Linux and macOS are prepared for, but [not tried yet](docs/installing.md#linux-and-macos).
- Fonts, pictures and models are read from your installed game. They belong to its makers, so they are not part of this project.

## More

- [Guide](docs/guide.md): every tool and setting
- [Installing levels](docs/installing.md): what changes in the game folder, test copies, Linux and macOS
- [Development](docs/development.md): how the code is laid out, and how to check it

The level format comes from the notes in [Mygod/EDGE](https://github.com/Mygod/EDGE). No code was copied from it.
