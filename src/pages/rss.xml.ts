import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { getLogs, getPosts, getProjects } from '../lib/collections';

export async function GET(context: APIContext) {
  const [allPosts, logs, projects] = await Promise.all([getPosts(), getLogs(), getProjects()]);
  const posts = allPosts.filter((p) => !p.data.draft);
  const projectTitles = new Map(projects.map((p) => [p.id, p.data.title]));
  const items = [
    ...posts.map((post) => ({
      title: post.data.title,
      pubDate: post.data.date,
      description: post.data.summary,
      categories: post.data.tags,
      link: `/posts/${post.id}/`,
    })),
    ...logs.map((log) => ({
      title: `${projectTitles.get(log.data.project) ?? log.data.project}: ${log.data.title}`,
      pubDate: log.data.date,
      description: log.data.summary,
      categories: ['log', log.data.project],
      link: `/log/${log.id}/`,
    })),
  ].sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime() || a.link.localeCompare(b.link));
  return rss({
    title: `${SITE_TITLE} — Writing`,
    description: SITE_DESCRIPTION,
    site: context.site ?? 'https://huynle.com',
    items,
    customData: '<language>en</language>',
  });
}
