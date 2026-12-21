import * as ENGINE from '@gnsx/genesys.js';

import { devRuntimeClasses, isHotReloadEnabled } from './hot-reload.ts';

// Ensure process is available globally with minimal implementation
if (typeof globalThis.process === 'undefined') {
  (globalThis as any).process = {
    cwd: () => '/',
    env: {},
  };
}

/**
 * Starts the game in `container`, the page element the game draws into. `index.html` passes its `#game-container`.
 * Called with no argument, as an `index.html` kept from an older SDK does, it looks up `#game-container` itself.
 */
export async function launchGame(passedContainer?: HTMLElement | null) {
  // The dev page's own element, not game UI: the game-ui query rule does not apply here.
  const container = passedContainer === undefined ? window.document.getElementById('game-container') : passedContainer;
  if (!container) {
    console.error('Game container not found!');
    return;
  }

  try {
    // `pnpm dev --hot-reload` runs the game from the project folder; otherwise it runs the last build from `.dist`.
    const hotReload = isHotReloadEnabled();
    if (hotReload) {
      console.log('Hot reload: running the game from the project folder');
    }

    const { StorageProvider, Runtime } = devRuntimeClasses(hotReload);

    // Create the storage provider for Vite dev environment
    const storageProvider = new StorageProvider();

    ENGINE.projectContext({
      project: 'dev-game',
      storageProvider,
    });

    ENGINE.NetRuntime.initialize(ENGINE.NetRuntimeType.Standalone);

    // Create the game runtime
    const gameRuntime = new Runtime({
      provider: storageProvider,
      container: container,
      gameId: 'dev-game',
      skipClearGameClasses: false
    });

    console.log('Starting game runtime...');

    // Start the game with the default scene
    await gameRuntime.startGame();
  } catch (error) {
    console.error('Failed to initialize game:', error);
  }
}
