import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { test } from "node:test";
import { hashAsset, hashToHex, MODELS_NAMESPACE } from "../src/model/assetHash.ts";
import { readModel } from "../src/model/modelReader.ts";
import { writeModel } from "../src/model/modelWriter.ts";
import { STEAM_GAME_FOLDER } from "../src/game/steamGame.ts";

const modelsFolder = join(STEAM_GAME_FOLDER, "models");
const isMissing = !existsSync(modelsFolder);

test("every installed model is byte-identical after read then write", { skip: isMissing }, (context) => {
  const fileNames = readdirSync(modelsFolder).filter((fileName) => fileName.endsWith(".eso"));
  assert.ok(fileNames.length > 0, `No models in ${modelsFolder}`);
  for (const fileName of fileNames) {
    const original = readFileSync(join(modelsFolder, fileName));
    assert.ok(original.equals(writeModel(readModel(original))), `${fileName} changed`);
  }
  context.diagnostic(`${fileNames.length} models checked`);
});

test("installed levels find their model through the hashed file name", { skip: isMissing }, () => {
  const levelNames = readdirSync(join(STEAM_GAME_FOLDER, "levels"))
    .filter((fileName) => fileName.endsWith(".bin"))
    .map((fileName) => basename(fileName, ".bin"));
  const withoutModel = levelNames.filter((levelName) => {
    const modelFileName = `${hashToHex(hashAsset(levelName, MODELS_NAMESPACE))}.eso`;
    return !existsSync(join(modelsFolder, modelFileName));
  });
  // The game ships level554 without a model and does not list it.
  assert.deepEqual(withoutModel, ["level554"]);
});
