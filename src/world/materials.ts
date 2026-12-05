import * as THREE from 'three';

export const RISO_HEX = {
  paper: 0xfaf7f0,
  ink: 0x181818,
  pink: 0xff48b0,
  blue: 0x0078bf,
  yellow: 0xffb511,
  teal: 0x2e8b78,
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
  ctx.fillStyle = '#F6F2E9';
  ctx.fillRect(0, 0, 256, 256);

  // Authentic Risograph micro-halftone dot grid + warm grainy paper fibers
  ctx.fillStyle = 'rgba(24, 24, 24, 0.07)';
  const step = 10;
  for (let y = 0; y < 256; y += step) {
    const offset = (y / step) % 2 === 0 ? 0 : step * 0.5;
    for (let x = 0; x < 256; x += step) {
      ctx.beginPath();
      ctx.arc((x + offset) % 256, y, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = 'rgba(130, 118, 96, 0.09)';
  for (let i = 0; i < 260; i++) {
    ctx.fillRect((i * 53) % 256, (i * 97) % 256, 1 + (i % 2), 1);
  }
  ctx.fillStyle = 'rgba(255, 72, 176, 0.045)';
  for (let i = 0; i < 85; i++) {
    ctx.fillRect((i * 47) % 256, (i * 83) % 256, 2, 1);
  }
  ctx.fillStyle = 'rgba(0, 120, 191, 0.04)';
  for (let i = 0; i < 70; i++) {
    ctx.fillRect((i * 71) % 256, (i * 37) % 256, 1, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(44, 44);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Pink (#FF48B0) + Yellow (#FFB511) Risograph halftone gradient texture on ivory (#FAF7F0) paper
 * for Go-Kart sand runoff traps ("vie di fuga a retino") & beach ramp surfaces.
 * U = 0 (inner track curb) -> dense Fluo Pink halftone screen; U = 1 (outer border) -> warm Yellow halftone fade.
 */
export function createRisoHalftoneRunoffTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(0, 0, 256, 256);

  // Staggered 45-deg halftone dot grid (inspired by Pink/Yellow Risograph specimen print)
  const step = 12;
  for (let row = 0; row * step < 256; row++) {
    const y = row * step + step * 0.5;
    const xOffset = row % 2 === 0 ? 0 : step * 0.5;
    for (let col = -1; col * step < 256 + step; col++) {
      const x = ((col * step + xOffset) % 256 + 256) % 256;
      const u = x / 256;

      // Pink halftone density strongest near inner curb (u < 0.72), crisp fade outward
      const pinkFactor = Math.max(0, 1 - u * 1.15);
      if (pinkFactor > 0.08) {
        ctx.fillStyle = '#FF48B0';
        ctx.beginPath();
        ctx.arc(x, y, 1.3 + pinkFactor * 3.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Yellow halftone dots bloom in the center/outer runoff zone (u > 0.32)
      const yellowFactor = Math.max(0, Math.sin(Math.min(1, Math.max(0, (u - 0.25) / 0.75)) * Math.PI));
      if (yellowFactor > 0.06) {
        ctx.fillStyle = '#FFB511';
        ctx.beginPath();
        ctx.arc((x + 3) % 256, (y + 3) % 256, 1.1 + yellowFactor * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Fine stochastic paper/ink grain speckles
  ctx.fillStyle = 'rgba(24, 24, 24, 0.12)';
  for (let i = 0; i < 360; i++) {
    ctx.fillRect((i * 73) % 256, (i * 139) % 256, 1.4, 1.4);
  }
  ctx.fillStyle = 'rgba(255, 72, 176, 0.22)';
  for (let i = 0; i < 180; i++) {
    ctx.fillRect((i * 59) % 256, (i * 191) % 256, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Risograph surface texture for Roads & the Panoramic Sea Bridge:
 * Ivory paper #FAF7F0 base with stochastic grain, Teal/Pink shoulder halftone edge screens,
 * and crisp printed registration crosshairs along the center margin.
 */
export function createRisoRoadBridgeTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(0, 0, 256, 512);

  // Subtle paper fibers & stochastic Risograph drum grain
  ctx.fillStyle = 'rgba(24, 24, 24, 0.075)';
  for (let i = 0; i < 900; i++) {
    ctx.fillRect((i * 89) % 256, (i * 173) % 512, 1.5, 1.5);
  }
  ctx.fillStyle = 'rgba(46, 139, 120, 0.085)';
  for (let i = 0; i < 280; i++) {
    ctx.fillRect((i * 61) % 256, (i * 131) % 512, 1.8, 1.2);
  }

  // Edge halftone dots: Pink (#FF48B0) left edge, Teal (#2E8B78) right edge
  const step = 12;
  for (let y = 6; y < 512; y += step) {
    const off = ((y / step) | 0) % 2 === 0 ? 0 : 6;
    for (let x = 6; x < 64; x += step) {
      const fade = 1 - x / 64;
      ctx.fillStyle = 'rgba(255, 72, 176, 0.45)';
      ctx.beginPath();
      ctx.arc(x + off * 0.4, y, 1.0 + fade * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let x = 192; x < 252; x += step) {
      const fade = (x - 192) / 60;
      ctx.fillStyle = 'rgba(46, 139, 120, 0.48)';
      ctx.beginPath();
      ctx.arc(x - off * 0.4, y, 1.0 + fade * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Printed Risograph registration crosshairs along road surface (off-register Pink/Blue + Black)
  const drawReg = (cx: number, cy: number) => {
    const stamp = (ox: number, oy: number, stroke: string) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx + ox, cy + oy, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + ox - 13, cy + oy);
      ctx.lineTo(cx + ox + 13, cy + oy);
      ctx.moveTo(cx + ox, cy + oy - 13);
      ctx.lineTo(cx + ox, cy + oy + 13);
      ctx.stroke();
    };
    stamp(-1.6, 1.2, 'rgba(255, 72, 176, 0.72)');
    stamp(1.6, -1.2, 'rgba(0, 120, 191, 0.72)');
    stamp(0, 0, '#181818');
  };
  drawReg(46, 128);
  drawReg(210, 384);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Risograph asphalt surface texture for the 1000m Go-Kart track:
 * Deep #181818 Risograph black ink drum with crisp ivory paper tooth, Blue/Pink edge halftone tracks,
 * and subtle registration crosshairs.
 */
export function createRisoTrackSurfaceTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#181818';
  ctx.fillRect(0, 0, 256, 512);

  // Paper tooth speckles showing #FAF7F0 through black Risograph ink drum
  ctx.fillStyle = 'rgba(250, 247, 240, 0.14)';
  for (let i = 0; i < 1200; i++) {
    ctx.fillRect((i * 97) % 256, (i * 193) % 512, 1.5, 1.5);
  }
  ctx.fillStyle = 'rgba(0, 120, 191, 0.22)';
  for (let i = 0; i < 320; i++) {
    ctx.fillRect((i * 67) % 256, (i * 149) % 512, 2, 1.5);
  }

  // Subtle Pink & Blue halftone racing groove dots along inner/outer shoulders
  const step = 12;
  for (let y = 6; y < 512; y += step) {
    for (let x = 8; x < 54; x += step) {
      const f = 1 - x / 54;
      ctx.fillStyle = 'rgba(255, 72, 176, 0.42)';
      ctx.beginPath();
      ctx.arc(x, y, 0.9 + f * 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let x = 202; x < 248; x += step) {
      const f = (x - 202) / 46;
      ctx.fillStyle = 'rgba(0, 120, 191, 0.45)';
      ctx.beginPath();
      ctx.arc(x, y, 0.9 + f * 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Printed registration mark every loop interval
  ctx.strokeStyle = 'rgba(250, 247, 240, 0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(128, 256, 10, 0, Math.PI * 2);
  ctx.moveTo(114, 256);
  ctx.lineTo(142, 256);
  ctx.moveTo(128, 242);
  ctx.lineTo(128, 270);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Stochastic Risograph ink stipple / speckle screen (matching Teal #2E8B78 + Fluo Pink #FF48B0 print grain).
 */
export function createRisoStippleTexture(
  bgCss: string,
  dotACss: string,
  dotBCss: string,
  maxAnisotropy = 4,
  repeatX = 4,
  repeatY = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgCss;
  ctx.fillRect(0, 0, 256, 256);

  // Regular micro-halftone anchor grid
  ctx.fillStyle = dotACss;
  for (let y = 4; y < 256; y += 10) {
    const off = ((y / 10) | 0) % 2 === 0 ? 0 : 5;
    for (let x = 4; x < 256; x += 10) {
      ctx.beginPath();
      ctx.arc((x + off) % 256, y, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Stochastic Risograph spray stipples
  ctx.fillStyle = dotACss;
  for (let i = 0; i < 650; i++) {
    ctx.fillRect((i * 79) % 256, (i * 157) % 256, 1.6, 1.6);
  }
  ctx.fillStyle = dotBCss;
  for (let i = 0; i < 320; i++) {
    ctx.fillRect((i * 113) % 256, (i * 47) % 256, 1.5, 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRisoRegistrationMarkTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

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
  ctx.font = '800 22px "PP Mori", Manrope, sans-serif';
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

  ctx.fillStyle = '#F6F2E9';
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
    ctx.font = '800 18px "PP Mori", Manrope, sans-serif';
    ctx.fillText(ink.name, 16, y + 25);

    steps.forEach((alpha, c) => {
      const x = 52 + c * (colW + 4);
      ctx.fillStyle = `rgba(${ink.hex}, ${alpha})`;
      ctx.fillRect(x, y, colW, rowH);
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, colW, rowH);

      ctx.fillStyle = alpha > 0.5 ? '#FAF7F0' : '#181818';
      ctx.font = '800 13px "PP Mori", Manrope, sans-serif';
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
  ctx.fillStyle = '#F6F2E9';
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
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 72, 176, 0.8)' : 'rgba(0, 120, 191, 0.75)';
    ctx.fill();
  }

  ctx.fillStyle = 'rgba(246, 242, 233, 0.35)';
  for (let i = 0; i < 1100; i++) {
    ctx.fillRect((i * 197) % 512, (i * 313) % 512, 2, 2);
  }

  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 242, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, 38, 0, Math.PI * 2);
  ctx.fillStyle = '#F6F2E9';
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
  ctx.fillStyle = '#F6F2E9';
  ctx.fillRect(0, 0, 512, 512);

  // Top-left: Yellow & Fluo Pink halftone checkerboard (matching Reference #3)
  const cell = 38;
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 6; c++) {
      const x = 16 + c * cell;
      const y = 16 + r * cell;
      if ((r + c) % 2 === 0) {
        ctx.fillStyle = 'rgba(255, 181, 17, 0.88)';
        ctx.fillRect(x, y, cell, cell);
      } else {
        ctx.fillStyle = 'rgba(255, 72, 176, 0.68)';
        ctx.fillRect(x, y, cell, cell);
        ctx.fillStyle = 'rgba(24, 24, 24, 0.16)';
        for (let dy = 5; dy < cell; dy += 9) {
          for (let dx = 5; dx < cell; dx += 9) {
            ctx.fillRect(x + dx, y + dy, 3, 3);
          }
        }
      }
    }
  }

  // Top-right: Concentric Yellow & Blue rings (= Green overprint)
  for (let rad = 98; rad >= 18; rad -= 16) {
    ctx.beginPath();
    ctx.arc(386, 128, rad, 0, Math.PI * 2);
    ctx.strokeStyle = rad % 32 === 2 ? '#FFB511' : '#0078BF';
    ctx.lineWidth = 8;
    ctx.stroke();
  }

  // Bottom-left: 2-Color Overprint Circles (Yellow+Pink=Orange, Yellow+Blue=Green)
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const drawCircle = (x: number, y: number, r: number, color: string) => {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  };
  drawCircle(92, 385, 58, '#FFB511');
  drawCircle(164, 385, 58, '#FF48B0');

  // Bottom-right: Tri-Color Overprint Venn (Yellow + Blue + Pink, matching Reference #2)
  drawCircle(350, 412, 56, '#FFB511');
  drawCircle(424, 412, 56, '#FF48B0');
  drawCircle(387, 346, 56, '#0078BF');
  ctx.restore();

  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 3;
  [
    [92, 385, 58],
    [164, 385, 58],
    [350, 412, 56],
    [424, 412, 56],
    [387, 346, 56],
  ].forEach(([cx, cy, r]) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createRisoColorWheelTexture(maxAnisotropy = 4): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F6F2E9';
  ctx.fillRect(0, 0, 512, 256);

  const wheels = [
    { cx: 92, rgb: '255, 181, 17' },
    { cx: 256, rgb: '255, 72, 176' },
    { cx: 420, rgb: '0, 120, 191' },
  ];
  const alphas = [1, 0.85, 0.7, 0.55, 0.4, 0.25, 0.14, 0.06];
  wheels.forEach(({ cx, rgb }) => {
    const cy = 128;
    const rad = 72;
    for (let s = 0; s < 8; s++) {
      const a0 = (s / 8) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((s + 1) / 8) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, rad, a0, a1);
      ctx.closePath();
      ctx.fillStyle = `rgba(${rgb}, ${alphas[s]})`;
      ctx.fill();
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createTunnelSignTexture(
  title: string,
  subtitle: string,
  accentHex = '#FFB511'
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#181818';
  ctx.fillRect(0, 0, 512, 160);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 18);
  ctx.fillStyle = '#FAF7F0';
  ctx.font = '800 36px "PP Mori", Manrope, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 78);
  ctx.font = '700 22px "PP Mori", Manrope, sans-serif';
  ctx.fillStyle = accentHex;
  ctx.fillText(subtitle, 256, 124);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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
  ctx.font = '800 84px "PP Mori", Manrope, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('MVCCA', 36, 44);

  ctx.font = '700 26px "PP Mori", Manrope, sans-serif';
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
  ctx.font = '800 28px "PP Mori", Manrope, sans-serif';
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
  ctx.font = '800 42px "PP Mori", Manrope, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 74);

  ctx.font = '700 22px "PP Mori", Manrope, sans-serif';
  ctx.fillText(subtitle, 256, 122);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
