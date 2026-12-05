import React from 'react';
import { X, Car, Check, Gamepad2 } from 'lucide-react';
import { DriveControlMode, GarageConfig, HatId, ThemeStyle, VehicleId } from '../types/config';
import { VEHICLE_COLORS } from '../services/configService';

interface Props {
  themeStyle: ThemeStyle;
  garage: GarageConfig;
  driveMode: DriveControlMode;
  gyroInverted?: boolean;
  isMobile?: boolean;
  hatUnlocked: boolean;
  onChange: (next: GarageConfig) => void;
  onChangeDriveMode: (mode: DriveControlMode) => void;
  onToggleGyroInverted?: () => void;
  onOpenRewards?: () => void;
  onClose: () => void;
}

const DRIVE_MODES: { id: DriveControlMode; name: string; tag: string }[] = [
  { id: 'joypad', name: '🕹️ Joypad Morbido', tag: 'Stick circolare 360° progressivo' },
  { id: 'pedals_arrows', name: '◀▶ Frecce + Pedali', tag: 'Frecce ◄ ► progressive + Gas / Freno' },
  { id: 'pedals_gyro', name: '🧭 Giroscopio + 2 Pedali', tag: 'Inclinazione telefono + Freno / Gas' },
];

const VEHICLES_RISO: { id: VehicleId; name: string; tag: string }[] = [
  { id: 'rally80', name: 'Rally 80s', tag: 'Fari quad + Alettone' },
  { id: 'apecar', name: 'Apecar Vintage', tag: 'Fusti inchiostro sul cassone' },
  { id: 'wacom', name: 'Tavoletta Wacom', tag: 'Stilo gigante + ExpressKeys' },
  { id: 'muukart', name: 'Muu-Kart', tag: 'Corna Chianina + Naso Clown' },
  { id: 'applemouse', name: '🖱️ Mouse Apple', tag: 'Guscio perla + rotellina' },
];

const VEHICLES_RALLY: { id: VehicleId; name: string; tag: string }[] = [
  { id: 'rally80', name: 'Rally 80s', tag: 'Gruppo B + Sospensioni' },
  { id: 'apecar', name: 'Apecar Tuscan', tag: 'Tre ruote da sterrato' },
  { id: 'wacom', name: 'Tavoletta Wacom', tag: 'Design & Stilo da corsa' },
  { id: 'muukart', name: 'Muu-Kart', tag: 'Corna Chianina + Roll-bar' },
  { id: 'applemouse', name: '🖱️ Mouse Apple', tag: 'Aerodinamica ergonomica' },
];

const HATS: { id: HatId; name: string; requiresReward?: boolean }[] = [
  { id: 'none', name: 'Nessuno' },
  { id: 'apple', name: '🍏 Mela Morsicata' },
  { id: 'chameleon', name: '🦎 Coda Camaleonte' },
  { id: 'clown', name: '🤡 Cappello Clown' },
  { id: 'horns', name: '🐂 Corna Chianina' },
  { id: 'stylus', name: '✏️ Pennino Grafico' },
  { id: 'beret', name: '🎨 Basco Artista' },
  { id: 'crown', name: '👑 Corona Art Director', requiresReward: true },
  { id: 'antenna', name: '🚩 Bandierina MVCCA' },
];

