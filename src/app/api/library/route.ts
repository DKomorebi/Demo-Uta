import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { libraryVersion, waitForChange } from "@/lib/library-updates";
import { libraryPlaylistInclude, playlistView } from "@/lib/playlist-view";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  let user = await getCurrentUser();
  const headers = { "Cache-Control": "private, no-store" };
  if (!user) return Response.json({user:null}, {headers});
  const after = new URL(request.url).searchParams.get("after");
  if (after) await waitForChange(user.id, after, request.signal);
  // 先取版本再读曲库，读取期间发生的更新会在下一次轮询时触发刷新。
  const version = libraryVersion(user.id);
  if (version === after) return new Response(null, {status:204, headers});
  if (after) {
    // 等待期间可能改名或改密，不能返回请求开始时的旧身份。
    user = await getCurrentUser();
    if (!user) return Response.json({ user: null }, { headers });
  }
  const where = {userId:user.id};
  const [favorites,playlists,history,platforms,skippedPlaylists] = await Promise.all([
    prisma.favorite.findMany({where, orderBy:[{createdAt:"desc"},{id:"desc"}]}),
    prisma.playlist.findMany({where, orderBy:[{createdAt:"desc"},{id:"desc"}], include:libraryPlaylistInclude}),
    prisma.playHistory.findMany({where, orderBy:[{playedAt:"desc"},{id:"desc"}],take:50}),
    prisma.platformAccount.findMany({where, select:{platform:true,nickname:true,externalUid:true,updatedAt:true}}),
    prisma.skippedPlaylist.findMany({where, orderBy:{id:"desc"}, select:{id:true,platform:true,accountId:true,name:true}}),
  ]);
  return Response.json({user,version,favorites,playlists:playlists.map(playlistView),history,platforms,skippedPlaylists}, {headers});
}
