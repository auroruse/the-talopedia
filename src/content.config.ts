import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';
import { ARTICLE_TYPES as TYPES, pageSchemas } from './lib/page-schema.mjs';

export const ARTICLE_TYPES = TYPES as [string, ...string[]];
const schema = pageSchemas(z);

const articles = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/articles' }),
  schema: schema.article,
});

const portals = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/portals' }),
  schema: schema.portal,
});

export const collections = { articles, portals };
