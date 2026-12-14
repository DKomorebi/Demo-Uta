// Test-only transport. No production request or credential leaves this machine.
const http = require("node:http");
const assert = require("node:assert/strict");
global.fetch = (url, options) => new Promise((resolve,reject)=>{
  const target = new URL(url);
  assert.equal(target.origin, "https://uta.anistart.cn");
  assert.ok(!options.headers.Cookie || /^utabi_session=[\w.-]+$/.test(options.headers.Cookie));
  if (target.pathname === "/api/library/import") assert.ok(!options.body.includes("password"));
  const req = http.request({
    method:options.method, host:"127.0.0.1", port:34187, path:target.pathname+target.search,
    headers:{...options.headers,Host:target.host}, signal:options.signal,
  }, res=>{
    const chunks=[];
    res.on("data",chunk=>chunks.push(chunk));
    res.on("end",()=>resolve(new Response(res.statusCode===204 ? null : Buffer.concat(chunks),{
      status:res.statusCode,headers:res.headers,
    })));
  });
  req.on("error",reject);
  req.end(options.body);
});
