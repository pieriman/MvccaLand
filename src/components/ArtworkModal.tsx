import React, { useMemo, useState } from 'react';
import { X, ExternalLink, Tag, User, Calendar, ZoomIn, PlaySquare } from 'lucide-react';
import { MuseumArtwork } from '../services/museumService';
import { ThemeStyle } from '../types/config';
import {
  SafeContentBlock,
  SafeTextSegment,
  parseSafePostContent,
  validateSafeUrl,
} from '../utils/safePostContent';

interface ArtworkModalProps {
  artwork: MuseumArtwork;
  themeStyle?: ThemeStyle;
  onClose: () => void;
}

const ACF_LABELS: Record<string, string> = {
  sottotitolo: 'Sottotitolo',
  tecnica_dettagli: 'Tecnica e Dettagli',
  brief_committente: 'Brief del Committente',
  backstage_errore: 'Backstage & Errore',
  tecnica: 'Tecnica',
  formato: 'Formato',
  anno: 'Anno',
  camera: 'Fotocamera',
  luogo: 'Luogo',
  serie: 'Serie',
  font: 'Tipografia',
  tiratura: 'Tiratura',
  livello: 'Livello',
  durata: 'Durata',
};

function formatAcfLabel(key: string): string {
  return ACF_LABELS[key] || key.replace(/_/g, ' ');
}

