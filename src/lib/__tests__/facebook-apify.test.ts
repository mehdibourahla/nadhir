import { describe, expect, it, vi } from "vitest";

import { publicReasonForError } from "@/lib/source-runs";
import {
  facebookWindow,
  fetchFacebookPosts,
} from "@/lib/text-sources/facebook-apify";
import items from "./fixtures/tariki-posts.json";

const [closure] = items as unknown as [Record<string, unknown> & { text: string }];
const request = { taskId: "task-t", token: "secret", lookbackMinutes: 75 };
const answering = (body: unknown, status = 201) =>
  vi.fn(async () => Response.json(body, { status }));

describe("Facebook Apify fetcher", () => {
  it("maps every post to a document with its text unchanged", async () => {
    const result = await fetchFacebookPosts(request, answering(items));
    expect(result).toMatchObject({ rejected: 0, saturated: false });
    expect(result.posts).toHaveLength(items.length);
    expect(result.posts[0]).toEqual({
      externalId: "1669103155256284",
      url: "https://www.facebook.com/reel/1836289874194642/",
      publishedAt: "2026-09-29T23:34:25.000Z",
      text: closure.text,
    });
  });

  it("asks the task for the lookback window under a charge cap", async () => {
    const fetcher = answering([]);
    await fetchFacebookPosts(request, fetcher);
    expect(fetcher).toHaveBeenCalledWith(
      expect.stringMatching(
        /^https:\/\/api\.apify\.com\/v2\/actor-tasks\/task-t\/run-sync-get-dataset-items\?.*maxTotalChargeUsd=0\.2/,
      ),
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: "Bearer secret" }),
        body: JSON.stringify({
          resultsLimit: 20,
          onlyPostsNewerThan: "75 minutes",
        }),
      }),
    );
  });

  it("reads a no_items record as an empty window", async () => {
    expect(
      await fetchFacebookPosts(request, answering([{ error: "no_items" }])),
    ).toEqual({ posts: [], rejected: 0, saturated: false });
  });

  it("skips a post without text and keeps one copy of a repeated post", async () => {
    const { text: _text, ...photoOnly } = closure;
    const result = await fetchFacebookPosts(
      request,
      answering([closure, closure, { ...photoOnly, postId: "1" }]),
    );
    expect(result.posts.map((p) => p.externalId)).toEqual([
      "1669103155256284",
    ]);
    expect(result.rejected).toBe(0);
  });

  it("rejects an item whose link is not a Facebook https url", async () => {
    const result = await fetchFacebookPosts(
      request,
      answering([{ ...closure, url: "javascript:alert(1)" }]),
    );
    expect(result).toEqual({ posts: [], rejected: 1, saturated: false });
  });

  it("flags a window that filled the 20-item page", async () => {
    const full = Array.from({ length: 20 }, (_, i) => ({
      ...closure,
      postId: String(1669103155256284 + i),
    }));
    expect(
      (await fetchFacebookPosts(request, answering(full))).saturated,
    ).toBe(true);
  });

  it("fails a capped account as an unreachable upstream", async () => {
    const capped = answering(
      {
        error: {
          type: "platform-feature-disabled",
          message: "Monthly usage hard limit exceeded",
        },
      },
      403,
    );
    const error = await fetchFacebookPosts(request, capped).catch(
      (e: Error) => e,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe(
      "Apify usage cap reached (HTTP 403)",
    );
    expect(publicReasonForError((error as Error).message)).toBe(
      "upstream_unreachable",
    );
  });

  it.each([
    ["2026-10-02T08:50:00Z", 75, false],
    ["2026-10-02T09:50:00Z", 60, false],
    ["2026-10-02T07:05:00Z", 180, false],
    ["2026-10-02T05:00:00Z", 180, true],
  ])(
    "looks back from data_from %s by %i minutes (truncated: %s)",
    (dataFrom, minutes, truncated) => {
      expect(
        facebookWindow(dataFrom, Date.parse("2026-10-02T10:00:00Z")),
      ).toEqual({ minutes, truncated });
    },
  );
});
