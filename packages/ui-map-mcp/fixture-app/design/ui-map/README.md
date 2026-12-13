# 界面图谱

状态：`confirmed` · baseUrl：`http://127.0.0.1:4177`

一比一屏图按信息架构分组。采集后可用 MCP `ui_map_list` / `ui_map_get_screen` 读取。

## 总览

![图谱总览](./overview.png)

## 分组

### 首页

- **首页** — [`home`](./screens/home.png) · 780×1688

### 订单

- **订单列表** — [`orders`](./screens/orders.png) · 780×1688
- **订单详情**（订单列表 → 订单详情） — [`order-detail`](./screens/order-detail.png) · 780×2602

### 我的

- **我的** — [`me`](./screens/me.png) · 780×1688

## 清单

编辑 `map.yaml`：确认后设 `status: confirmed`（或每屏 `confirmed: true`），再跑采集。

默认视口 390×844 @2x；屏级可覆写 `viewport` / `sticky`。
