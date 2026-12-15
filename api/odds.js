let cachedPayload = null;
let cachedAt = 0;
const CACHE_TTL_MS = 60 * 60 * 1000; // 1시간(3600초) 캐시로 무료 한도 절약

const SPORTS_LIST = [
  { key: "soccer_epl", league: "EPL" },
  { key: "soccer_spain_la_liga", league: "라리가" },
  { key: "soccer_italy_serie_a", league: "세리에A" },
  { key: "soccer_uefa_champs_league", league: "챔스" }
];

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=86400");

  const apiKey = process.env.ODDS_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "ODDS_API_KEY가 설정되지 않았습니다." });
  }

  const now = Date.now();
  if (cachedPayload && now - cachedAt < CACHE_TTL_MS) {
    return res.status(200).json({ ...cachedPayload, cached: true });
  }

  try {
    const collected = [];

    for (const sport of SPORTS_LIST) {
      const url = `https://api.the-odds-api.com/v4/sports/${sport.key}/odds/?apiKey=${apiKey}&regions=eu,uk&markets=h2h&oddsFormat=decimal`;
      const response = await fetch(url);
      if (!response.ok) continue;

      const games = await response.json();
      for (const g of games.slice(0, 4)) {
        const bookmaker = g.bookmakers && g.bookmakers[0];
        const h2h = bookmaker && bookmaker.markets && bookmaker.markets.find(m => m.key === "h2h");
        if (!h2h || !h2h.outcomes) continue;

        const homePrice = h2h.outcomes.find(o => o.name === g.home_team)?.price;
        const awayPrice = h2h.outcomes.find(o => o.name === g.away_team)?.price;
        const drawPrice = h2h.outcomes.find(o => o.name === "Draw")?.price;

        if (!homePrice || !awayPrice) continue;

        const dt = new Date(g.commence_time);
        const timeStr = dt.toLocaleTimeString("ko-KR", {
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Asia/Seoul"
        });

        collected.push({
          id: g.id,
          league: sport.league,
          time: timeStr,
          commenceTime: g.commence_time,
          home: g.home_team,
          away: g.away_team,
          odds: {
            W: Number(homePrice),
            D: drawPrice ? Number(drawPrice) : 3.30,
            L: Number(awayPrice)
          },
          trend: `${bookmaker.title || "해외 기준"} 실시간 배당`,
          tip: "실시간 API 배당 기준 · 조합 수와 시드 비중을 점검하세요."
        });
      }
    }

    const payload = {
      updatedAt: new Date().toISOString(),
      matches: collected
    };

    cachedPayload = payload;
    cachedAt = now;

    return res.status(200).json({ ...payload, cached: false });
  } catch (err) {
    if (cachedPayload) {
      return res.status(200).json({ ...cachedPayload, cached: true, warning: "임시 캐시 데이터" });
    }
    return res.status(500).json({ error: "경기 데이터를 불러오는 중 오류가 발생했습니다." });
  }
}
