<div align="center">
  <img src="public/brand/logo.png" width="84" alt="Demo-Uta 手绘黑胶标志">
  <h1>Demo-Uta</h1>
  <p><strong>でも、歌。</strong></p>
  <p>听日语歌，看着假名，一句一句唱会它。</p>
  <p><a href="https://uta.anistart.cn"><strong>打开网页版</strong></a>　·　<a href="#下载与安装">下载 Windows 版</a></p>
</div>

![Demo-Uta 播放页，汉字上方标有假名，当前句逐字高亮](docs/images/player.png)

## 歌词与假名

歌词随歌声逐字亮起，上一句和下一句留在屏幕上。想再听一遍，点一下那行歌词就能回到句首。

汉字上方标有假名，有中文译文时会显示在原文下方。Demo-Uta 优先参考歌词中指定的读音和音乐平台提供的罗马音，缺少读音时自动补上假名。

## 练唱

<img align="right" src="docs/images/practice.png" width="176" alt="练唱面板，已降低一个半音并开启单句循环">

打开播放页右下角的控制面板，从最难跟上的那一句开始练。

**变速**　放慢节奏，跟着假名唱清每个音。熟悉后，点一下倍速图标就能回到原速。

**循环**　开启单句循环，反复听当前这一句。想把主歌末尾和副歌开头连起来练，用 A、B 两点圈出这一段。

**变调**　高音够不到，先降一个半音试试。升降调各支持 12 个半音，播放速度保持不变。

**人声弱化**　逐渐调低原唱的音量，试着自己唱完一遍。弱化效果因录音而异。

<br clear="right">

## 播放界面

首图中的「沉浸」从专辑封面取色，背景随音乐流动。想让画面安静一点，可以在控制面板切换到「柔和」或「专注」。

| 柔和 · 让封面色彩轻轻铺开 | 专注 · 用纯色背景衬托歌词 |
| :---: | :---: |
| [![柔和模式下的青绿渐变背景与浅青色歌词高亮](docs/images/soft.png)](docs/images/soft.png) | [![专注模式下的深灰纯色背景与暖金色歌词高亮](docs/images/focus.png)](docs/images/focus.png) |

## 音乐库与同步

![Demo-Uta 首页，搜索框下方展示八张歌曲封面，首张为《花に亡霊》](docs/images/home.png)

一次搜索网易云音乐和 QQ 音乐，也可以只看其中一个平台。绑定平台账号后，就能把常听的歌单导入 Demo-Uta。在这里隐藏歌曲或移除歌单，原平台的歌单会保持原样。

用同一账号登录，收藏、歌单和最近 50 条播放记录会在设备间同步。路上用手机收藏的歌，回家打开电脑就能接着练。

## 下载与安装

手机和电脑都可以直接[打开网页版](https://uta.anistart.cn)。在 Windows 上想用键盘媒体键切歌，或关掉窗口后继续听歌，可以安装桌面版。

打开 [Windows 最新正式版](https://github.com/DKomorebi/Demo-Uta/releases/latest)，在 **Assets** 下按文件名末尾选择下载。

| Windows x64 | 选择文件 | 如何打开 |
| --- | --- | --- |
| 安装版（推荐） | `-Setup.exe` | 安装后从开始菜单打开 |
| 便携版 | `-Portable.zip` | 完整解压后运行 `Demo-Uta.exe` |

支持 Windows 10 1809 及以上版本。若提示缺少运行时，请安装 [Microsoft Edge WebView2](https://developer.microsoft.com/microsoft-edge/webview2/)。安装包暂未签名，Windows 可能提示未知发布者。发布页提供 `SHA256SUMS.txt` 供核对文件完整性。

## 常见问题

<details>
<summary>为什么有些歌搜得到却无法播放？</summary>

播放权限取决于音乐平台和所用账号。可以在「音源与账号同步」中确认对应平台的登录状态，或切换平台搜索同一首歌。

</details>

<details>
<summary>为什么假名和歌手唱的不一样？</summary>

同一个汉字可能有多种读法，歌手也可能采用特殊读音。缺少对应标音时，自动补全的假名可能与实际演唱有出入。

</details>

<details>
<summary>关掉 Windows 窗口后，怎么让音乐停下来？</summary>

默认关闭窗口会将应用收起到系统托盘。单击托盘图标可以恢复窗口，右键选择「退出 Demo-Uta」可完全退出。希望关掉窗口就退出，可在标题栏齿轮的「应用设置」中关闭「关闭窗口时最小化到托盘」。

</details>

<details>
<summary>换用便携版需要重新导入歌单吗？</summary>

同一台电脑上的安装版和便携版共用当前 Windows 用户的数据。登录状态和设置保存在本机，不会随便携版目录一起移动。换电脑后，登录同一 Demo-Uta 账号即可同步云端曲库。

</details>

---

[问题反馈](https://github.com/DKomorebi/Demo-Uta/issues) · [更新日志](CHANGELOG.md) · [项目贡献者](https://github.com/DKomorebi/Demo-Uta/graphs/contributors) · [开发指南](docs/development.md)

歌曲、歌词和译文的可用性取决于音乐平台及账号权限。播放页和练唱面板以ヨルシカ的《花に亡霊》为例。
