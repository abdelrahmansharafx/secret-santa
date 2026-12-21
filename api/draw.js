import { Redis } from "@upstash/redis";

const redis = new Redis({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
});

const NAMES = [
  "Aliya","Asia","Aitan","Captain Malak","Captain Maryam","Captain Omar","Captain Zahran",
  "Farida Alaa","Farida Hossam","Fatma","Hala","Hana","Gouri Makhlouf","Julie","Gomana",
  "Khadija","Lamar","Laila Amr","Laila Mohamed","Laila Prince","Laila Wageeh","Laila Wardany",
  "Malika","Nadine","Perla","Retaj","Roqaya","Sidra","Talia","Talin","Judy","Fayrouz",
  "Malak Tarek","Maryam","Salma","Shaza"
];

// fixed pairings: who draws -> who they get
const FIXED = { "Captain Omar": "Talia" };

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { me, deviceId } = req.body || {};
  if (!me || !deviceId || !NAMES.includes(me)) {
    return res.status(400).json({ error: "Bad request" });
  }

  const previous = await redis.get(`device:${deviceId}`);
  if (previous) {
    return res.status(200).json({ result: previous.result, me: previous.me, again: true });
  }

  const alreadyDrew = await redis.hget("drawn", me);
  if (alreadyDrew) {
    return res.status(409).json({ error: "This name was already drawn from another device" });
  }

  await redis.set("available", JSON.stringify(NAMES), { nx: true });

  for (let attempt = 0; attempt < 5; attempt++) {
    const locked = await redis.set("lock", "1", { nx: true, ex: 5 });
    if (!locked) {
      await new Promise((r) => setTimeout(r, 200));
      continue;
    }

    try {
      const raw = await redis.get("available");
      let available = typeof raw === "string" ? JSON.parse(raw) : raw;

      // add any new names that nobody has drawn yet
      const taken = Object.values((await redis.hgetall("drawn")) || {});
      const missing = NAMES.filter((n) => !available.includes(n) && !taken.includes(n));
      available = available.concat(missing);

      const reserved = Object.values(FIXED);

      let pick;
      if (FIXED[me]) {
        pick = FIXED[me];
        if (!available.includes(pick)) {
          return res.status(410).json({ error: "No names left" });
        }
      } else {
        const choices = shuffle(
          available.filter((n) => n !== me && !reserved.includes(n))
        );
        if (choices.length === 0) {
          return res.status(410).json({ error: "No names left" });
        }
        pick = choices[0];
      }

      const updated = available.filter((n) => n !== pick);

      await redis.set("available", JSON.stringify(updated));
      await redis.hset("drawn", { [me]: pick });
      await redis.set(`device:${deviceId}`, { me, result: pick });

      return res.status(200).json({ result: pick, me });
    } finally {
      await redis.del("lock");
    }
  }

  return res.status(503).json({ error: "Try again in a second" });
}