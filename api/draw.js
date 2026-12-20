import { Redis } from "@upstash/redis";

const redis = Redis.fromEnv();

const NAMES = [
  "عالية","آسيا","ايتن","كابتن ملك","كابتن مريم","كابتن عمر","كابتن زهران",
  "فريدة علاء","فريدة حسام","فاطمة","حلا","هنا","جوري مخلوف","جولي","جمانة",
  "خديجة","لمار","ليلى عمرو","ليلى محمد","ليلى برنس","ليلى وجيه","ليلى ورداني",
  "مليكة","نادين","بيرلا","ريتاج","رقية","صدرة","تاليا","تالين"
];

// fixed pairings: who draws -> who they get
const FIXED = { "كابتن عمر": "تاليا" };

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
    return res.status(405).json({ error: "method not allowed" });
  }

  const { me, deviceId } = req.body || {};
  if (!me || !deviceId || !NAMES.includes(me)) {
    return res.status(400).json({ error: "bad request" });
  }

  const previous = await redis.get(`device:${deviceId}`);
  if (previous) {
    return res.status(200).json({ result: previous.result, me: previous.me, again: true });
  }

  const alreadyDrew = await redis.hget("drawn", me);
  if (alreadyDrew) {
    return res.status(409).json({ error: "الاسم ده اتسحب قبل كده من جهاز تاني" });
  }

  await redis.set("available", JSON.stringify(NAMES), { nx: true });

  for (let attempt = 0; attempt < 5; attempt++) {
    const raw = await redis.get("available");
    const available = typeof raw === "string" ? JSON.parse(raw) : raw;

    // names reserved for fixed pairings, so random draws never take them
    const reserved = Object.values(FIXED);

    let pick;
    if (FIXED[me]) {
      pick = FIXED[me];
      if (!available.includes(pick)) {
        return res.status(410).json({ error: "مفيش أسماء متاحة" });
      }
    } else {
      const choices = shuffle(
        available.filter((n) => n !== me && !reserved.includes(n))
      );
      if (choices.length === 0) {
        return res.status(410).json({ error: "مفيش أسماء متاحة" });
      }
      pick = choices[0];
    }

    const updated = available.filter((n) => n !== pick);

    const locked = await redis.set("lock", "1", { nx: true, ex: 5 });
    if (!locked) {
      await new Promise((r) => setTimeout(r, 200));
      continue;
    }

    try {
      await redis.set("available", JSON.stringify(updated));
      await redis.hset("drawn", { [me]: pick });
      await redis.set(`device:${deviceId}`, { me, result: pick });
    } finally {
      await redis.del("lock");
    }
    return res.status(200).json({ result: pick, me });
  }

  return res.status(503).json({ error: "جرب تاني بعد ثانية" });
}