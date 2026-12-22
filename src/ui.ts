/**
 * Every screen in one DOM layer under world.gameContainer: title, HUD, pause, result, toasts.
 * UI direction: museum placards at midnight. Cream cards, gold rules, serif display type,
 * a red alarm accent. Dynamic strings always go through textContent; innerHTML holds only fixed markup.
 */

import { BONES, BoneId, MUSEUM, ROOMS, Rect, VAN_BODY, WALLS, YARD } from './layout.js';
import { formatMoney } from './logic.js';

const CSS = `
.sar-root{position:absolute;inset:0;pointer-events:none;font-family:"Avenir Next","Segoe UI",system-ui,sans-serif;color:#f5ecd7;z-index:10;user-select:none}
.sar-root *{box-sizing:border-box}
.sar-screen{position:absolute;inset:0;display:none;pointer-events:auto}
.sar-screen.on{display:flex}
.sar-title{flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(ellipse at 50% 40%,rgba(14,20,48,.25),rgba(8,10,24,.88) 75%)}
.sar-kicker{letter-spacing:.42em;font-size:13px;color:#ffc94a;text-transform:uppercase;margin-bottom:10px}
.sar-logo{font-family:Georgia,"Times New Roman",serif;font-weight:900;font-size:clamp(48px,9vw,112px);line-height:.9;text-align:center;color:#f2e6c9;text-shadow:0 6px 0 #8a6a2a,0 14px 40px rgba(0,0,0,.6)}
.sar-logo em{font-style:italic;color:#ffc94a}
.sar-sub{margin:18px 0 26px;font-size:17px;color:#c9d2ff;max-width:560px;text-align:center;line-height:1.45}
.sar-btn{pointer-events:auto;cursor:pointer;border:0;border-radius:999px;padding:16px 42px;font-size:19px;font-weight:800;letter-spacing:.06em;background:#ffc94a;color:#1b1b2a;box-shadow:0 6px 0 #8a6a2a,0 10px 30px rgba(255,201,74,.35);transition:transform .08s}
.sar-btn:hover{transform:translateY(-2px)}
.sar-btn:active{transform:translateY(3px);box-shadow:0 2px 0 #8a6a2a}
.sar-btn.ghost{background:transparent;color:#f5ecd7;box-shadow:inset 0 0 0 2px #f5ecd7}
.sar-keys{display:grid;grid-template-columns:repeat(3,auto);gap:8px 26px;margin-top:28px;font-size:14px;color:#dfe5ff}
.sar-keys b{display:inline-block;min-width:26px;padding:3px 7px;margin-right:8px;border-radius:6px;background:#f5ecd7;color:#1b1b2a;text-align:center;font-weight:800}
.sar-best{margin-top:18px;font-size:14px;color:#ffc94a}
.sar-hud{display:none;position:absolute;inset:0;pointer-events:none}
.sar-hud.on{display:block}
.sar-bones{position:absolute;left:18px;bottom:16px;display:flex;gap:6px;align-items:center;background:rgba(14,20,48,.72);padding:8px 12px;border-radius:14px;box-shadow:inset 0 0 0 1px rgba(255,201,74,.35)}
.sar-bone{width:44px;height:44px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:800;text-align:center;line-height:1.05;background:rgba(255,255,255,.06);color:rgba(245,236,215,.45);border:1px dashed rgba(245,236,215,.25)}
.sar-bone.carry{background:#ffc94a;color:#1b1b2a;border:0;animation:sar-pulse 1s infinite}
.sar-bone.done{background:#f2e6c9;color:#1b1b2a;border:0}
.sar-bone.locked{opacity:.45}
@keyframes sar-pulse{50%{transform:scale(1.08)}}
.sar-stats{position:absolute;right:18px;top:16px;display:flex;gap:10px}
.sar-chip{background:rgba(14,20,48,.72);padding:8px 14px;border-radius:14px;font-weight:800;font-size:18px;box-shadow:inset 0 0 0 1px rgba(255,201,74,.35);text-align:center;min-width:86px}
.sar-chip small{display:block;font-size:10px;letter-spacing:.2em;color:#ffc94a;font-weight:700}
.sar-chip.warn{background:rgba(120,20,20,.8)}
.sar-goal{position:absolute;left:18px;top:60px;background:rgba(245,236,215,.94);color:#1b1b2a;padding:8px 18px;border-radius:12px;font-weight:700;font-size:15px;box-shadow:0 4px 0 #8a6a2a;max-width:38vw;text-align:left}
.sar-prompt{position:absolute;left:50%;bottom:22%;transform:translateX(-50%);background:#f5ecd7;color:#1b1b2a;padding:8px 16px;border-radius:10px;font-weight:800;font-size:16px;box-shadow:0 4px 0 #8a6a2a;display:none}
.sar-prompt.on{display:block}
.sar-prompt b{background:#1b1b2a;color:#f5ecd7;border-radius:5px;padding:1px 7px;margin-right:6px}
.sar-toast{position:absolute;left:50%;top:24%;transform:translate(-50%,-50%);font-family:Georgia,serif;font-weight:900;font-size:clamp(26px,4.4vw,48px);color:#ffc94a;text-shadow:0 4px 0 #8a6a2a,0 10px 30px rgba(0,0,0,.7);opacity:0;transition:opacity .2s,transform .2s;white-space:nowrap}
.sar-toast.on{opacity:1;transform:translate(-50%,-60%)}
.sar-toast.red{color:#ff4b4b;text-shadow:0 4px 0 #5a0d0d,0 10px 30px rgba(0,0,0,.7)}
.sar-toast small{display:block;font-family:"Avenir Next",system-ui,sans-serif;font-size:16px;color:#f5ecd7;text-shadow:0 2px 6px #000;font-weight:700;text-align:center;margin-top:6px}
.sar-alarm{position:absolute;inset:0;box-shadow:inset 0 0 160px 40px rgba(255,40,40,.55);opacity:0;transition:opacity .15s}
.sar-alarm.on{animation:sar-flash .7s infinite}
@keyframes sar-flash{0%,100%{opacity:.25}50%{opacity:1}}
.sar-eye{position:absolute;left:50%;bottom:9%;transform:translateX(-50%);width:220px;height:10px;border-radius:6px;background:rgba(14,20,48,.7);overflow:hidden;opacity:0;transition:opacity .2s}
.sar-eye.on{opacity:1}
.sar-eye i{display:block;height:100%;width:0;background:linear-gradient(90deg,#ffc94a,#ff3b3b)}
.sar-card-wrap{align-items:center;justify-content:center;background:rgba(8,10,24,.72)}
.sar-card{background:#f5ecd7;color:#1b1b2a;border-radius:20px;padding:30px 38px;min-width:360px;max-width:560px;text-align:center;box-shadow:0 10px 0 #8a6a2a,0 30px 80px rgba(0,0,0,.6);border:3px solid #8a6a2a}
.sar-card h2{font-family:Georgia,serif;font-size:44px;margin:0 0 4px;font-weight:900}
.sar-card .sar-cardsub{font-size:15px;color:#4a4a5a;margin-bottom:18px}
.sar-grade{font-family:Georgia,serif;font-size:96px;font-weight:900;line-height:1;color:#8a6a2a}
.sar-rows{margin:14px 0 22px;text-align:left;font-size:16px}
.sar-rows div{display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px dashed #c9b58f}
.sar-rows div b{font-weight:800}
.sar-card .sar-btn{margin:0 6px}
.sar-map{position:absolute;right:18px;top:84px;border-radius:14px;background:rgba(14,20,48,.72);box-shadow:inset 0 0 0 1px rgba(255,201,74,.35);padding:6px}
.sar-mute{position:absolute;right:18px;bottom:16px;pointer-events:auto;cursor:pointer;background:rgba(14,20,48,.72);color:#f5ecd7;border:0;border-radius:12px;padding:8px 12px;font-weight:700}
.sar-hint{position:absolute;left:18px;top:118px;transform:translateX(-8px);max-width:min(340px,40vw);background:rgba(14,20,48,.86);border-left:4px solid #ffc94a;border-radius:10px;padding:8px 14px;font-size:14px;line-height:1.35;color:#f5ecd7;opacity:0;transition:opacity .2s,transform .2s;text-align:left}
.sar-hint.on{opacity:1;transform:none}
.sar-hint b{display:block;color:#ffc94a;font-size:15px;margin-bottom:2px}
.sar-pop{position:absolute;font-family:Georgia,serif;font-weight:900;font-size:30px;color:#ffc94a;text-shadow:0 3px 0 #8a6a2a,0 6px 18px rgba(0,0,0,.7);pointer-events:none;transform:translate(-50%,-50%);animation:sar-rise 1.3s ease-out forwards;white-space:nowrap}
@keyframes sar-rise{0%{opacity:0;transform:translate(-50%,-30%) scale(.6)}15%{opacity:1;transform:translate(-50%,-60%) scale(1.15)}100%{opacity:0;transform:translate(-50%,-260%) scale(1)}}
.sar-chip.bump{animation:sar-bump .35s ease-out}
@keyframes sar-bump{40%{transform:scale(1.18);box-shadow:inset 0 0 0 2px #ffc94a,0 0 24px rgba(255,201,74,.6)}}
.sar-bone.pop{animation:sar-bump .45s ease-out}
.sar-touch{position:absolute;inset:0;pointer-events:none;display:none}
.sar-touch.on{display:block}
.sar-tbtn{position:absolute;pointer-events:auto;touch-action:none;border-radius:50%;border:0;display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:900;letter-spacing:.04em;color:#1b1b2a;background:rgba(245,236,215,.9);box-shadow:0 4px 0 #8a6a2a,0 8px 20px rgba(0,0,0,.45);-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
.sar-tbtn.held,.sar-tbtn:active{transform:translateY(3px);box-shadow:0 1px 0 #8a6a2a}
.sar-tbtn.hot{background:#ffc94a;animation:sar-bump 1s infinite}
.sar-tbtn small{font-size:10px;font-weight:800;opacity:.75}
.sar-tbtn.grab{width:88px;height:88px;font-size:17px;right:calc(28px + env(safe-area-inset-right));bottom:calc(36px + env(safe-area-inset-bottom))}
.sar-tbtn.pose{width:62px;height:62px;font-size:13px;right:calc(126px + env(safe-area-inset-right));bottom:calc(24px + env(safe-area-inset-bottom))}
.sar-tbtn.chick{width:62px;height:62px;font-size:10px;right:calc(40px + env(safe-area-inset-right));bottom:calc(136px + env(safe-area-inset-bottom))}
.sar-tbtn.run{width:62px;height:62px;font-size:13px;right:calc(120px + env(safe-area-inset-right));bottom:calc(104px + env(safe-area-inset-bottom));background:rgba(255,138,95,.9)}
.sar-tbtn.pause{width:48px;height:48px;font-size:18px;border-radius:12px;left:calc(16px + env(safe-area-inset-left));top:calc(16px + env(safe-area-inset-top));background:rgba(14,20,48,.8);color:#f5ecd7;box-shadow:inset 0 0 0 1px rgba(255,201,74,.4)}
.sar-root.cine .sar-goal,.sar-root.cine .sar-map,.sar-root.cine .sar-hint,.sar-root.cine .sar-prompt,.sar-root.cine .sar-eye,.sar-root.cine .sar-touch,.sar-root.cine .sar-stats,.sar-root.cine .sar-alarm{display:none}
.sar-root.touch .sar-keys{display:none}
.sar-root.touch .sar-bones{left:calc(74px + env(safe-area-inset-left));bottom:auto;top:10px;padding:4px 6px;gap:4px}
.sar-root.touch .sar-bone{width:32px;height:32px;font-size:7px}
.sar-root.touch .sar-goal{top:auto;left:50%;transform:translateX(-50%);bottom:calc(8px + env(safe-area-inset-bottom));font-size:12px;max-width:44vw;padding:6px 12px}
.sar-root.touch .sar-stats{gap:6px;right:10px;top:8px}
.sar-root.touch .sar-chip{min-width:58px;padding:5px 8px;font-size:14px}
.sar-root.touch .sar-map{transform:scale(.62);transform-origin:top right;top:62px;right:10px}
.sar-root.touch .sar-mute{display:none}
.sar-root.touch .sar-prompt{bottom:auto;top:62%;font-size:14px}
.sar-root.touch .sar-hint{left:calc(12px + env(safe-area-inset-left));top:72px;bottom:auto;transform:none;font-size:12px;max-width:34vw}
.sar-root.touch .sar-hint.on{transform:none}
.sar-root.touch .sar-toast{top:38%}
.sar-root.touch .sar-bones,.sar-root.touch .sar-stats{transform-origin:top}
@media (max-height:500px){.sar-logo{font-size:52px}.sar-sub{margin:8px 0 12px;font-size:14px}.sar-card{padding:16px 22px}.sar-grade{font-size:56px}.sar-card h2{font-size:28px}.sar-rows{margin:6px 0 10px;font-size:13px}}
`;

