# Installing levels

Close EDGE first. `Install in EDGE` adds the open level at the end of the bonus levels. `Remove from EDGE` takes it out again.

## What changes in the game folder

Installing adds:

- a level file and a model file
- a line in `levels/mapping.xml`
- a backup of the original list, next to it
- a record of the levels Kubus installed

Removing a level takes all of this out again, except the backup. If Steam restores the game's files, install your levels again.

The game keeps progress by level ID. Kubus gives your levels IDs that the game does not use.

## From a terminal

```
node scripts/levels.ts install steam custom_my_level
node scripts/levels.ts list steam
node scripts/levels.ts uninstall steam custom_my_level
```

## A test copy

If you want to leave your Steam game as it is, make a second copy to try levels in:

```
node scripts/levels.ts copy ../EDGE-Modded
```

The editor shows buttons for the copy when it finds one there, or in the folder set in `EDGE_COPY_DIR`. The copy shares its save data with the Steam version.

## Linux and macOS

Kubus has not been tried on a real Linux or Mac computer yet.

- It is not known whether these versions of EDGE accept the same levels as the Windows one. Try one level first.
- On Linux, importing `.edgemod` packages needs `bsdtar`. On Debian and Ubuntu it is in the package `libarchive-tools`.
