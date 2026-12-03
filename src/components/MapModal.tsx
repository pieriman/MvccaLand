import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Navigation } from 'lucide-react';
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
import {
  ISLAND_ATTRACTIONS,
  IslandAttraction,
  getAttractionDisplayName,
  getAttractionDisplayZone,
} from '../world/islandAttractions';
import { CrystalState, MvccaConfig, ThemeStyle } from '../types/config';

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
  const [hoveredAttraction, setHoveredAttraction] = useState<IslandAttraction | null>(null);

  const visibleAttractions = useMemo(
    () =>
      ISLAND_ATTRACTIONS.filter((attr) => {
        if (attr.gameId && config.gamesEnabled[attr.gameId] === false) return false;
        return true;
      }),
    [config.gamesEnabled]
  );

  const toMap = (wx: number, wz: number): [number, number] => [
    ((wx + ISLAND_SIZE / 2) / ISLAND_SIZE) * mapSize,
    ((wz + ISLAND_SIZE / 2) / ISLAND_SIZE) * mapSize,
  ];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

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

    // Panoramic Sea Bridge Arc (distinct structural slab + guardrails over water)
    if (BRIDGE_PATH_SAMPLES.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      BRIDGE_PATH_SAMPLES.forEach((pt, idx) => {
        const [rx, ry] = toMap(pt.x, pt.z);
        if (idx === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      });
      ctx.strokeStyle = isRiso ? '#FF48B0' : '#E85D4A';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = isRiso ? '#FAF7F0' : '#EAE4D8';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.restore();
    }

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

    // Draw North Sea Monolith silhouette behind marker
    {
      const [bxRaw, byRaw] = toMap(BLOCCO_MONOLITH_POS.x, BLOCCO_MONOLITH_POS.z);
      const bx = Math.max(18, Math.min(mapSize - 18, bxRaw));
      const by = Math.max(9, Math.min(mapSize - 9, byRaw));
      ctx.fillStyle = '#FFB511';
      ctx.fillRect(bx - 12, by - 4, 24, 8);
      ctx.strokeStyle = '#181818';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(bx - 12, by - 4, 24, 8);
    }

    // Draw EVERY attraction marker (interactive clickable points)
    for (const attr of visibleAttractions) {
      const [mxRaw, myRaw] = toMap(attr.coords.x, attr.coords.z);
      const mx = Math.max(10, Math.min(mapSize - 10, mxRaw));
      const my = Math.max(10, Math.min(mapSize - 10, myRaw));
      const isHovered = hoveredAttraction?.id === attr.id;
      const isCollectedCrystal =
        attr.crystalId !== undefined && crystals.collectedIds.includes(attr.crystalId);

      if (attr.category === 'crystal') {
        ctx.save();
        ctx.translate(mx, my);
        ctx.rotate(Math.PI / 4);
        const r = isHovered ? 6.5 : 4.5;
        ctx.fillStyle = isCollectedCrystal ? '#4DB870' : '#0078BF';
        ctx.fillRect(-r, -r, r * 2, r * 2);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = isRiso ? '#181818' : '#FFFFFF';
        ctx.strokeRect(-r, -r, r * 2, r * 2);
        ctx.restore();
      } else if (attr.category === 'tunnel') {
        const r = isHovered ? 7 : 5;
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fillStyle = '#1E242E';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#F5D26B';
        ctx.stroke();
      } else {
        const half = isHovered ? 7.5 : attr.category === 'hub' || attr.category === 'landmark' ? 6 : 4.8;
        ctx.fillStyle = attr.color;
        if (isRiso) {
          ctx.fillRect(mx - half, my - half, half * 2, half * 2);
          ctx.strokeStyle = isHovered ? '#FF48B0' : '#181818';
          ctx.lineWidth = isHovered ? 2.5 : 1.6;
          ctx.strokeRect(mx - half, my - half, half * 2, half * 2);
        } else {
          ctx.beginPath();
          ctx.arc(mx, my, half, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = isHovered ? 2.5 : 1.6;
          ctx.stroke();
        }
      }
    }

    // Crisp Major Zone Labels (kept legible without overlapping nearby icons/tunnels)
    ctx.font = '800 8.5px "PP Mori", Manrope, sans-serif';
    ctx.textAlign = 'center';
    const zoneCaptions: { x: number; z: number; label: string; dy?: number }[] = [
      { x: 0, z: -412, label: 'BLOCCO CREATIVO', dy: 16 },
      { x: 0, z: -226, label: 'GO-KART 1000m', dy: -11 },
      { x: 0, z: -46, label: 'SCUOLA / MUSEO', dy: -16 },
      { x: 108, z: -32, label: 'LAGHETTO', dy: 20 },
      { x: 186, z: 146, label: 'PONTE SUL MARE', dy: -14 },
      { x: 102, z: 98, label: 'LUNA PARK & RUOTA', dy: -26 },
      { x: -120, z: 14, label: isRiso ? 'RISOGRAPH & A' : 'MONUMENTO & A', dy: -14 },
      { x: -70, z: 106, label: 'OMNICHORD & PIANO', dy: -14 },
    ];
    for (const cap of zoneCaptions) {
      const [lxRaw, lyRaw] = toMap(cap.x, cap.z);
      const tw = ctx.measureText(cap.label).width + 6;
      const lx = Math.max(tw / 2 + 4, Math.min(mapSize - tw / 2 - 4, lxRaw));
      const ty = Math.max(12, Math.min(mapSize - 6, lyRaw + (cap.dy ?? -11)));
      ctx.fillStyle = isRiso ? 'rgba(246, 242, 233, 0.88)' : 'rgba(24, 24, 24, 0.78)';
      ctx.fillRect(lx - tw / 2, ty - 8, tw, 10.5);
      ctx.fillStyle = isRiso ? '#181818' : '#FFFFFF';
      ctx.fillText(cap.label, lx, ty);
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
  }, [playerX, playerZ, crystals, isRiso, visibleAttractions, hoveredAttraction]);

  const findNearestMarker = (canvasX: number, canvasY: number): IslandAttraction | null => {
    let best: IslandAttraction | null = null;
    let bestDist = 14;
    for (const attr of visibleAttractions) {
      const [mxRaw, myRaw] = toMap(attr.coords.x, attr.coords.z);
      const mx = Math.max(10, Math.min(mapSize - 10, mxRaw));
      const my = Math.max(10, Math.min(mapSize - 10, myRaw));
      const d = Math.hypot(canvasX - mx, canvasY - my);
      if (d < bestDist) {
        bestDist = d;
        best = attr;
      }
    }
    return best;
  };

  const handleCanvasMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * mapSize;
    const cy = ((e.clientY - rect.top) / rect.height) * mapSize;
    const hit = findNearestMarker(cx, cy);
    setHoveredAttraction((prev) => (prev?.id === hit?.id ? prev : hit));
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / rect.width) * mapSize;
    const cy = ((e.clientY - rect.top) / rect.height) * mapSize;
    const hit = findNearestMarker(cx, cy);
    if (hit) {
      onAirliftTo(hit.airliftTarget.x, hit.airliftTarget.z, hit.airliftTarget.yaw);
      onClose();
      return;
    }

    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const wx = nx * ISLAND_SIZE - ISLAND_SIZE / 2;
    const wz = ny * ISLAND_SIZE - ISLAND_SIZE / 2;
    onAirliftTo(wx, wz);
    onClose();
  };

  const jumpToAttraction = (attr: IslandAttraction) => {
    onAirliftTo(attr.airliftTarget.x, attr.airliftTarget.z, attr.airliftTarget.yaw);
    onClose();
  };

  const primaryLandmarks = visibleAttractions.filter(
    (a) => a.category === 'hub' || a.category === 'landmark'
  );
  const gamesAttractions = visibleAttractions.filter((a) => a.category === 'game');
  const crystalAttractions = visibleAttractions.filter((a) => a.category === 'crystal');
  const tunnelAttractions = visibleAttractions.filter((a) => a.category === 'tunnel');

  const renderAttractionButton = (attr: IslandAttraction) => {
    const isCollected =
      attr.crystalId !== undefined && crystals.collectedIds.includes(attr.crystalId);
    return (
      <button
        key={attr.id}
        type="button"
        data-testid={`map-airlift-${attr.id}`}
        onClick={() => jumpToAttraction(attr)}
        onMouseEnter={() => setHoveredAttraction(attr)}
        onMouseLeave={() => setHoveredAttraction(null)}
        className="riso-btn w-full px-3 py-2 text-left text-xs font-bold flex items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-sm shrink-0" aria-hidden="true">
            {attr.icon}
          </span>
          <div className="min-w-0">
            <div className="font-extrabold truncate">
              {getAttractionDisplayName(attr, themeStyle)}
              {isCollected ? ' ✓' : ''}
            </div>
            <div className="text-[11px] opacity-75 truncate">
              {getAttractionDisplayZone(attr, themeStyle)}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`w-2.5 h-2.5 ${
              isRiso ? 'border border-[#181818]' : 'rounded-full border border-black/20'
            }`}
            style={{ backgroundColor: attr.color }}
          />
          <Navigation className="h-3.5 w-3.5 opacity-75" />
        </div>
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mappa Isola di Chiusi e Trasporto Elicottero"
        className={`${isRiso ? 'riso-box-blue' : 'riso-box rounded-2xl'} w-full max-w-3xl p-5 sm:p-6`}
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
              CLICCA UN PUNTO SULLA MAPPA O IN LISTA PER VOLARE CON L’ELICOTTERO MVCCA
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
          <div className="space-y-2">
            <canvas
              ref={canvasRef}
              width={mapSize}
              height={mapSize}
              data-testid="map-radar-canvas"
              onMouseMove={handleCanvasMove}
              onMouseLeave={() => setHoveredAttraction(null)}
              onClick={handleCanvasClick}
              className={`w-full max-w-[380px] aspect-square cursor-pointer ${
                isRiso ? 'border-2 border-[#181818]' : 'rounded-xl border border-black/15 shadow-inner'
              }`}
            />
            <div className="min-h-[24px] text-xs font-extrabold flex items-center justify-between px-1">
              {hoveredAttraction ? (
                <span data-testid="map-hover-label" className="text-[#0078BF]">
                  {hoveredAttraction.icon} {getAttractionDisplayName(hoveredAttraction, themeStyle)} — Clicca per volare qui
                </span>
              ) : (
                <span className="opacity-65">
                  Passa sopra un’icona o clicca qualsiasi punto dell’isola
                </span>
              )}
            </div>
          </div>

          <div
            data-testid="map-attractions-list"
            className="space-y-3 max-h-[404px] overflow-y-auto pr-1"
          >
            <div className="space-y-1.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider opacity-75">
                Punti Principali & Luoghi
              </p>
              {primaryLandmarks.map(renderAttractionButton)}
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider opacity-75">
                Minigiochi & Strumenti
              </p>
              {gamesAttractions.map(renderAttractionButton)}
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider opacity-75">
                3 Cristalli Indizi A ({crystals.collectedIds.length}/3)
              </p>
              {crystalAttractions.map(renderAttractionButton)}
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider opacity-75">
                Ingressi Tunnel Collina
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {tunnelAttractions.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    data-testid={`map-airlift-${t.id}`}
                    onClick={() => jumpToAttraction(t)}
                    onMouseEnter={() => setHoveredAttraction(t)}
                    onMouseLeave={() => setHoveredAttraction(null)}
                    className="riso-btn px-2.5 py-2 text-left text-[11px] font-extrabold flex items-center justify-between gap-1"
                  >
                    <span className="truncate">
                      {t.icon} {t.name.replace('Ingresso ', '')}
                    </span>
                    <Navigation className="h-3 w-3 shrink-0 opacity-75" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
