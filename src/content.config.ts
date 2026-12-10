import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

/**
 * GENERATED from Brain (`public,site-post` / `public,site-wiki`) by scripts/brain-export.ts, except the hand-written
 * test fixture draft-example.md. `draft: true` keeps a post out of production builds.
 */
const posts = defineCollection({
  loader: glob({ base: './src/content/posts', pattern: '**/*.{md,mdx}' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      date: z.coerce.date(),
      lastmod: z.coerce.date().optional(),
      summary: z.string(),
      tags: z.array(z.string()).default([]),
      draft: z.boolean().default(false),
      cover: image().optional(),
      section: z.enum(['posts', 'projs', 'traveling', 'wiki']).default('posts'),
      projectTopics: z.array(z.string()).default([]),
      workshopTopics: z.array(z.string()).default([]),
      adventureTopics: z.array(z.string()).default([]),
      categories: z.array(z.string()).default([]),
      archived: z.boolean().default(false),
      legacyPath: z.string().optional(),
      /** Traces the post back to its Brain entry. Never rendered. */
      brainId: z.string().optional(),
    }),
});

/** GENERATED from Brain (`public,site-log` + `project:<slug>`): short dated project updates, newest first. */
const logs = defineCollection({
  loader: glob({ base: './src/content/logs', pattern: '*.md' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    /** Slug of the project card (src/content/projects/<project>.md) this update belongs to. */
    project: z.string(),
    summary: z.string(),
    brainId: z.string(),
  }),
});

/** GENERATED from Brain by scripts/brain-export.ts. Do not edit by hand. */
const projects = defineCollection({
  loader: glob({ base: './src/content/projects', pattern: '*.md' }),
  schema: z.object({
    title: z.string(),
    status: z.enum(['active', 'paused', 'shipped']),
    summary: z.string(),
    links: z.array(z.object({ label: z.string(), url: z.url() })).default([]),
    updated: z.coerce.date(),
    /** Traces the card back to its Brain entry. Never rendered. */
    brainId: z.string(),
  }),
});

/** GENERATED from Brain: the single Now snapshot in src/content/now.md. */
const now = defineCollection({
  loader: glob({ base: './src/content', pattern: 'now.md' }),
  schema: z.object({
    updated: z.coerce.date(),
  }),
});

export const collections = { posts, projects, now, logs };
