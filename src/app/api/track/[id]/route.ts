import type { NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSongDetail } from "@/lib/netease";
import { providers, parseTrackId } from "@/lib/providers";

function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\(（\[【][^\)）\]】]*[\)）\]】]/g, "")
    .replace(/[\s\-_·・/／,，、.。!！?？~～]/g, "")
    .trim();
}

function isStrictSameSong(
  targetName: string,
  targetArtists: string,
  candName: string,
  candArtists: string
): boolean {
  const tn = normalizeName(targetName);
  const cn = normalizeName(candName);
  if (!tn || !cn || tn !== cn) return false;
  const ta = normalizeName(targetArtists);
  const ca = normalizeName(candArtists);
  if (!ta || !ca) return true;
  return ta.includes(ca) || ca.includes(ta);
}

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const key = parseTrackId(id);
  if (!key) return Response.json({ message: "无效曲目" }, { status: 400 });
  const params = request.nextUrl.searchParams;
  const fallback = {
    id, name: params.get("name") || "未知曲目", artists: params.get("artists") || "",
    album: params.get("album") || "", cover: params.get("cover") || "",
    duration: 0, source: key.platform,
  };
  try {
    const user = await getCurrentUser();
    const accounts = user ? await prisma.platformAccount.findMany({
      where: { userId: user.id }, select: { platform: true, cookie: true },
    }) : [];
    const cookie = (platform: string) => accounts.find(a => a.platform === platform)?.cookie;
    const standard = key.platform === "netease" && params.get("quality") === "standard";
    const [audio, detail] = await Promise.all([
      providers[key.platform].audio(key.id, cookie(key.platform), standard ? "standard" : "auto"),
      key.platform === "netease" && !standard ? getSongDetail(key.id, AbortSignal.timeout(3500)).catch(() => null) : null,
    ]);
    if (!audio.playable && key.platform === "qq" && params.get("name")) {
      const candidates = await providers.netease
        .search([fallback.name, fallback.artists].join(" "), 1, 6)
        .catch(() => []);
      for (const song of candidates) {
        if (!isStrictSameSong(fallback.name, fallback.artists, song.name, song.artists)) continue;
        const alt = await providers.netease.audio(song.id, cookie("netease"));
        if (alt.playable) {
          return Response.json({
            track: { ...song, id }, lyricsId: song.id,
            audio: { ...alt, isFallback: true, message: "已切换至网易云同名音源" },
          });
        }
      }
    }
    return Response.json({ track: detail || fallback, audio, lyricsId: id });
  } catch {
    return Response.json({ message: "曲目解析失败" }, { status: 502 });
  }
}
