import Expansion from './Expansion';
import GameBranch from './GameBranch';
import { AnyPatchVersion } from 'parser/Config';

// The current version of the game. Used to check spec patch compatibility and as a caching key.
const VERSIONS: Record<GameBranch, AnyPatchVersion> = {
  [GameBranch.Classic]: '5.5.4',
  [GameBranch.Retail]: '12.1.0',
  [GameBranch.Forever]: '1.60.1',
};

export default VERSIONS;

export const wclGameVersionToExpansion = (gameVersion: number): Expansion => {
  switch (gameVersion) {
    case 2:
      return Expansion.Vanilla;
    case 3:
      return Expansion.TheBurningCrusade;
    case 4:
      return Expansion.WrathOfTheLichKing;
    case 5:
      return Expansion.Cataclysm;
    case 6:
      return Expansion.MistsOfPandaria;
    case 7:
      return Expansion.Forever;
    default:
      return Expansion.Midnight;
  }
};

export const wclGameVersionToBranch = (gameVersion: number): GameBranch => {
  if (gameVersion === 1) {
    return GameBranch.Retail;
  } else if (gameVersion === 7) {
    return GameBranch.Forever;
  } else {
    return GameBranch.Classic;
  }
};

export const isUnsupportedClassicVersion = (gameVersion: number): boolean => {
  return gameVersion > 1 && gameVersion <= 5;
};
