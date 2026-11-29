import React from 'react';
import { X, ExternalLink, Tag, User, Calendar } from 'lucide-react';
import { MuseumArtwork } from '../services/museumService';

interface ArtworkModalProps {
  artwork: MuseumArtwork;
  onClose: () => void;
}

export const ArtworkModal: React.FC<ArtworkModalProps> = ({ artwork, onClose }) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#181818]/65 p-4"
      onClick={onClose}
    >
      <div
        className="riso-box w-full max-w-2xl max-h-[88vh] overflow-y-auto p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b-2 border-[#181818] pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              {artwork.categoryNames.map((cat) => (
                <span
                  key={cat}
                  className="px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#FAF7F0]"
                  style={{ backgroundColor: artwork.accentHex }}
                >
                  {cat}
                </span>
              ))}
              <span className="text-[11px] font-bold opacity-70 flex items-center gap-1">
                <Calendar className="h-3 w-3" /> {artwork.date}
              </span>
            </div>
            <h2 className="text-2xl font-extrabold leading-tight">{artwork.title}</h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi scheda opera"
            className="riso-btn p-2 shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Artwork Preview (imgFull, img3d, or Risograph Editorial Graphic Card) */}
        <div className="mt-4 border-2 border-[#181818] bg-[#FAF7F0] overflow-hidden">
          {artwork.imgFull || artwork.img3d || artwork.featuredImageUrl ? (
            <img
              src={artwork.imgFull || artwork.img3d || artwork.featuredImageUrl || ''}
              alt={artwork.title}
              className="w-full max-h-80 object-contain bg-[#F7F7F5] block"
            />
          ) : (
            <div
              className="p-6 flex flex-col justify-between min-h-[160px]"
              style={{ borderLeft: `12px solid ${artwork.accentHex}` }}
            >
              <div className="text-xs font-extrabold uppercase tracking-widest opacity-60">
                ARCHIVIO MVCCA · IIS VALDICHIANA
              </div>
              <div className="text-xl font-extrabold text-[#181818] mt-3">{artwork.title}</div>
              <div className="text-xs font-bold text-[#181818]/75 mt-2">{artwork.excerpt}</div>
            </div>
          )}
        </div>

        {/* Authors & Tags */}
        <div className="mt-4 flex flex-wrap items-center gap-4 text-xs font-bold">
          <div className="flex items-center gap-1.5">
            <User className="h-3.5 w-3.5 text-[#FF48B0]" />
            <span>Autori: {artwork.authors.join(', ')}</span>
          </div>
          {artwork.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Tag className="h-3.5 w-3.5 text-[#0078BF]" />
              {artwork.tags.map((t) => (
                <span key={t} className="border border-[#181818] px-1.5 py-0.5 text-[11px]">
                  #{t}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Full Content */}
        <p className="mt-4 text-sm font-medium leading-relaxed opacity-90">{artwork.content}</p>

        {/* ACF Metadata */}
        {artwork.acfEntries.length > 0 && (
          <div className="mt-4 border-t-2 border-[#181818] pt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {artwork.acfEntries.map((entry) => (
              <div key={entry.key} className="border border-[#181818] px-3 py-2 text-xs">
                <div className="text-[10px] font-extrabold uppercase opacity-60">{entry.key}</div>
                <div className="font-bold mt-0.5">{entry.value}</div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <a
            href={artwork.link}
            target="_top"
            className="riso-btn px-4 py-2 text-xs font-extrabold inline-flex items-center gap-1.5"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Apri scheda su MVCCA
          </a>
          <button
            type="button"
            onClick={onClose}
            className="riso-btn-pink px-5 py-2 text-xs font-extrabold uppercase"
          >
            Torna al Museo
          </button>
        </div>
      </div>
    </div>
  );
};
