import {spawn} from "node:child_process";
import {testMailbox} from "./test-mailbox.mjs";
import fs from "node:fs";
import http from "node:http";
import assert from "node:assert/strict";
const dir=fs.mkdtempSync("build/web-test-");
const mailbox=await testMailbox(fs.realpathSync(dir));
const app=spawn(process.execPath,["build/web/server.cjs",fs.realpathSync(dir)],{stdio:"inherit",env:{...process.env,...mailbox.env}});
let cookie;
function request(path,body){
  return new Promise((resolve,reject)=>{
    const req=http.request({host:"127.0.0.1",port:34187,path:"/api/"+path,method:body?"POST":"GET",headers:{Host:"uta.anistart.cn",Origin:"https://uta.anistart.cn",Cookie:cookie||"","Content-Type":"application/json"}},res=>{
      let data="";
      res.on("data",b=>data+=b);
      res.on("end",()=>{
        if(res.headers["set-cookie"]){
          assert.match(res.headers["set-cookie"][0],/Secure/);
          cookie=res.headers["set-cookie"][0].split(";")[0];
        }
        console.log(path,res.statusCode);
        if(res.statusCode>=400)reject(new Error(data.slice(0,200)));
        else resolve(JSON.parse(data));
      });
    });
    req.on("error",reject);
    req.end(body?JSON.stringify(body):undefined);
  });
}
try{
  await new Promise(r=>setTimeout(r,700));
  assert.equal(app.exitCode,null);
  const email="tester@example.org", password="testwebpass";
  await request("auth/code",{email,purpose:"register"});
  const code=mailbox.next();
  await request("auth/register",{username:"tester",email,password,confirmPassword:password,code});
  assert.equal((await request("auth/me")).user.username,"tester");
  const {item}=await request("playlists",{name:"测试"});
  await request("playlists/"+item.id+"/songs",{songId:"123",name:"Test"});
  assert.equal((await request("playlists")).items[0].songs.length,1);
  console.log("Web OK");
}finally{app.kill();mailbox.close();}
