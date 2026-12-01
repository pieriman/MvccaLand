import * as THREE from 'three';

/**
 * Shortest-path angular interpolation between yaw angles in radians.
 */
export function lerpAngleYaw(fromYaw: number, toYaw: number, alpha: number): number {
  const diff = Math.atan2(Math.sin(toYaw - fromYaw), Math.cos(toYaw - fromYaw));
  return fromYaw + diff * Math.max(0, Math.min(1, alpha));
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createNicknameSprite(nickname: string, accentHex = '#FF48B0'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.font = '800 34px "PP Mori", Manrope, sans-serif';
  const label = nickname.slice(0, 22);
  const textW = ctx.measureText(label).width;
  const boxW = Math.min(480, Math.max(150, textW + 64));
  const boxX = (canvas.width - boxW) / 2;

  ctx.fillStyle = 'rgba(24, 24, 24, 0.88)';
  drawRoundedRect(ctx, boxX, 18, boxW, 74, 22);
  ctx.fill();

  ctx.lineWidth = 5;
  ctx.strokeStyle = '#FAF7F0';
  drawRoundedRect(ctx, boxX, 18, boxW, 74, 22);
  ctx.stroke();

  // Accent dot
  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(boxX + 28, 55, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FAF7F0';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, boxX + 48, 56, boxW - 68);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(3.2, 0.7, 1);
  return sprite;
}

export function createSpeechBubbleTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 180;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const clean = text.slice(0, 100);
  ctx.font = '700 28px "PP Mori", Manrope, sans-serif';

  // Wrap up to 2 lines cleanly
  const words = clean.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 540 && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 2);
  if (lines.length > 2) {
    shown[1] = shown[1].slice(0, Math.max(4, shown[1].length - 2)) + '…';
  }

  const maxLineW = Math.max(...shown.map((l) => ctx.measureText(l).width), 120);
  const boxW = Math.min(600, maxLineW + 64);
  const boxH = shown.length > 1 ? 112 : 76;
  const boxX = (canvas.width - boxW) / 2;
  const boxY = 128 - boxH;

  // Comic tail
  ctx.fillStyle = '#FAF7F0';
  ctx.strokeStyle = '#181818';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(canvas.width / 2 - 16, 126);
  ctx.lineTo(canvas.width / 2, 164);
  ctx.lineTo(canvas.width / 2 + 16, 126);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 24);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#181818';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (shown.length === 1) {
    ctx.fillText(shown[0], canvas.width / 2, boxY + boxH / 2 + 1, boxW - 36);
  } else {
    ctx.fillText(shown[0], canvas.width / 2, boxY + boxH * 0.34, boxW - 36);
    ctx.fillText(shown[1], canvas.width / 2, boxY + boxH * 0.68, boxW - 36);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSpeechBubbleSprite(initialText = ''): THREE.Sprite {
  const tex = createSpeechBubbleTexture(initialText || ' ');
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.2, 1.18, 1);
  sprite.visible = Boolean(initialText);
  return sprite;
}

export function updateSpeechBubbleSprite(sprite: THREE.Sprite, text: string): void {
  const mat = sprite.material as THREE.SpriteMaterial;
  const prevMap = mat.map;
  mat.map = createSpeechBubbleTexture(text);
  mat.needsUpdate = true;
  if (prevMap) prevMap.dispose();
  sprite.visible = true;
}

export function disposeSprite(sprite: THREE.Sprite): void {
  const mat = sprite.material as THREE.SpriteMaterial;
  if (mat.map) mat.map.dispose();
  mat.dispose();
}
