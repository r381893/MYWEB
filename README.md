# 庫洛米留言板

網頁：https://r381893.github.io/MYWEB/

- 用 Google 登入後可以留言、按愛心、回覆；只能刪自己的留言。
- 不記錄、不顯示 IP。
- 留言存在 Firebase（專案 kuromi-board）。
- `database.rules.json` 是資料庫的權限規則。改了以後要自己貼到 Firebase 主控台的 Realtime Database →「規則」，再按「發布」，只推到 GitHub 不會生效。
