import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { routing, LOCALE_LABELS, isLocale } from "@/lib/i18n/routing";
import { FREE_PLAN } from "@/lib/pricing";

/**
 * A missing translation does not throw at build time. It renders the key, so
 * a French visitor reads `nav.pricing` where the word Tarifs should be, and
 * nobody notices until a customer does. These compare the dictionaries
 * against each other instead.
 */

const DIR = path.join(process.cwd(), "messages");

function load(locale: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(path.join(DIR, `${locale}.json`), "utf8"));
}

/** Every leaf key, as dotted paths, so nesting differences are caught too. */
function keyPaths(obj: unknown, prefix = ""): string[] {
  if (typeof obj !== "object" || obj === null) return [prefix];
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
    keyPaths(v, prefix ? `${prefix}.${k}` : k)
  );
}

test("every locale has a dictionary file", () => {
  for (const locale of routing.locales) {
    assert.ok(
      fs.existsSync(path.join(DIR, `${locale}.json`)),
      `messages/${locale}.json is missing`
    );
  }
});

test("every locale translates exactly the same keys", () => {
  const base = keyPaths(load(routing.defaultLocale)).sort();
  for (const locale of routing.locales) {
    if (locale === routing.defaultLocale) continue;
    const theirs = keyPaths(load(locale)).sort();
    const missing = base.filter((k) => !theirs.includes(k));
    const extra = theirs.filter((k) => !base.includes(k));
    assert.deepEqual(
      missing,
      [],
      `${locale} is missing: ${missing.join(", ")} — those render as the raw key`
    );
    assert.deepEqual(extra, [], `${locale} has keys English does not: ${extra.join(", ")}`);
  }
});

test("no translation is blank", () => {
  // An empty string renders as nothing at all, which reads as a layout bug
  // rather than a missing word.
  for (const locale of routing.locales) {
    const dict = load(locale);
    const walk = (obj: unknown, at: string) => {
      if (typeof obj === "string") {
        assert.notEqual(obj.trim(), "", `${locale}: ${at} is empty`);
        return;
      }
      for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
        walk(v, at ? `${at}.${k}` : k);
      }
    };
    walk(dict, "");
  }
});

test("a translation left in English is at least deliberate", () => {
  // Some strings are the same in both languages — "Contact", "Selryn". The
  // test is not that they differ, but that the ones that should differ do.
  const en = load("en") as Record<string, Record<string, string>>;
  const fr = load("fr") as Record<string, Record<string, string>>;
  const mustDiffer = [
    ["nav", "pricing"],
    ["nav", "signIn"],
    ["nav", "dashboard"],
    ["nav", "startFree"],
    ["footer", "privacy"],
    ["footer", "terms"],
  ] as const;
  for (const [group, key] of mustDiffer) {
    assert.notEqual(
      fr[group][key],
      en[group][key],
      `fr.${group}.${key} is still the English string`
    );
  }
});

test("the nav's free-plan button still says what the pricing table calls it", () => {
  // The navbar used to render FREE_PLAN.cta directly, which made the two
  // impossible to disagree. It renders a translation now, so the agreement
  // has to be asserted instead of structural.
  const en = load("en") as Record<string, Record<string, string>>;
  assert.equal(en.nav.startFree, FREE_PLAN.cta);
});

test("the default locale is the one the site already lived at", () => {
  // `as-needed` plus an English default is what keeps every existing URL and
  // every indexed page working. Changing either moves the English site to
  // /en and breaks inbound links.
  assert.equal(routing.defaultLocale, "en");
  assert.equal(routing.localePrefix, "as-needed");
});

test("every locale has a label written in its own language", () => {
  for (const locale of routing.locales) {
    assert.ok(LOCALE_LABELS[locale], `no switcher label for ${locale}`);
  }
  assert.ok(isLocale("fr"));
  assert.ok(!isLocale("frobnicate"), "a near-miss path would be read as a locale");
});
