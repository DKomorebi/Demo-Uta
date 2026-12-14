import { proxyMedia } from "@/lib/media-proxy";

export function GET(request: Request) {
  return proxyMedia(request, "audio", new URL(request.url).searchParams.get("url") ?? "");
}
