import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifySeaState,
  classifyWeatherCode,
  getWeatherLabel,
  parseOpenMeteoCurrent,
} from './weatherService';
import { resolveSeasonalLightingFromDate } from './configService';
import { parseMvccaMuseumData } from './museumService';
import {
  decodeHtmlEntities,
  normalizeYouTubeOrVimeoEmbedUrl,
  parseSafePostContent,
  validateSafeUrl,
} from '../utils/safePostContent';

test('classifyWeatherCode maps WMO weather codes accurately', () => {
  assert.equal(classifyWeatherCode(0), 'clear');
  assert.equal(classifyWeatherCode(1), 'clear');
  assert.equal(classifyWeatherCode(2), 'cloudy');
  assert.equal(classifyWeatherCode(3), 'cloudy');
  assert.equal(classifyWeatherCode(45), 'fog');
  assert.equal(classifyWeatherCode(48), 'fog');
  assert.equal(classifyWeatherCode(61), 'rain');
  assert.equal(classifyWeatherCode(80), 'rain');
  assert.equal(classifyWeatherCode(73), 'snow');
  assert.equal(classifyWeatherCode(95), 'storm');
  assert.equal(getWeatherLabel('rain'), 'Pioggia');
});

test('parseOpenMeteoCurrent parses real Chiusi Open-Meteo response structure', () => {
  const parsed = parseOpenMeteoCurrent({
    latitude: 43.0156,
    longitude: 11.9486,
    current: {
      temperature_2m: 7.64,
      weather_code: 63,
      wind_speed_10m: 15.7,
      wind_direction_10m: 53,
      is_day: 1,
    },
  });

  assert.ok(parsed);
  assert.equal(parsed.temperatureC, 7.6);
  assert.equal(parsed.condition, 'rain');
  assert.equal(parsed.label, 'Pioggia');
  assert.equal(parsed.windSpeedKmh, 16);
  assert.equal(parsed.windDirectionDeg, 53);
  assert.equal(parsed.isDay, true);

  assert.equal(parseOpenMeteoCurrent(null), null);
  assert.equal(parseOpenMeteoCurrent({ current: {} }), null);
});

test('validateSafeUrl & normalizeYouTubeOrVimeoEmbedUrl reject unsafe schemes and normalize embeds', () => {
  assert.equal(validateSafeUrl('javascript:alert(1)', false), null);
  assert.equal(validateSafeUrl('data:text/html,<script>alert(1)</script>', false), null);
  assert.equal(validateSafeUrl('http://insecure.example.com/frame', true), null);
  assert.equal(
    validateSafeUrl('https://heyzine.com/flip-book/3a0ab58731.html', true),
    'https://heyzine.com/flip-book/3a0ab58731.html'
  );
  assert.equal(
    normalizeYouTubeOrVimeoEmbedUrl('https://youtu.be/dQw4w9WgXcQ'),
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'
  );
  assert.equal(
    normalizeYouTubeOrVimeoEmbedUrl('https://vimeo.com/12345678'),
    'https://player.vimeo.com/video/12345678'
  );
  assert.equal(decodeHtmlEntities('Grafica &amp; Stampa &rsquo;26'), "Grafica & Stampa '26");
});

test('parseSafePostContent preserves paragraphs, Heyzine iframes, galleries, videos, and strips XSS', () => {
  const html = `
    <p>Progetto di <strong>infografica</strong> realizzato a Chiusi.</p>
    <script>window.evil = true;</script>
    <iframe src="https://heyzine.com/flip-book/3a0ab58731.html" height="480" title="Flipbook"></iframe>
    <iframe src="javascript:alert(1)" title="Bad"></iframe>
    <img src="https://mvcca.altervista.org/a.jpg" alt="Foto A" />
    <img src="https://mvcca.altervista.org/b.jpg" alt="Foto B" />
    <video src="https://mvcca.altervista.org/demo.mp4" poster="https://mvcca.altervista.org/p.jpg"></video>
  `;

  const blocks = parseSafePostContent(html);
  assert.equal(blocks.length, 4);
  assert.equal(blocks[0].type, 'paragraph');
  assert.equal(blocks[1].type, 'iframe');
  if (blocks[1].type === 'iframe') {
    assert.equal(blocks[1].src, 'https://heyzine.com/flip-book/3a0ab58731.html');
    assert.equal(blocks[1].height, 480);
  }
  assert.equal(blocks[2].type, 'gallery');
  if (blocks[2].type === 'gallery') {
    assert.equal(blocks[2].images.length, 2);
  }
  assert.equal(blocks[3].type, 'video');
});

test('parseMvccaMuseumData preserves full contentHtml and structured ACF entries', () => {
  const data = parseMvccaMuseumData({
    categories: [{ id: 12, name: 'Infografica cocktail', slug: 'infografica-cocktail', count: 1 }],
    posts: [
      {
        id: 564,
        title: 'Time for a cocktail',
        img3d: 'https://mvcca.altervista.org/3d.jpg',
        imgFull: 'https://mvcca.altervista.org/full.jpg',
        categories: ['Infografica cocktail'],
        authors: ['Classe 4G'],
        content: '<p>Sfoglia il libro:</p><iframe src="https://heyzine.com/flip-book/3a0ab58731.html"></iframe>',
        acf: {
          sottotitolo: 'Guida ai cocktail storici',
          tecnica_dettagli: 'InDesign + Illustrator',
          brief_committente: 'Schede didattiche',
          backstage_errore: 'Prima bozza fuori registro',
        },
      },
    ],
  });

  assert.equal(data.artworks.length, 1);
  const art = data.artworks[0];
  assert.ok(art.contentHtml.includes('heyzine.com/flip-book/3a0ab58731.html'));
  assert.deepEqual(
    art.acfEntries.map((e) => e.key),
    ['sottotitolo', 'tecnica_dettagli', 'brief_committente', 'backstage_errore']
  );
});

test('classifySeaState distinguishes all 4 wind sea levels cleanly', () => {
  assert.equal(classifySeaState(4).level, 'calmo');
  assert.equal(classifySeaState(14).level, 'poco_mosso');
  assert.equal(classifySeaState(24).level, 'mosso');
  assert.equal(classifySeaState(36).level, 'agitato');
  assert.ok(classifySeaState(36).waveAmp > classifySeaState(4).waveAmp);
});

test('resolveSeasonalLightingFromDate adapts sunrise/sunset across winter and summer months', () => {
  // December 17:15 -> already sunset/night in Chiusi winter
  assert.equal(resolveSeasonalLightingFromDate(new Date(2026, 11, 15, 17, 20)), 'night');
  // June 19:30 -> still full daylight in Chiusi summer
  assert.equal(resolveSeasonalLightingFromDate(new Date(2026, 5, 15, 19, 30)), 'day');
  // June 20:30 -> sunset
  assert.equal(resolveSeasonalLightingFromDate(new Date(2026, 5, 15, 20, 30)), 'sunset');
  // May 05:35 -> dawn
  assert.equal(resolveSeasonalLightingFromDate(new Date(2026, 4, 15, 5, 35)), 'dawn');
});
