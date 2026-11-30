import React, { useEffect, useRef } from 'react';
import { X, Navigation } from 'lucide-react';
import {
  CRYSTAL_COORDS,
  ISLAND_SIZE,
  LUNA_PARK_POS,
  PARKING_POS,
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
  GOKART_ZONE_CENTER,
} from '../world/gokartTrack';
import { CrystalState, MvccaConfig, ThemeStyle } from '../types/config';
import { GAMES_LIST, getGameDisplayTitle, getGameDisplayZone } from '../games/registry';

interface Props {
  themeStyle: ThemeStyle;
  config: MvccaConfig;
  playerX: number;
  playerZ: number;
  crystals: CrystalState;
  onAirliftTo: (x: number, z: number, yaw?: number) => void;
  onClose: () => void;
}

export const MapModal: React.FC<Props> = ({
  themeStyle,
  config,
  playerX,
  playerZ,
  crystals,
  onAirliftTo,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mapSize = 380;
  const isRiso = themeStyle === 'riso';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const toMap = (wx: number, wz: number): [number, number] => [
      ((wx + ISLAND_SIZE / 2) / ISLAND_SIZE) * mapSize,
      ((wz + ISLAND_SIZE / 2) / ISLAND_SIZE) * mapSize,
    ];

    ctx.fillStyle = isRiso ? '#F6F2E9' : '#40A6BE';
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
    ctx.fillStyle = isRiso ? '#E5F0DC' : '#7FB069';
    ctx.fill();
    ctx.lineWidth = isRiso ? 3 : 5;
    ctx.strokeStyle = isRiso ? '#181818' : '#E2C994';
    ctx.stroke();

    // Wheat regions
    const [wx1, wy1] = toMap(-82, 80);
    ctx.fillStyle = isRiso ? 'rgba(255, 181, 17, 0.5)' : 'rgba(230, 195, 106, 0.72)';
    ctx.fillRect(wx1 - 24, wy1 - 20, 48, 40);

    // Pond
    const [px, py] = toMap(POND_CENTER.x, POND_CENTER.z);
    ctx.beginPath();
    ctx.arc(px, py, (POND_RADIUS / ISLAND_SIZE) * mapSize, 0, Math.PI * 2);
    ctx.fillStyle = isRiso ? '#0078BF' : '#28B8C9';
    ctx.fill();
    ctx.strokeStyle = isRiso ? '#181818' : '#FFFFFF';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Underground Tunnels
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = isRiso ? '#0078BF' : '#F5D26B';
    ctx.lineWidth = 3;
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

    // Roads + Go-Kart Peninsula Connector & 1000m Track
    ctx.strokeStyle = isRiso ? '#181818' : '#3F3D39';
    ctx.lineWidth = 3.5;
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
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    GOKART_TRACK_SAMPLES.forEach((pt, idx) => {
      if (idx % 2 !== 0) return;
      const [rx, ry] = toMap(pt.x, pt.z);
      if (idx === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    });
    ctx.closePath();
    ctx.stroke();

    // Checkered Start/Finish tick
    const [gx, gy] = toMap(GOKART_START_GATE.x, GOKART_START_GATE.z);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(gx - 3, gy - 5, 6, 10);
    ctx.strokeStyle = '#181818';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(gx - 3, gy - 5, 6, 10);

    // Labels
    ctx.font = '800 10px "PP Mori", Manrope, sans-serif';
    ctx.textAlign = 'center';

    const drawMarker = (x: number, z: number, color: string, label: string) => {
      const [mx, my] = toMap(x, z);
      ctx.fillStyle = color;
      ctx.fillRect(mx - 7, my - 7, 14, 14);
      ctx.strokeStyle = isRiso ? '#181818' : '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.strokeRect(mx - 7, my - 7, 14, 14);
      ctx.fillStyle = isRiso ? '#181818' : '#FFFFFF';
      ctx.fillText(label, mx, my - 11);
    };

    drawMarker(GOKART_ZONE_CENTER.x, GOKART_ZONE_CENTER.z, '#FF48B0', 'PISTA GO-KART 1000m');
    drawMarker(SCHOOL_POS.x, SCHOOL_POS.z, '#E85D4A', 'IIS VALDICHIANA');
    drawMarker(LUNA_PARK_POS.x, LUNA_PARK_POS.z, '#FFB511', 'LUNA PARK');
    drawMarker(
      RISO_ZONE_POS.x,
      RISO_ZONE_POS.z,
      isRiso ? '#FF48B0' : '#3B8BC4',
      isRiso ? 'RISOGRAPH' : 'ATELIER GRAFICO'
    );
    drawMarker(PIANO_ZONE_POS.x, PIANO_ZONE_POS.z, '#4DB870', 'PIANO 3D');
    drawMarker(POND_CENTER.x, POND_CENTER.z, '#0078BF', 'LAGHETTO');

    // Crystals
    for (const [id, cx, cz] of CRYSTAL_COORDS) {
      if (crystals.collectedIds.includes(id)) continue;
      const [mx, my] = toMap(cx, cz);
      ctx.fillStyle = '#0078BF';
      ctx.fillRect(mx - 4, my - 4, 8, 8);
    }

    // Player Marker
    const [ux, uy] = toMap(playerX, playerZ);
    ctx.beginPath();
    ctx.arc(ux, uy, 7, 0, Math.PI * 2);
    ctx.fillStyle = isRiso ? '#FF48B0' : '#E85D4A';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = isRiso ? '#181818' : '#FFFFFF';
    ctx.stroke();
  }, [playerX, playerZ, crystals, isRiso]);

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
        className={`${isRiso ? 'riso-box-blue' : 'riso-box rounded-2xl'} w-full max-w-3xl p-6`}
      >
        <div
          className={`flex items-start justify-between gap-4 pb-3 ${
            isRiso
              ? 'border-b-2 border-[#181818] dark:border-[#FAF7F0]'
              : 'border-b border-[#181818]/15 dark:border-white/15'
          }`}
        >
          <div>
            <p
              className={`text-xs font-extrabold uppercase tracking-wider ${
                isRiso ? 'text-[#0078BF]' : 'text-[#E85D4A]'
              }`}
            >
              CLICCA SULLA MAPPA PER CHIAMARE L’ELICOTTERO MVCCA
            </p>
            <h2 className="text-2xl font-extrabold">
              {isRiso ? 'Planimetria Riso · Chiusi' : 'Mappa Valle di Chiusi'}
            </h2>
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
            className={`w-full max-w-[380px] aspect-square cursor-crosshair ${
              isRiso ? 'border-2 border-[#181818]' : 'rounded-xl border border-black/15 shadow-inner'
            }`}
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

            <button
              type="button"
              data-testid="map-airlift-gokart"
              onClick={() => {
                onAirliftTo(10, -182, Math.PI / 2);
                onClose();
              }}
              className="riso-btn-pink w-full px-3 py-2 text-left text-xs font-extrabold flex items-center justify-between"
            >
              <span>🏎️ Pista Go-Kart 1000m · Penisola Nord</span>
              <Navigation className="h-3.5 w-3.5" />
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
                  <div className="font-extrabold">{getGameDisplayTitle(g, themeStyle)}</div>
                  <div className="text-[11px] opacity-75">{getGameDisplayZone(g, themeStyle)}</div>
                </div>
                <span
                  className={`w-3 h-3 shrink-0 ${
                    isRiso ? 'border border-[#181818]' : 'rounded-full border border-black/20'
                  }`}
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
