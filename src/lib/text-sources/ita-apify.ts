import { z } from "zod/v4";

import { fetchApifyItems, type ApifyRequest } from "./apify";
import type { ItaFeedPost } from "./ita-feed";

const ItemSchema = z.object({
  postId: z.string().regex(/^\d+$/),
  pageName: z.string().regex(/^[a-zA-Z0-9._-]{1,100}$/),
  time: z.string().refine((v) => Number.isFinite(Date.parse(v))),
  text: z
    .string()
    .max(50_000)
    .refine((v) => v.trim().length > 0),
  pageAdLibrary: z.object({ id: z.string().regex(/^\d+$/) }),
});

export async function fetchItaApifyPosts(
  request: ApifyRequest,
  fetchImpl: typeof fetch = fetch,
) {
  const { items, saturated } = await fetchApifyItems(request, fetchImpl);
  const posts: ItaFeedPost[] = [];
  const seen = new Set<string>();
  let rejected = 0;
  for (const raw of items) {
    const item = ItemSchema.safeParse(raw);
    if (!item.success) {
      rejected++;
      continue;
    }
    const id = `${item.data.pageAdLibrary.id}_${item.data.postId}`;
    if (seen.has(id)) continue;
    seen.add(id);
    posts.push({
      id,
      uri: item.data.pageName,
      created_time: new Date(item.data.time)
        .toISOString()
        .replace(/\.\d{3}Z$/, "Z"),
      message: item.data.text,
      region: "",
      type: [],
    });
  }
  return { posts, rejected, saturated };
}
