import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { onThisDay } from '../lib/card.mjs';

/** What happened on each day of the year, off the articles, for Avium's Discord bot. */
export const GET: APIRoute = async () =>
  new Response(JSON.stringify(onThisDay(await getCollection('articles'))), { headers: { 'content-type': 'application/json' } });
