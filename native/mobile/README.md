# Demo-Uta Android

独立 Android 客户端，最低 Android 9。使用 Kotlin、Compose、Media3、Coil，直接连接 https://uta.anistart.cn/api/ 。桌面和 Web 构建不依赖本目录。

## 构建

- 在本项目 Windows 开发环境，运行 `pwsh -File native/mobile/build.ps1`。脚本使用仓库 build/tooling 下的 SDK 35、Gradle 8.11.1 和 JDK 17，并复用 native/android/.signing 私有签名，输出 dist/Demo-Uta-Native-beta.apk。附加 `-TestOnly` 只运行单元测试。不要提交签名或密码。
- 新环境使用 JDK 17、Gradle 8.11.1、Android SDK Platform 35 和 Build Tools 35.0.0。用项目根目录的 node native/icon.mjs 生成图标，将 build/icon.png、build/icon-foreground.png 分别复制为本模块 src/main/res/drawable-nodpi 下的 icon.png、icon_foreground.png。然后从本目录运行 gradle testDebugUnitTest assembleDebug。调试签名与正式签名不同，请使用另一台设备或模拟器测试。

## 模块

- Api 只向服务端发送应用登录会话。WebView 会话不会导入，升级后首次使用需重新登录。登录后从服务器加载曲库，前台每 30 秒刷新。
- PlaybackService 管理后台会话、延迟解析队列音源、曲目循环与变速变调。MusicModel 通过 MediaController 操作它。歌曲权限由平台决定。
- Player 和 Lyrics 共享时间轴。整列歌词共用一个滚动容器，托盘显隐不改变列表的测量范围。显隐仅改变透明度。控件暂停常显，按住和拖动期间暂停计时。
- 练习时点歌词定位，长按单句循环，长按后跨行拖动设置多句循环，或在循环菜单分别设 A/B。变速和变调独立。封面左滑进入歌词，顶部下拉返回。

## 设备验收

用旧版签名包覆盖安装，验证冷启动、登录、后台与锁屏播放、切换蓝牙耳机、来电中断、断网恢复、切歌和平台试听提示。测试窄屏、大字体、无翻译、超长句、末句及拖动后的跟随位置。验证同一账号的收藏、歌单和历史跨端可见。

## 界面与登录回归

- 在本目录使用 Gradle 8.11.1，运行 gradle recordPaparazziDebug -Ppreview=true 生成登录表单、歌词控件态和沉浸态的截图。Paparazzi 1.3.5 使用 Android 14 布局引擎，预览配置只影响测试。发布版仍使用 SDK 35。
- testDebugUnitTest 默认离线测试 Cookie 保存、重开与登出，以及歌词时间轴、循环、错位滚动和显隐。设置环境变量 UTA_CHECK_LOGIN=1 后还会发一次无账号密码的空登录表单，核对线上参数校验响应。
- Android 12 及以上使用 GraphicsLayer 采样面板后的背景并模糊，旧版使用半透明底色。登录与歌单写入均附带同源 Origin。登录后通过 auth/me 校验会话，再加载曲库。

## 底栏和逐字进度

- 参考 [AndroidLiquidGlass 的 LiquidBottomTabs](https://github.com/Kyant0/AndroidLiquidGlass/blob/kmp/app/src/commonMain/kotlin/com/kyant/backdrop/catalog/components/LiquidBottomTabs.kt) 的交互，使用本项目的 Compose GraphicsLayer 和独立编写的 AGSL。Android 13 及以上尝试对背景做透镜折射；着色器不可用或 Android 12 使用模糊，Android 9–11 使用半透明材质。前景内容不进入玻璃着色器。
- 在底栏点选或横向拖动，松手后定位到最近标签。迷你播放器支持点击和上滑。所有可操作行通过圆角遮罩或胶囊提供按压反馈。
- 播放页使用 ExoPlayer 主线程的实时进度，优先消费音源对应的逐字和字组内时间。只有行时间时参考邻句语速和读音推算。需要在真机上验收倍速、拖动、歌词内停顿、耳机延迟和低版本图形回退。
