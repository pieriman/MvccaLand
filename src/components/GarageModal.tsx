import React from 'react';
import { X, Car, Check } from 'lucide-react';
import { GarageConfig, HatId, VehicleId } from '../types/config';
import { VEHICLE_COLORS } from '../services/configService';

interface Props {
  garage: GarageConfig;
  onChange: (next: GarageConfig) => void;
  onClose: () => void;
}

const VEHICLES: { id: VehicleId; name: string; tag: string }[] = [
  { id: 'rally80', name: 'Rally 80s', tag: 'Fari quad + Alettone' },
  { id: 'apecar', name: 'Apecar Vintage', tag: 'Fusti Risograph sul cassone' },
  { id: 'wacom', name: 'Tavoletta Wacom', tag: 'Stilo gigante + ExpressKeys' },
  { id: 'muukart', name: 'Muu-Kart', tag: 'Corna Chianina + Naso Clown' },
];

const HATS: { id: HatId; name: string }[] = [
  { id: 'none', name: 'Nessuno' },
  { id: 'clown', name: 'Cappello Clown' },
  { id: 'beret', name: 'Basco Artista' },
  { id: 'crown', name: 'Corona Carta' },
  { id: 'antenna', name: 'Bandierina MVCCA' },
];

export const GarageModal: React.FC<Props> = ({ garage, onChange, onClose }) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 pointer-events-auto">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Garage MVCCA"
        className="riso-box w-full max-w-2xl p-6"
      >
        <div className="flex items-start justify-between gap-4 border-b-2 border-[#181818] dark:border-[#FAF7F0] pb-3">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#FF48B0]">
              OFFICINA GRAFICA · SALVATAGGIO AUTOMATICO
            </p>
            <h2 className="text-2xl font-extrabold flex items-center gap-2">
              <Car className="h-6 w-6" /> Garage Risograph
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

        {/* 4 Vehicles */}
        <div className="mt-4">
          <h3 className="text-xs font-extrabold uppercase tracking-wider mb-2">1. Scegli Veicolo</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {VEHICLES.map((v) => {
              const active = garage.vehicle === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onChange({ ...garage, vehicle: v.id })}
                  className={`border-2 border-[#181818] dark:border-[#FAF7F0] p-3 text-left cursor-pointer ${
                    active
                      ? 'bg-[#FF48B0] text-[#FAF7F0] shadow-[3px_3px_0_#181818]'
                      : 'bg-[#FAF7F0] text-[#181818] dark:bg-[#222638] dark:text-[#FAF7F0]'
                  }`}
                >
                  <div className="text-sm font-extrabold">{v.name}</div>
                  <div className="text-[11px] opacity-85 mt-1">{v.tag}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 5 Risograph Colors */}
        <div className="mt-5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider mb-2">2. Inchiostro Risograph</h3>
          <div className="flex flex-wrap gap-3">
            {VEHICLE_COLORS.map((c) => {
              const active = garage.color === c.hex;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onChange({ ...garage, color: c.hex })}
                  aria-label={`Colore ${c.name}`}
                  className={`border-2 border-[#181818] dark:border-[#FAF7F0] px-3 py-2 flex items-center gap-2 text-xs font-extrabold cursor-pointer ${
                    active ? 'shadow-[3px_3px_0_#181818] bg-[#181818] text-[#FAF7F0]' : 'bg-[#FAF7F0] text-[#181818]'
                  }`}
                >
                  <span
                    className="w-4 h-4 border border-[#181818] inline-block"
                    style={{ backgroundColor: c.hex }}
                  />
                  <span>{c.name}</span>
                  {active && <Check className="h-3.5 w-3.5" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4 Roof Hats / Accessories */}
        <div className="mt-5">
          <h3 className="text-xs font-extrabold uppercase tracking-wider mb-2">3. Cappello / Accessorio Tetto</h3>
          <div className="flex flex-wrap gap-2">
            {HATS.map((h) => {
              const active = garage.hat === h.id;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => onChange({ ...garage, hat: h.id })}
                  className={`border-2 border-[#181818] dark:border-[#FAF7F0] px-3 py-1.5 text-xs font-extrabold cursor-pointer ${
                    active
                      ? 'bg-[#0078BF] text-[#FAF7F0] shadow-[3px_3px_0_#FF48B0]'
                      : 'bg-[#FAF7F0] text-[#181818] dark:bg-[#222638] dark:text-[#FAF7F0]'
                  }`}
                >
                  {h.name}
                </button>
              );
            })}
          </div>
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
