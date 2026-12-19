import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { libraryChanged } from "@/lib/library-updates";

type Row = Record<string, unknown>;
type Song = ReturnType<typeof song>;

function text(value:unknown, max=256) {
  return typeof value === "string" ? value.slice(0,max) : "";
}
function list(value:unknown, max:number):Row[] {
  if (!Array.isArray(value) || value.length > max || value.some(r => !r || typeof r !== "object")) throw Error();
  return value;
}
function date(value:unknown) {
  const ms = Date.parse(text(value));
  return new Date(Number.isFinite(ms) ? Math.min(ms,Date.now()) : 0);
}
function song(row:Row) {
  const songId = text(row.songId,100);
  const name = text(row.name);
  if (!name || !/^(?:qq:[a-z0-9]+|\d+)$/i.test(songId)) throw Error();
  return { songId, name, album:text(row.album), artists:text(row.artists), cover:text(row.cover,2048),
    duration:Math.max(0,Math.min(2147483647,Math.trunc(Number(row.duration)||0))) };
}

export async function POST(request:Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({message:"请先登录"},{status:401});
  const userId = user.id;
  let source:string;
  let favorites:(Song & {createdAt:Date})[];
  let history:(Song & {playedAt:Date})[];
  let playlists:{remoteId:string;name:string;description:string;cover:string;songs:(Song & {addedAt:Date})[]}[];
  try {
    const data = await request.json();
    source = data.source;
    if (typeof source !== "string" || !/^[a-f0-9]{64}$/.test(source)) throw Error();
    favorites = list(data.favorites,3000).map(row=>({...song(row),createdAt:date(row.createdAt)}));
    history = list(data.history,50).map(row=>({...song(row),playedAt:date(row.playedAt)}));
    playlists = list(data.playlists,200).map(row=>{
      if (!Number.isSafeInteger(row.id) || !text(row.name)) throw Error();
      return { remoteId:String(row.id), name:text(row.name,40),description:text(row.description,120),
        cover:text(row.cover,2048), songs:list(row.songs,3000).map(s=>({...song(s),addedAt:date(s.addedAt)})) };
    });
  } catch {
    return Response.json({message:"旧曲库内容无效或过大，未修改云端数据"},{status:400});
  }

  try {
    await prisma.$transaction(async tx=>{
      const existing = new Set((await tx.favorite.findMany({where:{userId},select:{songId:true}})).map(r=>r.songId));
      const additions = favorites.filter(s=>!existing.has(s.songId)).map(s=>({...s,userId}));
      if (additions.length) await tx.favorite.createMany({data:additions});
      for (const {remoteId,songs,...meta} of playlists) {
        // 按设备来源和旧歌单 ID 识别重复导入，避免覆盖用户在云端的后续编辑。
        const identity = {userId, platform:"device",accountId:source,remoteId};
        const found = await tx.playlistOrigin.findUnique({where:{userId_platform_accountId_remoteId:identity}});
        if (found) continue;
        const {id:playlistId} = await tx.playlist.create({data:{...meta,userId}});
        await tx.playlistOrigin.create({data:{...identity,playlistId}});
        if (songs.length) await tx.playlistSong.createMany({data:songs.map(s=>({...s,playlistId}))});
      }
      for (const row of history) {
        const where = {userId,songId:row.songId};
        // 同一首歌只保留两端较新的播放记录。
        const previous = await tx.playHistory.findFirst({where,orderBy:{playedAt:"desc"}});
        if (previous && previous.playedAt >= row.playedAt) continue;
        await tx.playHistory.deleteMany({where});
        await tx.playHistory.create({data:{...row,userId}});
      }
    }, {timeout:20000});
    libraryChanged(userId);
    return Response.json({message:"旧曲库已合并，原数据仍保留在本机"});
  } catch {
    return Response.json({message:"合并失败，请稍后重试"},{status:500});
  }
}