/** Touch UI wanted? Coarse primary pointer (phones, tablets); `?touch=1` forces it for desktop testing. */
export function isTouch(): boolean {
  if (typeof window === 'undefined') return false;
  if (/[?&]touch=1/.test(window.location.search)) return true;
  return window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : 'ontouchstart' in window;
}

export type TouchAction = 'grab' | 'pose' | 'chicken' | 'sprintOn' | 'sprintOff' | 'pause';

const SHORT: Record<BoneId, string> = {
  arms: 'TINY<br>ARMS', spine: 'SPINE', leftLeg: 'LEFT<br>LEG', ribs: 'RIBS', tail: 'TAIL', rightLeg: 'RIGHT<br>LEG', skull: 'SKULL',
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (parent) parent.appendChild(e);
  return e;
}

export interface ResultInfo {
  escaped: boolean;
  headline: string;
  sub: string;
  grade: string;
  rows: [string, string][];
  newBest: boolean;
}

export class HeistUI {
  public readonly root: HTMLDivElement;
  private title: HTMLDivElement;
  private hud: HTMLDivElement;
  private pause: HTMLDivElement;
  private result: HTMLDivElement;
  private boneEls = new Map<BoneId, HTMLDivElement>();
  private clock: HTMLDivElement;
  private haul: HTMLDivElement;
  private chickens: HTMLDivElement;
  private strikes: HTMLDivElement;
  private goal: HTMLDivElement;
  private prompt: HTMLDivElement;
  private toastEl: HTMLDivElement;
  private alarm: HTMLDivElement;
  private eye: HTMLDivElement;
  private eyeFill: HTMLElement;
  private bestEl: HTMLDivElement;
  private resultCard: HTMLDivElement;
  private toastTimer: number | null = null;
  public onStart: (() => void) | null = null;
  public onResume: (() => void) | null = null;
  public onRetry: (() => void) | null = null;
  public onMute: (() => void) | null = null;
  private muteBtn: HTMLButtonElement;
  private map: HTMLCanvasElement;
  private mapBase: HTMLCanvasElement;
  private hintEl: HTMLDivElement;
  private hintTimer: number | null = null;
  private touchLayer: HTMLDivElement;
  private touchBtns = new Map<string, HTMLButtonElement>();
  public onTouch: ((a: TouchAction) => void) | null = null;
  public readonly touch: boolean;
  private shownHaul = 0;
  private targetHaul = 0;

