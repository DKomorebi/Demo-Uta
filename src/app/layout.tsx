import type { Metadata } from "next";
import "./globals.css";
import "./lyric-fonts.css";

export const metadata: Metadata = {
  title: "Demo-Uta — でも、歌",
  description: "Demo-Uta（でも、歌）：面向日语学习与翻唱打造的沉浸式假名注音双语音乐播放器",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
