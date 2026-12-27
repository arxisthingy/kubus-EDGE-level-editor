/**
 * Purpose: the block material and scenery each level theme uses.
 * State: none.
 * Public API: getThemeAssets, ThemeAssets.
 */
import type { AssetHash } from "./assetHash.ts";
import { hashFromHex } from "./assetHash.ts";

export type ThemeAssets = { material: AssetHash; scenery: AssetHash };

/** Materials and scenery belong to one level each, so custom maps borrow those of an official level per theme. */
const THEME_ASSETS: readonly ThemeAssets[] = [
  // level551
  { material: hashFromHex("2F2CC05D050DB82A"), scenery: hashFromHex("67228D77050DB82A") },
  // level512
  { material: hashFromHex("55ECE3AD050DB82A"), scenery: hashFromHex("1DE2AE87050DB82A") },
  // level532
  { material: hashFromHex("C273F284050DB82A"), scenery: hashFromHex("8A7DBFAE050DB82A") },
  // level545
  { material: hashFromHex("0D11C513050DB82A"), scenery: hashFromHex("451F8839050DB82A") },
];

export function getThemeAssets(theme: number): ThemeAssets {
  const assets = THEME_ASSETS[theme];
  if (!assets) {
    throw new RangeError(`Theme ${theme} does not exist. Use 0 to ${THEME_ASSETS.length - 1}.`);
  }
  return assets;
}
