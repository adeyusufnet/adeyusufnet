// Taruh di project Next.js adeyusuf.net: app/rss.xml/route.ts
// Hasilnya bisa diakses di https://www.adeyusuf.net/rss.xml

// GANTI import ini dengan fungsi yang sekarang kamu pakai buat ambil daftar blog
// (dari file MDX, CMS, Notion, dsb). Yang penting tiap post punya: title, slug, date, description.
import { getAllPosts } from "@/lib/posts";

const SITE_URL = "https://www.adeyusuf.net";

// Bikin ulang feed tiap 1 jam (ISR), jadi nggak perlu redeploy tiap nulis artikel
export const revalidate = 3600;

function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const posts = await getAllPosts();

  const sorted = [...posts].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  const items = sorted
    .map((post) => {
      const url = `${SITE_URL}/blogs/${post.slug}`;
      return `
    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${new Date(post.date).toUTCString()}</pubDate>
      <description>${escapeXml(post.description ?? "")}</description>
    </item>`;
    })
    .join("");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Ade Yusuf · Blog</title>
    <link>${SITE_URL}/blogs</link>
    <description>Articles about frontend development, React, Next.js, performance, and UI/UX.</description>
    <language>en</language>
    <atom:link href="${SITE_URL}/rss.xml" rel="self" type="application/rss+xml" />${items}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
    },
  });
}
