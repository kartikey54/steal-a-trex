/**
 * Shared materials, canvas textures and small code-built models (bones, guards, van, signs).
 * One material per look, shared across every mesh that uses it.
 */

import * as THREE from 'three';

import { PALETTE } from './const.js';
import { BoneId } from './layout.js';

const matCache = new Map<string, THREE.Material>();

export function mat(color: number, opts: { emissive?: number; emissiveIntensity?: number; rough?: number; metal?: number; transparent?: boolean; opacity?: number } = {}): THREE.MeshStandardMaterial {
  const key = JSON.stringify([color, opts]);
  const hit = matCache.get(key);
  if (hit) return hit as THREE.MeshStandardMaterial;
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.rough ?? 0.75,
    metalness: opts.metal ?? 0,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 1,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
  });
  matCache.set(key, m);
  return m;
}

export function glowMat(color: number, opacity = 0.35): THREE.MeshBasicMaterial {
  const key = 'glow' + color + ':' + opacity;
  const hit = matCache.get(key);
  if (hit) return hit as THREE.MeshBasicMaterial;
  const m = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  matCache.set(key, m);
  return m;
}

const box = new THREE.BoxGeometry(1, 1, 1);
export function boxMesh(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(box, material);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// ----------------------------------------------------------------------------
// Canvas textures
// ----------------------------------------------------------------------------

export function checkerTexture(a: number, b: number, tiles: number, marble = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const css = (n: number): string => '#' + n.toString(16).padStart(6, '0');
  const step = 256 / 4;
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      g.fillStyle = css((x + y) % 2 === 0 ? a : b);
      g.fillRect(x * step, y * step, step, step);
    }
  }
  if (marble) {
    g.globalAlpha = 0.08;
    g.strokeStyle = '#ffffff';
    for (let i = 0; i < 18; i++) {
      g.beginPath();
      let px = Math.random() * 256;
      let py = Math.random() * 256;
      g.moveTo(px, py);
      for (let k = 0; k < 6; k++) {
        px += (Math.random() - 0.5) * 60;
        py += (Math.random() - 0.5) * 60;
        g.lineTo(px, py);
      }
      g.lineWidth = 1 + Math.random() * 2;
      g.stroke();
    }
    g.globalAlpha = 0.25;
    g.strokeStyle = '#000000';
    g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step, 256); g.stroke();
      g.beginPath(); g.moveTo(0, i * step); g.lineTo(256, i * step); g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(tiles, tiles);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A text sign on a canvas (placards, the van lettering, the mount sign). */
