// /blog/YYYY/MM/DD/<name>/narration-source.json — the text the chat worker
// reads aloud for a post (personal-chat plan 14, ruling a: word for word):
// the title, the lead, and every H2/H3 section with its prose. Editorial,
// non-draft posts only; the slug is the post's URL path.
import type { APIRoute, GetStaticPaths } from 'astro';
import { listNarrationPosts } from '@/lib/narration';

export const getStaticPaths: GetStaticPaths = async () => {
  const posts = await listNarrationPosts();
  return posts.map((p) => ({ params: { slug: p.slug.replace(/^blog\//, '') }, props: { post: p } }));
};

export const GET: APIRoute = async ({ props }) => {
  const p = (props as any).post;
  const body = {
    generated: new Date().toISOString(),
    site: 'writing',
    slug: p.slug, url: p.url, title: p.title, description: p.description, hash: p.hash,
    lead: p.lead, leadHash: p.leadHash,
    sections: p.sections,
  };
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
