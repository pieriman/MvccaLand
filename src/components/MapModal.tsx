import React, { useEffect, useRef } from 'react';
import { X, Navigation } from 'lucide-react';
import {
  ISLAND_SIZE,
  LUNA_PARK_POS,
  PARKING_POS,
  POND_CENTER,
  POND_RADIUS,
  RISO_ZONE_POS,
  ROAD_PATHS,
  SCHOOL_POS,
  islandCoastRadius,
} from '../world/terrainMath';
import { CrystalState, MvccaConfig } from '../types/config';
import { GAMES_LIST } from '../games/registry';

interface Props {
  config: MvccaConfig;
  playerX: number;
  playerZ: number;
  crystals: CrystalState;
  onAirliftTo: (x: number, z: number) => void;
  onClose: () => void;
}

export const MapModal: React.FC<Props> = ({
  config,
  playerX,
  playerZ,
  crystals,
  onAirliftTo,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapSize = 380;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const toMap = (wx: number, wz: number): [number, number] => [
      ((wx + ISLAND_SIZE / 2) / ISLAND_SIZE) * mapSize,
      ((wz + ISLAND_SIZE / 2) / ISLAND_SIZE) * mapSize,
    ];

    ctx.fillStyle = '#5BA7C7';
    ctx.fillRect(0, 0, mapSize, mapSize);

    // Island outline
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const a = (i / 80) * Math.PI * 2;
      const r = islandCoastRadius(a);
      const [mx, my] = toMap(Math.cos(a) * r, Math.sin(a) * r);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.closePath();
    ctx.fillStyle = '#E6F2DC';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#EFE0BE';
    ctx.stroke();

    // Wheat regions
    const [wx1, wy1] = toMap(-56, 62);
    ctx.fillStyle = 'rgba(255, 181, 17, 0.45)';
    ctx.fillRect(wx1 - 24, wy1 - 20, 48, 40);

    // Pond
    const [px, py] = toMap(POND_CENTER.x, POND_CENTER.z);
    ctx.beginPath();
    ctx.arc(px, py, (POND_RADIUS / ISLAND_SIZE) * mapSize, 0, Math.PI * 2);
    ctx.fillStyle = '#4CA6C8';
    ctx.fill();
    ctx.strokeStyle = '#181818';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Roads
    ctx.strokeStyle = '#181818';
    ctx.lineWidth = 4;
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

    // Labels
    ctx.font = '800 11px Manrope, sans-serif';
    ctx.textAlign = 'center';

    const drawMarker = (x: number, z: number, color: string, label: string) => {
      const [mx, my] = toMap(x, z);
      ctx.fillStyle = color;
      ctx.fillRect(mx - 8, my - 8, 16, 16);
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = 2;
      ctx.strokeRect(mx - 8, my - 8, 16, 16);
      ctx.fillStyle = '#181818';
      ctx.fillText(label, mx, my - 12);
    };

    drawMarker(SCHOOL_POS.x, SCHOOL_POS.z, '#E85D4A', 'IIS VALDICHIANA');
    drawMarker(LUNA_PARK_POS.x, LUNA_PARK_POS.z, '#FFB511', 'LUNA PARK');
    drawMarker(RISO_ZONE_POS.x, RISO_ZONE_POS.z, '#FF48B0', 'RISOGRAPH');
    drawMarker(POND_CENTER.x, POND_CENTER.z, '#0078BF', 'LAGHETTO');

    // Crystals
    const crystalCoords: [number, number, number][] = [
      [1, 54, -18],
      [2, -76, 78],
      [3, 24, -66],
    ];
    for (const [id, cx, cz] of crystalCoords) {
      if (crystals.collectedIds.includes(id)) continue;
      const [mx, my] = toMap(cx, cz);
      ctx.fillStyle = '#0078BF';
      ctx.fillRect(mx - 4, my - 4, 8, 8);
    }

    // Player Marker
    const [ux, uy] = toMap(playerX, playerZ);
    ctx.beginPath();
    ctx.arc(ux, uy, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#FF48B0';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#181818';
    ctx.stroke();
  }, [playerX, playerZ, crystals]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const wx = nx * ISLAND_SIZE - ISLAND_SIZE / 2;
    const wz = ny * ISLAND_SIZE - ISLAND_SIZE / 2;
    onAirliftTo(wx, wz);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mappa Isola di Chiusi e Trasporto Elicottero"
        className="riso-box-blue w-full max-w-3xl p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b-2 border-[#181818] dark:border-[#FAF7F0] pb-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#0078BF]">
              CLICCA SULLA MAPPA PER CHIAMARE L’ELICOTTERO MVCCA
            </p>
            <h2 className="text-2xl font-extrabold">Mappa di MVCCA Land (Chiusi)</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi Mappa"
            className="riso-btn px-3 py-1.5 text-sm font-bold"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 md:grid-cols-[380px_1fr] gap-5 items-start">
          <canvas
            ref={canvasRef}
            width={mapSize}
            height={mapSize}
            onClick={handleCanvasClick}
            className="w-full max-w-[380px] aspect-square border-2 border-[#181818] cursor-crosshair"
          />

          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            <p className="text-xs font-extrabold uppercase tracking-wider opacity-75">
              Volo Rapido Elicottero
            </p>
            <button
              type="button"
              onClick={() => {
                onAirliftTo(PARKING_POS.x, PARKING_POS.z + 6);
                onClose();
              }}
              className="riso-btn w-full px-3 py-2 text-left text-xs font-extrabold flex items-center justify-between"
            >
              <span>IIS Valdichiana · Parcheggio Scuola</span>
              <Navigation className="h-3.5 w-3.5 text-[#E85D4A]" />
            </button>

            {GAMES_LIST.filter((g) => config.gamesEnabled[g.id]).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  onAirliftTo(g.coords.x, g.coords.z);
                  onClose();
                }}
                className="riso-btn w-full px-3 py-2 text-left text-xs font-bold flex items-center justify-between gap-2"
              >
                <div>
                  <div className="font-extrabold">{g.title}</div>
                  <div className="text-[11px] opacity-75">{g.zone}</div>
                </div>
                <span
                  className="w-3 h-3 border border-[#181818] shrink-0"
                  style={{ backgroundColor: g.accent }}
                />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