export function signTexture(lines: string[], opts: { w?: number; h?: number; bg?: string; fg?: string; font?: string; border?: string } = {}): THREE.CanvasTexture {
  const w = opts.w ?? 512;
  const h = opts.h ?? 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = opts.bg ?? '#f5ecd7';
  g.fillRect(0, 0, w, h);
  if (opts.border) {
    g.strokeStyle = opts.border;
    g.lineWidth = Math.max(4, w / 60);
    g.strokeRect(g.lineWidth, g.lineWidth, w - g.lineWidth * 2, h - g.lineWidth * 2);
  }
  g.fillStyle = opts.fg ?? '#1b1b2a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lh = h / (lines.length + 0.6);
  lines.forEach((line, i) => {
    const size = i === 0 ? Math.floor(lh * 0.62) : Math.floor(lh * 0.42);
    g.font = `${i === 0 ? '900' : '600'} ${size}px ${opts.font ?? 'Georgia, serif'}`;
    g.fillText(line, w / 2, lh * (i + 0.8), w * 0.92);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** "?" / "!" bubbles above guards. */
export function iconTexture(symbol: string, bg: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.beginPath();
  g.arc(64, 58, 50, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.moveTo(50, 100); g.lineTo(64, 124); g.lineTo(78, 100);
  g.fill();
  g.fillStyle = fg;
  g.font = '900 78px Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(symbol, 64, 62);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function spriteOf(tex: THREE.Texture, scale: number): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  s.scale.set(scale, scale, scale);
  s.renderOrder = 20;
  return s;
}

// ----------------------------------------------------------------------------
// Bones: chunky voxel fossils, each one recognisable on its own.
// ----------------------------------------------------------------------------

export function buildBone(id: BoneId): THREE.Group {
  const g = new THREE.Group();
  const bone = mat(PALETTE.bone, { rough: 0.55 });
  const dark = mat(PALETTE.boneShadow, { rough: 0.6 });
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material = bone, ry = 0, rz = 0): void => {
    const b = boxMesh(w, h, d, m, x, y, z);
    b.rotation.set(0, ry, rz);
    g.add(b);
  };
  switch (id) {
    case 'skull': {
      add(1.3, 0.7, 0.9, 0, 0.55, 0);           // cranium
      add(1.0, 0.35, 0.8, 0.95, 0.4, 0);        // snout
      add(1.0, 0.22, 0.7, 0.85, 0.12, 0, dark); // jaw
      add(0.22, 0.22, 0.12, 0.1, 0.65, 0.42, mat(0x111111)); // eye socket
      add(0.22, 0.22, 0.12, 0.1, 0.65, -0.42, mat(0x111111));
      for (let i = 0; i < 5; i++) add(0.08, 0.16, 0.08, 0.55 + i * 0.18, 0.25, 0.3, mat(0xffffff));
      for (let i = 0; i < 5; i++) add(0.08, 0.16, 0.08, 0.55 + i * 0.18, 0.25, -0.3, mat(0xffffff));
      break;
    }
    case 'ribs': {
      add(1.8, 0.18, 0.18, 0, 1.0, 0); // spine bar
      for (let i = 0; i < 6; i++) {
        const x = -0.75 + i * 0.3;
        const h = 0.9 - Math.abs(i - 2.5) * 0.12;
        add(0.12, h, 0.12, x, 1.0 - h / 2, 0.45, bone, 0, 0.0);
        add(0.12, h, 0.12, x, 1.0 - h / 2, -0.45, bone);
        add(0.12, 0.12, 0.9, x, 1.0 - h, 0, dark);
      }
      break;
    }
    case 'spine': {
      for (let i = 0; i < 9; i++) {
        const x = -1.2 + i * 0.3;
        add(0.24, 0.24, 0.3, x, 0.3 + Math.sin(i * 0.5) * 0.08, 0);
        add(0.1, 0.32, 0.1, x, 0.6 + Math.sin(i * 0.5) * 0.08, 0, dark);
      }
      break;
    }
    case 'tail': {
      for (let i = 0; i < 10; i++) {
        const s = 1 - i * 0.075;
        add(0.26 * s, 0.26 * s, 0.3 * s, -1.3 + i * 0.28, 0.3 + Math.sin(i * 0.6) * 0.15, 0);
        if (i % 2 === 0) add(0.08, 0.2 * s, 0.08, -1.3 + i * 0.28, 0.5 + Math.sin(i * 0.6) * 0.15, 0, dark);
      }
      break;
    }
    case 'leftLeg':
    case 'rightLeg': {
      add(0.32, 0.9, 0.32, 0, 1.25, 0, bone, 0, 0.25);  // femur
      add(0.42, 0.25, 0.42, 0.12, 0.8, 0, dark);        // knee
      add(0.26, 0.8, 0.26, 0.05, 0.4, 0, bone, 0, -0.2);// shin
      add(0.7, 0.14, 0.5, 0.2, 0.07, 0);                // foot
      for (let i = -1; i <= 1; i++) add(0.25, 0.1, 0.08, 0.6, 0.06, i * 0.18, mat(0xffffff));
      break;
    }
    case 'arms': {
      // Two tiny arms crossed like a little "X". Comedy scale.
      add(0.5, 0.12, 0.12, 0, 0.35, 0.12, bone, 0, 0.5);
      add(0.5, 0.12, 0.12, 0, 0.35, -0.12, bone, 0, -0.5);
      add(0.12, 0.12, 0.08, 0.27, 0.5, 0.12, mat(0xffffff));
      add(0.12, 0.12, 0.08, 0.27, 0.2, -0.12, mat(0xffffff));
      break;
    }
  }
  return g;
}

// ----------------------------------------------------------------------------
// Guard: a museum night guard in a navy uniform with a peaked cap and a torch.
// ----------------------------------------------------------------------------

export interface GuardRig {
  root: THREE.Group;
  body: THREE.Group;      // bobs while walking
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  armL: THREE.Object3D;
  torch: THREE.Object3D;  // the arm that holds the torch
}

export function buildGuard(tint: number): GuardRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const navy = mat(PALETTE.guardNavy, { rough: 0.8 });
  const skin = mat(tint, { rough: 0.7 });
  const black = mat(0x15151c, { rough: 0.5 });
  const gold = mat(PALETTE.gold, { rough: 0.35, metal: 0.6 });
  const legGeo = (x: number): THREE.Object3D => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.85, 0);
    pivot.add(boxMesh(0.26, 0.85, 0.28, navy, 0, -0.42, 0));
    pivot.add(boxMesh(0.28, 0.12, 0.4, black, 0, -0.82, -0.06));
    body.add(pivot);
    return pivot;
  };
  const legL = legGeo(-0.17);
  const legR = legGeo(0.17);
  body.add(boxMesh(0.72, 0.8, 0.44, navy, 0, 1.25, 0));          // torso
  body.add(boxMesh(0.74, 0.1, 0.46, black, 0, 0.9, 0));          // belt
  const hivis = mat(0xd9ff4a, { emissive: 0x5a6a10, rough: 0.4 });
  body.add(boxMesh(0.74, 0.08, 0.46, hivis, 0, 1.1, 0));          // reflective band
  body.add(boxMesh(0.52, 0.06, 0.52, hivis, 0, 2.12, 0));         // cap band
  body.add(boxMesh(0.12, 0.12, 0.05, gold, -0.18, 1.45, -0.23)); // badge
  body.add(boxMesh(0.46, 0.46, 0.44, skin, 0, 1.9, 0));          // head
  body.add(boxMesh(0.5, 0.12, 0.5, navy, 0, 2.18, 0));           // cap
  body.add(boxMesh(0.5, 0.05, 0.22, black, 0, 2.13, -0.3));      // cap peak
  body.add(boxMesh(0.08, 0.06, 0.02, mat(0x111111), -0.1, 1.95, -0.225)); // eyes
  body.add(boxMesh(0.08, 0.06, 0.02, mat(0x111111), 0.1, 1.95, -0.225));
  body.add(boxMesh(0.3, 0.08, 0.02, mat(0x3b2a20), 0, 1.8, -0.225)); // moustache
  const armL = new THREE.Group();
  armL.position.set(-0.45, 1.58, 0);
  armL.add(boxMesh(0.2, 0.7, 0.24, navy, 0, -0.32, 0));
  body.add(armL);
  const torch = new THREE.Group();
  torch.position.set(0.45, 1.58, 0);
  torch.add(boxMesh(0.2, 0.7, 0.24, navy, 0, -0.32, 0));
  const lamp = boxMesh(0.14, 0.14, 0.45, black, 0, -0.62, -0.2);
  torch.add(lamp);
  torch.add(boxMesh(0.16, 0.16, 0.04, mat(0xfff3b0, { emissive: 0xfff3b0, emissiveIntensity: 3 }), 0, -0.62, -0.44));
  torch.rotation.x = -1.1;
  body.add(torch);
  return { root, body, legL, legR, armL, torch };
}

