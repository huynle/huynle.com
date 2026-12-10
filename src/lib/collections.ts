import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import {
  byDateDesc,
  byLastModDesc,
  byProjectOrder,
  computeTagCloud,
  groupTaxonomy,
  isPublished,
  type TagCloudItem,
  type TaxonomyGroup,
} from './content';

export type PostEntry = CollectionEntry<'posts'>;

/** Published posts, newest publish date first. Drafts only appear in `astro dev`. */
export async function getPosts(): Promise<PostEntry[]> {
  const posts = await getCollection('posts', (p) => isPublished(p, import.meta.env.PROD));
  return posts.sort(byDateDesc);
}

/** Published posts, most recently edited (`lastmod ?? date`) first. */
export async function getPostsByLastMod(): Promise<PostEntry[]> {
  const posts = await getCollection('posts', (p) => isPublished(p, import.meta.env.PROD));
  return posts.sort(byLastModDesc);
}

export async function getProjects(): Promise<CollectionEntry<'projects'>[]> {
  return (await getCollection('projects')).sort(byProjectOrder);
}

export type LogEntry = CollectionEntry<'logs'>;

/** Project updates, newest first (ties by id). */
export async function getLogs(): Promise<LogEntry[]> {
  return (await getCollection('logs')).sort(byDateDesc);
}

export async function getNow(): Promise<CollectionEntry<'now'>> {
  const now = await getEntry('now', 'now');
  if (!now) throw new Error('src/content/now.md is missing');
  return now;
}

export async function getProjectTopics(): Promise<TaxonomyGroup<PostEntry>[]> {
  const posts = await getPostsByLastMod();
  return groupTaxonomy(posts, (p) => p.data.projectTopics);
}

export async function getWorkshopTopics(): Promise<TaxonomyGroup<PostEntry>[]> {
  const posts = await getPostsByLastMod();
  return groupTaxonomy(posts, (p) => p.data.workshopTopics);
}

export async function getAdventureTopics(): Promise<TaxonomyGroup<PostEntry>[]> {
  const posts = await getPosts();
  return groupTaxonomy(posts, (p) => p.data.adventureTopics);
}

export async function getTags(): Promise<TaxonomyGroup<PostEntry>[]> {
  const posts = await getPostsByLastMod();
  return groupTaxonomy(posts, (p) => p.data.tags);
}

export async function getTagCloud(): Promise<TagCloudItem[]> {
  return computeTagCloud(await getTags());
}

export async function getWikiPosts(): Promise<PostEntry[]> {
  const posts = await getPostsByLastMod();
  return posts.filter((p) => p.data.section === 'wiki');
}

export async function getAdventurePosts(): Promise<PostEntry[]> {
  const posts = await getPosts();
  return posts.filter((p) => p.data.section === 'traveling' || p.data.adventureTopics.length > 0);
}

export async function getWorkshopPosts(): Promise<PostEntry[]> {
  const posts = await getPostsByLastMod();
  return posts.filter((p) => p.data.workshopTopics.length > 0);
}

export async function getArchivedPosts(): Promise<PostEntry[]> {
  const posts = await getPostsByLastMod();
  return posts.filter((p) => p.data.archived);
}
