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
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700;900&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
