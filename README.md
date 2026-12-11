# 詠歌 Utabi · Next.js 全栈日语歌词沉浸播放器

基于 **Next.js (App Router) + Prisma ORM + Tailwind CSS + TypeScript + GSAP** 重构的全栈日语音乐翻唱学习播放器。在完整保留电影级居中 KTV 假名歌词舞台、WebGL 专辑主色流体着色器与 PS5 式双向空间转场的基础上，内置完整的用户认证、收藏歌曲、自建歌单与播放历史体系。

---

## 技术栈

- **全栈框架**：Next.js 15 (App Router) + React 19 + TypeScript
- **ORM 与数据库**：Prisma ORM 6 + SQLite（零配置开箱即用，修改 `DATABASE_URL` 即可无缝切换 MySQL / PostgreSQL）
- **样式与图标**：Tailwind CSS 3 + Lucide React
- **动效与图形**：GSAP + `@gsap/react` (`useGSAP`) + WebGL Domain-Warped FBM 液态流体着色器
- **日语注音与爬虫**：`kuromoji`（IPADIC 日语形态素词典 + 送假名对齐 + 熟字训修正 + 内嵌括号假名清洗）+ 纯 Node.js `weapi` AES/RSA 加密检索与 Range 流代理
- **用户认证**：`bcryptjs` 密码哈希 + `jose` HttpOnly JWT Cookie 会话

---

## 核心功能

1. **通透暮色 PS5 式全屏 Hero 选歌页**
   - 深靛暮色氛围基底 + 悬停任意专辑封面/搜索结果实时浮现柔焦 PS5 壁纸 + 轻透液态玻璃搜索舱。
2. **电影级居中日语 KTV 跟唱舞台**
   - 选歌后经双向对称 GSAP 仪式感空间转场进入播放舞台，背景融合真实专辑封面景深与柔和克制的 WebGL 专辑主色流体着色器。
   - 左上角纯排版显示 **歌名 / 歌手 / 专辑**；中央为 GSAP 连续垂直平滑滚动歌词队列，支持 **Mora 音拍级 KTV 逐字连续扫光高亮（汉字与假名同步）**、放大纯裸中文翻译及大字号带假名待播下一句。
   - 极致隐形交互：左右边缘无边框悬停切歌、点击页面/空格播放暂停（单图标瞬态反馈）、底部全宽可拖动极简进度条、右上角无边框隐藏菜单。
3. **完整用户体系（Prisma 持久化）**
   - **注册与登录**：支持用户名/邮箱登录注册与安全登出。
   - **歌曲收藏**：一键收藏/取消收藏当前歌曲并在个人抽屉中按收藏队列播放。
   - **自建歌单**：创建/删除歌单、将正在播放的歌曲加入任意歌单、展开查看歌单曲目或整张歌单连续播放。
   - **播放历史**：登录状态下听歌自动记录并去重置顶，随时在个人抽屉中一键重温或清空。

---

## 快速启动

要求 **Node.js 18+**（默认使用本地 SQLite，无需额外安装数据库）：

```bash
cd utabi-next
npm install
cp .env.example .env
npx prisma generate
npx prisma db push
npm run dev
```

浏览器访问 http://127.0.0.1:3000 即可体验。
