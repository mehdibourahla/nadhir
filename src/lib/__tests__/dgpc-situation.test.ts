import { describe, expect, it, vi } from "vitest";

import {
  readSituation,
  type SituationDependencies,
} from "@/lib/text-sources/dgpc-situation.server";
import type { OpenRouterRequest } from "@/lib/text-sources/extract-llm.server";
import tarikiPosts from "./fixtures/tariki-posts.json";

const situationPost = `🚨🚨 الحالة العامة إثر التقلبات الجوية على الساعة 20سا00د – 19/09/2026
◀️◀️ ولايــــــــــــــــــــــة سيدي بلعباس
🔴 بلدية بئر الحمام / بلدية مرحومة
🟢 الطريق الوطني رقم 104 الرابط بين بلديتي بئر الحمام ومرحومة مقطوع أمام حركة المرور بسبب ارتفاع منسوب مياه وادي مرحومة.
#الحماية_المدنية_الجزائرية`;

const relayPost = `🔴 نشرية جوية خاصة (رياح قوية 💨💨)
🚨 تبعًا للنشرية الجوية الخاصة الصادرة عن الديوان الوطني للأرصاد الجوية، تخص هبوب رياح قوية،
📍 الولايات المعنية:
#وهران، #مستغانم، #الشلف.
⚠️ تنبيه:
يُرجى توخي الحيطة والحذر أثناء السياقة، وتثبيت الأشياء العرضة للتطاير، وتفادي التواجد بالقرب من الأشجار واللافتات.`;

const empty = {
  items: [],
  advice_text: null,
  advice_wilayas: [],
  valid_from: null,
  valid_to: null,
};

function answering(payload: unknown): SituationDependencies {
  return {
    apiKey: "key",
    model: "m",
    complete: async () => ({ content: JSON.stringify(payload) }),
  };
}

describe("readSituation", () => {
  it("keeps a road closure whose evidence is copied from the post", async () => {
    const result = await readSituation(
      situationPost,
      answering({
        ...empty,
        disposition: "situation_report",
        items: [
          {
            hazard: "road",
            wilaya: "سيدي بلعباس",
            commune: "مرحومة",
            place: "الطريق الوطني رقم 104",
            state: "ongoing",
            evidence:
              "الطريق الوطني رقم 104 الرابط بين بلديتي بئر الحمام ومرحومة مقطوع أمام حركة المرور",
          },
          {
            hazard: "flood",
            wilaya: "سيدي بلعباس",
            commune: "بئر الحمام",
            place: null,
            state: "ongoing",
            evidence: "فيضان واد كبير في وسط المدينة",
          },
        ],
      }),
    );
    expect(result.disposition).toBe("situation_report");
    expect(result.items.map((i) => i.hazard)).toEqual(["road"]);
    expect(result.rejected).toBe(1);
  });

  it("keeps the authority's advice only when it is the post's own words", async () => {
    const advice =
      "يُرجى توخي الحيطة والحذر أثناء السياقة، وتثبيت الأشياء العرضة للتطاير، وتفادي التواجد بالقرب من الأشجار واللافتات.";
    const kept = await readSituation(
      relayPost,
      answering({
        ...empty,
        disposition: "weather_relay",
        advice_text: advice,
        advice_wilayas: ["وهران", "مستغانم", "الشلف"],
      }),
    );
    expect(kept.advice?.text).toBe(advice);
    expect(kept.advice?.wilayas).toEqual(["وهران", "مستغانم", "الشلف"]);

    const invented = await readSituation(
      relayPost,
      answering({
        ...empty,
        disposition: "weather_relay",
        advice_text: "ابقوا في منازلكم",
        advice_wilayas: ["وهران"],
      }),
    );
    expect(invented.advice).toBeNull();
    expect(invented.rejected).toBe(1);
  });

  it("drops a validity the model did not write as a timestamp", async () => {
    const result = await readSituation(
      relayPost,
      answering({
        ...empty,
        disposition: "weather_relay",
        advice_text:
          "يُرجى توخي الحيطة والحذر أثناء السياقة، وتثبيت الأشياء العرضة للتطاير",
        advice_wilayas: ["وهران"],
        valid_from: "jeudi 18h",
        valid_to: "2026-09-20T21:00:00+01:00",
      }),
    );
    expect(result.advice).toMatchObject({
      validFrom: null,
      validTo: "2026-09-20T21:00:00+01:00",
    });
  });

  it("publishes nothing from a retrospective post", async () => {
    const result = await readSituation(
      situationPost,
      answering({
        ...empty,
        disposition: "retrospective",
        items: [
          {
            hazard: "road",
            wilaya: null,
            commune: null,
            place: null,
            state: "ongoing",
            evidence: "الطريق الوطني رقم 104",
          },
        ],
      }),
    );
    expect(result.items).toEqual([]);
    expect(result.advice).toBeNull();
  });

  it("fails loudly on a malformed answer and without a key", async () => {
    await expect(
      readSituation(situationPost, answering({ disposition: "weird" })),
    ).rejects.toThrow(/unexpected shape/);
    await expect(
      readSituation(situationPost, {
        ...answering(empty),
        apiKey: undefined,
      }),
    ).rejects.toThrow(/no api key/);
  });

  describe("on a Facebook post", () => {
    const flooding = tarikiPosts[2]!.text;
    const road = (evidence: string) => ({
      ...empty,
      disposition: "situation_report",
      items: [
        {
          hazard: "road",
          wilaya: "إليزي",
          commune: "إليزي",
          place: "الطريق الوطني رقم 03",
          state: "ongoing",
          evidence,
        },
      ],
    });

    it("names its source to the model and strips tatweel from the post", async () => {
      const complete = vi.fn(async (_request: OpenRouterRequest) => ({
        content: JSON.stringify({ ...empty, disposition: "other" }),
      }));
      await readSituation(
        "الطريـــق الوطني رقم 03 مقطوع",
        { apiKey: "key", model: "google/gemini-2.5-pro", complete },
        "Gendarmerie Nationale (Tariki)",
      );
      const request = complete.mock.calls[0]![0];
      expect(request.model).toBe("google/gemini-2.5-pro");
      expect(request.messages[0]!.content).toContain(
        "You read posts from Gendarmerie Nationale (Tariki)",
      );
      expect(request.messages[1]!.content).toContain(
        "الطريق الوطني رقم 03 مقطوع",
      );
    });

    it.each([
      [
        "hashtags and underscores dropped",
        flooding,
        "صعوبة في السير بالوطني رقم 03 الرابط بين ولايتي إليزي و جانت",
      ],
      [
        "emoji dropped",
        tarikiPosts[0]!.text,
        "طريق مغلق الطريق الوطني رقم 01 في شطره الرابط بين قرية أراك وعين امقل",
      ],
      [
        "tatweel dropped",
        "#إليزي الطريـــق الوطني رقم 03 مقطوع",
        "الطريق الوطني رقم 03 مقطوع",
      ],
    ])("accepts a faithful quote with %s", async (_case, post, evidence) => {
      const result = await readSituation(post, answering(road(evidence)));
      expect(result.items).toHaveLength(1);
      expect(result.rejected).toBe(0);
    });

    it("rejects a quote whose letters lost their dots", async () => {
      const result = await readSituation(
        flooding,
        answering(
          road("صعوبه فى السير بالوطنى رقم 03 الرابط بين ولايتى إليزى"),
        ),
      );
      expect(result.items).toEqual([]);
      expect(result.rejected).toBe(1);
    });
  });
});
