import * as THREE from 'three';

export const RISO_HEX = {
  paper: 0xfaf7f0,
  ink: 0x181818,
  pink: 0xff48b0,
  blue: 0x0078bf,
  yellow: 0xffb511,
  terracotta: 0xe85d4a,
  green: 0x4db870,
  greenLight: 0x63cc7e,
  greenDark: 0x3b9e62,
  sand: 0xefe0be,
  sea: 0x5ba7c7,
  tuff: 0xeadbc0,
} as const;

const SHARED_INK_MAT = new THREE.LineBasicMaterial({ color: 0x181818 });

/**
 * Adds crisp black-ink architectural/graphic outlines (THREE.EdgesGeometry).
 * Never call this on trees!
 */
export function addInkEdges(
  mesh: THREE.Mesh,
  thresholdAngle = 18,
  colorHex = 0x181818
): THREE.LineSegments {
  const edges = new THREE.EdgesGeometry(mesh.geometry, thresholdAngle);
  const mat = colorHex === 0x181818 ? SHARED_INK_MAT : new THREE.LineBasicMaterial({ color: colorHex });
  const lines = new THREE.LineSegments(edges, mat);
  lines.raycast = () => {};
  mesh.add(lines);
  return lines;
}

export function createHalftonePaperTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, 256, 256);

  // Delicate Risograph micro-halftone dot matrix + paper fiber specks
  ctx.fillStyle = 'rgba(24, 24, 24, 0.055)';
  const step = 12;
  for (let y = 0; y < 256; y += step) {
    const offset = (y / step) % 2 === 0 ? 0 : step * 0.5;
    for (let x = 0; x < 256; x += step) {
      ctx.beginPath();
      ctx.arc((x + offset) % 256, y, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = 'rgba(255, 72, 176, 0.035)';
  for (let i = 0; i < 60; i++) {
    ctx.fillRect((i * 47) % 256, (i * 83) % 256, 2, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createStripedAwningTexture(
  colorA: string,
  colorB: string,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const stripes = 8;
  const w = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fillRect(i * w, 0, w + 1, 256);
    ctx.fillStyle = '#181818';
    ctx.fillRect(i * w, 0, 3, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createSchoolFacadeTexture(
  rows: number,
  cols: number,
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#EADBC0';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle paper halftone
  ctx.fillStyle = 'rgba(24, 24, 24, 0.04)';
  for (let y = 4; y < 256; y += 12) {
    for (let x = 4; x < 512; x += 12) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Floor cornice bands
  ctx.fillStyle = '#D9C5A0';
  for (let r = 1; r < rows; r++) {
    const y = (r * 256) / rows;
    ctx.fillRect(0, y - 3, 512, 6);
  }

  // Crisp ink-framed rectangular windows matching the Chiusi school facade
  const padX = 512 / (cols * 3.2);
  const cellW = 512 / cols;
  const cellH = 256 / rows;
  const winW = cellW - padX * 2;
  const winH = cellH * 0.56;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + padX;
      const wy = r * cellH + cellH * 0.22;
      // Off-register shadow
      ctx.fillStyle = 'rgba(24, 24, 24, 0.25)';
      ctx.fillRect(wx + 3, wy + 3, winW, winH);
      // Dark glass
      ctx.fillStyle = '#2B3A4A';
      ctx.fillRect(wx, wy, winW, winH);
      // Window frame
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = 3;
      ctx.strokeRect(wx, wy, winW, winH);
      // Mullion cross
      ctx.beginPath();
      ctx.moveTo(wx + winW / 2, wy);
      ctx.lineTo(wx + winW / 2, wy + winH);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createMvccaLogoTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(0, 0, 512, 256);

  // Off-register Pink/Blue corner frame
  ctx.fillStyle = '#FF48B0';
  ctx.fillRect(16, 16, 480, 12);
  ctx.fillStyle = '#0078BF';
  ctx.fillRect(16, 228, 480, 12);

  // MVCCA Bold Mark
  ctx.fillStyle = '#181818';
  ctx.font = '800 84px Manrope, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('MVCCA', 36, 44);

  ctx.font = '700 26px Manrope, sans-serif';
  ctx.fillText('MUSEO VIRTUALE', 38, 138);
  ctx.fillText('COMUNICAZIONE', 38, 168);
  ctx.fillText('CREATIVITÀ & A', 38, 198);

  // Iconic pink dot after A.
  ctx.fillStyle = '#FF48B0';
  ctx.fillRect(248, 214, 10, 10);

  // Stylized Chianina cow + clown hat badge on right
  ctx.fillStyle = '#181818';
  ctx.fillRect(365, 58, 108, 140);
  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(373, 66, 92, 124);
  // Clown hat triangle
  ctx.fillStyle = '#FF48B0';
  ctx.beginPath();
  ctx.moveTo(419, 76);
  ctx.lineTo(395, 114);
  ctx.lineTo(443, 114);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#FFB511';
  ctx.beginPath();
  ctx.arc(419, 76, 8, 0, Math.PI * 2);
  ctx.fill();
  // Eyes
  ctx.fillStyle = '#0078BF';
  ctx.fillRect(398, 126, 14, 14);
  ctx.fillStyle = '#FF48B0';
  ctx.fillRect(428, 126, 14, 14);
  // Snout
  ctx.fillStyle = '#EFE0BE';
  ctx.fillRect(394, 148, 50, 26);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createSignTexture(text: string, accentColor = '#FF48B0'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 182);

  ctx.fillStyle = accentColor;
  ctx.fillRect(10, 10, 492, 26);

  ctx.fillStyle = '#181818';
  ctx.font = '800 28px Manrope, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Word wrap
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > 450) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);

  const startY = 110 - (lines.length - 1) * 18;
  lines.forEach((line, i) => {
    ctx.fillText(line, 256, startY + i * 36);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBannerTexture(
  title: string,
  subtitle: string,
  bgColor: string,
  textColor = '#FAF7F0'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 502, 150);

  ctx.fillStyle = textColor;
  ctx.font = '800 42px Manrope, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 74);

  ctx.font = '700 22px Manrope, sans-serif';
  ctx.fillText(subtitle, 256, 122);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