const InlineSegments: React.FC<{ segments: SafeTextSegment[]; isRiso: boolean }> = ({
  segments,
  isRiso,
}) => (
  <>
    {segments.map((seg, i) => {
      if (seg.text === '\n') return <br key={i} />;
      let node: React.ReactNode = seg.text;
      if (seg.bold) node = <strong className="font-semibold">{node}</strong>;
      if (seg.italic) node = <em className="italic">{node}</em>;
      if (seg.href) {
        return (
          <a
            key={i}
            href={seg.href}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline underline-offset-2 font-semibold ${
              isRiso ? 'text-[#0078BF] hover:text-[#FF48B0]' : 'text-[#0078BF] hover:text-[#E85D4A]'
            }`}
          >
            {node}
          </a>
        );
      }
      return <React.Fragment key={i}>{node}</React.Fragment>;
    })}
  </>
);

export const ArtworkModal: React.FC<ArtworkModalProps> = ({
  artwork,
  themeStyle = 'rally',
  onClose,
}) => {
  const isRiso = themeStyle === 'riso';
  const [lightboxSrc, setLightboxSrc] = useState<{ src: string; alt: string } | null>(null);

  const heroImage = artwork.imgFull || artwork.img3d || artwork.featuredImageUrl;
  const safeExternalLink = validateSafeUrl(artwork.link, false);
  const subtitleEntry = artwork.acfEntries.find((e) => e.key === 'sottotitolo');
  const detailAcfEntries = artwork.acfEntries.filter((e) => e.key !== 'sottotitolo');

  const contentBlocks = useMemo<SafeContentBlock[]>(() => {
    const parsed = parseSafePostContent(artwork.contentHtml);
    if (parsed.length > 0) return parsed;
    if (artwork.content && artwork.content.trim().length > 0) {
      return [{ type: 'paragraph', segments: [{ text: artwork.content }] }];
    }
    return [];
  }, [artwork.contentHtml, artwork.content]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        data-testid="artwork-modal"
        className={`w-full max-w-3xl max-h-[90vh] overflow-y-auto p-5 sm:p-7 ${
          isRiso
            ? 'riso-box'
            : 'bg-white text-[#1E242E] rounded-3xl border border-black/10 shadow-[0_24px_60px_rgba(15,23,42,0.28)]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className={`flex items-start justify-between gap-4 pb-4 ${
            isRiso ? 'border-b-2 border-[#181818]' : 'border-b border-black/10'
          }`}
        >
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1.5">
              {artwork.categoryNames.map((cat) => (
                <span
                  key={cat}
                  className={`px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white ${
                    isRiso ? '' : 'rounded-full'
                  }`}
                  style={{ backgroundColor: artwork.accentHex }}
                >
                  {cat}
                </span>
              ))}
              <span className="text-[11px] font-semibold opacity-65 flex items-center gap-1">
                <Calendar className="h-3 w-3" /> {artwork.date}
              </span>
            </div>

            <h2 className="text-2xl sm:text-3xl font-black leading-tight tracking-tight">
              {artwork.title}
            </h2>

            {subtitleEntry && (
              <p className="mt-1 text-sm sm:text-base font-semibold opacity-75">
                {subtitleEntry.value}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Chiudi scheda opera"
            className={`p-2 shrink-0 cursor-pointer ${
              isRiso
                ? 'riso-btn'
                : 'rounded-full bg-[#F5F5F3] hover:bg-[#EAEAE6] border border-black/10 transition-colors'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* High-Resolution Featured Image (imgFull) */}
        <div
          className={`mt-5 overflow-hidden ${
            isRiso
              ? 'border-2 border-[#181818] bg-[#FAF7F0]'
              : 'rounded-2xl border border-black/10 bg-[#F7F7F5]'
          }`}
        >
          {heroImage ? (
            <button
              type="button"
              onClick={() => setLightboxSrc({ src: heroImage, alt: artwork.title })}
              className="group relative w-full block text-left cursor-zoom-in"
              aria-label={`Ingrandisci immagine di ${artwork.title}`}
            >
              <img
                src={heroImage}
                alt={artwork.title}
                className="w-full max-h-[420px] object-contain bg-[#F7F7F5] block mx-auto"
              />
              <span
                className={`absolute bottom-3 right-3 px-2.5 py-1 text-[11px] font-semibold flex items-center gap-1 opacity-85 group-hover:opacity-100 transition-opacity ${
                  isRiso
                    ? 'bg-[#FAF7F0] text-[#181818] border border-[#181818]'
                    : 'bg-white/90 text-[#1E242E] rounded-full shadow-md'
                }`}
              >
                <ZoomIn className="h-3.5 w-3.5" /> Ingrandisci
              </span>
            </button>
          ) : (
            <div
              className="p-6 flex flex-col justify-between min-h-[150px]"
              style={{ borderLeft: `10px solid ${artwork.accentHex}` }}
            >
              <div className="text-xs font-semibold uppercase tracking-widest opacity-55">
                ARCHIVIO MVCCA · IIS VALDICHIANA
              </div>
              <div className="text-xl font-black mt-3">{artwork.title}</div>
              <div className="text-xs font-semibold opacity-70 mt-2">{artwork.excerpt}</div>
            </div>
          )}
        </div>

        {/* Authors & Tags */}
        <div className="mt-4 flex flex-wrap items-center gap-4 text-xs font-semibold">
          <div className="flex items-center gap-1.5">
            <User className={`h-3.5 w-3.5 ${isRiso ? 'text-[#FF48B0]' : 'text-[#E85D4A]'}`} />
            <span>Autori: {artwork.authors.join(', ')}</span>
          </div>
          {artwork.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Tag className="h-3.5 w-3.5 text-[#0078BF]" />
              {artwork.tags.map((t) => (
                <span
                  key={t}
                  className={`px-2 py-0.5 text-[11px] ${
                    isRiso
                      ? 'border border-[#181818]'
                      : 'rounded-full bg-[#F5F5F3] border border-black/10'
                  }`}
                >
                  #{t}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Rich WordPress Content (Paragraphs, Galleries, Extra Images, Videos, Interactive Embeds) */}
        {contentBlocks.length > 0 && (
          <div className="mt-5 space-y-4">
            {contentBlocks.map((block, idx) => {
              if (block.type === 'paragraph') {
                return (
                  <p key={idx} className="text-sm sm:text-[15px] leading-relaxed opacity-90">
                    <InlineSegments segments={block.segments} isRiso={isRiso} />
                  </p>
                );
              }
              if (block.type === 'heading') {
                return (
                  <h3 key={idx} className="text-base sm:text-lg font-semibold tracking-tight pt-1">
                    <InlineSegments segments={block.segments} isRiso={isRiso} />
                  </h3>
                );
              }
              if (block.type === 'blockquote') {
                return (
                  <blockquote
                    key={idx}
                    className={`pl-4 py-1 text-sm italic opacity-85 ${
                      isRiso ? 'border-l-4 border-[#FF48B0]' : 'border-l-3 border-[#E85D4A]'
                    }`}
                  >
                    <InlineSegments segments={block.segments} isRiso={isRiso} />
                  </blockquote>
                );
              }
              if (block.type === 'list') {
                const TagName = block.ordered ? 'ol' : 'ul';
                return (
                  <TagName
                    key={idx}
                    className={`pl-5 space-y-1 text-sm opacity-90 ${
                      block.ordered ? 'list-decimal' : 'list-disc'
                    }`}
                  >
                    {block.items.map((itemSegs, itemIdx) => (
                      <li key={itemIdx}>
                        <InlineSegments segments={itemSegs} isRiso={isRiso} />
                      </li>
                    ))}
                  </TagName>
                );
              }
              if (block.type === 'image') {
                return (
                  <figure
                    key={idx}
                    className={`overflow-hidden ${
                      isRiso
                        ? 'border-2 border-[#181818] bg-[#FAF7F0]'
                        : 'rounded-2xl border border-black/10 bg-[#F7F7F5]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxSrc({ src: block.src, alt: block.alt })}
                      className="w-full block cursor-zoom-in"
                    >
                      <img
                        src={block.src}
                        alt={block.alt}
                        loading="lazy"
                        className="w-full max-h-96 object-contain mx-auto block"
                      />
                    </button>
                  </figure>
                );
              }
              if (block.type === 'gallery') {
                return (
                  <div key={idx} className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {block.images.map((img, gIdx) => (
                      <button
                        key={gIdx}
                        type="button"
                        onClick={() => setLightboxSrc({ src: img.src, alt: img.alt })}
                        className={`overflow-hidden aspect-4/3 bg-[#F7F7F5] cursor-zoom-in ${
                          isRiso
                            ? 'border-2 border-[#181818]'
                            : 'rounded-xl border border-black/10 hover:opacity-90 transition-opacity'
                        }`}
                      >
                        <img
                          src={img.src}
                          alt={img.alt}
                          loading="lazy"
                          className="w-full h-full object-cover block"
                        />
                      </button>
                    ))}
                  </div>
                );
              }
              if (block.type === 'video') {
                return (
                  <div
                    key={idx}
                    className={`overflow-hidden bg-black ${
                      isRiso ? 'border-2 border-[#181818]' : 'rounded-2xl border border-black/10'
                    }`}
                  >
                    <video
                      src={block.src}
                      poster={block.poster}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full max-h-96 block"
                    />
                  </div>
                );
              }
              if (block.type === 'iframe') {
                return (
                  <div
                    key={idx}
                    className={`overflow-hidden ${
                      isRiso
                        ? 'border-2 border-[#181818] bg-[#FAF7F0]'
                        : 'rounded-2xl border border-black/12 bg-[#F7F7F5]'
                    }`}
                  >
                    <div className="flex items-center justify-between px-3 py-2 text-[11px] font-semibold border-b border-black/10 bg-[#F5F5F3]">
                      <span className="flex items-center gap-1.5 opacity-80">
                        <PlaySquare className="h-3.5 w-3.5 text-[#E85D4A]" />
                        {block.title}
                      </span>
                      <a
                        href={block.src}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#0078BF] hover:underline"
                      >
                        Apri <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <iframe
                      src={block.src}
                      title={block.title}
                      loading="lazy"
                      allow="autoplay; fullscreen; clipboard-write"
                      allowFullScreen
                      referrerPolicy="no-referrer-when-downgrade"
                      sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-presentation"
                      style={{ width: '100%', height: `${block.height}px`, border: 0 }}
                    />
                  </div>
                );
              }
              return null;
            })}
          </div>
        )}

        {/* ACF Metadata Cards (tecnica_dettagli, brief_committente, backstage_errore, etc.) */}
        {detailAcfEntries.length > 0 && (
          <div
            className={`mt-5 pt-4 grid grid-cols-1 gap-2.5 ${
              isRiso ? 'border-t-2 border-[#181818]' : 'border-t border-black/10'
            }`}
          >
            {detailAcfEntries.map((entry) => (
              <div
                key={entry.key}
                className={`px-3.5 py-2.5 text-xs ${
                  isRiso
                    ? 'border border-[#181818] bg-[#FAF7F0]'
                    : 'rounded-2xl border border-black/10 bg-[#F7F7F5]'
                }`}
              >
                <div className="text-[10px] font-semibold uppercase tracking-wider opacity-60">
                  {formatAcfLabel(entry.key)}
                </div>
                <div className="font-medium mt-1 leading-relaxed whitespace-pre-line">
                  {entry.value}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Footer */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          {safeExternalLink ? (
            <a
              href={safeExternalLink}
              target="_top"
              rel="noopener noreferrer"
              className={`px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 ${
                isRiso
                  ? 'riso-btn'
                  : 'rounded-xl bg-[#F5F5F3] hover:bg-[#EAEAE6] border border-black/10 transition-colors'
              }`}
            >
              <ExternalLink className="h-3.5 w-3.5" /> Apri scheda su MVCCA
            </a>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className={`px-5 py-2 text-xs font-semibold uppercase tracking-wide cursor-pointer ${
              isRiso
                ? 'riso-btn-pink'
                : 'rounded-xl bg-[#1E242E] text-white hover:bg-[#2B3340] transition-colors'
            }`}
          >
            Torna al Museo
          </button>
        </div>
      </div>

      {/* In-modal Lightbox for imgFull and Gallery Photos */}
      {lightboxSrc && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/85 p-4"
          onClick={(e) => {
            e.stopPropagation();
            setLightboxSrc(null);
          }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxSrc(null);
            }}
            aria-label="Chiudi ingrandimento"
            className="absolute top-4 right-4 p-2.5 rounded-full bg-white text-[#181818] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxSrc.src}
            alt={lightboxSrc.alt}
            className="max-w-full max-h-[88vh] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
