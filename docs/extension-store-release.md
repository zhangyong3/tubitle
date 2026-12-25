# Tubitle 浏览器扩展发布

仓库根目录执行 npm ci，然后执行 npm run package:all。单独出包用 npm run package:chrome、npm run package:edge、npm run package:firefox 或 npm run package:safari。产物在 extension/ 下。版本来自 extension/public/manifest.json，更新前递增版本并同步两个 package.json 和锁文件。保留 Chrome 包名 tubitle-v版本.zip，其他包名带浏览器名。带 local 后缀的包用于开发。

## 提交前

解压并检查根目录 manifest.json。Chrome 和 Edge 在各自扩展管理页开启开发者模式加载解压目录。Firefox 在 about:debugging 的“此 Firefox”中临时加载 manifest.json。Safari 用 Xcode 运行宿主应用，在 Safari 设置中启用扩展并授予网站权限。

逐个平台验证 YouTube 字幕捕获、查词、侧栏、登录返回、复习库同步、语音权限、PDF 导出和后台唤醒。重点检查 Safari 页面脚本注入、Firefox 网站安装状态检测和 Chrome 本地翻译模型的可用性。新商店 ID 生成后还要检查网站安装链接和后端来源限制。

准备截图、图标、简介、隐私政策、支持地址、权限理由、测试账号及操作步骤。核对字幕、视频网址、账号、语音、学习活动和第三方服务的数据披露。保存每次发布的源码版本、包和商店 ID。

## 商店

- [Chrome Web Store](https://developer.chrome.com/docs/webstore/publish) 注册开发者并完成验证。在开发者控制台创建条目或打开已有条目，上传 Chrome ZIP，填写商店资料、隐私和分发范围，提交审核。
- [Edge Add-ons](https://learn.microsoft.com/en-us/microsoft-edge/extensions/publish/publish-extension) 在 Partner Center 注册 Microsoft Edge 开发者，创建扩展或选择已有产品，上传 Edge ZIP，填写市场、隐私、商店信息和审核说明后提交认证。
- [Firefox AMO](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) 选择公开分发，上传 Firefox ZIP，处理校验结果，另附可复现构建的源码、锁文件、Node 版本和 npm ci、npm run package:firefox 步骤。排除密钥、数据库和用户数据。首次发布前确认固定 ID extension@tubitle.com，后续沿用。当前最低版本为 Firefox 140，提交前按[数据收集规范](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/)复核声明和用户同意流程。
- [Safari](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari) 在安装完整 Xcode 的 Mac 上执行 npm run safari:project。打开命令输出目录内的 xcodeproj。为宿主和扩展选择 Apple Developer 团队、唯一 Bundle ID 和签名，分别确认 macOS 与 iOS 的版本和构建号。在 App Store Connect 创建应用记录，Xcode 选择对应平台执行 Product → Archive → Distribute App → App Store Connect。上传后填写隐私、截图、审核说明并选择构建提交。每次命令生成独立副本，更新已有项目时同步最新 Safari ZIP 内的资源、清理过期分块并核对签名及构建号。
