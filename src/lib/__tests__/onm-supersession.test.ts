import { readFileSync } from "node:fs";
import { beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  upserts: [] as Record<string, unknown>[],
  upsertError: null as { message: string } | null,
  readError: null as Error | null,
  rpc: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: (...args: unknown[]) => state.rpc(...args),
    from: () => {
      const query = {
        select: () => query,
        eq: () => query,
        is: () => query,
        not: () => query,
        order: () => query,
        limit: () => query,
        range: () => query,
        upsert: async (rows: Record<string, unknown>[]) => {
          if (state.upsertError) return { error: state.upsertError };
          state.upserts.push(...rows);
          return { error: null };
        },
        then: (
          resolve: (value: unknown) => unknown,
          reject: (reason: unknown) => unknown,
        ) =>
          (state.readError
            ? Promise.reject(state.readError)
            : Promise.resolve({ data: [], error: null })
          ).then(resolve, reject),
      };
      return query;
    },
  },
}));
vi.mock("@/lib/source-archive.server", () => ({
  archivedFetch: (...args: unknown[]) => state.fetch(...args),
  ArchiveFailure: class extends Error {},
}));
import { ingestOnm } from "@/lib/ingest/onm.server";
import { ArchiveFailure } from "@/lib/source-archive.server";

const rpcCalls = (fn: string) =>
  state.rpc.mock.calls.filter(([name]) => name === fn);

function expectNothingRetiredAndStreakReset() {
  expect(rpcCalls("supersede_onm_absent")).toHaveLength(0);
  expect(rpcCalls("reset_onm_empty_series")).toHaveLength(1);
}

const feed = readFileSync(
  new URL("./fixtures/onm-atom-sample.xml", import.meta.url),
  "utf8",
);
const emptyFeed = readFileSync(
  new URL("./fixtures/onm-atom-empty.xml", import.meta.url),
  "utf8",
);

beforeEach(() => {
  state.upserts = [];
  state.upsertError = null;
  state.readError = null;
  state.rpc.mockReset().mockResolvedValue({ data: 3, error: null });
  state.fetch.mockReset().mockImplementation(async () => new Response(feed));
});

it("dates the supersession pass by the feed-level <updated>, not a bulletin", async () => {
  const run = await ingestOnm();
  expect(state.upserts).toHaveLength(4);
  expect(state.upserts.every((row) => !("superseded_at" in row))).toBe(true);
  expect(state.rpc).toHaveBeenCalledWith("supersede_onm_absent", {
    _feed_cap_ids: state.upserts.map((row) => row["cap_id"]),
    _feed_sent: "2026-08-30T15:54:23Z",
  });
  expect(run.superseded).toBe(3);
  expect(run.error).toBeUndefined();
});

it("reports a failed supersession pass instead of swallowing it", async () => {
  state.rpc.mockResolvedValue({ data: null, error: { message: "denied" } });
  const run = await ingestOnm();
  expect(run.error).toBe("ONM supersession failed: denied");
  expect(rpcCalls("reset_onm_empty_series")).toHaveLength(1);
});

it("treats a valid feed with no warnings as success and hands it to the supersession pass", async () => {
  state.fetch.mockImplementation(async () => new Response(emptyFeed));
  const run = await ingestOnm();
  expect(state.rpc).toHaveBeenCalledWith("supersede_onm_absent", {
    _feed_cap_ids: [],
    _feed_sent: "2026-11-29T16:00:55Z",
  });
  expect(state.upserts).toHaveLength(0);
  expect(run).toEqual({ fetched: 0, stored: 0, unmatched: 0, superseded: 3 });
});

it("never runs a supersession pass on a body that is not an ONM feed", async () => {
  state.fetch.mockImplementation(async () => new Response("<feed></feed>"));
  const run = await ingestOnm();
  expectNothingRetiredAndStreakReset();
  expect(run.error).toBe("ONM feed returned no CAP entries");
});

it("never treats a truncated feed as empty", async () => {
  state.fetch.mockImplementation(
    async () => new Response(emptyFeed.slice(0, emptyFeed.indexOf("<author>"))),
  );
  const run = await ingestOnm();
  expectNothingRetiredAndStreakReset();
  expect(run.error).toBe("ONM feed returned no CAP entries");
});

it.each([
  [
    "a prefixed Atom entry",
    emptyFeed.replace(
      "<rights>",
      "<atom:entry><id>x</id></atom:entry><rights>",
    ),
  ],
  [
    "a feed outside the Atom namespace",
    emptyFeed.replace(' xmlns="http://www.w3.org/2005/Atom"', ""),
  ],
])("never treats %s as empty", async (_label, body) => {
  state.fetch.mockImplementation(async () => new Response(body));
  const run = await ingestOnm();
  expectNothingRetiredAndStreakReset();
  expect(run.error).toBe("ONM feed returned no CAP entries");
});

it("stores a feed with entries but no feed-level <updated> and sends it undated so it ends the empty streak", async () => {
  state.fetch.mockImplementation(
    async () =>
      new Response(feed.replace("<updated>2026-08-30T15:54:23Z</updated>", "")),
  );
  state.rpc.mockImplementation(async (fn: string) => ({
    data: fn === "supersede_onm_absent" ? 0 : 3,
    error: null,
  }));
  const run = await ingestOnm();
  expect(state.upserts).toHaveLength(4);
  expect(state.rpc).toHaveBeenCalledWith("supersede_onm_absent", {
    _feed_cap_ids: state.upserts.map((row) => row["cap_id"]),
  });
  expect(run.error).toBeUndefined();
  expect(run.superseded).toBe(0);
});

