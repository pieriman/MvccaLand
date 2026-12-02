import { GameId, ThemeStyle } from '../types/config';
import {
  CRYSTAL_COORDS,
  LUNA_PARK_POS,
  PARKING_POS,
  PIANO_ZONE_POS,
  POND_CENTER,
  RISO_ZONE_POS,
  SCHOOL_POS,
} from './terrainMath';
import { GOKART_START_GATE } from './gokartTrack';

export type AttractionCategory = 'hub' | 'game' | 'landmark' | 'crystal' | 'tunnel';

export interface IslandAttraction {
  id: string;
  name: string;
  rallyName?: string;
  zone: string;
  rallyZone?: string;
  icon: string;
  shortLabel: string;
  color: string;
  category: AttractionCategory;
  gameId?: GameId;
  crystalId?: number;
  coords: { x: number; z: number };
  airliftTarget: { x: number; z: number; yaw?: number };
}

export const ISLAND_ATTRACTIONS: IslandAttraction[] = [
  {
    id: 'school',
    name: 'Scuola / Ascensore Ultimo Piano',
    zone: 'Altopiano IIS Valdichiana (Museo)',
    icon: '🏫',
    shortLabel: 'SCUOLA',
    color: '#E85D4A',
    category: 'hub',
    coords: { x: SCHOOL_POS.x, z: SCHOOL_POS.z },
    airliftTarget: { x: PARKING_POS.x, z: PARKING_POS.z + 6, yaw: Math.PI },
  },
  {
    id: 'gokart',
    name: 'Pista Go-Kart (1000m)',
    zone: 'Penisola Nord · Start/Finish',
    icon: '🏎️',
    shortLabel: 'GO-KART',
    color: '#FF48B0',
    category: 'hub',
    coords: { x: GOKART_START_GATE.x, z: GOKART_START_GATE.z },
    airliftTarget: { x: 10, z: -182, yaw: Math.PI / 2 },
  },
  {
    id: 'ferris',
    name: 'Ruota Panoramica',
    zone: 'Luna Park Sud-Est',
    icon: '🎡',
    shortLabel: 'RUOTA',
    color: '#FFB511',
    category: 'landmark',
    coords: { x: LUNA_PARK_POS.x + 18, z: LUNA_PARK_POS.z - 15 },
    airliftTarget: { x: LUNA_PARK_POS.x + 7, z: LUNA_PARK_POS.z - 15, yaw: -Math.PI / 2 },
  },
  {
    id: 'omnichord',
    name: 'Omnichord Gigante & Piano 3D',
    zone: 'Prato Musicale Sud-Ovest',
    icon: '🎹',
    shortLabel: 'PIANO/OMNI',
    color: '#4DB870',
    category: 'game',
    gameId: 'omnichord',
    coords: { x: PIANO_ZONE_POS.x, z: PIANO_ZONE_POS.z },
    airliftTarget: { x: PIANO_ZONE_POS.x + 12, z: PIANO_ZONE_POS.z + 2.5 },
  },
  {
    id: 'bowling',
    name: 'Bowling Tipografico',
    rallyName: 'Bowling del Parco',
    zone: 'Luna Park Sud-Est',
    icon: '🎳',
    shortLabel: 'BOWLING',
    color: '#FF48B0',
    category: 'game',
    gameId: 'bowling',
    coords: { x: LUNA_PARK_POS.x - 4, z: LUNA_PARK_POS.z - 10.5 },
    airliftTarget: { x: LUNA_PARK_POS.x - 4, z: LUNA_PARK_POS.z - 10.5 },
  },
  {
    id: 'cans',
    name: 'Tiro ai Barattoli Riso',
    rallyName: 'Tiro ai Barattoli',
    zone: 'Luna Park Sud-Est',
    icon: '🥫',
    shortLabel: 'BARATTOLI',
    color: '#0078BF',
    category: 'game',
    gameId: 'cans',
    coords: { x: LUNA_PARK_POS.x + 10.5, z: LUNA_PARK_POS.z + 4 },
    airliftTarget: { x: LUNA_PARK_POS.x + 10.5, z: LUNA_PARK_POS.z + 4 },
  },
  {
    id: 'ghigliottina',
    name: 'La Ghigliottina',
    zone: 'Luna Park Sud-Est',
    icon: '🪓',
    shortLabel: 'GHIGLIOTTINA',
    color: '#FF48B0',
    category: 'game',
    gameId: 'ghigliottina',
    coords: { x: LUNA_PARK_POS.x - 18, z: LUNA_PARK_POS.z - 10 },
    airliftTarget: { x: LUNA_PARK_POS.x - 18, z: LUNA_PARK_POS.z - 10 },
  },
  {
    id: 'ruota',
    name: 'La Ruota del Brief',
    zone: 'Luna Park Sud-Est',
    icon: '🎯',
    shortLabel: 'RUOTA BRIEF',
    color: '#0078BF',
    category: 'game',
    gameId: 'ruota',
    coords: { x: LUNA_PARK_POS.x - 19, z: LUNA_PARK_POS.z + 8 },
    airliftTarget: { x: LUNA_PARK_POS.x - 19, z: LUNA_PARK_POS.z + 8 },
  },
  {
    id: 'chianine',
    name: 'Corsa delle Chianine',
    zone: 'Luna Park Sud-Est',
    icon: '🐄',
    shortLabel: 'CHIANINE',
    color: '#FFB511',
    category: 'game',
    gameId: 'chianine',
    coords: { x: LUNA_PARK_POS.x - 4, z: LUNA_PARK_POS.z + 20 },
    airliftTarget: { x: LUNA_PARK_POS.x - 4, z: LUNA_PARK_POS.z + 20 },
  },
  {
    id: 'slot',
    name: 'Slot Machine Creativa',
    zone: 'Luna Park Sud-Est',
    icon: '🎰',
    shortLabel: 'SLOT',
    color: '#E85D4A',
    category: 'game',
    gameId: 'slot',
    coords: { x: LUNA_PARK_POS.x + 13, z: LUNA_PARK_POS.z + 17 },
    airliftTarget: { x: LUNA_PARK_POS.x + 13, z: LUNA_PARK_POS.z + 17 },
  },
  {
    id: 'risograph',
    name: 'Grande Risograph & Terminale A',
    rallyName: 'Monumento Ovest & Terminale A',
    zone: 'Zona Stampa Ovest',
    rallyZone: 'Monumento Ovest',
    icon: '🖨️',
    shortLabel: 'RISO/A',
    color: '#FF48B0',
    category: 'game',
    gameId: 'enigma',
    coords: { x: RISO_ZONE_POS.x - 10, z: RISO_ZONE_POS.z },
    airliftTarget: { x: RISO_ZONE_POS.x - 18, z: RISO_ZONE_POS.z },
  },
  {
    id: 'ramp_ball',
    name: 'Rampa Acrobatica Ovest',
    zone: 'Piazza Acrobatica Ovest',
    icon: '🚀',
    shortLabel: 'RAMPA',
    color: '#FFB511',
    category: 'landmark',
    coords: { x: RISO_ZONE_POS.x + 12, z: RISO_ZONE_POS.z + 14 },
    airliftTarget: { x: RISO_ZONE_POS.x + 18, z: RISO_ZONE_POS.z + 18 },
  },
  {
    id: 'football',
    name: 'Campo da Calcio · Palla Gigante',
    zone: 'Prato Ovest · 2 Porte',
    icon: '⚽',
    shortLabel: 'CALCIO',
    color: '#4DB870',
    category: 'landmark',
    coords: { x: -105, z: -14 },
    airliftTarget: { x: -105, z: 6, yaw: Math.PI },
  },
  {
    id: 'pond',
    name: 'Laghetto delle Papere',
    zone: 'Parco Est & Ponte',
    icon: '🦆',
    shortLabel: 'LAGHETTO',
    color: '#0078BF',
    category: 'landmark',
    coords: { x: POND_CENTER.x, z: POND_CENTER.z },
    airliftTarget: { x: 70, z: POND_CENTER.z, yaw: -Math.PI / 2 },
  },
  ...CRYSTAL_COORDS.map(([id, cx, cz], idx) => ({
    id: `crystal_${id}`,
    name: `Cristallo Indizio A #${id}`,
    zone: idx === 0 ? 'Collina Est' : idx === 1 ? 'Campi di Grano Sud-Ovest' : 'Versante Nord-Est',
    icon: '💎',
    shortLabel: `A#${id}`,
    color: '#0078BF',
    category: 'crystal' as const,
    crystalId: id,
    coords: { x: cx, z: cz },
    airliftTarget: { x: cx, z: cz },
  })),
  {
    id: 'tunnel_n',
    name: 'Ingresso Tunnel Nord',
    zone: 'Galleria Sotto Scuola · Nord',
    icon: '🚇',
    shortLabel: 'T. NORD',
    color: '#3B8BC4',
    category: 'tunnel',
    coords: { x: 0, z: -98 },
    airliftTarget: { x: 0, z: -100, yaw: Math.PI },
  },
  {
    id: 'tunnel_s',
    name: 'Ingresso Tunnel Sud',
    zone: 'Galleria Sotto Scuola · Sud',
    icon: '🚇',
    shortLabel: 'T. SUD',
    color: '#3B8BC4',
    category: 'tunnel',
    coords: { x: 0, z: 6 },
    airliftTarget: { x: 0, z: 8, yaw: 0 },
  },
  {
    id: 'tunnel_e',
    name: 'Ingresso Tunnel Est',
    zone: 'Galleria Sotto Scuola · Est',
    icon: '🚇',
    shortLabel: 'T. EST',
    color: '#3B8BC4',
    category: 'tunnel',
    coords: { x: 56, z: -46 },
    airliftTarget: { x: 58, z: -46, yaw: Math.PI / 2 },
  },
  {
    id: 'tunnel_w',
    name: 'Ingresso Tunnel Ovest',
    zone: 'Galleria Sotto Scuola · Ovest',
    icon: '🚇',
    shortLabel: 'T. OVEST',
    color: '#3B8BC4',
    category: 'tunnel',
    coords: { x: -68, z: -46 },
    airliftTarget: { x: -70, z: -46, yaw: -Math.PI / 2 },
  },
];

export function getAttractionDisplayName(item: IslandAttraction, theme: ThemeStyle): string {
  return theme === 'rally' && item.rallyName ? item.rallyName : item.name;
}

export function getAttractionDisplayZone(item: IslandAttraction, theme: ThemeStyle): string {
  return theme === 'rally' && item.rallyZone ? item.rallyZone : item.zone;
}
