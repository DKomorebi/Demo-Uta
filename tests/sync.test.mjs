import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PrismaClient } from "@prisma/client";
import { importPlaylist } from "../src/lib/import-playlist.ts";
import { libraryPlaylistInclude, playlistView } from "../src/lib/playlist-view.ts";

test("同名本地和跨平台歌单相互独立，重试与改名复用远程编号", async () => {
  const dir = mkdtempSync(join(tmpdir(), "utabi-test-"));
  const url = "file:" + join(dir,"test.db").replaceAll("\\","/");
  writeFileSync(join(dir, "test.db"), "");
  const db = new PrismaClient({ datasourceUrl: url });
  try {
    execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate"], {
      env: { ...process.env, DATABASE_URL: url },
    });
    const user = await db.user.create({data:{username:"demo",email:"demo@example.org",passwordHash:"fixture"}});
    const local = await db.playlist.create({data:{userId:user.id, name:"练习",cover:"local"}});
    const remote = {id:"42",name:"练习",cover:"remote",songs:[{id:"1",name:"one",album:"",artists:"",duration:15,cover:""}]};
    const owner = { userId:user.id, platform:"netease", accountId:"100" };
    await importPlaylist(db,owner,remote,"test");
    await importPlaylist(db,{...owner,platform:"qq"},remote,"test");
    await importPlaylist(db,owner,{...remote,id:"43"},"test");
    await importPlaylist(db,owner,{...remote,name:"改名"},"test");
    const lists = await db.playlist.findMany({include:{songs:true}});
    assert.equal(lists.length,4);
    assert.equal(lists.find(p=>p.id===local.id).cover,"local");
    assert.equal(lists.find(p=>p.id===local.id).songs.length,0);
    assert.equal(lists.find(p=>p.name==="改名").songs.length,1);
    const full = {...remote,songs:Array.from({length:510},(_,i)=>({...remote.songs[0],id:String(i+1)}))};
    await importPlaylist(db,owner,full,"test");
    await importPlaylist(db,owner,full,"test");
    assert.equal(await db.playlistSong.count({where:{playlistId:lists.find(p=>p.name==="改名").id}}),510);

    const ordered = { ...remote, id: "ordered" };
    const tracks = ids => ids.map(id => ({ ...remote.songs[0], id, name: id }));
    const getPlaylist = async playlistId => playlistView(await db.playlist.findUniqueOrThrow({
      where: { id: playlistId }, include: libraryPlaylistInclude,
    }));
    await importPlaylist(db, owner, { ...ordered, songs: tracks(["A", "B", "C"]) }, "test");
    const identity = { ...owner, remoteId: ordered.id };
    const origin = await db.playlistOrigin.findUniqueOrThrow({ where: { userId_platform_accountId_remoteId: identity } });
    const { playlistId } = origin;
    await db.playlistSong.update({ where: { playlistId_songId: { playlistId, songId: "B" } }, data: { hidden: true } });
    await db.playlistSong.create({ data: { playlistId, songId: "X", name: "X", artists: "", manuallyAdded: true } });
    await importPlaylist(db, owner, { ...ordered, songs: tracks(["C", "B", "D", "A"]) }, "test");
    let view = await getPlaylist(playlistId);
    assert.deepEqual(view.songs.map(song => song.songId), ["C", "D", "A", "X"]);
    assert.deepEqual(view.hiddenSongs.map(song => song.songId), ["B"]);

    await importPlaylist(db, owner, { ...ordered, songs: tracks(["A", "E"]), incomplete: true }, "test");
    view = await getPlaylist(playlistId);
    assert.deepEqual(view.songs.map(song => song.songId), ["C", "D", "A", "E", "X"]);
    await importPlaylist(db, owner, { ...ordered, songs: tracks(["E", "B", "C"]) }, "test");
    assert.deepEqual((await getPlaylist(playlistId)).songs.map(song => song.songId), ["E", "C", "X"]);

    const skip = await db.skippedPlaylist.create({ data: { ...identity, name: ordered.name } });
    await db.playlist.delete({ where: { id: playlistId } });
    assert.equal(await importPlaylist(db, owner, ordered, "test"), null);
    assert.equal(await importPlaylist(db, owner, ordered, "test", skip.id + 1), null);
    assert.equal(await importPlaylist(db, owner, ordered, "test", skip.id), 1);
    assert.equal(await db.skippedPlaylist.count({ where: identity }), 0);
  } finally {
    await db.$disconnect();
    rmSync(dir, { recursive:true, force:true });
  }
});