it("keeps an unreachable feed an error", async () => {
  state.fetch.mockImplementation(async () => {
    throw new TypeError("fetch failed");
  });
  const run = await ingestOnm();
  expectNothingRetiredAndStreakReset();
  expect(run.error).toBe("fetch failed");
});

it("reports a failed empty-feed supersession pass", async () => {
  state.fetch.mockImplementation(async () => new Response(emptyFeed));
  state.rpc.mockResolvedValue({ data: null, error: { message: "denied" } });
  const run = await ingestOnm();
  expect(run.error).toBe("ONM supersession failed: denied");
  expect(rpcCalls("reset_onm_empty_series")).toHaveLength(1);
});

it.each([
  [
    "an HTML error page served with 200",
    "<!doctype html><html><body><h1>Service indisponible</h1></body></html>",
  ],
  [
    "a feed declaring CAP 1.1 instead of 1.2",
    emptyFeed.replace("emergency:cap:1.2", "emergency:cap:1.1"),
  ],
  ["an empty body", ""],
])("never retires anything on %s", async (_label, body) => {
  state.fetch.mockImplementation(async () => new Response(body));
  const run = await ingestOnm();
  expectNothingRetiredAndStreakReset();
  expect(run.error).toBe("ONM feed returned no CAP entries");
});

it("refuses a feed cut after its first warnings instead of retiring the rest", async () => {
  state.fetch.mockImplementation(
    async () =>
      new Response(
        feed.slice(0, feed.indexOf("<entry>", feed.indexOf("</entry>"))),
      ),
  );
  const run = await ingestOnm();
  expect(state.upserts).toHaveLength(0);
  expectNothingRetiredAndStreakReset();
  expect(run.error).toBe("ONM feed is incomplete");
});

it("refuses a listing hiding a prefixed Atom entry", async () => {
  state.fetch.mockImplementation(
    async () =>
      new Response(
        feed.replace("</feed>", "<atom:entry><id>x</id></atom:entry></feed>"),
      ),
  );
  const run = await ingestOnm();
  expectNothingRetiredAndStreakReset();
  expect(run.error).toBe("ONM feed is incomplete");
});

it("keeps a listed warning live even when its entry fails to parse", async () => {
  const broken = feed.replace(
    "<cap:onset>2026-08-30T18:00:00Z</cap:onset>",
    "<cap:onset>not-a-date</cap:onset>",
  );
  state.fetch.mockImplementation(async () => new Response(broken));
  await ingestOnm();
  expect(state.upserts).toHaveLength(3);
  expect(state.rpc).toHaveBeenCalledWith("supersede_onm_absent", {
    _feed_cap_ids: expect.arrayContaining([
      "urn:oid:2.49.0.1.12.0.2026.8.30.15.54.22.25497",
    ]),
    _feed_sent: "2026-08-30T15:54:23Z",
  });
  expect(state.rpc.mock.calls[0]![1]._feed_cap_ids).toHaveLength(4);
});

it.each([
  ["a non-2xx response", async () => new Response("", { status: 503 })],
  [
    "an archive failure",
    async () => {
      throw new ArchiveFailure("archive down");
    },
  ],
])("ends the empty streak on %s", async (_label, fetchImpl) => {
  state.fetch.mockImplementation(fetchImpl);
  await ingestOnm().catch(() => undefined);
  expectNothingRetiredAndStreakReset();
});

it("ends the empty streak when the warnings cannot be stored", async () => {
  state.upsertError = { message: "denied" };
  const run = await ingestOnm();
  expect(run.error).toBe("onm_vigilance upsert failed: denied");
  expectNothingRetiredAndStreakReset();
});

it("ends the empty streak and rethrows when wilayas cannot be read", async () => {
  state.readError = new Error("admin_units down");
  await expect(ingestOnm()).rejects.toThrow("admin_units down");
  expectNothingRetiredAndStreakReset();
});

it.each([
  ["an empty feed", emptyFeed],
  ["a feed with warnings", feed],
])("leaves the streak to the supersession pass on %s", async (_label, body) => {
  state.fetch.mockImplementation(async () => new Response(body));
  state.rpc.mockResolvedValue({ data: 0, error: null });
  const run = await ingestOnm();
  expect(run.error).toBeUndefined();
  expect(rpcCalls("reset_onm_empty_series")).toHaveLength(0);
});

it("logs a failed streak reset without masking the original error", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  state.fetch.mockImplementation(async () => new Response("", { status: 503 }));
  state.rpc.mockResolvedValue({ data: null, error: { message: "denied" } });
  const run = await ingestOnm();
  expect(run.error).toBe("ONM feed 503");
  expect(log).toHaveBeenCalledWith("ONM empty series reset failed: denied");
  log.mockRestore();
});

it("keeps the original exception when the streak reset itself throws", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  state.readError = new Error("admin_units down");
  state.rpc.mockRejectedValue(new TypeError("fetch failed"));
  await expect(ingestOnm()).rejects.toThrow("admin_units down");
  expect(log).toHaveBeenCalledWith(
    "ONM empty series reset failed: fetch failed",
  );
  log.mockRestore();
});
