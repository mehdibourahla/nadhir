import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ar } from "@/i18n/locales/ar";
import { en } from "@/i18n/locales/en";
import type { OfficialIncident } from "@/lib/nadhir";

const state = vi.hoisted(() => ({ locale: "en" }));

vi.mock("react-i18next", async () => {
  const { ar } = await import("@/i18n/locales/ar");
  const { en } = await import("@/i18n/locales/en");
  const tables: Record<string, unknown> = { ar, en };
  return {
    useTranslation: () => ({
      t: (key: string, values: Record<string, string> = {}) => {
        const text = key
          .split(".")
          .reduce<unknown>(
            (node, part) => (node as Record<string, unknown>)[part],
            tables[state.locale],
          );
        return String(text).replace(
          /\{\{(\w+)\}\}/g,
          (_, name: string) => values[name] ?? "",
        );
      },
    }),
  };
});
vi.mock("@/components/share/IncidentShareSheet", () => ({
  IncidentShareSheet: () => null,
}));

const { OfficialIncidentDetail } =
  await import("@/components/nadhir/OfficialIncidentDetail");

const unit = {
  name_ar: "تمنراست",
  name_fr: "Tamanrasset",
  name_en: "Tamanrasset",
  name_kab: null,
  lat: 22.8,
  lon: 5.5,
};
const incident = (label: string): OfficialIncident => ({
  id: "i1",
  wilaya_id: "w",
  commune_id: null,
  kind: "road",
  status: "ongoing",
  precision: "wilaya",
  authority_tier: "national",
  place_text: "الطريق الوطني رقم 01",
  first_reported_at: "2026-09-29T23:34:25Z",
  last_reported_at: "2026-09-29T23:34:25Z",
  as_of: "2026-09-29T23:34:25Z",
  updated_at: "2026-09-29T23:34:25Z",
  unlisted_at: null,
  mention_count: 1,
  evidence: "الطريق الوطني رقم 01 مقطوع",
  commune: null,
  wilaya: unit,
  latest_mention: { document: null, source: { label } },
});

describe("official incident detail", () => {
  it.each([
    ["en", en.official.disclaimerHazard],
    ["ar", ar.official.disclaimerHazard],
  ])(
    "relays a hazard from the source that reported it (%s)",
    (locale, disclaimer) => {
      state.locale = locale;
      const html = (label: string) =>
        renderToStaticMarkup(
          <OfficialIncidentDetail
            incident={incident(label)}
            locale={locale as "en" | "ar"}
            now={Date.parse("2026-09-30T00:00:00Z")}
          />,
        );
      const relayed = (label: string) =>
        disclaimer.replace("{{source}}", label).replaceAll("'", "&#x27;");
      const tariki = html("Gendarmerie Nationale (Tariki)");
      expect(tariki).toContain(relayed("Gendarmerie Nationale (Tariki)"));
      expect(tariki).not.toMatch(/Protection Civile|الحماية المدنية/);
      expect(html("Protection Civile (DGPC) Telegram")).toContain(
        relayed("Protection Civile (DGPC) Telegram"),
      );
    },
  );
});
