import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { PrismaClient } from "@prisma/client";
import { importPlaylist } from "../src/lib/import-playlist.ts";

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
  } finally {
    await db.$disconnect();
    rmSync(dir, { recursive:true, force:true });
  }
});