  constructor(container: HTMLElement) {
    const style = document.createElement('style');
    style.textContent = CSS;
    this.root = el('div', 'sar-root');
    this.root.appendChild(style);
    this.touch = isTouch();
    this.root.classList.toggle('touch', this.touch);
    container.appendChild(this.root);

    // ------------------------------------------------ Title
    this.title = el('div', 'sar-screen sar-title', this.root);
    el('div', 'sar-kicker', this.title).textContent = 'A night at the museum. A very bad idea.';
    const logo = el('div', 'sar-logo', this.title);
    logo.appendChild(document.createTextNode('STEAL A'));
    logo.appendChild(document.createElement('br'));
    el('em', '', logo).textContent = 'T-REX';
    el('div', 'sar-sub', this.title).textContent =
      'The T-Rex is in pieces across the museum. Sneak in, grab every bone, rebuild it on your trailer, then take the skull and run before dawn.';
    const start = el('button', 'sar-btn', this.title);
    start.textContent = this.touch ? 'TAP TO START THE HEIST' : 'START THE HEIST';
    start.addEventListener('click', () => this.onStart?.());
    const keys = el('div', 'sar-keys', this.title);
    for (const [k, v] of [['WASD', 'sneak'], ['Shift', 'sprint (noisy)'], ['E', 'grab a bone'], ['F', 'pose on a plinth'], ['Q', 'throw rubber chicken'], ['Esc', 'pause']]) {
      const row = el('div', '', keys);
      el('b', '', row).textContent = k;
      row.appendChild(document.createTextNode(v));
    }
    this.bestEl = el('div', 'sar-best', this.title);

    // ------------------------------------------------ HUD
    this.hud = el('div', 'sar-hud', this.root);
    const bones = el('div', 'sar-bones', this.hud);
    for (const b of BONES) {
      const d = el('div', 'sar-bone', bones);
      d.innerHTML = SHORT[b.id];
      d.title = b.name;
      this.boneEls.set(b.id, d);
    }
    const stats = el('div', 'sar-stats', this.hud);
    this.clock = el('div', 'sar-chip', stats);
    this.haul = el('div', 'sar-chip', stats);
    this.chickens = el('div', 'sar-chip', stats);
    this.strikes = el('div', 'sar-chip', stats);
    this.goal = el('div', 'sar-goal', this.hud);
    this.prompt = el('div', 'sar-prompt', this.hud);
    this.alarm = el('div', 'sar-alarm', this.hud);
    this.eye = el('div', 'sar-eye', this.hud);
    this.eyeFill = el('i', '', this.eye);
    this.toastEl = el('div', 'sar-toast', this.root);
    this.hintEl = el('div', 'sar-hint', this.hud);
    this.touchLayer = el('div', 'sar-touch', this.hud);
    this.buildTouch();
    this.map = el('canvas', 'sar-map', this.hud);
    this.mapBase = document.createElement('canvas');
    this.drawMapBase();

    // ------------------------------------------------ Pause
    this.pause = el('div', 'sar-screen sar-card-wrap', this.root);
    const pc = el('div', 'sar-card', this.pause);
    el('h2', '', pc).textContent = 'Paused';
    el('div', 'sar-cardsub', pc).textContent = 'The guards are frozen mid-yawn.';
    const resume = el('button', 'sar-btn', pc);
    resume.textContent = 'RESUME';
    resume.addEventListener('click', () => this.onResume?.());
    const restart = el('button', 'sar-btn ghost', pc);
    restart.textContent = 'RESTART NIGHT';
    restart.style.color = '#1b1b2a';
    restart.style.boxShadow = 'inset 0 0 0 2px #1b1b2a';
    restart.addEventListener('click', () => this.onRetry?.());
    el('div', 'sar-cardsub', pc).textContent = 'Esc or P to resume';

    // ------------------------------------------------ Result
    this.result = el('div', 'sar-screen sar-card-wrap', this.root);
    this.resultCard = el('div', 'sar-card', this.result);

    this.muteBtn = el('button', 'sar-mute', this.root);
    this.muteBtn.textContent = 'Sound: on';
    this.muteBtn.addEventListener('click', () => this.onMute?.());
  }

