import type { APIRoute } from 'astro';
import { SITE_DESCRIPTION } from '../../consts';
import { renderOgPng } from '../../lib/og';

export const GET: APIRoute = async () => {
  const png = await renderOgPng({
    title: 'Hardware, Software & Workshop Notes',
    summary: SITE_DESCRIPTION,
    kicker: 'BLOG & NOTEBOOK',
    meta: 'Projects · Workshop · Adventures · Wiki',
  });
  return new Response(Buffer.from(png), {
    headers: { 'Content-Type': 'image/png' },
  });
};
