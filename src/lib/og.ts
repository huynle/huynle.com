import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import satori from 'satori';
import sharp from 'sharp';

interface OgAssets {
  nexa: ArrayBuffer;
  raleway: ArrayBuffer;
  merriweather: ArrayBuffer;
  logoDataUri: string;
}

let cachedAssets: Promise<OgAssets> | null = null;

function toArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

async function loadAssets(): Promise<OgAssets> {
  if (!cachedAssets) {
    cachedAssets = (async () => {
      const root = process.cwd();
      const req = createRequire(resolve(root, 'package.json'));
      const [nexaBuf, ralewayBuf, merriBuf, logoBuf] = await Promise.all([
        readFile(resolve(root, 'public/fonts/Nexa-Bold.otf')),
        readFile(req.resolve('@fontsource/raleway/files/raleway-latin-700-normal.woff')),
        readFile(req.resolve('@fontsource/merriweather/files/merriweather-latin-400-normal.woff')),
        readFile(resolve(root, 'public/img/favicon.png')),
      ]);
      return {
        nexa: toArrayBuffer(nexaBuf),
        raleway: toArrayBuffer(ralewayBuf),
        merriweather: toArrayBuffer(merriBuf),
        logoDataUri: `data:image/png;base64,${logoBuf.toString('base64')}`,
      };
    })();
  }
  return cachedAssets;
}

export interface OgCardInput {
  title: string;
  summary: string;
  kicker?: string;
  meta?: string;
}

function clampText(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const slice = clean.slice(0, max - 1);
  const lastSpace = slice.lastIndexOf(' ');
  return `${(lastSpace > max * 0.65 ? slice.slice(0, lastSpace) : slice).trim()}…`;
}

/** Render a 1200×630 hizzle-styled PNG OpenGraph preview card using satori + sharp. */
export async function renderOgPng(input: OgCardInput): Promise<Uint8Array> {
  const assets = await loadAssets();
  const title = clampText(input.title, 95);
  const summary = clampText(input.summary, 185);
  const titleSize = title.length > 56 ? 44 : title.length > 36 ? 52 : 60;

  const node = {
    type: 'div',
    props: {
      style: {
        width: '1200px',
        height: '630px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        backgroundColor: '#ffffff',
        color: '#181d2a',
        borderTop: '12px solid #181d2a',
        padding: '54px 72px 48px',
        fontFamily: 'Raleway',
      },
      children: [
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            },
            children: [
              {
                type: 'div',
                props: {
                  style: {
                    display: 'flex',
                    alignItems: 'center',
                    gap: '18px',
                  },
                  children: [
                    {
                      type: 'img',
                      props: {
                        src: assets.logoDataUri,
                        width: 56,
                        height: 56,
                        style: { width: '56px', height: '56px' },
                      },
                    },
                    {
                      type: 'div',
                      props: {
                        style: {
                          fontFamily: 'Nexa Bold',
                          fontSize: '34px',
                          letterSpacing: '0.08em',
                          color: '#181d2a',
                        },
                        children: 'HUY LE',
                      },
                    },
                  ],
                },
              },
              {
                type: 'div',
                props: {
                  style: {
                    fontSize: '20px',
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: '#5a6878',
                  },
                  children: input.kicker ?? 'HUYNLE.COM',
                },
              },
            ],
          },
        },
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              flexDirection: 'column',
              gap: '22px',
              marginTop: '12px',
            },
            children: [
              {
                type: 'div',
                props: {
                  style: {
                    fontSize: `${titleSize}px`,
                    fontWeight: 700,
                    lineHeight: 1.18,
                    color: '#181d2a',
                  },
                  children: title,
                },
              },
              summary
                ? {
                    type: 'div',
                    props: {
                      style: {
                        fontFamily: 'Merriweather',
                        fontSize: '24px',
                        lineHeight: 1.55,
                        color: '#313537',
                      },
                      children: summary,
                    },
                  }
                : null,
            ].filter(Boolean),
          },
        },
        {
          type: 'div',
          props: {
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: '22px',
              borderTop: '2px solid #e6e9ee',
              fontSize: '20px',
              color: '#5a6878',
            },
            children: [
              {
                type: 'div',
                props: {
                  style: { color: '#2a6496', fontWeight: 700 },
                  children: 'huynle.com',
                },
              },
              {
                type: 'div',
                props: {
                  style: { color: '#5a6878' },
                  children: input.meta ?? 'Hardware & Software',
                },
              },
            ],
          },
        },
      ],
    },
  };

  const svg = await satori(node as Parameters<typeof satori>[0], {
    width: 1200,
    height: 630,
    fonts: [
      { name: 'Nexa Bold', data: assets.nexa, weight: 700, style: 'normal' },
      { name: 'Raleway', data: assets.raleway, weight: 700, style: 'normal' },
      { name: 'Merriweather', data: assets.merriweather, weight: 400, style: 'normal' },
    ],
  });

  const png = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
  return new Uint8Array(png);
}
