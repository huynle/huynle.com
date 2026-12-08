import type { APIRoute } from 'astro';
import type { CollectionEntry } from 'astro:content';
import { getPosts } from '../../lib/collections';
import { formatDate, readingTime } from '../../lib/content';
import { renderOgPng } from '../../lib/og';

export async function getStaticPaths() {
  const posts = await getPosts();
  return posts.map((post) => ({
    params: { slug: post.id },
    props: { post },
  }));
}

const SECTION_KICKER: Record<string, string> = {
  projs: 'PROJECTS',
  traveling: 'ADVENTURES',
  wiki: 'WIKI',
  general: 'POSTS',
};

export const GET: APIRoute = async ({ props }) => {
  const { post } = props as { post: CollectionEntry<'posts'> };
  const kicker =
    post.data.workshopTopics.length > 0 && post.data.projectTopics.length === 0
      ? 'WORKSHOP'
      : (SECTION_KICKER[post.data.section] ?? 'POSTS');
  const mins = readingTime(post.body ?? '');
  const png = await renderOgPng({
    title: post.data.title,
    summary: post.data.summary,
    kicker,
    meta: `${formatDate(post.data.lastmod ?? post.data.date)} · ${mins} min read`,
  });
  return new Response(Buffer.from(png), {
    headers: { 'Content-Type': 'image/png' },
  });
};
