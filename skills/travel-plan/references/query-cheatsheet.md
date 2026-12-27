# 真实数据查询速查

工具前缀是统一插件生效后的名称。只查询完成方案所需的最小集合，避免无效搜索堆积。

## 0. 校准日期

```
mcp__travelkit_12306__get-current-date{}
```

拿到 `yyyy-MM-dd` 后再换算所有相对日期与星期。不要从旧记忆猜今天。

## 1. 铁路（12306）

常用工具：

- `mcp__travelkit_12306__get-tickets`：参数 `date`、`fromStation`、`toStation`、`fromScope`、`toScope` 可选 `auto|exact|city`、`format: "json"`；按需传 `earliestStartTime`、`latestStartTime`、`trainFilterFlags`。
- `mcp__travelkit_12306__get-interline-tickets`：查中转，指定 `middleStation` 或让 `middleScope/city` 自动选择；用 `sortFlag: "duration"` 或 `"startTime"` 控制排序。
- `mcp__travelkit_12306__get-train-route-stations`：查某车次经停站。
- `mcp__travelkit_12306__get-station-code-by-names` / `get-stations-code-in-city`：站名不确定时查。

要点：

- 日期必须 `yyyy-MM-dd`，出发/送达站名精确，跨城出发有时用城市名配 `fromScope: "city"`，但必须读返回的实际站名。
- 直接查不到先查中转，不要把沪杭/沪宁等常见线路凭记忆编车次。
- 余票状态只反映查询瞬间；售罄/候补/列车运行调整以 12306 官方 App 为准。

## 2. 天气与地理编码（Open-Meteo）

```
mcp__travelkit_weather__geocoding{"name":"杭州","count":3}
mcp__travelkit_weather__weather_forecast{
  "latitude":30.29365,"longitude":120.16142,
  "daily":["weather_code","temperature_2m_max","temperature_2m_min","precipitation_probability_max","precipitation_sum","wind_speed_10m_max"],
  "timezone":"Asia/Shanghai","forecast_days":7
}
```

- 经纬度给 `weather_forecast` 时用数值而不是字符串；先 `geocoding` 并确认同名地名与行政区。
- 只给经纬度时往往只回元信息，必须显式传 `daily` 或 `hourly`；国内默认加 `timezone: "Asia/Shanghai"`。
- 默认从今天起；配合 `start_date` / `end_date` 查出行窗口（日期要 ASCII 的 `YYYY-MM-DD`）。历史天气用 `weather_archive`，不能拿历史值冒充未来预报。

## 3. 高德地图（travelkit_amap）

- POI 搜索：`maps_text_search{"keywords":"西湖游船","city":"杭州","citylimit":true}`。
- 周边搜索：先取坐标，再 `maps_around_search{"location":"经度,纬度","keywords":"酒店","radius":"2000"}`；**location 是经度在前、纬度在后**。
- 详情：`maps_search_detail{"id":"POI ID"}`，用来核对地址、营业时间/评分等若返回了这些字段。
- 路线：`maps_direction_walking`、`maps_direction_driving`、`maps_direction_bicycling` 或 `maps_direction_transit_integrated`，参数是 `origin` 与 `destination`（`经度,纬度`）；公交综合规划要同时传 `city` 和 `cityd`。
- 天气可用 `maps_weather{"city":"杭州"}` 作交叉核对，但以明确说明的 Open-Meteo 预报为准。

要点：坐标顺序别有错；`maps_search_detail` 返回的字段因 POI 而异，缺营业时间就写未核验；高德 Key 已由 DSH 凭据提供，调用工具即可，不要把 URL 里的 Key 展开到回答中。

## 4. 美团酒旅（`meituan-travel` 官方 Skill + CLI）

需要酒店、门票、景点推荐、机票/汽车票或多日行程灵感时，先加载 `meituan-travel` 技能，并严格遵守其中的调用和输出规则。核心命令：

```bash
"node" \
  "<MEITUAN_CLI_ROOT>/node_modules/@meituan-travel/travel-cli/mttravel-bundle.cjs" \
  "杭州" "西湖周边酒店 西湖附近 2晚 预算800/晚"
```

- 城市是第一个位置参数；一次查询可能耗时约 1–2 分钟，shell 超时至少 180 秒，别并发重复查同一问题。
- 读 stdout 全文（结果可能带探索链接），stderr 只是进度；exit 3 表示认证失效，提醒用户去官方 Token 管理更新，不索要明文。
- 保留完整结果里的链接、评分、星级、价格占位符；不得编造或自行四舍五入。

## 5. 官方临时信息

开放时间临时调整、预约规则、节假日交通管制等实时性强的信息，优先查官方公众号/官网/官方 App，再用普通联网搜索即可；记录来源和查询日期。搜索结果是辅助证据，不能替代交通/天气/地图工具返回的真实数据。
