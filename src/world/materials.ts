import * as THREE from 'three';

export const RISO_HEX = {
  paper: 0xfaf7f0,
  ink: 0x181818,
  pink: 0xff48b0,
  blue: 0x0078bf,
  yellow: 0xffb511,
  terracotta: 0xe85d4a,
  green: 0x48a972,
  greenLight: 0x63cc7e,
  greenDark: 0x3b9e62,
  sand: 0xefe0be,
  sea: 0x5ba7c7,
  tuff: 0xeadbc0,
} as const;

export const RALLY_HEX = {
  green: 0x7fb069,
  greenDeep: 0x5b8c4c,
  wheat: 0xe6c36a,
  asphalt: 0x3f3d39,
  dirt: 0xc59b6d,
  water: 0x26b2c2,
  poppy: 0xe84234,
  skyDay: 0xdbeeff,
  skySunset: 0xf7b277,
} as const;

const SHARED_INK_MAT = new THREE.LineBasicMaterial({ color: 0x181818 });

/**
 * Adds crisp black-ink architectural/graphic outlines (THREE.EdgesGeometry).
 * Tagged with userData.isInkEdge so Rally mode can hide them instantaneously.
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
  lines.userData.isInkEdge = true;
  lines.raycast = () => {};
  mesh.add(lines);
  return lines;
}

export function setInkEdgesVisible(root: THREE.Object3D, visible: boolean): void {
  root.traverse((obj) => {
    if (obj.userData?.isInkEdge) {
      obj.visible = visible;
    }
  });
}

export function createHalftonePaperTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FCF9F1';
  ctx.fillRect(0, 0, 256, 256);

  // Delicate Risograph micro-halftone dot matrix + natural paper fiber specks
  ctx.fillStyle = 'rgba(24, 24, 24, 0.065)';
  const step = 10;
  for (let y = 0; y < 256; y += step) {
    const offset = (y / step) % 2 === 0 ? 0 : step * 0.5;
    for (let x = 0; x < 256; x += step) {
      ctx.beginPath();
      ctx.arc((x + offset) % 256, y, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = 'rgba(255, 72, 176, 0.045)';
  for (let i = 0; i < 85; i++) {
    ctx.fillRect((i * 47) % 256, (i * 83) % 256, 2, 1);
  }
  ctx.fillStyle = 'rgba(0, 120, 191, 0.035)';
  for (let i = 0; i < 65; i++) {
    ctx.fillRect((i * 71) % 256, (i * 37) % 256, 1, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRisoRegistrationMarkTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Dual off-register Pink / Blue ghost + Crisp Ink crosshairs inside circle
  const drawMark = (ox: number, oy: number, color: string, lw: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(128 + ox, 128 + oy, 64, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(128 + ox, 128 + oy, 30, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(128 + ox, 18 + oy);
    ctx.lineTo(128 + ox, 238 + oy);
    ctx.moveTo(18 + ox, 128 + oy);
    ctx.lineTo(238 + ox, 128 + oy);
    ctx.stroke();
  };

  drawMark(-4, 3, 'rgba(255, 72, 176, 0.65)', 5);
  drawMark(4, -3, 'rgba(0, 120, 191, 0.65)', 5);
  drawMark(0, 0, '#181818', 7);

  ctx.fillStyle = '#181818';
  ctx.font = '800 22px Manrope, sans-serif';
  ctx.fillText('RISO · ⊕', 142, 46);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRisoColorDensityBarTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#F4EFE3';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 5;
  ctx.strokeRect(2.5, 2.5, 507, 187);

  const inks = [
    { name: 'Y', hex: '255, 181, 17' },
    { name: 'M', hex: '255, 72, 176' },
    { name: 'C', hex: '0, 120, 191' },
    { name: 'K', hex: '24, 24, 24' },
  ];
  const steps = [1.0, 0.8, 0.6, 0.4, 0.2];
  const labels = ['100%', '80%', '60%', '40%', '20%'];
  const rowH = 38;
  const colW = 86;

  inks.forEach((ink, r) => {
    const y = 14 + r * (rowH + 4);
    ctx.fillStyle = '#181818';
    ctx.font = '800 18px Manrope, sans-serif';
    ctx.fillText(ink.name, 16, y + 25);

    steps.forEach((alpha, c) => {
      const x = 52 + c * (colW + 4);
      ctx.fillStyle = `rgba(${ink.hex}, ${alpha})`;
      ctx.fillRect(x, y, colW, rowH);
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, colW, rowH);

      // Subtle print grain inside step
      ctx.fillStyle = alpha > 0.5 ? '#FAF7F0' : '#181818';
      ctx.font = '800 13px Manrope, sans-serif';
      ctx.fillText(labels[c], x + 8, y + 23);
    });
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRisoStarburstTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F4EFE3';
  ctx.fillRect(0, 0, 512, 512);

  const cx = 256;
  const cy = 256;
  const rays = 24;
  for (let i = 0; i < rays; i++) {
    const a0 = (i / rays) * Math.PI * 2;
    const a1 = ((i + 0.55) / rays) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 246, a0, a1);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 72, 176, 0.78)' : 'rgba(0, 120, 191, 0.72)';
    ctx.fill();
  }

  // Risograph grain stipple over starburst
  ctx.fillStyle = 'rgba(244, 239, 227, 0.35)';
  for (let i = 0; i < 1100; i++) {
    const rx = (i * 197) % 512;
    const ry = (i * 313) % 512;
    ctx.fillRect(rx, ry, 2, 2);
  }

  // Concentric registration rings
  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 242, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 38, 0, Math.PI * 2);
  ctx.fillStyle = '#F4EFE3';
  ctx.fill();
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRisoFieldPatternTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F4EFE3';
  ctx.fillRect(0, 0, 512, 512);

  // Left half: Yellow & Fluo Pink halftone checkerboard (matching reference specimen!)
  const cell = 42;
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const x = 16 + c * cell;
      const y = 16 + r * cell;
      if ((r + c) % 2 === 0) {
        ctx.fillStyle = 'rgba(255, 181, 17, 0.88)';
        ctx.fillRect(x, y, cell, cell);
      } else {
        ctx.fillStyle = 'rgba(255, 72, 176, 0.65)';
        ctx.fillRect(x, y, cell, cell);
        ctx.fillStyle = 'rgba(24, 24, 24, 0.14)';
        for (let dy = 6; dy < cell; dy += 10) {
          for (let dx = 6; dx < cell; dx += 10) {
            ctx.fillRect(x + dx, y + dy, 3, 3);
          }
        }
      }
    }
  }

  // Bottom/Right: Overprint Color Mixing Circles (Yellow+Blue=Green, Yellow+Pink=Orange, Blue+Pink=Violet)
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const drawCircle = (x: number, y: number, r: number, color: string) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };
  // Pair 1: Yellow + Blue = Green
  drawCircle(340, 120, 62, '#FFB511');
  drawCircle(412, 120, 62, '#0078BF');
  // Pair 2: Yellow + Pink = Orange
  drawCircle(115, 385, 62, '#FFB511');
  drawCircle(188, 385, 62, '#FF48B0');
  // Pair 3: Blue + Pink = Violet
  drawCircle(340, 385, 62, '#0078BF');
  drawCircle(412, 385, 62, '#FF48B0');
  ctx.restore();

  // Crisp ink rings around circles
  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 3;
  [
    [340, 120],
    [412, 120],
    [115, 385],
    [188, 385],
    [340, 385],
    [412, 385],
  ].forEach(([cx, cy]) => {
    ctx.beginPath();
    ctx.arc(cx, cy, 62, 0, Math.PI * 2);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRisoDiamondHatchTexture(
  inkHex = '#0078BF',
  maxAnisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 512, 128);

  const count = 5;
  const step = 98;
  for (let i = 0; i < count; i++) {
    const cx = 56 + i * step;
    const cy = 64;
    const rx = 42;
    const ry = 54;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx, cy - ry);
    ctx.lineTo(cx + rx, cy);
    ctx.lineTo(cx, cy + ry);
    ctx.lineTo(cx - rx, cy);
    ctx.closePath();

    if (i === 0) {
      ctx.fillStyle = inkHex;
      ctx.fill();
    } else {
      ctx.fillStyle = '#F4EFE3';
      ctx.fill();
      ctx.clip();
      ctx.strokeStyle = inkHex;
      ctx.lineWidth = 3.5;
      const lineSpacing = 5 + i * 2.5;
      for (let x = cx - rx - 30; x <= cx + rx + 30; x += lineSpacing) {
        ctx.beginPath();
        ctx.moveTo(x, cy - ry);
        ctx.lineTo(x + 22, cy + ry);
        ctx.stroke();
      }
    }
    ctx.restore();

    ctx.strokeStyle = '#181818';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy - ry);
    ctx.lineTo(cx + rx, cy);
    ctx.lineTo(cx, cy + ry);
    ctx.lineTo(cx - rx, cy);
    ctx.closePath();
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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
