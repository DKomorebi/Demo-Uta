<div align="center">
  <img src="public/brand/logo.png" width="84" alt="Demo-Uta 手绘黑胶标志">
  <h1>Demo-Uta</h1>
  <p><strong>でも、歌。</strong></p>
  <p>听日语歌，看着假名，一句一句唱会它。</p>
  <p><a href="https://uta.anistart.cn"><strong>打开网页版</strong></a>　·　<a href="https://github.com/DKomorebi/Demo-Uta/releases?q=windows-v">Windows 下载</a>　·　<a href="native/mobile/README.md">Android 原生版 Beta</a></p>
</div>

![Demo-Uta 网页播放页，汉字上方标有假名，当前句逐字高亮，下方显示中文翻译](docs/images/player.jpg)

## 听到喜欢的那一句

汉字怎么读，抬眼就能看到。Demo-Uta 优先参考歌词里指定的读音和音乐平台提供的罗马音，缺少读音时自动补上假名。有中文译文的歌曲，还能边听边看懂歌词。

歌词随歌声逐字亮起，上一句和下一句留在屏幕上。想再听一遍，点一下那行歌词就能回到句首。

<img align="right" src="docs/images/practice.jpg" width="176" alt="网页练唱面板，已降低一个半音并开启单句循环">

## 把副歌练到能独唱

**先把节奏放慢。** 打开右下角的控制面板，调低播放速度，跟着假名把每个音唱清楚。熟悉之后，点一下倍速图标就能回到原速。

**把难唱的地方圈起来。** 一句总是跟不上，就打开单句循环。想把主歌末尾和副歌开头连起来练，用 A、B 两点选中这一段。

**找到舒服的调。** 高音够不到，先降一个半音试试。音调可以上下各调 12 个半音，速度保持不变。

**让原唱轻一点。** 在网页版和 Windows 版里，逐渐调低人声保留量，试着自己唱完一遍。人声弱化效果因录音而异。

<br clear="right">

## 换一种听歌的氛围

打开播放页右下角的控制面板，可以切换三种背景。首图的「沉浸」和下方的「柔和」都从专辑封面取色，歌词高亮也会跟着变。「专注」则始终用深灰背景和暖金色高亮。

| 柔和 · 让封面色彩轻轻铺开 | 专注 · 用纯色背景衬托歌词 |
| :---: | :---: |
| [![柔和模式下的粉紫渐变背景与粉色歌词高亮](docs/images/soft.jpg)](docs/images/soft.jpg) | [![专注模式下的深灰纯色背景](docs/images/focus.jpg)](docs/images/focus.jpg) |

## 带上自己的歌单

一次搜索网易云音乐和 QQ 音乐，也可以只看其中一个平台。绑定平台账号后，就能把常听的歌单导入 Demo-Uta。在这里隐藏歌曲或移除歌单，原平台的歌单会保持原样。

用同一账号登录，收藏、歌单和最近 50 条播放记录会在设备间同步。路上用手机收藏的歌，回家打开电脑就能接着练。

## 在 Windows 上听歌

按 `F11` 全屏看歌词。想边做别的事边听，直接关掉窗口就好。默认会收起到系统托盘，倍速和练唱循环也会保留。用键盘上的媒体键就能暂停或切歌，单击托盘图标可以回到播放页。

从 [Windows 发布页](https://github.com/DKomorebi/Demo-Uta/releases?q=windows-v) 下载适合你的文件。

| 使用方式 | 下载文件 | 如何启动 |
| --- | --- | --- |
| 日常使用 | `*-Setup.exe` | 安装后从开始菜单打开 |
| 免安装 | `*-Portable.zip` | 完整解压后运行 `Demo-Uta.exe` |

支持 Windows 10 1809 及以上的 x64 系统，需要 Edge WebView2。两种方式共用本机数据，便携版的登录状态和设置不会随解压目录一起移动。安装包暂未签名，详见[下载与校验说明](native/README.md#windows-下载与检查更新)。

---

[网页版](https://uta.anistart.cn) · [Windows 使用指南](native/README.md#托盘与媒体按键) · [Android WebView 版](native/README.md#android-webview-版与共享同步检查) · [Android 原生版 Beta](native/mobile/README.md) · [旧曲库迁移](native/README.md#升级与合并旧曲库) · [本地开发与部署](docs/development.md) · [版本管理与发布](docs/versioning.md)

歌曲、歌词和译文的可用性取决于音乐平台及账号权限。自动注音可能有误。歌词页使用原创示例歌词和不同配色的示例封面。控制面板展示的是[ヨルシカ《春ひさぎ》](https://yorushika.com/discography/detail/12/)的单曲封面。
