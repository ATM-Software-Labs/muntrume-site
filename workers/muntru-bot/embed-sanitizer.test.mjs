import test from "node:test";
import assert from "node:assert/strict";
import {
  isGarage61RecordEmbed,
  isValidThumbnailUrl,
  sanitizeEmbedThumbnailSync,
  sanitizeEmbedThumbnail,
  VERIFIED_STATIC_FALLBACK_ICON,
} from "./embed-sanitizer.mjs";

test("detects Garage 61 team record embeds by fields and Open Ranking link", () => {
  const emb = {
    title: "New Team Record",
    fields: [
      { name: "Track", value: "Homestead Miami Speedway" },
      { name: "Car", value: "Porsche 718 Cayman GT4" },
      { name: "Team", value: "Muntrume Motorsport" },
      { name: "Old", value: "1:28.412" },
      { name: "New", value: "1:27.950" },
    ],
    description: "[Open Ranking](https://garage61.net/app/teams/muntrume-motorsport)",
  };
  assert.equal(isGarage61RecordEmbed(emb), true);
});

test("rejects empty, non-HTTPS, SVG, and expiring S3/Backblaze thumbnails", () => {
  assert.equal(isValidThumbnailUrl(""), false);
  assert.equal(isValidThumbnailUrl("http://garage61.net/img.png"), false);
  assert.equal(isValidThumbnailUrl("https://muntru.me/logo.svg"), false);
  assert.equal(isValidThumbnailUrl("https://s3.us-west-002.backblazeb2.com/foo.png?X-Amz-Expires=600"), false);
  assert.equal(isValidThumbnailUrl("https://muntru.me/assets/img/logo-128.png"), true);
});

test("omits broken thumbnail completely when no fallback is specified", () => {
  const emb = { title: "Team Record", thumbnail: { url: "" } };
  const res = sanitizeEmbedThumbnailSync(emb);
  assert.equal(res.changed, true);
  assert.equal("thumbnail" in res.embed, false);
});

test("omits thumbnail when async HEAD probe fails (404 / non-image)", async () => {
  const emb = {
    title: "Team Record",
    thumbnail: { url: "https://cdn.example.com/broken-thumb.png" },
  };
  const fakeFetch = async () => ({
    ok: false,
    status: 404,
    headers: { get: () => "text/html" },
  });
  const res = await sanitizeEmbedThumbnail(emb, { probeHead: true, fetchImpl: fakeFetch });
  assert.equal(res.changed, true);
  assert.equal("thumbnail" in res.embed, false);
});

test("uses verified static fallback icon only when explicitly provided and HEAD succeeds", async () => {
  const emb = {
    title: "Team Record",
    thumbnail: { url: "https://cdn.example.com/expired?X-Amz-Expires=1" },
  };
  const fakeFetch = async (url) => ({
    ok: url === VERIFIED_STATIC_FALLBACK_ICON,
    status: url === VERIFIED_STATIC_FALLBACK_ICON ? 200 : 403,
    headers: { get: () => "image/png" },
  });
  const res = await sanitizeEmbedThumbnail(emb, {
    probeHead: true,
    fallbackUrl: VERIFIED_STATIC_FALLBACK_ICON,
    fetchImpl: fakeFetch,
  });
  assert.equal(res.changed, true);
  assert.equal(res.embed.thumbnail.url, VERIFIED_STATIC_FALLBACK_ICON);
});
