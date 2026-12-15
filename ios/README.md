# Tubitle iOS

iPhone 工程使用 Swift 和 WKWebView。页面和样式来自安卓端的同一份 HTML、CSS 和 JavaScript。Xcode 构建时把界面资源打进 App。启动时 WebKit 使用站点域名作为界面来源，账号和学习 API 仍访问同一个 HTTPS 域名。

## 构建与运行

1. 在仓库根目录安装现有工作区依赖，并准备 Node.js。若 Xcode 找不到 Node，可将 `NODE_BINARY` 设置为它的绝对路径。
2. 在 Xcode 打开 `Tubitle.xcodeproj`，选择 iPhone 或 iPad 和团队签名。当前 Xcode 构建的最低系统版本为 iOS 17.0 或 iPadOS 17.0。
3. 默认连接 `tubitle.com`。测试环境可在 Build Settings 添加 `TUBITLE_SITE_HOST`，填 HTTPS 域名的主机名。频道、搜索、评论和公开字幕需要 YouTube Data API v3 密钥。在本机 `ios/Secrets.local.xcconfig` 设置 `TUBITLE_YOUTUBE_API_KEY`，也可以由 CI 作为 Xcode 构建参数提供。Xcode 会把密钥写入 App 包，用户无需自行配置。请使用仅允许 `com.tubitle.ios` 调用 YouTube Data API v3 的专用密钥。发布归档会检查密钥是否已配置。
4. 在 iPhone 上运行。粘贴 YouTube 链接进入学习页，验证播放、字幕跳转、查词和导出。

本地界面无需部署即可启动。网站构建仍会生成 `/_ios/`，可供仍从网站加载界面的旧测试版使用。部署这些静态文件后，使用内置界面的新版本仍加载安装包自己的界面资源。

无需签名的设备构建命令如下。

```sh
xcodebuild -project ios/Tubitle.xcodeproj -scheme Tubitle \
  -destination 'generic/platform=iOS' -derivedDataPath ios/DerivedData \
  CODE_SIGNING_ALLOWED=NO build
```

## 安卓和 iOS 的 Google Cloud 字幕

在 iOS 视频学习页点「更多」，可以打开「Google Cloud 字幕」。公开轨道查询使用应用的 YouTube Data API Key。要下载正文，请输入拥有视频字幕编辑权限、包含 `https://www.googleapis.com/auth/youtube.force-ssl` 范围的短期创作者 OAuth 访问令牌，查询并选择轨道。令牌只保留在当前面板内存中，由原生请求直接发往 Google。下载结果以 VTT 导入当前学习页。

两端保留自动读取字幕。自动读取依赖 YouTube 页面。Google Cloud 的正文权限由 [YouTube 字幕下载接口](https://developers.google.com/youtube/v3/docs/captions/download) 决定。

## Google 登录

系统授权页使用与网站相同的 Google OAuth Web 客户端。网站需要启用 Google 登录并部署支持 iOS 回调的 `/api/auth/android-google`。Google Cloud 中仍使用现有 HTTPS 回调，例如 `https://tubitle.com/api/auth/android-google`。授权完成后，服务端返回 iOS App，App 在当前 WebView 中建立 Tubitle 登录会话。

## 当前的 iOS 差异

邮箱账号、学习同步和已有会员权益使用网站接口。iOS 沿用安卓的四种免密钥翻译服务，并提供 Tubitle 在线翻译与自备 Google Cloud、Microsoft 翻译密钥。Apple 登录、StoreKit、端侧翻译、系统分享接收和 App Store 上架适配仍需完成。


## iPad 窗口

iPhone 和 iPad 使用同一个 Bundle ID 和构建目标。iPad 视频学习页使用竖屏单列，点击全屏时切换横屏，退出时回到竖屏并继续使用原播放器。Android、iPhone 和 iPad 读不到字幕时短暂显示「暂无字幕」。
