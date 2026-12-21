/**
 * Steal a T-Rex: a stealth heist in a museum at night.
 * Entry point: hands the engine the heist GameMode.
 */

import * as ENGINE from '@gnsx/genesys.js';

import { HeistGameMode } from './game-mode.js';

export function main(container: HTMLElement, options?: Partial<ENGINE.BaseGameLoopOptions>): ENGINE.IGameLoop {
  return new ENGINE.BaseGameLoop(container, { ...options, defaultGameModeClass: HeistGameMode });
}
