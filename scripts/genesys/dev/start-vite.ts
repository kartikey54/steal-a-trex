// The second step of `pnpm dev`: runs Vite in this process with the arguments given to `pnpm dev`, as `vite` itself ran
// before. `pnpm dev --hot-reload` runs the game from its sources: Vite reloads the page on every edit, with no build.
//
// Node runs this file as it is (`node start-vite.ts`), with no TypeScript tool.
import { createRequire } from 'module';
import path from 'path';
import { pathToFileURL } from 'url';

/** The `pnpm dev` option that turns hot reload on. Vite rejects options it does not know, so it is not passed on. */
export const HOT_RELOAD_FLAG = '--hot-reload';

/**
 * The `Symbol.for` key this script sets to `true` on `globalThis` under hot reload, before Vite starts in this process.
 * The SDK's Vite config, which Vite loads in the same process, reads it; a test keeps the two in step. Only this script
 * sets it, so nothing in the shell can turn hot reload on.
 */
export const HOT_RELOAD_SWITCH = 'genesys.dev.hotReload';

/**
 * Splits the arguments given to `pnpm dev`. `--hot-reload` (or `--hot-reload=true`) turns hot reload on and
 * `--hot-reload=false` leaves it off; neither reaches Vite. Every other argument goes to Vite unchanged.
 */
export function parseDevArgs(args: readonly string[]): { hotReload: boolean; viteArgs: string[] } {
  let hotReload = false;
  const viteArgs: string[] = [];
  for (const arg of args) {
    if (arg === HOT_RELOAD_FLAG || arg === `${HOT_RELOAD_FLAG}=true`) {
      hotReload = true;
    } else if (arg !== `${HOT_RELOAD_FLAG}=false`) {
      viteArgs.push(arg);
    }
  }
  return { hotReload, viteArgs };
}

async function main(): Promise<void> {
  const { hotReload, viteArgs } = parseDevArgs(process.argv.slice(2));
  if (hotReload) {
    (globalThis as Record<symbol, unknown>)[Symbol.for(HOT_RELOAD_SWITCH)] = true;
  }

  // From this file, which Node loads by its real path: the project's Vite resolves even when the project folder is
  // opened through a link.
  const viteBin = path.join(path.dirname(createRequire(import.meta.url).resolve('vite/package.json')), 'bin', 'vite.js');

  // Vite's command line reads its arguments from `process.argv`.
  process.argv = [process.argv[0], viteBin, ...viteArgs];
  await import(pathToFileURL(viteBin).href);
}

// Node sets `import.meta.main` for the file it was asked to run, even through a link; a test that imports this file
// starts nothing.
if (import.meta.main) {
  main().catch((error: unknown) => {
    console.error('Failed to start Vite:', error);
    process.exit(1);
  });
}