export const GarageModal: React.FC<Props> = ({
  themeStyle,
  garage,
  driveMode,
  gyroInverted = false,
  isMobile = false,
  hatUnlocked,
  onChange,
  onChangeDriveMode,
  onToggleGyroInverted,
  onOpenRewards,
  onClose,
}) => {
  const isRiso = themeStyle === 'riso';
  const vehicles = isRiso ? VEHICLES_RISO : VEHICLES_RALLY;
  const availableDriveModes = isMobile
    ? DRIVE_MODES.filter((dm) => dm.id !== 'joypad')
    : DRIVE_MODES;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Garage MVCCA"
        className={`${isRiso ? 'riso-box' : 'riso-box rounded-2xl'} w-full max-w-3xl p-6 max-h-[92vh] overflow-y-auto`}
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
                isRiso ? 'text-[#FF48B0]' : 'text-[#E85D4A]'
              }`}
            >
              {isRiso
                ? 'OFFICINA STAMPA · SALVATAGGIO AUTOMATICO'
                : 'OFFICINA VALLE · SALVATAGGIO AUTOMATICO'}
            </p>
            <h2 className="text-2xl font-extrabold flex items-center gap-2">
              <Car className="h-6 w-6" />
              {isRiso ? 'Garage Riso' : 'Garage Rally'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi Garage"
            className="riso-btn px-3 py-1.5 text-sm font-bold"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 5 Vehicles */}
        <div className="mt-4">
          <h3 className="text-xs font-extrabold uppercase tracking-wider mb-2">1. Scegli Veicolo</h3>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {vehicles.map((v) => {
              const active = garage.vehicle === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onChange({ ...garage, vehicle: v.id })}
                  className={`p-3 text-left cursor-pointer transition-all ${
                    isRiso
                      ? `border-2 border-[#181818] dark:border-[#FAF7F0] ${
                          active
                            ? 'bg-[#FF48B0] text-[#FAF7F0] shadow-[3px_3px_0_#181818]'
                            : 'bg-[#FAF7F0] text-[#181818] dark:bg-[#222638] dark:text-[#FAF7F0]'
                        }`
                      : `rounded-xl border ${
                          active
                            ? 'bg-[#E85D4A] text-white border-[#E85D4A] shadow-md'
                            : 'bg-white/80 text-[#1E242E] border-black/10 hover:bg-white dark:bg-white/10 dark:text-white'
                        }`
                  }`}
                >
                  <div className="text-sm font-extrabold leading-tight">{v.name}</div>
                  <div className="text-[11px] opacity-85 mt-1 leading-snug">{v.tag}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 5 Colors */}
        <div className="mt-5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider mb-2">
            {isRiso ? '2. Inchiostro Risograph' : '2. Livrea & Vernice'}
          </h3>
          <div className="flex flex-wrap gap-2.5">
            {VEHICLE_COLORS.map((c) => {
              const active = garage.color === c.hex;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onChange({ ...garage, color: c.hex })}
                  aria-label={`Colore ${c.name}`}
                  className={`px-3 py-2 flex items-center gap-2 text-xs font-extrabold cursor-pointer ${
                    isRiso
                      ? `border-2 border-[#181818] dark:border-[#FAF7F0] ${
                          active
                            ? 'shadow-[3px_3px_0_#181818] bg-[#181818] text-[#FAF7F0]'
                            : 'bg-[#FAF7F0] text-[#181818]'
                        }`
                      : `rounded-xl border ${
                          active
                            ? 'bg-[#1E242E] text-white border-[#1E242E] shadow-md'
                            : 'bg-white/85 text-[#1E242E] border-black/12 hover:bg-white'
                        }`
                  }`}
                >
                  <span
                    className={`w-4 h-4 inline-block ${
                      isRiso ? 'border border-[#181818]' : 'rounded-full border border-black/20'
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                  <span>{c.name}</span>
                  {active && <Check className="h-3.5 w-3.5" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* 9 Roof Hats / Accessories */}
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider">
              3. Cappello / Accessorio Tetto
            </h3>
            {!hatUnlocked && onOpenRewards && (
              <button
                type="button"
                onClick={onOpenRewards}
                className="text-[11px] font-extrabold text-[#FF48B0] hover:underline cursor-pointer"
              >
                🏆 Sblocca la Corona da Art Director in Premi →
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {HATS.map((h) => {
              const active = garage.hat === h.id;
              const locked = Boolean(h.requiresReward && !hatUnlocked);
              return (
                <button
                  key={h.id}
                  type="button"
                  disabled={locked}
                  title={locked ? 'Acquista la Corona da Art Director nel Negozio Premi' : h.name}
                  onClick={() => {
                    if (!locked) onChange({ ...garage, hat: h.id });
                  }}
                  className={`px-3 py-1.5 text-xs font-extrabold ${
                    locked
                      ? 'opacity-50 cursor-not-allowed border-2 border-dashed border-[#181818]/40 dark:border-white/30'
                      : 'cursor-pointer'
                  } ${
                    !locked && isRiso
                      ? `border-2 border-[#181818] dark:border-[#FAF7F0] ${
                          active
                            ? 'bg-[#0078BF] text-[#FAF7F0] shadow-[3px_3px_0_#FF48B0]'
                            : 'bg-[#FAF7F0] text-[#181818] dark:bg-[#222638] dark:text-[#FAF7F0]'
                        }`
                      : !locked
                        ? `rounded-xl border ${
                            active
                              ? 'bg-[#3B8BC4] text-white border-[#3B8BC4] shadow-md'
                              : 'bg-white/80 text-[#1E242E] border-black/10 hover:bg-white dark:bg-white/10 dark:text-white'
                          }`
                        : ''
                  }`}
                >
                  {locked ? `🔒 ${h.name}` : h.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Touch / Smartphone Driving Control Mode */}
        <div className="mt-5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <Gamepad2 className="h-3.5 w-3.5" />
            <span>4. Controlli Guida Touch / Smartphone</span>
          </h3>
          <div className={`grid grid-cols-1 ${isMobile ? 'sm:grid-cols-2' : 'sm:grid-cols-3'} gap-2.5`}>
            {availableDriveModes.map((dm) => {
              const active = driveMode === dm.id;
              return (
                <button
                  key={dm.id}
                  type="button"
                  data-testid={`garage-drive-${dm.id}`}
                  onClick={() => onChangeDriveMode(dm.id)}
                  className={`p-3 text-left cursor-pointer transition-all ${
                    isRiso
                      ? `border-2 border-[#181818] dark:border-[#FAF7F0] ${
                          active
                            ? 'bg-[#0078BF] text-[#FAF7F0] shadow-[3px_3px_0_#FF48B0]'
                            : 'bg-[#FAF7F0] text-[#181818] dark:bg-[#222638] dark:text-[#FAF7F0]'
                        }`
                      : `rounded-xl border ${
                          active
                            ? 'bg-[#2C6B9E] text-white border-[#2C6B9E] shadow-md'
                            : 'bg-white/80 text-[#1E242E] border-black/10 hover:bg-white dark:bg-white/10 dark:text-white'
                        }`
                  }`}
                >
                  <div className="text-xs font-extrabold leading-tight">{dm.name}</div>
                  <div className="text-[11px] opacity-85 mt-1 leading-snug">{dm.tag}</div>
                </button>
              );
            })}
          </div>
          {driveMode === 'pedals_gyro' && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold opacity-80">
                💡 Inclina lo schermo come un volante (±22° max, deadzone ±3,5°). Usa ⌖ Centra per calibrare l’offset.
              </p>
              {onToggleGyroInverted && (
                <button
                  type="button"
                  data-testid="btn-garage-invert-gyro"
                  aria-pressed={gyroInverted}
                  onClick={onToggleGyroInverted}
                  className={`px-3 py-1.5 text-[11px] font-extrabold cursor-pointer transition-colors ${
                    gyroInverted
                      ? 'bg-[#FFB511] text-[#181818] border-2 border-[#181818]'
                      : 'riso-btn'
                  } ${isRiso ? '' : 'rounded-lg'}`}
                >
                  ⇄ Inverti sterzo: {gyroInverted ? 'ON' : 'OFF'}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="riso-btn-pink px-5 py-2 text-sm font-extrabold"
          >
            Torna alla Guida
          </button>
        </div>
      </div>
    </div>
  );
};
