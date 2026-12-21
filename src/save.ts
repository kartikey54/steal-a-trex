/**
 * Best haul and settings in localStorage: one versioned key, every access guarded,
 * every field validated, so a blocked or hand-edited save never breaks the title.
 */

export const SAVE_KEY = 'steal-a-trex.save.v1';

export interface SaveData {
  bestHaul: number;
  bestGrade: string;
  muted: boolean;
}

const DEFAULTS: SaveData = { bestHaul: 0, bestGrade: '', muted: false };

export function parseSave(raw: string | null): SaveData {
  if (!raw) return { ...DEFAULTS };
  try {
    const d = JSON.parse(raw) as Partial<SaveData>;
    return {
      bestHaul: typeof d.bestHaul === 'number' && Number.isFinite(d.bestHaul) && d.bestHaul >= 0 ? d.bestHaul : 0,
      bestGrade: typeof d.bestGrade === 'string' && /^[SABCDF]?$/.test(d.bestGrade) ? d.bestGrade : '',
      muted: d.muted === true,
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function loadSave(): SaveData {
  try {
    return parseSave(window.localStorage.getItem(SAVE_KEY));
  } catch {
    return { ...DEFAULTS };
  }
}

export function writeSave(data: SaveData): void {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Storage blocked (private window): play on without saving.
  }
}
