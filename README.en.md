
### Next-step suggestion / 下一轮建议

User configuration is saved under `$DSH_HOME/plugin-settings/` via same-origin `/api/*/settings` endpoints and survives plugin updates. On the GUI, verify **设置 → 旅行规划** and **设置 → 图文块** once after reloading plugins; CI is green on `dsh-blocks`, and the one-shot submission for `dsh-travel-planner` is scheduled for 2026-12-29 02:00 Asia/Shanghai.

用户设置保存在 `$DSH_HOME/plugin-settings/`，经同源 `/api/*/settings` 读写，更新插件不会覆盖。GUI 上建议在重载插件后实机核对 **设置 → 旅行规划** 与 **设置 → 图文块**；`dsh-blocks` CI 已绿，`dsh-travel-planner` 的一次性投稿已定时在 2026-12-29 02:00（北京时间）执行。
