// Listen on the writing pages (personal-chat plan 14): build-time section
// extraction for /narration-index.json (what exists + hashes) and
// /blog/YYYY/MM/DD/<name>/narration-source.json (the text the chat worker
// speaks). Ported from the docs site's src/lib/narration.ts, with one change
// of intent: a post is READ WORD FOR WORD (ruling a), so the prose is kept
// whole (no length cap) and only what cannot be spoken is dropped — images,
// diagrams/code blocks, embeds and MDX machinery. Caption text is kept.
//
// Heading ids use github-slugger, which is what Astro's markdown heading
// anchors use, so a clip id === the anchor the player scrolls to.
import GithubSlugger from 'github-slugger';
import { getCollection, type CollectionEntry } from 'astro:content';
import { buildPostUrl } from './utils';

const SITE = 'https://sajivfrancis.com';

export interface NarrationSection {
  id: string;
  level: 2 | 3;
  title: string;
  text: string;
  hash: string;
}

export interface NarrationPost {
  slug: string; // the post's URL path without slashes: blog/YYYY/MM/DD/<name> — what the worker fetches and keys by
  url: string;
  title: string;
  description: string;
  lead: string;
  leadHash: string; // title + lead only: the intro clip is re-spoken only when these change
  sections: NarrationSection[];
  hash: string; // post-level change detector (title + lead + section hashes)
}

// FNV-1a, hex — a change detector, not a security hash.
export function hashOf(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// Inline markdown → plain text (what the heading anchor and the voice see).
export function inlineText(s: string): string {
  return s
    .replace(/<[^>]+>/g, '') // html / jsx tags (their text content stays)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1') // links → text
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]*)\*\*|__([^_]*)__/g, '$1$2')
    .replace(/(^|[^\w*])\*([^*\n]+)\*(?!\w)/g, '$1$2')
    .replace(/(^|[^\w])_([^_\n]+)_(?!\w)/g, '$1$2')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

// Body markdown/MDX → speakable prose. Fenced blocks (mermaid, plotly, code)
// are figures, not prose: dropped. MDX imports/exports/comments/expressions
// and component tags are dropped (a self-closing <Figure …/> goes whole,
// caption attribute included); lowercase HTML tags are removed but their
// text content (e.g. a <small> caption line) is kept; embeds (<iframe>) go.
// Table rows become "cell, cell, cell." so figures survive as sentences.
export function proseOf(md: string): string {
  let t = md
    .replace(/^import\s.*$/gm, '')
    .replace(/^export\s.*$/gm, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
    .replace(/^\s*(```|~~~)[\s\S]*?^\s*\1\s*$/gm, '\n')
    .replace(/<(iframe|video|audio|script|style|svg)\b[\s\S]*?(<\/\1>|\/>)/gi, '')
    .replace(/<[A-Z][A-Za-z0-9.]*(?:\s[^>]*)?\/>/g, '') // self-closing components (multi-line ok)
    .replace(/<\/?[A-Z][A-Za-z0-9.]*(?:\s[^>]*)?>/g, '') // component open/close tags
    .replace(/<\/?[a-z][a-z0-9]*(?:\s[^>]*)?\/?>/g, '') // html tags — text inside stays
    .replace(/^\s*\{[^}]*\}\s*$/gm, '') // bare MDX expressions
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images (alt text is a file name more often than prose)
    .replace(/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/gm, '') // table rules
    .replace(/^\s*(---|\*\*\*|___)\s*$/gm, '') // horizontal rules
    .replace(/^#{1,6}\s+/gm, '') // H1 / H4+ inside a section: keep the words
    .replace(/^\s*[-*+]\s+/gm, '') // list bullets
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^>\s?/gm, '');
  t = t
    .split('\n')
    .map((l) => {
      if (/^\s*\|.*\|\s*$/.test(l)) {
        const cells = l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => inlineText(c)).filter(Boolean);
        return cells.length ? cells.join(', ') + '.' : '';
      }
      return inlineText(l);
    })
    .join('\n');
  return t.replace(/\n{3,}/g, '\n\n').trim();
}

// Split a post body at H2/H3 headings. Text before the first heading is the
// lead (the intro clip speaks the title, then the lead).
export function extractSections(body: string | undefined): { lead: string; sections: NarrationSection[] } {
  const src = (body ?? '').replace(/\r\n/g, '\n');
  const slugger = new GithubSlugger();
  const lines = src.split('\n');
  let fence: string | null = null;
  const parts: { level: 2 | 3; title: string; id: string; buf: string[] }[] = [];
  const leadBuf: string[] = [];
  for (const line of lines) {
    const f = line.match(/^\s*(```|~~~)/);
    if (f) fence = fence === null ? f[1] : fence === f[1] ? null : fence;
    const m = fence === null && !f && line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (m) {
      const title = inlineText(m[2]);
      // Every heading level takes a slug, as Astro's anchors do, so the ids
      // of later H2/H3s stay in step with the page even after an H1/H4.
      const id = slugger.slug(title);
      if (m[1].length === 2 || m[1].length === 3) {
        parts.push({ level: m[1].length as 2 | 3, title, id, buf: [] });
        continue;
      }
    }
    (parts.length ? parts[parts.length - 1].buf : leadBuf).push(line);
  }
  const sections = parts
    .map((p) => {
      const text = proseOf(p.buf.join('\n'));
      return { id: p.id, level: p.level, title: p.title, text, hash: hashOf(p.title + '\n' + text) };
    })
    // A heading whose whole body was a diagram has nothing to read.
    .filter((s) => s.title && s.text.length > 0);
  return { lead: proseOf(leadBuf.join('\n')), sections };
}

// Editorial posts only (ruling c): not drafts, not the legacy portfolio ports.
export const isNarratable = (data: { draft?: boolean; legacy?: boolean }) => !data.draft && !data.legacy;

export const narrationSlug = (post: CollectionEntry<'blog'>) => buildPostUrl(post).replace(/^\/+|\/+$/g, '');

export function narrationPost(post: CollectionEntry<'blog'>): NarrationPost {
  const { lead, sections } = extractSections(post.body);
  const title = String(post.data.title ?? '');
  const leadHash = hashOf([title, lead].join('\n'));
  if (sections.some((s) => s.id === 'listen'))
    console.warn(`[narration] ${post.id}: a heading slugs to "listen"; #listen on this post opens the player, not that heading.`);
  return {
    slug: narrationSlug(post),
    url: `${SITE}${buildPostUrl(post)}`,
    title,
    description: String(post.data.description ?? ''),
    lead,
    leadHash,
    sections,
    hash: hashOf([leadHash, ...sections.map((x) => x.hash)].join('\n')),
  };
}

export async function listNarrationPosts(): Promise<NarrationPost[]> {
  const posts = await getCollection('blog', ({ data }) => isNarratable(data));
  return posts
    .map(narrationPost)
    .filter((p) => p.slug && (p.sections.length > 0 || p.lead.length > 0))
    .sort((a, b) => a.slug.localeCompare(b.slug));
}
