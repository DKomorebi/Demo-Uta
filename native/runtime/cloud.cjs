// 启动凭据和旧版本的本地会话必须留在设备上，云端请求单独使用云端会话。
const { createHmac } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { prisma } = require("./database.cjs");
const { verifyPassword } = require("../../src/lib/auth.ts");
const origin = "https://uta.anistart.cn";
const accountRoutes = /^\/api\/(?:auth|favorites|playlists|history|library|platforms)(?:\/|$)/;
const cloudCookie = "uta_cloud";
const cookieHeader = value => cloudCookie + "=" + value +
  "; HttpOnly; Path=/; SameSite=Strict; Max-Age=" + (value ? 1209600 : 0);

async function send(route, method, body, token, signal, owner) {
  const headers = { Origin: origin, Accept: "application/json" };
  if (body) headers["Content-Type"] = "application/json";
  if (token) headers.Cookie = "utabi_session=" + token;
  if (owner) headers["X-Uta-User"] = owner;
  return fetch(origin + route, {
    method, body, headers, redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(route.startsWith("/api/library") || route.includes("/sync") ? 45000 : 18000)]),
  });
}

async function mergeLocal(request, token, owner) {
  const profile = await send("/api/auth/me", "GET", undefined, token, request.signal);
  if (!profile.ok) return profile;
  const { user } = await profile.json();
  if (!user || String(user.id) !== owner) return Response.json({message:"请重新登录"}, {status:401});
  const { password } = await request.json();
  // 旧密码只在本机验证，上传时仅发送来源标识和曲库数据。
  const local = await prisma.user.findUnique({where:{email:user.email}});
  if (!local || typeof password !== "string" || !await verifyPassword(password, local.passwordHash)) {
    return Response.json({message:"旧版密码不正确，或此设备没有同邮箱的旧账号"}, {status:400});
  }
  const where = {userId:local.id};
  const fields = {songId:true,name:true,artists:true,album:true,duration:true,cover:true};
  const source = createHmac("sha256", process.env.JWT_SECRET).update("import/" + local.id).digest("hex");
  const favorites = await prisma.favorite.findMany({where,select:{...fields,createdAt:true}});
  const playlists = await prisma.playlist.findMany({where,select:{
    id:true,name:true,description:true,cover:true,songs:{select:{...fields,addedAt:true}}
  }});
  const history = await prisma.playHistory.findMany({where, orderBy:{playedAt:"desc"}, take:50, select:{...fields,playedAt:true}});
  const data = JSON.stringify({source,favorites,playlists,history});
  if (Buffer.byteLength(data)>1024*1024) return Response.json({message:"旧曲库超过单次导入上限 1 MB，原数据已保留"}, {status:413});
  return send("/api/library/import", "POST", data, token, request.signal, owner);
}

exports.cloud = async function cloud(request, local) {
  const url = request.nextUrl;
  const token = request.headers.get("cookie")?.match(/(?:^|;\s*)uta_cloud=([A-Za-z0-9_.-]+)(?:;|$)/)?.[1];
  const owner = request.headers.get("x-uta-user");
  // 已登录时优先使用云端账号查询音乐，查询失败可回退到本机。账号和曲库写入不走此回退。
  const music = /^\/api\/(?:featured$|search$|track\/)/.test(url.pathname);
  if (!accountRoutes.test(url.pathname) && !(token && music)) return local();
  if (url.pathname === "/api/auth/logout") {
    return Response.json({ok:true}, {headers:{"Set-Cookie":cookieHeader("")}});
  }
  if (!token && request.method === "GET" && ["/api/auth/me","/api/library"].includes(url.pathname)) return Response.json({user:null});
  try {
    const response = url.pathname === "/api/library/import"
      ? await mergeLocal(request, token, owner)
      : await send(url.pathname+url.search,request.method,request.body ? await request.text() : undefined,token,request.signal,owner);
    if (music && !response.ok && !request.signal.aborted) {
      await response.body?.cancel();
      return local();
    }
    const headers = new Headers({"Content-Type":"application/json; charset=utf-8"});
    const updatingAccount = request.method === "PATCH" && ["/api/auth/me", "/api/auth/password"].includes(url.pathname);
    if ((updatingAccount || /^\/api\/auth\/(login|register)$/.test(url.pathname)) && response.ok) {
      const jwt = response.headers.get("set-cookie")?.match(/^utabi_session=([A-Za-z0-9_.-]+);/)?.[1];
      if (!jwt) throw new Error("Missing session");
      headers.set("Set-Cookie",cookieHeader(jwt));
    }
    if (url.pathname === "/api/library" && fs.existsSync(path.join(process.env.UTA_HOME,"library.sqlite"))) {
      headers.set("X-Uta-Legacy","1");
    }
    return new Response(response.body,{status:response.status,headers});
  } catch {
    if (music && !request.signal.aborted) return local();
    return Response.json({message:"暂时无法连接云端，请检查网络"}, {status:503});
  }
};
