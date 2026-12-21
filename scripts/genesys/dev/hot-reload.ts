import * as ENGINE from '@gnsx/genesys.js';

import { getContentType } from './content-types.ts';
import { DEV_GAME_ENTRY_URL, DEV_PROJECT_FILES_URL, HOT_RELOAD_DEFINE } from './hot-reload-shared.ts';
import { DevStorageProvider } from './storage-provider.ts';

/** One entry of {@link DEV_PROJECT_FILES_URL}: `path` is relative to the project, with `/`. */
interface ProjectFileItem {
  name: string;
  path: string;
  size: number;
  modifiedTime: string;
  isDirectory: boolean;
}

/** True when the dev server was started with `pnpm dev --hot-reload`: the SDK's Vite config then defines this key. */
export function isHotReloadEnabled(): boolean {
  const value = (import.meta as { env?: Record<string, unknown> }).env?.[HOT_RELOAD_DEFINE];
  return value === true || value === 'true';
}

/** The project path without the `@project` prefix and outer slashes: `''` for the project root. */
function projectRelativePath(path: ENGINE.AssetPath): string {
  return ENGINE.AssetPath.stripPrefix(path.initialPath, ENGINE.PROJECT_PATH_PREFIX).replace(/^\/+|\/+$/g, '');
}

/**
 * Reads `@project` paths from the project folder, which Vite serves from its root, instead of from `.dist`. Under hot
 * reload the project is never built, so `.dist` can be missing or out of date. Baked assets exist only in `.dist`, so
 * the project's own files are read as they are. Engine paths are read as {@link DevStorageProvider} reads them.
 */
export class HotReloadStorageProvider extends DevStorageProvider {
  override async resolvePath(path: ENGINE.AssetPath, expiry?: number): Promise<ENGINE.AssetPath> {
    if (path.isResolved() || !path.initialPath.startsWith(ENGINE.PROJECT_PATH_PREFIX)) {
      return super.resolvePath(path, expiry);
    }
    path.resolvePath(`/${projectRelativePath(path)}`, ENGINE.AssetPathEncodeState.Unknown);
    return path;
  }

  /** Lists project folders from the dev server, which sees a file added while it runs. */
  override async listFiles(path: ENGINE.AssetPath, recursive?: boolean, includeHiddenFiles?: boolean): Promise<ENGINE.FileListResult> {
    if (!path.initialPath.startsWith(ENGINE.PROJECT_PATH_PREFIX)) {
      return super.listFiles(path, recursive, includeHiddenFiles);
    }
    try {
      const target = projectRelativePath(path);
      const result: ENGINE.FileListResult = { files: [], directories: [] };
      for (const item of await this.fetchProjectFiles()) {
        const slash = item.path.lastIndexOf('/');
        const folder = slash === -1 ? '' : item.path.substring(0, slash);
        const inside = recursive ? target === '' || item.path.startsWith(`${target}/`) : folder === target;
        if (!inside || (!includeHiddenFiles && item.name.startsWith('.'))) {
          continue;
        }
        const projectPath = `${ENGINE.PROJECT_PATH_PREFIX}/${item.path}`;
        (item.isDirectory ? result.directories : result.files).push({
          name: item.name,
          path: projectPath,
          absolutePath: projectPath,
          size: item.size,
          modifiedTime: new Date(item.modifiedTime),
          isDirectory: item.isDirectory,
          contentType: getContentType(item.name),
        });
      }
      return result;
    } catch (error) {
      console.warn(`Failed to list files for path ${path.initialPath}:`, error);
      return { files: [], directories: [] };
    }
  }

  /**
   * Vite answers a URL with no file behind it with `index.html`. An answer in HTML is taken as a file only when the
   * project file list has it.
   */
  override async exists(path: ENGINE.AssetPath): Promise<boolean> {
    if (!path.initialPath.startsWith(ENGINE.PROJECT_PATH_PREFIX)) {
      return super.exists(path);
    }
    try {
      const resolved = await this.resolvePath(path);
      const response = await fetch(resolved.getResolvedPath(), { method: 'HEAD' });
      if (!response.ok) {
        return false;
      }
      if (!(response.headers.get('Content-Type') ?? '').includes('text/html')) {
        return true;
      }
      const relative = projectRelativePath(path);
      return (await this.fetchProjectFiles()).some(item => item.path === relative && !item.isDirectory);
    } catch {
      return false;
    }
  }

  private async fetchProjectFiles(): Promise<ProjectFileItem[]> {
    const response = await fetch(DEV_PROJECT_FILES_URL);
    if (!response.ok) {
      throw new Error(`Failed to list the project files: ${response.status} ${response.statusText}`);
    }
    return await response.json() as ProjectFileItem[];
  }
}

/**
 * Runs the game from its TypeScript sources through Vite, so an edit needs no build: Vite reloads the page and the
 * game starts again with the new code.
 *
 * @gotcha An ES module runs once per page. A second `startGame` in the same page clears the game classes and gets the
 * cached modules back, which do not register them again; reload the page instead.
 */
export class HotReloadGameRuntime extends ENGINE.GameRuntime {
  protected override async loadGameModule(): Promise<unknown> {
    ENGINE.ClassRegistry.clearGameClasses();
    return await import(/* @vite-ignore */ DEV_GAME_ENTRY_URL);
  }
}

/**
 * The storage provider and game runtime the dev page uses: the last build from `.dist` (as before hot reload), or the
 * project folder and the game's sources under `pnpm dev --hot-reload`.
 */
export function devRuntimeClasses(hotReload: boolean): {
  StorageProvider: typeof DevStorageProvider;
  Runtime: typeof ENGINE.GameRuntime;
} {
  return hotReload
    ? { StorageProvider: HotReloadStorageProvider, Runtime: HotReloadGameRuntime }
    : { StorageProvider: DevStorageProvider, Runtime: ENGINE.GameRuntime };
}
