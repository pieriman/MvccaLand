import React, { useEffect, useRef } from 'react';
import {
  ISLAND_SIZE,
  LUNA_PARK_POS,
  POND_CENTER,
  POND_RADIUS,
  RISO_ZONE_POS,
  ROAD_PATHS,
  SCHOOL_POS,
  islandCoastRadius,
} from '../world/terrainMath';
import { CrystalState } from '../types/config';

interface Props {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  crystals: CrystalState;
  isNight: boolean;
  onOpenMap: () => void;
}

const CRYSTAL_COORDS: [number, number, number][] = [
  [1, 54, -18],
  [2, -76, 78],
  [3, 24, -66],
];

export const Minimap: React.FC<Props> = ({
  playerX,
  playerZ,
  playerYaw,
  crystals,
  isNight,
  onOpenMap,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const toMap = (wx: number, wz: number): [number, number] => [
      ((wx + ISLAND_SIZE / 2) / ISLAND_SIZE) * size,
      ((wz + ISLAND_SIZE / 2) / ISLAND_SIZE) * size,
    ];

    ctx.fillStyle = isNight ? '#162D47' : '#5BA7C7';
    ctx.fillRect(0, 0, size, size);

    // Island polygon
    ctx.beginPath();
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const r = islandCoastRadius(a);
      const [mx, my] = toMap(Math.cos(a) * r, Math.sin(a) * r);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.closePath();
    ctx.fillStyle = isNight ? '#243038' : '#E6F2DC';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#EFE0BE';
    ctx.stroke();

    // Pond
    const [px, py] = toMap(POND_CENTER.x, POND_CENTER.z);
    ctx.beginPath();
    ctx.arc(px, py, (POND_RADIUS / ISLAND_SIZE) * size, 0, Math.PI * 2);
    ctx.fillStyle = '#4CA6C8';
    ctx.fill();

    // Roads
    ctx.strokeStyle = '#181818';
    ctx.lineWidth = 2;
    for (const road of ROAD_PATHS) {
      ctx.beginPath();
      road.points.forEach((pt, idx) => {
        const [rx, ry] = toMap(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      if (road.closed) ctx.closePath();
      ctx.stroke();
    }

    // Landmarks
    const [sx, sy] = toMap(SCHOOL_POS.x, SCHOOL_POS.z);
    ctx.fillStyle = '#E85D4A';
    ctx.fillRect(sx - 5, sy - 5, 10, 10);

    const [lx, ly] = toMap(LUNA_PARK_POS.x, LUNA_PARK_POS.z);
    ctx.fillStyle = '#FFB511';
    ctx.fillRect(lx - 4, ly - 4, 8, 8);

    const [rxPos, ryPos] = toMap(RISO_ZONE_POS.x, RISO_ZONE_POS.z);
    ctx.fillStyle = '#FF48B0';
    ctx.fillRect(rxPos - 4, ryPos - 4, 8, 8);

    // Uncollected crystals
    for (const [id, cx, cz] of CRYSTAL_COORDS) {
      if (crystals.collectedIds.includes(id)) continue;
      const [mx, my] = toMap(cx, cz);
      ctx.fillStyle = '#0078BF';
      ctx.fillRect(mx - 2.5, my - 2.5, 5, 5);
    }

    // Player arrow
    const [ux, uy] = toMap(playerX, playerZ);
    ctx.save();
    ctx.translate(ux, uy);
    ctx.rotate(-playerYaw + Math.PI);
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fillStyle = '#FF48B0';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#181818';
    ctx.stroke();
    ctx.restore();
  }, [playerX, playerZ, playerYaw, crystals, isNight]);

  return (
    <button
      type="button"
      onClick={onOpenMap}
      aria-label="Apri mappa radar grande"
      className="riso-box-blue p-1.5 text-left pointer-events-auto cursor-pointer group"
    >
      <canvas ref={canvasRef} width={132} height={132} className="block" />
      <div className="px-0.5 pt-1 flex items-center justify-between gap-3 text-[10px] font-extrabold uppercase">
        <span>Chiusi</span>
        <span className="text-[#FF48B0] group-hover:underline">Mappa</span>
      </div>
    </button>
  );
};
