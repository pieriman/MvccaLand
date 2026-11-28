import { GameId } from '../types/config';
import { LUNA_PARK_POS, RISO_ZONE_POS } from '../world/terrainMath';

export interface GameRegistryEntry {
  id: GameId;
  title: string;
  subtitle: string;
  zone: string;
  mode: 'world3d' | 'modal';
  accent: string;
  coords: { x: number; z: number };
  description: string;
}

export const GAMES_REGISTRY: Record<GameId, GameRegistryEntry> = {
  bowling: {
    id: 'bowling',
    title: 'Bowling Tipografico',
    subtitle: '10 birilli fisici cannon-es nel Luna Park',
    zone: 'Luna Park Sud-Est',
    mode: 'world3d',
    accent: '#FF48B0',
    coords: { x: LUNA_PARK_POS.x - 4, z: LUNA_PARK_POS.z - 10.5 },
    description: 'Abbatti i 10 birilli tipografici reali guidando o lanciando la palla pesante!',
  },
  cans: {
    id: 'cans',
    title: 'Tiro ai Barattoli Risograph',
    subtitle: 'Piramide di 6 barattoli fisici + lancio palla 3D',
    zone: 'Luna Park Sud-Est',
    mode: 'world3d',
    accent: '#0078BF',
    coords: { x: LUNA_PARK_POS.x + 10.5, z: LUNA_PARK_POS.z + 4 },
    description: 'Lancia palle 3D contro la piramide di 6 barattoli di inchiostro Risograph.',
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
    description: 'Gira la ruota Risograph e indovina il manifesto del laboratorio MVCCA.',
  },
  chianine: {
    id: 'chianine',
    title: 'Corsa delle Chianine',
    subtitle: 'Barra potenza da Luna Park per far avanzare la MVCCA',
    zone: 'Luna Park Sud-Est',
    mode: 'modal',
    accent: '#FFB511',
    coords: { x: LUNA_PARK_POS.x - 4, z: LUNA_PARK_POS.z + 20 },
    description: 'Centra la buca Rosa Fluo con il giusto tempismo per far galoppare la tua Chianina!',
  },
  slot: {
    id: 'slot',
    title: 'Slot Machine Creativa',
    subtitle: '3 rulli animati e premi ironici da agenzia',
    zone: 'Luna Park Sud-Est',
    mode: 'modal',
    accent: '#E85D4A',
    coords: { x: LUNA_PARK_POS.x + 13, z: LUNA_PARK_POS.z + 17 },
    description: 'Tenta la sorte tra CMYK, Risograph, Caffè e Cappelli da Clown!',
  },
  enigma: {
    id: 'enigma',
    title: "L'Enigma della Lettera A",
    subtitle: '3 Cristalli Blu + Terminale Segreto dietro la Risograph',
    zone: 'Zona Risograph Ovest',
    mode: 'modal',
    accent: '#0078BF',
    coords: { x: RISO_ZONE_POS.x - 18, z: RISO_ZONE_POS.z },
    description: 'Raccogli i 3 Cristalli Blu sull’isola e sblocca il Terminale Segreto dietro la Risograph gigante.',
  },
};

export const GAMES_LIST = Object.values(GAMES_REGISTRY);
