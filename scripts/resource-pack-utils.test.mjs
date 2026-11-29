import test from "node:test";
import assert from "node:assert/strict";
import { category, isRestricted, isModBayTextureDetailPath, normalizeSourceUrl, parseRelativeUpdatedDate, subtractCalendarYear, titleKey } from "./resource-pack-utils.mjs";

test("source URL canonicalization removes tracking noise and fragments",()=>{
 assert.equal(normalizeSourceUrl("https://WWW.Example.com/packs/demo/?utm_source=x&b=2#gallery"),"https://example.com/packs/demo?b=2");
});
test("URL canonicalization rejects insecure and malformed URLs",()=>{
 assert.equal(normalizeSourceUrl("http://example.com/pack"),"");
 assert.equal(normalizeSourceUrl("not a url"),"");
});
test("category mapping handles Japanese and English synonyms",()=>{
 assert.equal(category("Realistic shader pack"),"シェーダー");
 assert.equal(category("自然な草と木"),"自然・植物");
 assert.equal(category("日本語フォント"),"言語・フォント");
});
test("safety filter normalizes full-width text and Japanese terms",()=>{
 assert.equal(isRestricted("full-width text ＷＥＡＰＯＮ pack"),true);
 assert.equal(isRestricted("日本語の武器テーマ"),true);
 assert.equal(isRestricted("soft sky clouds"),false);
});
test("title key normalizes compatibility forms and punctuation",()=>{
 assert.equal(titleKey("Ｃｌｏｕｄ Ｐａｃｋ!"),"cloudpack");
});
test("calendar retention subtracts one calendar year and clamps leap day",()=>{
 assert.equal(subtractCalendarYear(new Date("2024-02-29T12:00:00.000Z")).toISOString(),"2023-02-28T12:00:00.000Z");
});


test("relative updated labels are converted using the supplied current date",()=>{
 const now=new Date("2026-11-29T12:00:00.000Z");
 assert.equal(parseRelativeUpdatedDate("Updated 4 days ago",now).toISOString(),"2026-11-25T12:00:00.000Z");
 assert.equal(parseRelativeUpdatedDate("Last updated yesterday",now).toISOString(),"2026-11-28T12:00:00.000Z");
 assert.equal(parseRelativeUpdatedDate("Yesterday, 03:01",now,true).toISOString(),"2026-11-28T12:00:00.000Z");
 assert.equal(parseRelativeUpdatedDate("Today, 03:01",now,true).toISOString(),"2026-11-29T12:00:00.000Z");
 assert.equal(parseRelativeUpdatedDate("4 days ago",now),null);
});

test("ModBay discovery only accepts actual HTML texture detail pages",()=>{
 assert.equal(isModBayTextureDetailPath("https://modbay.org/textures/7260-rabbit-expanded.html"),true);
 assert.equal(isModBayTextureDetailPath("https://modbay.org/textures/16x"),false);
 assert.equal(isModBayTextureDetailPath("https://modbay.org/textures/page/2/"),false);
 assert.equal(isModBayTextureDetailPath("https://example.com/textures/7260-pack.html"),false);
});
