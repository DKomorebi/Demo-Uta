import { buildLyrics } from "@/lib/lyrics";
import { parseTrackId, providers } from "@/lib/providers";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const key = parseTrackId((await context.params).id);
  if (!key) return Response.json({ lyrics: [] }, { status: 400 });
  try {
    const { lrc, yrc, tlyric, roma, yroma } = await providers[key.platform].lyrics(key.id);
    const lyrics = await buildLyrics(lrc, yrc, tlyric, roma, yroma);
    return Response.json({ lyrics });
  } catch {
    return Response.json({ lyrics: [], message: "歌词暂时无法加载" }, { status: 502 });
  }
}
