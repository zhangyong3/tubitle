# Tubitle Android

[首版设计稿](docs/Tubitle-Android-Design-v2.docx)与本目录的代码一起保存。Android 端登录方式仅为 Google，账号和学习数据沿用 Tubitle。

## 构建

在仓库根目录运行 `npm ci`，以便构建 App 时复用插件的 MDX/MDD 读取和解析排版模块。使用 Android Studio 打开 `android/`，安装 Android SDK 35 和 JDK 17 或更高版本。命令行可使用 Gradle 8.11.1：

```sh
cd android
./gradlew :app:assembleDebug
```

默认构建包含 Google ML Kit。首次翻译一个语言组合时需要下载模型。自动模式优先使用端侧模型，端侧不可用时会将原字幕发送到 Google 或微软翻译。可在设置中直接选用这两个在线引擎，或者选择 Tubitle 在线服务。繁体目标由支持繁体的在线引擎处理。开发环境无法安装 ML Kit 依赖时，可用 `./gradlew -PwithMlKit=false :app:assembleDebug` 构建在线翻译版本。

频道搜索、视频搜索和频道更新使用 YouTube Data API v3。频道可通过名称搜索、频道 ID、`@handle` 或频道链接查找。视频列表读取频道的 uploads 播放列表。关注保存在 Tubitle 设备端，学习数据登录后同步。

在 Google Cloud 启用 YouTube Data API v3，通过 Gradle 属性 `tubitleYouTubeKey`、环境变量 `TUBITLE_YOUTUBE_API_KEY` 或忽略提交的 `android/local.properties` 中的 `tubitleYouTubeKey` 提供 Android 专用密钥，优先级按此顺序。限制此密钥仅用于 YouTube Data API v3 并绑定 `com.tubitle.android` 和实际 APK 签名证书的 SHA-1。Gradle 构建的证书可通过 `./gradlew :app:signingReport` 查看。密钥会进入 APK，请使用为该应用准备的受限密钥。未配置密钥时仍可通过粘贴或分享视频链接进入学习页。

## 服务端接入

- 在现有 Tubitle Google OAuth Web 应用中添加重定向 URI `https://tubitle.com/api/auth/android-google`。App 打开系统浏览器授权，用户点击「返回 Tubitle App」后，App 使用一次性 Google 授权码及设备持有的随机验证参数换取现有 Tubitle 会话。Google 客户端密钥由服务端持有。
- 发布网站新增的 Google 登录及闪卡 API。为实际使用的数据库应用 `web/migrations/<driver>/20261204_android_flashcards.sql`。现有学习库记录中的复习日期字段可以为空。
- 通过可访问的服务端验证字幕学习时长统计、词句写入、历史读取和复习回传，并验证已有 Google 用户的账号 ID 保持一致。

## 首版学习流程

- 订阅页展示已关注的频道和最新视频，也可粘贴或分享 YouTube 链接。
- 打开视频后自动读取 YouTube 已提供的原语言字幕或文字稿，保留时间轴并按设置翻译。无法读取时可重试。自定义 SRT/VTT 仍可在「字幕与播放选项」里使用。该功能依赖视频提供字幕，当前版本不会自动转写视频音频。
- 点击字幕单词，打开按已配置来源分组的查词面板并自动记录。支持导入 MDX、MDD、可选 CSS 以及设置在线词典、自定义链接。
- 按当前字幕请求 AI 解析。结构、词汇、短语与语境背景沿用插件展示规则。完整解析进入学习库。
- 学习库按天显示词句。学习详情支持回到原片位置、播放、暂停、重播、调速和前后翻阅。已到期的词句可用闪卡训练并同步下次复习时间。
