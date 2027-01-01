const fs = require("fs");
const path = require("path");

const API_KEY = process.env.HENRIK_API_KEY;
const DATA_PATH = path.join(__dirname, "..", "data.json");
const REGION = "kr";

function getKstDateString() {
  const now = new Date();
  const kst = new Date(now.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

async function fetchPlayerMmr(name, tag) {
  const url = `https://api.henrikdev.xyz/valorant/v2/mmr/${REGION}/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`;
  const res = await fetch(url, {
    headers: { Authorization: API_KEY },
  });

  if (!res.ok) {
    throw new Error(`${name}#${tag} 조회 실패 (HTTP ${res.status})`);
  }

  const json = await res.json();
  const data = json.data?.current_data;
  if (!data || typeof data.elo !== "number") {
    throw new Error(`${name}#${tag} 랭크 데이터가 아직 없습니다.`);
  }

  return {
    elo: data.elo,
    rr: data.ranking_in_tier ?? 0,
    tier: data.currenttierpatched ?? "Unranked",
  };
}

async function main() {
  if (!API_KEY) {
    throw new Error("HENRIK_API_KEY 환경변수가 설정되지 않았습니다.");
  }

  const db = JSON.parse(fs.readFileSync(DATA_PATH, "utf-8"));
  const today = getKstDateString();

  for (const player of db.players) {
    try {
      const mmr = await fetchPlayerMmr(player.name, player.tag);

      if (player.startElo === null) {
        player.startElo = mmr.elo;
      }

      player.currentElo = mmr.elo;
      player.tier = mmr.tier;
      player.rr = mmr.rr;

      const targetElo = typeof player.targetElo === "number" ? player.targetElo : mmr.elo;
      const remaining = targetElo - mmr.elo;

      const existing = player.history.find((h) => h.date === today);
      if (existing) {
        existing.elo = mmr.elo;
        existing.tier = mmr.tier;
        existing.rr = mmr.rr;
        existing.remaining = remaining;
      } else {
        player.history.push({
          date: today,
          elo: mmr.elo,
          tier: mmr.tier,
          rr: mmr.rr,
          remaining,
        });
      }

      const statusText =
        remaining <= 0
          ? `달성 완료 (초과 ${Math.abs(remaining)})`
          : `목표까지 ${remaining} 남음`;
      console.log(`✅ ${player.name}#${player.tag}: ${mmr.tier} (${mmr.rr} RR) | ${statusText}`);
    } catch (err) {
      console.error(`❌ ${player.name}#${player.tag} 오류:`, err.message);
    }
  }

  db.updatedAt = new Date().toISOString();
  fs.writeFileSync(DATA_PATH, JSON.stringify(db, null, 2) + "\n", "utf-8");
}

main();
