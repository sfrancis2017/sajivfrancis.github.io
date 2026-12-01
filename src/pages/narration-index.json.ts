// /narration-index.json — what can be listened to on the writing pages
// (personal-chat plan 14): every editorial post with its sections and content
// hashes. The chat worker's `warm?site=writing` compares these hashes with the
// clips it has; the text per post lives at /<slug>/narration-source.json.
// Public, like the posts themselves.
import type { APIRoute } from 'astro';
import { listNarrationPosts } from '@/lib/narration';

export const GET: APIRoute = async () => {
  const posts = await listNarrationPosts();
  const body = {
    generated: new Date().toISOString(),
    site: 'writing',
    pages: posts.map((p) => ({
      slug: p.slug,
      url: p.url,
      title: p.title,
      hash: p.hash,
      chars: p.title.length + p.lead.length + p.sections.reduce((n, s) => n + s.title.length + s.text.length, 0),
      sections: p.sections.map((s) => ({ id: s.id, level: s.level, title: s.title, hash: s.hash, chars: s.text.length })),
    })),
  };
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
