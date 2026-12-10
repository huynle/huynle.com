import type { APIRoute } from 'astro';
import { getLogs, getNow, getPostsByLastMod, getProjects } from '../lib/collections';
import { extractSearchText, formatDate } from '../lib/content';

export interface SearchDocument {
  url: string;
  title: string;
  section: string;
  date: string;
  summary: string;
  tags: string[];
  body: string;
}

const SECTION_LABEL: Record<string, string> = {
  projs: 'Projects',
  traveling: 'Adventures',
  wiki: 'Wiki',
  general: 'Posts',
};

export const GET: APIRoute = async () => {
  const [posts, projects, now, logs] = await Promise.all([
    getPostsByLastMod(),
    getProjects(),
    getNow(),
    getLogs(),
  ]);
  const projectTitles = new Map(projects.map((p) => [p.id, p.data.title]));

  const docs: SearchDocument[] = [
    ...posts.map((post) => {
      const section =
        post.data.workshopTopics.length > 0 && post.data.projectTopics.length === 0
          ? 'Workshop'
          : (SECTION_LABEL[post.data.section] ?? 'Posts');
      const allTags = [
        ...post.data.tags,
        ...post.data.projectTopics,
        ...post.data.workshopTopics,
        ...post.data.adventureTopics,
      ];
      return {
        url: `/posts/${post.id}/`,
        title: post.data.title,
        section,
        date: formatDate(post.data.lastmod ?? post.data.date),
        summary: post.data.summary,
        tags: [...new Set(allTags)],
        body: extractSearchText(post.body ?? '', 600),
      };
    }),
    ...projects.map((project) => ({
      url: `/projects/${project.id}/`,
      title: project.data.title,
      section: 'Active Project',
      date: formatDate(project.data.updated),
      summary: project.data.summary,
      tags: [project.data.status],
      body: extractSearchText(project.body ?? '', 400),
    })),
    ...logs.map((log) => ({
      url: `/log/${log.id}/`,
      title: log.data.title,
      section: `Log · ${projectTitles.get(log.data.project) ?? log.data.project}`,
      date: formatDate(log.data.date),
      summary: log.data.summary,
      tags: ['log', log.data.project],
      body: extractSearchText(log.body ?? '', 400),
    })),
    {
      url: '/now/',
      title: 'Now',
      section: 'Page',
      date: formatDate(now.data.updated),
      summary: 'What I am focused on right now.',
      tags: ['now'],
      body: extractSearchText(now.body ?? '', 400),
    },
    {
      url: '/about/',
      title: 'About Huy Le',
      section: 'Page',
      date: '',
      summary: 'About Huy Le — hardware, software, homelab, 3D printing, and photography.',
      tags: ['about'],
      body: 'Software and hardware development, embedded systems, homelab, 3D printers, woodworking, photography.',
    },
  ];

  return new Response(JSON.stringify(docs), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
};
