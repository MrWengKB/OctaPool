# OctaPool — Google Play Store Listing & Publishing Guide

> Package Name (Application ID): `com.mrwengkb.octapool`
> Website: `https://octapool.mrwengkb.com/`
> Privacy Policy URL: `https://octapool.mrwengkb.com/privacy.html`

---

## 0. Obtaining Signed `.aab` & `.apk` (GitHub Actions)

The repository builds both a signed **`.aab`** (for Google Play) and a signed **`.apk`** (for direct Android installation) via [.github/workflows/build-android.yml](../.github/workflows/build-android.yml). They are published as **two separate, raw, unzipped files** on GitHub Releases (`android-latest`) and as two separate workflow artifacts (`OctaPool-APK` and `OctaPool-AAB`).

### Release Signing Secrets (one-time setup)

Under **GitHub → MrWengKB/OctaPool → Settings › Secrets and variables › Actions**, configure:

| Secret Name | Description |
| :--- | :--- |
| `KEYSTORE_BASE64` | Base64-encoded PKCS12 `.keystore` file |
| `KEYSTORE_PASSWORD` | Keystore password |
| `KEY_ALIAS` | Signing key alias (`octapool`) |
| `KEY_PASSWORD` | Key password |

Triggering a build: push to `main` (touching web/workflow files) or open **Actions › Build Android (APK & AAB) › Run workflow**.

---

## 1. Store Assets Checklist (in `play-store/`)

| Play Console Asset | Local File Path | Spec | Status |
| :--- | :--- | :--- | :--- |
| **App Bundle (`.aab`)** | GitHub Releases `android-latest` → `OctaPool.aab` | Signed release `.aab` (`com.mrwengkb.octapool`) | CI Auto-Built |
| **Direct Install (`.apk`)** | GitHub Releases `android-latest` → `OctaPool.apk` | Signed release `.apk` (separate, not zipped with AAB) | CI Auto-Built |
| **App Icon** | `play-store/icon-512.png` | `512 × 512` PNG (wooden octagon 8-ball) | Ready |
| **Feature Graphic** | `play-store/feature-graphic.png` | `1024 × 500` PNG (text-free key art) | Ready |
| **Phone Screenshots (5)** | `play-store/screenshots/1-menu.png` … `5-face-to-face.png` | `1080 × 1920` PNG (9:16 portrait) | Ready |
| **7" Tablet Screenshots (5)** | `play-store/screenshots/tablet-7/1-menu.png` … `5-face-to-face.png` | `1920 × 1200` PNG (16:10 landscape) | Ready |
| **10" Tablet Screenshots (5)** | `play-store/screenshots/tablet-10/1-menu.png` … `5-face-to-face.png` | `2560 × 1600` PNG (16:10 landscape) | Ready |

---

## 2. Store Listing Copy (Grow › Store presence › Main store listing)

Recommended default language: **English (United States) — en-US**, with **Simplified Chinese (zh-CN)** localization added.

### English (en-US, recommended default)

* **App name (max 30 chars)**:
  ```
  OctaPool
  ```

* **Short description (max 80 chars, 76 chars)**:
  ```
  Cue-less octagonal billiards! Direct pots, carom chains & combo multipliers.
  ```

* **Full description (max 4000 chars)**:
  ```
  OctaPool is a fresh twist on billiards played on a smoothly polished wooden octagon with eight numbered corner nets (1–8) and NO cue ball.

  Pick any ball on the table, pull back to aim, and release! Pot a ball directly into its matching net for half points (rounded up), or knock other balls in indirectly via caroms, bank shots, and chain reactions for the full net value. Chain consecutive legal pots to stack an N-combo bonus (+1, +2, +3…), while avoiding wrong-net and no-contact penalties!

  KEY FEATURES
  • Cue-Less Octagonal Billiards: Every ball on the table can be your striker. Smooth, low-friction lacquered wood and lively cushions make 2–3 wall bank shots feel crisp and rewarding.
  • 10 Balls, 8 Numbered Nets: Match numbered balls 1–8 to their nets, plus two wildcard balls — O (any odd net: 1, 3, 5, 7) and E (any even net: 2, 4, 6, 8).
  • Smart Risk-Reward Scoring: Direct matching pots score +⌈N/2⌉, indirect caroms & rebounds score full +N, and consecutive legal pots build an N-combo bonus of +(N−1) up to a 96-point theoretical max.
  • Crisp Analytic Aim Preview: Pull back to see exact impact points, target ball trajectories, wall reflections, and instant DIRECT +N / FOUL pocket highlights.
  • Single Player (Time & Score Attack): Chase a 96-point perfect clear in the fastest time with local top-10 personal bests.
  • Two Players (Local): Play Pass-and-Play on one phone, or lay a tablet flat in Face-to-Face tabletop mode with split, rotated HUDs and outward-facing net medallions.
  • Optional Respawn Foul Balls Mode: Fouled balls return to the centre so every single ball can be potted properly, with its own dedicated leaderboard.
  • 100% Offline & Private: No accounts, no ads, no in-app purchases, and zero data collection.
  ```

