import { GameId, ThemeStyle } from '../types/config';
import { LUNA_PARK_POS, PIANO_ZONE_POS, RISO_ZONE_POS } from '../world/terrainMath';

export interface GameRegistryEntry {
  id: GameId;
  title: string;
  rallyTitle?: string;
  subtitle: string;
  rallySubtitle?: string;
  zone: string;
  rallyZone?: string;
  mode: 'world3d' | 'modal';
  accent: string;
  coords: { x: number; z: number };
  description: string;
  rallyDescription?: string;
}

export const GAMES_REGISTRY: Record<GameId, GameRegistryEntry> = {
  bowling: {
    id: 'bowling',
    title: 'Bowling Tipografico',
    rallyTitle: 'Bowling del Parco',
    subtitle: 'Pista 3D · 1 vs 1 o Bot AI (3 frame)',
    zone: 'Luna Park Sud-Est',
    mode: 'modal',
    accent: '#FF48B0',
    coords: { x: LUNA_PARK_POS.x - 4, z: LUNA_PARK_POS.z - 10.5 },
    description: 'Fissa direzione e potenza in 3D su 3 frame completi con Strike, Spare e sfide 1 vs 1 o Bot AI!',
  },
  cans: {
    id: 'cans',
    title: 'Tiro ai Barattoli Risograph',
    rallyTitle: 'Tiro ai Barattoli',
    subtitle: 'Mirino X/Y 3D · 1 vs 1 o Bot AI',
    zone: 'Luna Park Sud-Est',
    mode: 'modal',
    accent: '#0078BF',
    coords: { x: LUNA_PARK_POS.x + 10.5, z: LUNA_PARK_POS.z + 4 },
    description: 'Allinea il mirino X/Y sui 6 barattoli Risograph e dosa la potenza per vincere Monete!',
  },
  ghigliottina: {
    id: 'ghigliottina',
    title: 'La Ghigliottina MVCCA',
    subtitle: 'Coppie di parole + soluzione creativa',
    zone: 'Luna Park Sud-Est',
    mode: 'modal',
    accent: '#FF48B0',
    coords: { x: LUNA_PARK_POS.x - 18, z: LUNA_PARK_POS.z - 10 },
    description: 'Scegli l’indizio giusto in 5 coppie e trova la parola segreta dell’agenzia.',
  },
  ruota: {
    id: 'ruota',
    title: 'La Ruota del Brief',
    subtitle: 'Ruota animata su Canvas + tabellone frase',
    zone: 'Luna Park Sud-Est',
    mode: 'modal',
    accent: '#0078BF',
    coords: { x: LUNA_PARK_POS.x - 19, z: LUNA_PARK_POS.z + 8 },
    description: 'Gira la ruota Riso e indovina il manifesto del laboratorio MVCCA.',
    rallyDescription: 'Gira la ruota del Luna Park e indovina il manifesto del laboratorio MVCCA.',
  },
  chianine: {
    id: 'chianine',
    title: 'Corsa delle Chianine',
    subtitle: 'Barra potenza da Luna Park per far avanzare la MVCCA',
    zone: 'Luna Park Sud-Est',
    mode: 'modal',
    accent: '#FFB511',
    coords: { x: LUNA_PARK_POS.x - 4, z: LUNA_PARK_POS.z + 20 },
    description: 'Centra la zona obiettivo con il giusto tempismo per far galoppare la tua Chianina!',
  },
  slot: {
    id: 'slot',
    title: 'Slot Machine Creativa',
    subtitle: '3 rulli animati e premi ironici da agenzia',
    zone: 'Luna Park Sud-Est',
    mode: 'modal',
    accent: '#E85D4A',
    coords: { x: LUNA_PARK_POS.x + 13, z: LUNA_PARK_POS.z + 17 },
    description: 'Tenta la sorte tra CMYK, Inchiostro, Caffè e Cappelli da Clown!',
  },
  enigma: {
    id: 'enigma',
    title: "L'Enigma della Lettera A",
    subtitle: '3 Cristalli Blu + Terminale Segreto dietro la Duplicatrice',
    rallySubtitle: '3 Cristalli Blu + Terminale Segreto del Monumento Ovest',
    zone: 'Zona Stampa Ovest',
    rallyZone: 'Monumento Ovest',
    mode: 'modal',
    accent: '#0078BF',
    coords: { x: RISO_ZONE_POS.x - 18, z: RISO_ZONE_POS.z },
    description: 'Raccogli i 3 Cristalli Blu sull’isola e sblocca il Terminale Segreto Ovest.',
  },
  omnichord: {
    id: 'omnichord',
    title: 'Omnichord & Piano Gigante',
    subtitle: 'Passa sopra i tasti 3D o suona il sintetizzatore Suzuki',
    zone: 'Prato Musicale Sud-Ovest',
    mode: 'modal',
    accent: '#4DB870',
    coords: { x: PIANO_ZONE_POS.x + 12, z: PIANO_ZONE_POS.z + 2.5 },
    description: 'Guida sui 12 tasti giganti per comporre melodie oppure apri la consolle Omnichord interattiva!',
  },
};

export const GAMES_LIST = Object.values(GAMES_REGISTRY);

export function getGameDisplayTitle(entry: GameRegistryEntry, theme: ThemeStyle): string {
  return theme === 'rally' && entry.rallyTitle ? entry.rallyTitle : entry.title;
}

export function getGameDisplayZone(entry: GameRegistryEntry, theme: ThemeStyle): string {
  return theme === 'rally' && entry.rallyZone ? entry.rallyZone : entry.zone;
}
