import React, { useEffect, useRef } from 'react';
import {
  BLOCCO_MONOLITH_POS,
  BRIDGE_PATH_SAMPLES,
  ISLAND_SIZE,
  POND_CENTER,
  POND_RADIUS,
  ROAD_PATHS,
  TUNNEL_PATHS,
  islandCoastRadius,
} from '../world/terrainMath';
import {
  GOKART_CONNECTOR_POINTS,
  GOKART_START_GATE,
  GOKART_TRACK_SAMPLES,
} from '../world/gokartTrack';
import { ISLAND_ATTRACTIONS } from '../world/islandAttractions';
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

    // Panoramic Sea Bridge Arc
    if (BRIDGE_PATH_SAMPLES.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.beginPath();
      BRIDGE_PATH_SAMPLES.forEach((pt, idx) => {
        const [rx, ry] = toMap(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      ctx.strokeStyle = isRiso ? '#FF48B0' : '#E85D4A';
      ctx.lineWidth = 3.4;
      ctx.stroke();
      ctx.strokeStyle = isRiso ? '#FAF7F0' : '#EAE4D8';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }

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

    // North Sea Yellow Monolith Block
    {
      const [bxRaw, byRaw] = toMap(BLOCCO_MONOLITH_POS.x, BLOCCO_MONOLITH_POS.z);
      const bx = Math.max(7, Math.min(size - 7, bxRaw));
      const by = Math.max(4, Math.min(size - 4, byRaw));
      ctx.fillStyle = '#FFB511';
      ctx.fillRect(bx - 5, by - 2, 10, 4);
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx - 5, by - 2, 10, 4);
    }

    // All Attractions Markers
    for (const attr of ISLAND_ATTRACTIONS) {
      if (attr.crystalId !== undefined && crystals.collectedIds.includes(attr.crystalId)) {
        continue;
      }
      const [mxRaw, myRaw] = toMap(attr.coords.x, attr.coords.z);
      const mx = Math.max(4, Math.min(size - 4, mxRaw));
      const my = Math.max(4, Math.min(size - 4, myRaw));
      if (attr.category === 'crystal') {
        ctx.fillStyle = '#0078BF';
        ctx.fillRect(mx - 2.3, my - 2.3, 4.6, 4.6);
      } else if (attr.category === 'tunnel') {
        ctx.fillStyle = '#F5D26B';
        ctx.fillRect(mx - 2, my - 2, 4, 4);
      } else if (attr.category === 'hub' || attr.category === 'landmark') {
        ctx.fillStyle = attr.color;
        ctx.fillRect(mx - 3.6, my - 3.6, 7.2, 7.2);
      } else {
        ctx.fillStyle = attr.color;
        ctx.fillRect(mx - 2.4, my - 2.4, 4.8, 4.8);
      }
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
        isRiso ? 'riso-box-blue p-1.5' : 'riso-box p-1.5 sm:p-2 rounded-2xl'
      } text-left pointer-events-auto cursor-pointer group shrink-0`}
    >
      <canvas
        ref={canvasRef}
        width={132}
        height={132}
        className={`block w-[94px] h-[94px] sm:w-[132px] sm:h-[132px] ${isRiso ? '' : 'rounded-xl'}`}
      />
      <div className="px-0.5 pt-1 flex items-center justify-between gap-1.5 sm:gap-3 text-[9px] sm:text-[10px] font-extrabold uppercase whitespace-nowrap">
        <span>{isRiso ? 'Planimetria' : 'Chiusi'}</span>
        <span
          className={`${
            isRiso ? 'text-[#FF48B0]' : 'text-[#E85D4A]'
          } group-hover:underline`}
        >
          {isRiso ? 'Mappa Riso' : 'Mappa'}
        </span>
      </div>
    </button>
  );
};
