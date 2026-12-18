import { testMailbox } from "./test-mailbox.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { once } from "node:events";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import bcrypt from "bcryptjs";

const processes = [];
const home = () => fs.mkdtempSync(path.resolve("build/sync-"));
const host = "uta.anistart.cn";
const password = "sample-cloud";
const email = "cross-device@example.org";
const play = {songId:"1467909544",name:"愛錠",artists:"LiSA",duration:245000};

function site() {
  let cookie="";
  return (url,data,method=data?"POST":"GET")=>new Promise((resolve,reject)=>{
    const req=http.request({host:"127.0.0.1",port:34187,path:"/api/"+url,method,
      headers:{Host:host,Origin:"https://"+host,Cookie:cookie,"Content-Type":"application/json"},timeout:5000},res=>{
      if(res.headers["set-cookie"]) cookie=res.headers["set-cookie"][0].split(";")[0];
      let body="";
      res.on("data",chunk=>body+=chunk);
      res.on("end",()=>res.statusCode>=400?reject(Error(body)):resolve(JSON.parse(body)));
    });
    req.on("error",reject);
    req.on("timeout",()=>req.destroy(Error("timed out")));
    req.end(data?JSON.stringify(data):undefined);
  });
}
function launch(exe,args,env = process.env) {
  const child=spawn(exe,args,{env,stdio:["pipe","pipe","inherit"]});
  processes.push(child);
  return child;
}
async function device(exe,dir,stored="") {
  const proc=launch(exe,["--require","./native/test-transport.cjs","build/runtime/server.cjs",dir]);
  const [start] = await once(createInterface({input:proc.stdout}),"line");
  const origin=new URL(start).origin;
  assert.equal((await fetch(origin)).status,403);
  const boot = await fetch(start,{redirect:"manual"});
  const ticket=boot.headers.get("set-cookie").split(";")[0];
  let cookie=stored;
  const call=async(url,data,method=data?"POST":"GET",expected=200,owner="1")=>{
    const res=await fetch(origin+"/api/"+url,{method,headers:{
      Cookie:ticket+"; "+cookie+"; utabi_session=old-device-token","Content-Type":"application/json","X-Uta-User":owner,
    },body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(6000)});
    if(res.headers.has("set-cookie")){
      cookie=res.headers.get("set-cookie").split(";")[0];
      assert.ok(cookie.startsWith("uta_cloud="));
    }
    const json=await res.json();
    assert.equal(res.status,expected,JSON.stringify(json.message));
    return json;
  };
  return {call, stop:()=>proc.stdin.end(), session:()=>cookie};
}
const mailbox = await testMailbox(home());
async function register(client, username, address) {
  await client("auth/code",{email:address,purpose:"register"});
  const code = mailbox.next();
  assert.ok(code);
  await client("auth/register",{username,email:address,password,confirmPassword:password,code});
}
try {
  const web=launch(process.execPath,["build/web/server.cjs",home()],{...process.env,...mailbox.env});
  await new Promise(r=>setTimeout(r,700));
  assert.equal(web.exitCode,null);
  const desktopHome=home();
  const db=new DatabaseSync(path.join(desktopHome,"library.sqlite"));
  db.exec(fs.readFileSync("build/runtime/schema.sql","utf8"));
  db.prepare("INSERT INTO User(username,email,passwordHash) VALUES(?,?,?)").run("tester",email,bcrypt.hashSync("device-password",6));
  db.exec("INSERT INTO Playlist(userId,name,updatedAt) VALUES(1,'同名',CURRENT_TIMESTAMP); INSERT INTO PlaylistSong(playlistId,songId,name,artists) VALUES(1,'999','legacy',''); INSERT INTO Favorite(userId,songId,name,artists) VALUES(1,'888','previous',''); INSERT INTO PlayHistory(userId,songId,name,artists,playedAt) VALUES(1,'1467909544','old','','2020-01-01T00:00:00.000Z')");
  db.close();
  const browser=site(), desktop=await device(process.execPath,desktopHome);
  const mobile=await device(process.argv[2]||process.execPath,home());
  await assert.rejects(browser("auth/register",{username:"cloud",email,password,confirmPassword:password}), /验证码/);
  await register(browser,"cloud",email);
  assert.equal((await desktop.call("library")).user,null);
  await desktop.call("auth/login",{account:email,password});
  await mobile.call("auth/login",{account:"cloud",password});
  const init=await mobile.call("library");
  const update=mobile.call("library?after="+init.version);
  await new Promise(r=>setTimeout(r,200));
  await browser("favorites",play);
  assert.equal((await update).favorites[0].songId,play.songId);
  const {item}=await desktop.call("playlists",{name:"同名"},"POST",201);
  await mobile.call("playlists/"+item.id+"/songs",play,"POST",201);
  assert.equal((await browser("library")).playlists[0].songs[0].name,play.name);
  await Promise.all([browser("history",play),desktop.call("history",play,"POST",201),mobile.call("history",play,"POST",201)]);
  assert.equal((await browser("library")).history.length,1);
  await desktop.call("library/import",{password:"wrong"},"POST",400);
  await desktop.call("library/import",{password:"device-password"});
  await desktop.call("library/import",{password:"device-password"});
  const merged=await mobile.call("library");
  assert.equal(merged.playlists.length,2);
  assert.equal(merged.favorites.length,2);
  assert.equal(merged.history[0].name,play.name);
  assert.ok(merged.playlists.some(p=>p.songs[0].name==="legacy"));
  await desktop.call("favorites?songId="+play.songId,null,"DELETE");
  await browser("playlists/"+item.id+"/songs?songId="+play.songId,null,"DELETE");
  assert.ok(!(await mobile.call("library")).playlists.find(p=>p.id===item.id).songs.length);
  await mobile.call("playlists/"+item.id,null,"DELETE");
  await mobile.call("history",null,"DELETE");
  const final=await browser("library");
  assert.equal(final.history.length,0);
  assert.equal(final.playlists.length,1);
  assert.equal(final.favorites.length,1);
  desktop.stop();
  const restart=await device(process.execPath,desktopHome,desktop.session());
  assert.equal((await restart.call("library")).favorites[0].songId,"888");
  await restart.call("auth/logout",{});
  assert.equal((await restart.call("library")).user,null);
  const second=site();
  await register(second,"other","other@example.org");
  assert.equal((await second("library")).favorites.length,0);
  await mobile.call("favorites",play,"POST",401,"2");
  assert.equal((await browser("library")).favorites.length,1);
  await second("auth/code",{email,purpose:"reset"});
  const code = mailbox.next();
  assert.ok(code);
  const reset = {email,code,password:"changed-password",confirmPassword:"changed-password"};
  await assert.rejects(second("auth/reset",{...reset,confirmPassword:"wrong"}), /不一致/);
  await second("auth/reset",reset);
  await assert.rejects(second("auth/reset",reset), /验证码/);
  assert.equal((await browser("library")).user,null);
  assert.equal((await mobile.call("library")).user,null);
  await assert.rejects(browser("auth/login",{account:email,password}), /账号或密码/);
  await browser("auth/login",{account:email,password:reset.password});
  assert.equal((await browser("library")).favorites.length,1);
  console.log("PASS verified registration, password reset, session revocation");
  console.log("PASS cloud login, change notifications, edits, deletion, migration, account isolation, restart & logout");
} finally {
  mailbox.close();
  for (const p of processes) if(p.exitCode===null) p.kill();
}
