import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { FONT_BASELINE, readGameFont } from "../src/assets/gameFont.ts";
import { readTextureImage } from "../src/assets/textureFile.ts";
import { createTrueTypeFont } from "../src/assets/trueTypeFont.ts";
import { isGameFolder } from "../src/game/gameCopy.ts";
import { STEAM_GAME_FOLDER } from "../src/game/steamGame.ts";
import { hashAsset, hashToHex, TEXTURES_NAMESPACE } from "../src/model/assetHash.ts";

const skip = !(await isGameFolder(STEAM_GAME_FOLDER));

test("every installed texture holds a picture and is found by its name", { skip }, async () => {
  const folder = join(STEAM_GAME_FOLDER, "textures");
  const files = await readdir(folder);
  for (const file of files) {
    assert.ok(readTextureImage(await readFile(join(folder, file))).length > 0);
  }
  assert.ok(files.includes(`${hashToHex(hashAsset("levelwall_1", TEXTURES_NAMESPACE))}.etx`));
});

test("the game's letters are read with the right shapes", { skip }, async () => {
  const font = readGameFont(await readFile(join(STEAM_GAME_FOLDER, "font.bin")));
  assert.deepEqual(font.get("L")?.strokes.length, 2);
  assert.deepEqual(font.get("I"), { width: 1, strokes: [{ x: 0, y: 0, width: 1, height: FONT_BASELINE }] });
  for (const character of "The quick brown fox jumps over the lazy dog 0123456789 + S.") {
    assert.ok(font.has(character), character);
  }
});

test("the font file has valid checksums and one location per letter", { skip }, async () => {
  const font = readGameFont(await readFile(join(STEAM_GAME_FOLDER, "font.bin")));
  const file = createTrueTypeFont(font);
  const view = new DataView(file.buffer);
  let sum = 0;
  for (let offset = 0; offset < file.length; offset += 4) {
    sum = (sum + view.getUint32(offset)) >>> 0;
  }
  assert.equal(sum, 0xb1b0afba);
  const tables = new Map<string, number>();
  for (let index = 0; index < view.getUint16(4); index++) {
    const entry = 12 + index * 16;
    tables.set(new TextDecoder().decode(file.subarray(entry, entry + 4)), view.getUint32(entry + 12));
  }
  const glyphCount = font.size + 1;
  assert.equal(tables.get("loca"), (glyphCount + 1) * 4);
  assert.equal(tables.get("hmtx"), glyphCount * 4);
  assert.equal(tables.get("OS/2"), 96);
  assert.equal(tables.get("head"), 54);
  assert.equal(tables.get("hhea"), 36);
  assert.equal(tables.get("maxp"), 32);
  assert.equal(tables.get("post"), 32);
});
