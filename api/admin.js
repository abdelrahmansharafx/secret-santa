import { Redis } from "@upstash/redis";

const redis = Redis.fromEnv();

export default async function handler(req, res) {
  if (req.query.key !== process.env.ADMIN_KEY) {
    return res.status(401).send("no");
  }

  const drawn = (await redis.hgetall("drawn")) || {};
  const rows = Object.entries(drawn)
    .map(([from, to]) => `${from}  ←  ${to}`)
    .join("\n");

  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.status(200).send(rows || "لسه محدش سحب");
}