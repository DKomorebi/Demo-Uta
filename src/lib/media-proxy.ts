type MediaKind = "audio" | "cover";

export function isQqAudioHost(host: string) {
  return host === "aqqmusic.tc.qq.com" ||
    ["stream.qqmusic.qq.com", "stream.qqmusic.tc.qq.com"].some(domain => host === domain || host.endsWith("." + domain));
}

const hosts = {
  audio: ["music.126.net"],
  cover: ["music.126.net", "y.gtimg.cn", "qpic.cn"],
};
const types = {
  audio: /^(?:audio\/(?:mpeg|mp3|flac|x-flac|aac|ogg|mp4|x-m4a|wav)|application\/octet-stream)$/,
  cover: /^image\/(?:jpeg|png|gif|webp|avif)$/,
};

export function mediaUrl(raw: string, kind: MediaKind) {
  if (!raw || raw.length > 8192 || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  if (!["http:", "https:"].includes(url.protocol) || url.port || url.username || url.password) return null;
  // 按完整域名或带点的子域名后缀匹配，避免将名称相似的站点当作媒体源。
  const allowed = hosts[kind].some(host => url.hostname === host || url.hostname.endsWith("." + host));
  if (!allowed && !(kind === "audio" && isQqAudioHost(url.hostname))) return null;
  url.protocol = "https:";
  url.hash = "";
  return url;
}

function failure(status: number) {
  return Response.json({ message: status === 400 ? "不支持的媒体地址" : "媒体加载失败" }, { status });
}

export async function proxyMedia(request: Request, kind: MediaKind, raw: string) {
  let url = mediaUrl(raw, kind);
  if (!url) return failure(400);
  const audio = kind === "audio";
  // 音频拖动只需单段字节范围，封面请求不转发 Range。
  const range = audio && request.headers.get("range");
  if (range && !/^bytes=(?:\d+-\d*|-\d+)$/.test(range)) return failure(400);
  if (!audio && url.hostname.endsWith(".music.126.net") && !url.search) {
    url.searchParams.set("param", "600y600");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    // 手动跟随重定向，每一跳都重新校验目标地址，并共用同一超时预算。
    for (let hop = 0; hop <= 3; hop++) {
      const headers = new Headers({
        "User-Agent": "Mozilla/5.0",
        Referer: url.hostname.endsWith("music.126.net") ? "https://music.163.com/" : "https://y.qq.com/",
        "Accept-Encoding": "identity",
      });
      if (range) headers.set("Range", range);
      const res: Response = await fetch(url, {
        headers, redirect: "manual", cache: "no-store",
        signal: AbortSignal.any([controller.signal, request.signal]),
      });
      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel();
        const location: string | null = res.headers.get("location");
        url = location ? mediaUrl(new URL(location, url).href, kind) : null;
        if (!url) return failure(502);
        continue;
      }
      const rawType = res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
      const type = rawType === "image/jpg" ? "image/jpeg" :
        rawType === "audio/m4a" ? "audio/mp4" : rawType;
      const length = res.headers.get("content-length");
      const limit = (audio ? 256 : 8) * 1024 * 1024;
      if (!(res.status === 200 || (audio && res.status === 206)) || !res.body ||
          !types[kind].test(type) || Number(length) > limit || res.headers.has("content-encoding") && res.headers.get("content-encoding") !== "identity") {
        await res.body?.cancel();
        return failure(502);
      }
      const out = new Headers({
        "Content-Type": type,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": audio ? "private, max-age=1800" : "public, max-age=86400",
      });
      if (length) out.set("Content-Length", length);
      if (audio) {
        out.set("Accept-Ranges", "bytes");
        const contentRange = res.headers.get("content-range");
        if (contentRange) out.set("Content-Range", contentRange);
      }
      // 上游可能省略 Content-Length，读取时还要按实际字节数限制大小。
      let size = 0;
      const body = res.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, stream) {
          size += chunk.byteLength;
          if (size > limit) stream.error(new Error("媒体大小超限"));
          else stream.enqueue(chunk);
        },
      }));
      return new Response(body, { status: res.status, headers: out });
    }
    return failure(502);
  } catch {
    return failure(502);
  } finally {
    clearTimeout(timer);
  }
}
