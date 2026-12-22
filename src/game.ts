/**
 * Steal a T-Rex: a stealth heist in a museum at night.
 * Entry point: hands the engine the heist GameMode. On phones the engine's left stick moves the thief;
 * the action buttons live in ui.ts.
 */

import * as ENGINE from '@gnsx/genesys.js';

import { HeistGameMode } from './game-mode.js';

export function main(container: HTMLElement, options?: Partial<ENGINE.BaseGameLoopOptions>): ENGINE.IGameLoop {
  const force = typeof window !== 'undefined' && /[?&]touch=1/.test(window.location.search);
  return new ENGINE.BaseGameLoop(container, {
    ...options,
    defaultGameModeClass: HeistGameMode,
    virtualJoystickOptions: {
      enabled: force ? true : 'auto',
      mode: 'dynamic',
      size: 130,
      opacity: 0.8,
      color: '#ffc94a',
      left: { mode: 'dynamic', zone: { left: 0, top: '25%', bottom: 0, width: '50%' } },
      right: false,
    },
  });
}
