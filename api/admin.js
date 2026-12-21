import { Redis } from "@upstash/redis";

const redis = new Redis({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
});

export default async function handler(req, res) {
  if (req.query.key !== process.env.ADMIN_KEY) {
    return res.status(401).send("no");
  }

  const drawn = (await redis.hgetall("drawn")) || {};
  const list = Object.entries(drawn);

  const rows = list
    .map(([from, to]) => `${from}  →  ${to}`)
    .join("\n");

  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.status(200).send(
    list.length
      ? `${list.length} of 34 drew\n\n${rows}`
      : "Nobody drew yet"
  );
}