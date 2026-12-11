import { NextResponse } from "next/server";
import { getFeaturedSongs } from "@/lib/netease";

export async function GET() {
  try {
    const items = await getFeaturedSongs();
    return NextResponse.json({ code: 0, items });
  } catch (err) {
    console.error("[/api/featured] error:", err);
    return NextResponse.json({ code: 500, items: [], message: "获取精选曲单失败" }, { status: 500 });
  }
}