/** Flat flashlight cone on the floor (a circular sector), drawn additive. */
export function coneMesh(range: number, halfAngle: number, color: number, opacity: number): THREE.Mesh {
  const geo = new THREE.CircleGeometry(range, 28, Math.PI / 2 - halfAngle, halfAngle * 2);
  geo.rotateX(-Math.PI / 2);
  // CircleGeometry's sector points toward +y before rotation, which becomes -z after: forward.
  const m = new THREE.Mesh(geo, glowMat(color, opacity));
  m.position.y = 0.04;
  m.renderOrder = 5;
  return m;
}

// ----------------------------------------------------------------------------
// The getaway van and its trailer with the T-Rex frame.
// ----------------------------------------------------------------------------

export function buildVan(): THREE.Group {
  const g = new THREE.Group();
  const paint = mat(0xe8d24a, { rough: 0.45, metal: 0.2 });
  const trim = mat(0x2a2a33, { rough: 0.5 });
  const glass = mat(0x8fd3ff, { rough: 0.1, metal: 0.4, emissive: 0x16324a });
  const tyre = mat(0x111114, { rough: 0.9 });
  // Van faces +z (south) at the far end of the yard, back doors toward the museum.
  g.add(boxMesh(2.6, 2.1, 4.2, paint, 0, 1.45, 0.6));      // body
  g.add(boxMesh(2.6, 1.3, 1.4, paint, 0, 1.05, 3.4));      // cab nose
  g.add(boxMesh(2.4, 0.8, 0.08, glass, 0, 1.75, 2.75));    // windscreen
  g.add(boxMesh(2.7, 0.25, 5.8, trim, 0, 0.45, 1.3));      // skirt
  for (const [x, z] of [[-1.3, -0.6], [1.3, -0.6], [-1.3, 2.9], [1.3, 2.9]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.35, 14), tyre);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, 0.48, z);
    w.castShadow = true;
    g.add(w);
  }
  const side = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.3), new THREE.MeshStandardMaterial({
    map: signTexture(['TOTALLY LEGIT', 'Bone Removal Co.'], { bg: '#e8d24a', fg: '#1d1d28', w: 512, h: 192 }),
    roughness: 0.5,
  }));
  side.position.set(1.31, 1.55, 0.6);
  side.rotation.y = Math.PI / 2;
  g.add(side);
  const side2 = side.clone();
  side2.position.x = -1.31;
  side2.rotation.y = -Math.PI / 2;
  g.add(side2);
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.6), new THREE.MeshStandardMaterial({
    map: signTexture(['NOT A', 'GETAWAY VAN'], { bg: '#e8d24a', fg: '#1d1d28', w: 384, h: 512 }),
    roughness: 0.5,
  }));
  roof.rotation.x = -Math.PI / 2;
  roof.position.set(0, 2.51, 0.6);
  g.add(roof);
  // Rear lights.
  g.add(boxMesh(0.3, 0.2, 0.05, mat(0xff4444, { emissive: 0xff2222, emissiveIntensity: 2 }), -1.0, 1.0, -1.52));
  g.add(boxMesh(0.3, 0.2, 0.05, mat(0xff4444, { emissive: 0xff2222, emissiveIntensity: 2 }), 1.0, 1.0, -1.52));
  // Flatbed trailer behind the van (toward the museum), where Rex is rebuilt.
  g.add(boxMesh(3.6, 0.3, 6.2, mat(0x6b5a45, { rough: 0.85 }), 0, 0.75, -5.0));
  g.add(boxMesh(0.2, 0.2, 1.6, trim, 0, 0.6, -1.9));
  for (const [x, z] of [[-1.7, -4.0], [1.7, -4.0], [-1.7, -6.0], [1.7, -6.0]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14), tyre);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, 0.42, z);
    g.add(w);
  }
  return g;
}

/**
 * Where each banked bone sits on the trailer, relative to the van group.
 * Rex stands on the flatbed facing the museum (-z), so the getaway looks like a parade float.
 */
export const REX_SLOTS: Record<BoneId, { pos: [number, number, number]; rotY: number; scale: number }> = {
  rightLeg: { pos: [0.55, 0.9, -4.6], rotY: Math.PI / 2, scale: 1.0 },
  leftLeg: { pos: [-0.55, 0.9, -4.6], rotY: Math.PI / 2, scale: 1.0 },
  ribs: { pos: [0, 2.2, -4.8], rotY: Math.PI / 2, scale: 1.0 },
  spine: { pos: [0, 3.25, -4.6], rotY: Math.PI / 2, scale: 1.0 },
  tail: { pos: [0, 2.6, -2.4], rotY: -Math.PI / 2, scale: 1.0 },
  arms: { pos: [0, 2.5, -6.15], rotY: Math.PI / 2, scale: 1.2 },
  skull: { pos: [0, 3.0, -6.8], rotY: Math.PI / 2, scale: 1.0 },
};
