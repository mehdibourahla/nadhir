import { describe, expect, it } from "vitest";

import { asSeenByVisitor } from "@/server";

const post = (headers: Record<string, string>) =>
  new Request("http://nadhir.app/api/private/account?x=1", {
    method: "POST",
    headers,
    body: '{"confirmation":"DELETE"}',
  });

describe("asSeenByVisitor", () => {
  it("restores https behind the tunnel and keeps method, headers and body", async () => {
    const seen = asSeenByVisitor(
      post({ "x-forwarded-proto": "https", authorization: "Bearer t" }),
    );
    expect(seen.url).toBe("https://nadhir.app/api/private/account?x=1");
    expect(seen.method).toBe("POST");
    expect(seen.headers.get("authorization")).toBe("Bearer t");
    expect(await seen.json()).toEqual({ confirmation: "DELETE" });
  });

  it("leaves a direct request alone", () => {
    const direct = post({});
    expect(asSeenByVisitor(direct)).toBe(direct);
  });
});
