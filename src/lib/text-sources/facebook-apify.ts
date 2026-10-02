import { z } from "zod/v4";

import { fetchApifyItems, type ApifyRequest } from "./apify";
import type { TelegramPost } from "./telegram-public";

const ItemSchema = z.object({
  postId: z.string().regex(/^\d+$/),
  // rendered as a link on the incident page
  url: z.url({ protocol: /^https$/, hostname: /^(www\.)?facebook\.com$/ }),
  time: z.string().refine((v) => Number.isFinite(Date.parse(v))),
  text: z.string().max(50_000).nullish(),
});

export function facebookWindow(dataFrom: string, now: number) {
  const since = Math.ceil((now - Date.parse(dataFrom)) / 60_000) + 5;
  return {
    minutes: Math.min(Math.max(since, 60), 180),
    truncated: since > 180,
  };
}

export async function fetchFacebookPosts(
  request: ApifyRequest,
  fetchImpl: typeof fetch = fetch,
) {
  const { items, saturated } = await fetchApifyItems(request, fetchImpl);
  const posts: TelegramPost[] = [];
  const seen = new Set<string>();
  let rejected = 0;
  for (const raw of items) {
    const item = ItemSchema.safeParse(raw);
    if (!item.success) {
      rejected++;
      continue;
    }
    const { postId, url, time, text } = item.data;
    if (!text?.trim() || seen.has(postId)) continue;
    seen.add(postId);
    posts.push({
      externalId: postId,
      url,
      publishedAt: new Date(time).toISOString(),
      text,
    });
  }
  return { posts, rejected, saturated };
}
