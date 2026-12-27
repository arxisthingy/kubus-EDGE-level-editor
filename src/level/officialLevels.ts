/**
 * Purpose: know which level names and IDs belong to the game itself.
 * State: none.
 * Public API: isOfficialLevelFile, isOfficialLevelId.
 */
const OFFICIAL_FILE_NAMES: ReadonlySet<string> = new Set([
  "babylonian_817.bin", "chunk_816.bin", "compost_805.bin", "cubism_808.bin", "density_806.bin", "ending_bonus.bin",
  "ending_bonus_allcomplete.bin", "ending_demo_bonus.bin", "ending_demo_normal.bin", "ending_extended.bin",
  "ending_extended_allcomplete.bin", "ending_normal.bin", "ending_normal_allcomplete.bin", "fireworks_800.bin",
  "fourohfour_818.bin", "gears_802.bin", "goliath_812.bin", "hammer_810.bin", "hangout_815.bin",
  "hangout_815_winter.bin", "indiana_804.bin", "islands_809.bin", "level201.bin", "level202.bin", "level204.bin",
  "level206.bin", "level220.bin", "level221.bin", "level222.bin", "level300.bin", "level301.bin", "level302.bin",
  "level303.bin", "level304.bin", "level305.bin", "level306.bin", "level307.bin", "level308.bin", "level309.bin",
  "level309_winter.bin", "level310.bin", "level311.bin", "level312.bin", "level313.bin", "level314.bin",
  "level315.bin", "level317.bin", "level318.bin", "level319.bin", "level36.bin", "level37.bin", "level38.bin",
  "level40.bin", "level400.bin", "level401.bin", "level41.bin", "level42.bin", "level43.bin", "level44.bin",
  "level45.bin", "level46.bin", "level47.bin", "level48.bin", "level49.bin", "level50.bin", "level500.bin",
  "level507.bin", "level508.bin", "level509.bin", "level51.bin", "level510.bin", "level511.bin", "level512.bin",
  "level514.bin", "level515.bin", "level516.bin", "level517.bin", "level518.bin", "level519.bin", "level52.bin",
  "level520.bin", "level521.bin", "level522.bin", "level523.bin", "level524.bin", "level525.bin", "level526.bin",
  "level527.bin", "level528.bin", "level53.bin", "level530.bin", "level531.bin", "level532.bin", "level533.bin",
  "level534.bin", "level535_3d.bin", "level536.bin", "level537.bin", "level538.bin", "level539.bin", "level54.bin",
  "level540.bin", "level541.bin", "level541_winter.bin", "level542.bin", "level544.bin", "level545.bin",
  "level546.bin", "level547.bin", "level548.bin", "level550.bin", "level551.bin", "level553.bin", "level554.bin",
  "level59.bin", "level60.bin", "level600.bin", "magic_811.bin", "mystic_813.bin", "scientist_803.bin",
  "swirl_801.bin", "switchboard_807.bin", "tide_814.bin", "winners_820.bin", "zias_850.bin",
]);

const OFFICIAL_LEVEL_IDS: ReadonlySet<number> = new Set([
  1, 36, 37, 38, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 59, 60, 201, 202, 204, 206, 220, 221,
  222, 300, 301, 302, 303, 304, 305, 306, 307, 308, 309, 310, 311, 312, 313, 314, 315, 317, 318, 319, 400, 401, 500,
  507, 508, 509, 510, 511, 512, 514, 515, 516, 517, 518, 519, 520, 521, 522, 523, 524, 525, 526, 527, 528, 530, 531,
  532, 533, 534, 535, 536, 537, 538, 539, 540, 541, 542, 544, 545, 546, 547, 548, 550, 551, 553, 554, 600, 800, 801,
  802, 803, 804, 805, 806, 807, 808, 809, 810, 811, 812, 813, 814, 815, 816, 817, 818, 820, 850,
]);

export function isOfficialLevelFile(fileName: string): boolean {
  return OFFICIAL_FILE_NAMES.has(fileName.toLowerCase());
}

export function isOfficialLevelId(levelId: number): boolean {
  return OFFICIAL_LEVEL_IDS.has(levelId);
}
