# 构建环境说明（简笺 2.0.23）

本仓库**不含** JDK / Android SDK / Kotlin 编译器 / cloudflared（体积过大，约 1.3 GB）。
按下面装好，或直接修改 `build-native.sh` 顶部的路径变量。

## 1. 需要的版本

| 组件 | 版本 | 用途 |
| --- | --- | --- |
| JDK | **17**（如 17.0.21） | javac / d8 / apksigner / keytool |
| Android SDK Platform | **android-34**（`platforms/android-34/android.jar`） | 编译与 d8 的 bootclasspath |
| Android Build-Tools | **34.0.0** | aapt2 / d8 / zipalign / apksigner |
| Kotlin Compiler | **2.0.21**（`kotlinc`） | 编译 `.kt` |
| Python 3 | 3.x（可选） | 测试脚本 / 图标生成 |

> 目录里的 `app/libs/*.jar` 是 Markdown 解析依赖（commonmark + 扩展 + autolink），已随源码提供，不需要联网下载。

## 2. 默认目录约定

`build-native.sh` 默认在这些位置查找工具：

```
tools/jdk-17.0.21+9/            # JAVA_HOME
tools/sdk/platforms/android-34/android.jar
tools/sdk/build-tools/34.0.0/   # aapt2, d8, zipalign, apksigner
tools/kotlin/kotlinc/bin/kotlinc
tools/kotlin/kotlinc/lib/kotlin-stdlib.jar
```

也可以不改目录，用环境变量覆盖：

```bash
export JAVA_HOME=/path/to/jdk-17
export ANDROID_SDK_ROOT=/path/to/android-sdk
# Kotlin 路径写死在脚本里，换位置就改 build-native.sh 的 KOTLINC / KSTDLIB
```

## 3. 签名

`signing/` 已一起打包：

| 文件 | 说明 |
| --- | --- |
| `release.p12` | PKCS12 keystore，别名 **release** |
| `ks.pass` | keystore 口令（一行） |
| `key.pass` | key 口令（一行） |
| `cert.pem` | 证书 |
| `release.key` | 原始密钥容器（历史备份，构建不用） |

`build-native.sh` 的签名段：

```bash
apksigner sign \
  --ks signing/release.p12 --ks-type PKCS12 --ks-key-alias release \
  --ks-pass file:signing/ks.pass --key-pass file:signing/key.pass \
  --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true \
  --min-sdk-version 26 --out dist/jianjian-<版本>.apk build-native/aligned.apk
```

换自己的签名就替换这三个文件，或改脚本参数。
**注意：`signing/` 是私密材料，别把带它的包公开。**

## 4. 构建

```bash
cd notes-app
./build-native.sh          # 输出 dist/jianjian-<版本>.apk
./build-site.sh            # 输出 dist/site（网页）与 dist/jianjian-site.zip
```

构建流程（无 Gradle）：`aapt2 compile/link` → `javac` → `kotlinc` → `d8` → `zipalign` → `apksigner`。

版本号在 `app/src/com/heyu/notes/BuildConfigVars.java`、`app/AndroidManifest.xml`、`build-native.sh` 三处，改的时候要一致。

## 5. 测试（可选）

```bash
node serve.js www 8899 &            # 网页测试需要本地服务（WebDAV 代理）
cd tests && node e2e-web.js         # 网页端 52 项
node tests/android-flow.js          # 模拟原生桥 14 项
# JVM 测试需要 kotlinc + android.jar，见 tests/jvm/*.kt|java
```

## 6. 常见问题

- **`d8: exec: java: not found`**：`build-native.sh` 已 `export PATH="$JDK/bin:$PATH"`，自己跑命令时也要先设好 `JAVA_HOME`。
- **`aapt2 link` 报 “does not override an existing resource”**：编译后的 `res.zip` 要作为位置参数传入，不能用 `-R`。
- **apksigner 报口令错误**：`--ks-pass file:` 会把文件下一行也读进来，所以 `ks.pass` / `key.pass` 必须分开成两个文件、各自只有一行。
- **`R` 找不到**：`javac` 的源文件列表里要包含 `aapt2 --java` 生成的 `build-native/gen`。
- **改了 Kotlin 却报 Java lambda 相关错误**：Java 源码里不要用 lambda（d8 环境下 `LambdaMetafactory` 缺失），用匿名类。
