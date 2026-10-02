import { z } from "zod/v4";

const EmptySchema = z.object({ error: z.literal("no_items") });

export type ApifyRequest = {
  taskId: string;
  token: string;
  lookbackMinutes: number;
};

export async function fetchApifyItems(
  { taskId, token, lookbackMinutes }: ApifyRequest,
  fetchImpl: typeof fetch = fetch,
) {
  const response = await fetchImpl(
    `https://api.apify.com/v2/actor-tasks/${encodeURIComponent(taskId)}/run-sync-get-dataset-items?timeout=100&clean=1&maxItems=20&maxTotalChargeUsd=0.2`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        resultsLimit: 20,
        onlyPostsNewerThan: `${lookbackMinutes} minutes`,
      }),
      signal: AbortSignal.timeout(120_000),
      redirect: "manual",
    },
  );
  if (!response.ok) {
    const body = await response.text();
    const cause = /hard limit/i.test(body)
      ? "Apify usage cap reached"
      : "Apify run failed";
    throw new Error(`${cause} (HTTP ${response.status})`);
  }
  const items = z
    .array(z.unknown())
    .max(100)
    .parse(await response.json());
  return {
    items: items.filter((raw) => !EmptySchema.safeParse(raw).success),
    saturated: items.length >= 20,
  };
}