  // ---------------------------------------------------------------- Touch
  private buildTouch(): void {
    const mk = (cls: string, label: string, sub: string, down: TouchAction, up?: TouchAction): void => {
      const b = el('button', `sar-tbtn ${cls}`, this.touchLayer);
      b.appendChild(document.createTextNode(label));
      if (sub) el('small', '', b).textContent = sub;
      let held = false;
      const release = (): void => {
        if (!held) return;
        held = false;
        b.classList.remove('held');
        if (up) this.onTouch?.(up);
      };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        try { b.setPointerCapture(e.pointerId); } catch { /* old browsers */ }
        if (held) return;
        held = true;
        b.classList.add('held');
        this.onTouch?.(down);
      });
      b.addEventListener('pointerup', release);
      b.addEventListener('pointercancel', release);
      b.addEventListener('lostpointercapture', release);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
      this.touchBtns.set(cls, b);
    };
    mk('grab', 'GRAB', '', 'grab');
    mk('pose', 'POSE', '', 'pose');
    mk('chick', 'CHICKEN', 'squeak', 'chicken');
    mk('run', 'RUN', 'hold', 'sprintOn', 'sprintOff');
    mk('pause', '\u275a\u275a', '', 'pause');
  }

  /** Light up the touch button that does something useful right now. */
  public setTouchHot(which: 'grab' | 'pose' | null): void {
    this.touchBtns.get('grab')?.classList.toggle('hot', which === 'grab');
    this.touchBtns.get('pose')?.classList.toggle('hot', which === 'pose');
  }

  // ---------------------------------------------------------------- Juice
  /** A floating "+$12,000" (or any short text) that rises from a screen point. */
  public pop(text: string, xPct = 50, yPct = 45, color = '#ffc94a'): void {
    const p = el('div', 'sar-pop', this.root);
    p.textContent = text;
    p.style.left = `${xPct}%`;
    p.style.top = `${yPct}%`;
    p.style.color = color;
    window.setTimeout(() => p.remove(), 1400);
  }

  public bumpBone(id: BoneId): void {
    const e = this.boneEls.get(id);
    if (!e) return;
    e.classList.remove('pop');
    void e.offsetWidth;
    e.classList.add('pop');
  }

  /** Call every frame: the haul counter rolls up toward its target. */
  public tickHaul(dt: number): void {
    if (this.shownHaul === this.targetHaul) return;
    const step = Math.max(400, Math.abs(this.targetHaul - this.shownHaul) * Math.min(1, dt * 6));
    this.shownHaul = this.targetHaul > this.shownHaul
      ? Math.min(this.targetHaul, this.shownHaul + step)
      : Math.max(this.targetHaul, this.shownHaul - step);
    this.renderHaul();
  }

  private renderHaul(): void {
    this.haul.innerHTML = '<small>HAUL</small>';
    this.haul.appendChild(document.createTextNode(formatMoney(Math.round(this.shownHaul / 100) * 100)));
  }

  /** Teaching hints get their own quiet slot so they never cover an alert. */
  public hint(title: string, sub: string, seconds = 3): void {
    this.hintEl.innerHTML = '';
    el('b', '', this.hintEl).textContent = title;
    this.hintEl.appendChild(document.createTextNode(sub));
    this.hintEl.classList.add('on');
    if (this.hintTimer !== null) window.clearTimeout(this.hintTimer);
    this.hintTimer = window.setTimeout(() => this.hintEl.classList.remove('on'), seconds * 1000);
  }

  public clearHint(): void {
    this.hintEl.classList.remove('on');
  }

  /** Cinematic: hide everything but the bone tray and the banner while the van leaves. */
  public setCinematic(on: boolean): void {
    this.root.classList.toggle('cine', on);
  }

  // ---------------------------------------------------------------- Minimap
  private static readonly MAP_SCALE = 3.6; // px per metre
  private static readonly MAP_X0 = MUSEUM.x0 - 1;
  private static readonly MAP_Z0 = MUSEUM.z0 - 1;

  private mx(x: number): number { return (x - HeistUI.MAP_X0) * HeistUI.MAP_SCALE; }
  private mz(z: number): number { return (z - HeistUI.MAP_Z0) * HeistUI.MAP_SCALE; }

  private drawMapBase(): void {
    const w = Math.ceil((MUSEUM.x1 - MUSEUM.x0 + 2) * HeistUI.MAP_SCALE);
    const h = Math.ceil((YARD.z1 - MUSEUM.z0 + 2) * HeistUI.MAP_SCALE);
    for (const c of [this.map, this.mapBase]) { c.width = w; c.height = h; }
    this.map.style.width = `${w}px`;
    this.map.style.height = `${h}px`;
    const g = this.mapBase.getContext('2d')!;
    const fill = (r: Rect, color: string): void => {
      g.fillStyle = color;
      g.fillRect(this.mx(r.x0), this.mz(r.z0), (r.x1 - r.x0) * HeistUI.MAP_SCALE, (r.z1 - r.z0) * HeistUI.MAP_SCALE);
    };
    fill(YARD, 'rgba(80,84,96,.7)');
    for (const room of ROOMS) fill(room.rect, '#' + room.floor.toString(16).padStart(6, '0'));
    for (const wall of WALLS) fill(wall, '#e9e1d0');
    fill(VAN_BODY, '#e8d24a');
  }

  public drawMap(player: { x: number; z: number }, bones: { x: number; z: number; skull: boolean; locked: boolean }[],
    guards: { x: number; z: number; yaw: number; chasing: boolean; suspicious: boolean }[], carrying: boolean, time: number): void {
    const g = this.map.getContext('2d')!;
    g.clearRect(0, 0, this.map.width, this.map.height);
    g.drawImage(this.mapBase, 0, 0);
    const pulse = (Math.sin(time * 5) + 1) / 2;
    for (const b of bones) {
      g.fillStyle = b.skull ? (b.locked ? 'rgba(255,59,59,.35)' : '#ff3b3b') : '#ffc94a';
      g.beginPath();
      g.arc(this.mx(b.x), this.mz(b.z), 3.5 + (b.locked ? 0 : pulse * 1.5), 0, Math.PI * 2);
      g.fill();
    }
    for (const gd of guards) {
      const x = this.mx(gd.x);
      const z = this.mz(gd.z);
      g.fillStyle = gd.chasing ? 'rgba(255,59,59,.45)' : gd.suspicious ? 'rgba(255,165,58,.4)' : 'rgba(255,242,176,.25)';
      g.beginPath();
      g.moveTo(x, z);
      const r = 8.5 * HeistUI.MAP_SCALE;
      // yaw 0 looks toward -z (map up); canvas angle 0 is +x, so screen angle = yaw - 90deg.
      g.arc(x, z, r, gd.yaw - Math.PI / 2 - 0.56, gd.yaw - Math.PI / 2 + 0.56);
      g.closePath();
      g.fill();
      g.fillStyle = gd.chasing ? '#ff3b3b' : '#7d95ff';
      g.beginPath();
      g.arc(x, z, 3.2, 0, Math.PI * 2);
      g.fill();
    }
    if (carrying) {
      g.strokeStyle = `rgba(232,210,74,${0.4 + pulse * 0.5})`;
      g.lineWidth = 2;
      g.strokeRect(this.mx(-4.6), this.mz(16), 9.2 * HeistUI.MAP_SCALE, 14 * HeistUI.MAP_SCALE);
    }
    g.fillStyle = '#5ff2ff';
    g.strokeStyle = '#0e1430';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(this.mx(player.x), this.mz(player.z), 4.5, 0, Math.PI * 2);
    g.fill();
    g.stroke();
  }

  public setMuteLabel(muted: boolean): void {
    this.muteBtn.textContent = muted ? 'Sound: off' : 'Sound: on';
  }

  public show(screen: 'title' | 'play' | 'pause' | 'result'): void {
    this.title.classList.toggle('on', screen === 'title');
    this.hud.classList.toggle('on', screen === 'play' || screen === 'pause');
    this.touchLayer.classList.toggle('on', this.touch && screen === 'play');
    if (screen !== 'play') this.hintEl.classList.remove('on');
    this.pause.classList.toggle('on', screen === 'pause');
    this.result.classList.toggle('on', screen === 'result');
  }

  public setBest(text: string): void {
    this.bestEl.textContent = text;
  }

  public setBones(banked: Set<BoneId>, carried: BoneId | null, skullLocked: boolean): void {
    for (const [id, e] of this.boneEls) {
      e.className = 'sar-bone' + (banked.has(id) ? ' done' : '') + (carried === id ? ' carry' : '')
        + (id === 'skull' && skullLocked ? ' locked' : '');
    }
  }

  public setStats(clock: string, haul: number, chickens: number, strikesLeft: number, lateNight: boolean): void {
    this.clock.innerHTML = '<small>CLOCK</small>';
    this.clock.appendChild(document.createTextNode(clock));
    this.clock.classList.toggle('warn', lateNight);
    if (haul !== this.targetHaul) {
      if (haul < this.targetHaul) this.shownHaul = haul;
      else { this.haul.classList.remove('bump'); void this.haul.offsetWidth; this.haul.classList.add('bump'); }
      this.targetHaul = haul;
    }
    this.renderHaul();
    this.chickens.innerHTML = this.touch ? '<small>CHICKENS</small>' : '<small>CHICKENS [Q]</small>';
    this.chickens.appendChild(document.createTextNode(String(chickens)));
    this.strikes.innerHTML = '<small>LIVES</small>';
    this.strikes.appendChild(document.createTextNode('\u2665'.repeat(Math.max(0, strikesLeft)) || '-'));
  }

  public setGoal(text: string): void {
    this.goal.textContent = text;
  }

  public setPrompt(key: string | null, text = ''): void {
    if (!key) {
      this.prompt.classList.remove('on');
      return;
    }
    this.prompt.innerHTML = '';
    const b = document.createElement('b');
    b.textContent = this.touch ? ({ E: 'GRAB', F: 'POSE' } as Record<string, string>)[key] ?? key : key;
    this.prompt.appendChild(b);
    this.prompt.appendChild(document.createTextNode(text));
    this.prompt.classList.add('on');
  }

  public setDanger(level: number): void {
    this.eye.classList.toggle('on', level > 0.02);
    this.eyeFill.style.width = `${Math.round(Math.min(1, level) * 100)}%`;
  }

  public setAlarm(on: boolean): void {
    this.alarm.classList.toggle('on', on);
  }

  public toast(text: string, sub = '', red = false, seconds = 1.6): void {
    this.toastEl.innerHTML = '';
    this.toastEl.appendChild(document.createTextNode(text));
    if (sub) {
      const s = document.createElement('small');
      s.textContent = sub;
      this.toastEl.appendChild(s);
    }
    this.toastEl.classList.toggle('red', red);
    this.toastEl.classList.add('on');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('on'), seconds * 1000);
  }

  public showResult(info: ResultInfo): void {
    const c = this.resultCard;
    c.innerHTML = '';
    el('div', 'sar-grade', c).textContent = info.grade;
    el('h2', '', c).textContent = info.headline;
    el('div', 'sar-cardsub', c).textContent = info.sub;
    const rows = el('div', 'sar-rows', c);
    for (const [k, v] of info.rows) {
      const r = el('div', '', rows);
      el('span', '', r).textContent = k;
      el('b', '', r).textContent = v;
    }
    if (info.newBest) {
      const nb = el('div', 'sar-cardsub', c);
      nb.textContent = 'New best haul!';
      nb.style.color = '#8a6a2a';
      nb.style.fontWeight = '800';
    }
    const again = el('button', 'sar-btn', c);
    again.textContent = info.escaped ? 'ONE MORE HEIST' : 'TRY AGAIN';
    again.addEventListener('click', () => this.onRetry?.());
  }

  public dispose(): void {
    this.root.remove();
  }
}