### 简体中文（zh-CN）

* **应用名称（最多 30 字）**：
  ```
  OctaPool 八角台球
  ```

* **简短说明（最多 80 字，当前 34 字）**：
  ```
  无母球八角木质台球！直进半得分、借力碰球满得分，连击叠加最高 96 分！
  ```

* **完整说明（最多 4000 字）**：
  ```
  OctaPool 是一款玩法耳目一新的无母球八角桌台球游戏——在光滑抛光的胡桃木八角台面上，分布着 1–8 号八个角落球袋。

  桌上任意一颗球都可以作为击球！按住球往后拖拽瞄准并控制力度：直接将球打进对应号码袋可得一半分数（向上取整）；借力撞击其他球或反弹进袋可得满分！连续合法进球可叠加 N 连击奖励（+1、+2、+3…），同时要避开进错袋与未碰任何物体（球/库/袋）的扣分！

  【核心特色】
  • 无母球八角木台：任意球皆可出杆，低摩擦抛光木质台面与高弹性木库边让多库反弹和连锁碰球爽快顺滑。
  • 10 颗球 × 8 个球袋：1–8 号数字球对应 1–8 号袋，另配两颗百搭球——O（任意奇数袋 1/3/5/7）与 E（任意偶数袋 2/4/6/8）。
  • 策略计分与连击系统：直进对应袋得 +⌈N/2⌉，间接借力进袋得满额 +N；连续合法进球触发 N 连击 +(N−1) 额外加分，理论满分 96 分。
  • 精准解析瞄准线：实时显示撞击虚影、目标球出射方向、库边反射线以及绿色 DIRECT / 红色 FOUL 袋口提示。
  • 单人计时高分挑战：记录本地前 10 名个人最佳成绩，按最高分与最快完赛时间排名。
  • 本地双人对战：支持手机“轮流传递（Pass-and-Play）”以及平板平放桌面的“面对面模式（Face-to-Face）”，双方 HUD 与袋口数字双向旋转。
  • 可选“犯规球复活”模式：进错袋的球扣分后回到台面中央，保证每颗球都能合法进袋，并拥有独立排行榜。
  • 纯净离线体验：完全离线可玩，零广告、零内购、无需登录、不收集任何个人数据。
  ```

---

## 3. Policy › App Content Checklist

Under **Policy and programmes › App content**:

1. **Privacy policy:** `https://octapool.mrwengkb.com/privacy.html`
2. **App access:** **All functionality is available without special access**
3. **Ads:** **No, my app does not contain ads**
4. **Content rating (IARC):**
   * Category: **Game**
   * All sensitive questions (Violence, Sexuality, Language, Controlled substance, Gambling, Users interact, Location sharing, Digital purchases, Unrestricted web access): **No**
   * Expected rating: **ESRB Everyone / PEGI 3 / IARC 3+**
5. **Target audience and content:**
   * Recommended: **13–15, 16–17, 18 and over** (fast review, no Families Policy extra review needed; answer **No** to "could your store listing unintentionally appeal to children").
6. **Data safety:**
   * Does your app collect or share any of the required user data types? → **No**
7. **Advertising ID:** **No**
8. **Other declarations:** News apps (**No**), Government apps (**No**), Financial features (**None**), Health (**None**), COVID-19 (**Not applicable**).

---

## 4. Store Settings

Under **Grow › Store presence › Store settings**:
* **App or game:** `Game`
* **Category:** `Sports` (or `Casual` / `Arcade`)
* **Tags (up to 5):** `Billiards`, `Pool`, `Arcade`, `Casual`, `Offline`
* **Store listing contact details:**
  * Email: your developer email (required)
  * Website: `https://octapool.mrwengkb.com/`
  * Phone: leave blank

---

## 5. First Release & Update Workflow

1. **Create app** in Play Console → Name: `OctaPool` → Default language: `English (United States)` → Type: `Game` → Free.
2. Complete **App content**, **Store settings**, and **Main store listing** using Sections 1–4 above, uploading `play-store/icon-512.png`, `play-store/feature-graphic.png`, and the screenshots in `play-store/screenshots/`.
3. **Upload `.aab`** under **Testing › Internal testing** (or Closed testing):
   * Opt in to **Play App Signing**.
   * Upload `OctaPool.aab` from GitHub Releases (`android-latest`).
   * **Release notes:**
     * `en-US`: `OctaPool v1.5: cue-less octagonal billiards with direct/indirect scoring, N-combo bonuses, analytic aim preview, Single Player, Pass-and-Play, and Face-to-Face tabletop modes.`
     * `zh-CN`: `OctaPool v1.5：无母球八角木质台球，支持直进/借力计分、连击加分、解析瞄准线、单人挑战及双人轮流/面对面模式。`
4. **Closed testing (personal developer accounts):** Invite at least **12 testers** opted in for **14 consecutive days** to unlock Production access.
5. **Future updates:** Push to `main` (or trigger **Actions › Build Android (APK & AAB) › Run workflow**); download the new `OctaPool.aab` from GitHub Releases and upload to Play Console.
