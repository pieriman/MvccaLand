import React, { useEffect, useRef } from 'react';
import {
  CRYSTAL_COORDS,
  ISLAND_SIZE,
  LUNA_PARK_POS,
  PIANO_ZONE_POS,
  POND_CENTER,
  POND_RADIUS,
  RISO_ZONE_POS,
  ROAD_PATHS,
  SCHOOL_POS,
  TUNNEL_PATHS,
  islandCoastRadius,
} from '../world/terrainMath';
import {
  GOKART_CONNECTOR_POINTS,
  GOKART_START_GATE,
  GOKART_TRACK_SAMPLES,
} from '../world/gokartTrack';
import { CrystalState, ThemeStyle } from '../types/config';

interface Props {
  themeStyle: ThemeStyle;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  crystals: CrystalState;
  isNight: boolean;
  onOpenMap: () => void;
}

export const Minimap: React.FC<Props> = ({
  themeStyle,
  playerX,
  playerZ,
  playerYaw,
  crystals,
  isNight,
  onOpenMap,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isRiso = themeStyle === 'riso';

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

    if (isRiso) {
      ctx.fillStyle = isNight ? '#152436' : '#F6F2E9';
    } else {
      ctx.fillStyle = isNight ? '#162D47' : '#3DA5BC';
    }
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
    ctx.fillStyle = isRiso
      ? isNight
        ? '#222836'
        : '#E5F0DC'
      : isNight
        ? '#233229'
        : '#7FB069';
    ctx.fill();
    ctx.lineWidth = isRiso ? 1.8 : 2.5;
    ctx.strokeStyle = isRiso ? '#181818' : '#E2C994';
    ctx.stroke();

    // Pond
    const [px, py] = toMap(POND_CENTER.x, POND_CENTER.z);
    ctx.beginPath();
    ctx.arc(px, py, (POND_RADIUS / ISLAND_SIZE) * size, 0, Math.PI * 2);
    ctx.fillStyle = isRiso ? '#0078BF' : '#28B8C9';
    ctx.fill();

    // Underground Tunnels (dashed lines)
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = isRiso ? '#0078BF' : '#F5D26B';
    ctx.lineWidth = 1.6;
    for (const tun of TUNNEL_PATHS) {
      ctx.beginPath();
      tun.points.forEach((pt, idx) => {
        const [rx, ry] = toMap(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      ctx.stroke();
    }
    ctx.restore();

    // Surface Roads + Go-Kart Peninsula Connector & 1000m Track
    ctx.strokeStyle = isRiso ? '#181818' : '#3F3D39';
    ctx.lineWidth = 1.8;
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

    ctx.beginPath();
    GOKART_CONNECTOR_POINTS.forEach((pt, idx) => {
      const [rx, ry] = toMap(pt.x, pt.z);
      if (idx === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    });
    ctx.stroke();

    ctx.strokeStyle = isRiso ? '#FF48B0' : '#E85D4A';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    GOKART_TRACK_SAMPLES.forEach((pt, idx) => {
      if (idx % 3 !== 0) return;
      const [rx, ry] = toMap(pt.x, pt.z);
      if (idx === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    });
    ctx.closePath();
    ctx.stroke();

    const [gx, gy] = toMap(GOKART_START_GATE.x, GOKART_START_GATE.z);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(gx - 2, gy - 3, 4, 6);
    ctx.strokeStyle = '#181818';
    ctx.lineWidth = 1;
    ctx.strokeRect(gx - 2, gy - 3, 4, 6);

    // Landmarks
    const [sx, sy] = toMap(SCHOOL_POS.x, SCHOOL_POS.z);
    ctx.fillStyle = '#E85D4A';
    ctx.fillRect(sx - 4.5, sy - 4.5, 9, 9);

    const [lx, ly] = toMap(LUNA_PARK_POS.x, LUNA_PARK_POS.z);
    ctx.fillStyle = '#FFB511';
    ctx.fillRect(lx - 4, ly - 4, 8, 8);

    const [rxPos, ryPos] = toMap(RISO_ZONE_POS.x, RISO_ZONE_POS.z);
    ctx.fillStyle = isRiso ? '#FF48B0' : '#3B8BC4';
    ctx.fillRect(rxPos - 4, ryPos - 4, 8, 8);

    const [pxPiano, pyPiano] = toMap(PIANO_ZONE_POS.x, PIANO_ZONE_POS.z);
    ctx.fillStyle = '#4DB870';
    ctx.fillRect(pxPiano - 3.5, pyPiano - 3.5, 7, 7);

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
    ctx.fillStyle = isRiso ? '#FF48B0' : '#E85D4A';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = isRiso ? '#181818' : '#FFFFFF';
    ctx.stroke();
    ctx.restore();
  }, [playerX, playerZ, playerYaw, crystals, isNight, isRiso]);

  return (
    <button
      type="button"
      onClick={onOpenMap}
      aria-label="Apri mappa radar grande"
      className={`${
        isRiso ? 'riso-box-blue p-1.5' : 'riso-box p-2 rounded-2xl'
      } text-left pointer-events-auto cursor-pointer group`}
    >
      <canvas
        ref={canvasRef}
        width={132}
        height={132}
        className={`block w-[108px] h-[108px] sm:w-[132px] sm:h-[132px] ${isRiso ? '' : 'rounded-xl'}`}
      />
      <div className="px-0.5 pt-1 flex items-center justify-between gap-3 text-[10px] font-extrabold uppercase">
        <span>{isRiso ? 'Planimetria' : 'Chiusi'}</span>
        <span
          className={`${
            isRiso ? 'text-[#FF48B0]' : 'text-[#E85D4A]'
          } group-hover:underline`}
        >
          {isRiso ? 'Mappa Riso' : 'Mappa Valle'}
        </span>
      </div>
    </button>
  );
};
