import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { ledeOf, asset } from '../lib/inline.mjs';
import { firstImage } from '../lib/featured.mjs';
import { categoryOf } from '../lib/categories.mjs';
import { nation } from '../lib/registry.mjs';
import { factsOf, summaryOf } from '../lib/card.mjs';

/** What a Discord card says of a page beyond its name (scripts/announce.mjs, and Avium's Discord bot): its
    category, its picture, the nations on its byline, its native name, its opening and its facts. Left out when there is nothing to say. */
const card = (e: any) => {
  const picture = firstImage(e.data, e.body);
  const by = (e.data.authors?.length ? e.data.authors : [e.data.nation]).map((id: string) => nation(id)).filter(Boolean);
  return {
    category: categoryOf(e.data.type).name,
    ...(picture ? { picture: asset(picture) } : {}),
    ...(by.length ? { nations: by.map((n: any) => n.name) } : {}),
    ...(by[0]?.flag ? { flag: asset(by[0].flag) } : {}),
    ...(e.data.nativeTitle ? { native: [].concat(e.data.nativeTitle) } : {}),
    summary: summaryOf(e.body),
    facts: factsOf(e.data),
  };
};

export const GET: APIRoute = async () => {
  const all = await getCollection('articles');
  // A portal is a page like any other: it is searched by name, listed in the
  // editor and titled from its own file. Its slug carries the prefix the link
  // syntax uses, so [[portal:nichirin]] and this agree on one spelling.
  const portals = await getCollection('portals');
  return new Response(
    JSON.stringify([
      ...all.map((e) => ({
        slug: e.id,
        title: e.data.title,
        type: e.data.type,
        icon: e.data.icon ?? null,
        lede: ledeOf(e.body),
        ...card(e),
      })),
      ...portals.map((e) => ({
        slug: 'portal:' + e.id,
        title: e.data.title,
        type: 'portal',
        icon: null,
        lede: ledeOf(e.body),
      })),
    ]),
    { headers: { 'content-type': 'application/json' } }
  );
};
