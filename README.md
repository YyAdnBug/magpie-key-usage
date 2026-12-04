# magpie-key-usage · Key 用量

[Magpie](https://usemagpie.ai) 插件：按网关 Key 统计 Token 用量。

这个插件在 Magpie 窗口里加一个页面，按**网关 Key** 统计 Token 用量，每个 Key 都能展开看它用了哪些模型。**今天**、**近 7 天**、**本月**三列并排显示。

![预览](docs/preview.png)

页面内容（从上到下）：

- **三张汇总卡**：今天 / 近 7 天 / 本月。每张卡带走势小图和同期对比：今天对比昨天同一时刻，近 7 天对比再往前 7 天，本月对比上月同期。本月卡还会按当前节奏预测月底总量；设了预算的话，再加一条预算进度条，竖线标出按当前节奏月底会用到哪里。
- **用量趋势折线图**：
  - 今天：按小时，虚线是昨天
  - 近 7 天：按小时；按 Key 等拆分时每 3 小时一个点
  - 近 30 天：按天，附 7 日均线
  - 本月累计：本月、上月、预测线和预算线放在一起比
  - 每个范围都可以拆分为合计、按网关 Key、按模型、按上游账号或按 Agent（显示前 6 名，其余合并为「其他」）。鼠标悬停显示十字线和数值，点图例可以隐藏某条线。
- **占比环形图**：按 Key 或按模型，可切换今天 / 近 7 天 / 本月。
- **调用时段热力图**：近 30 天，按星期 × 小时。
- **洞察**：今天用得最多的 Key 和模型、增长最快的 Key、缓存命中率、错误率、平均每次调用的 Token 和费用、最忙的时段、本月日均用量。
- **明细表**：可以按网关 Key → 模型、模型 → Key、上游账号 → 模型、Agent → 模型查看。三列时间窗口并排，点列头排序，每行带近 14 天的小走势图，支持筛选。
- **最近调用**：最近 60 次调用，可以按 Key 过滤。
- 顶部可以切换指标（Token、调用次数、费用、缓存读取），全页一起切换。还可以设每月预算（Token 和美元，Token 支持「3亿」「50M」这样的写法），以及把当前明细导出为 CSV。
- 日期按本机时区从零点开始算，口径和 Magpie 自带的用量页一样。所选的视图、指标和预算由插件的本机服务保存在 `~/.cache/magpie/key-usage/prefs.json`，因为沙箱页面不能用 localStorage。

## 数据从哪里来

1. 首选 `magpie usage --csv --days N`。这是 Magpie 自己导出的账本，计数规则和价格都和 Magpie 一致，每一行都带 `caller_key_id` 和 `caller_key_name`，也就是调用时用的网关 Key。
2. 如果找不到可执行文件，就直接读 `~/.config/magpie/usage.jsonl`（字段 `callerKeyId` 和 `callerKeyName`）。这时网关调用没有价格，费用会标为「无价格」，不会算成 0。

插件只读数据，不改 Magpie 的配置和账本，也不读取任何凭据。

## 安装

在运行 Magpie 的那台机器上（本机或服务器）执行：

```sh
magpie plugin add github:YyAdnBug/magpie-key-usage
```

装好后侧边栏「插件」下面会多一个 **Key 用量**。之后用 `magpie plugin update` 更新。

如果这台机器连不上 GitHub，就把仓库下载或 clone 到本地，再用路径安装：

```sh
git clone https://github.com/YyAdnBug/magpie-key-usage.git ~/.local/share/magpie-key-usage
magpie plugin add ~/.local/share/magpie-key-usage
```

### 装在服务器上（magpie web）

一样用上面的命令安装，但要用**运行 Magpie 的那个用户**执行。也可以用仓库里的 [`scripts/install-on-server.sh`](scripts/install-on-server.sh)，它会自己找 magpie 的位置、检查运行用户，并在装完后自检：

```sh
git clone https://github.com/YyAdnBug/magpie-key-usage.git /tmp/magpie-key-usage
cd /tmp/magpie-key-usage
CHECK_ONLY=1 bash scripts/install-on-server.sh   # 只检查，不做改动
bash scripts/install-on-server.sh                # 正式安装
```

在浏览器里打开 magpie web 时，页面通过 Magpie 转发访问插件服务（`magpie.page.service`）。插件服务只监听服务器的 127.0.0.1，不需要对外开端口。如果服务器上的 Magpie 版本较旧、不会转发插件服务，可以在本机开一个隧道：`ssh -L 3517:127.0.0.1:3517 <服务器>`。

## 选项（Plugins › 本插件 › Options）

```json
{ "port": 3517, "magpie": "", "dir": "", "currency": "auto", "allowHosts": "", "trustProxy": true }
```

- `port`：本机服务的端口，只监听 127.0.0.1。
- `magpie`：magpie 可执行文件的路径。留空时自动查找，macOS 上默认是 `/Applications/magpie.app/Contents/MacOS/magpie`。
- `dir`：Magpie 配置目录。只在回退读取 `usage.jsonl` 时用到，留空表示 `~/.config/magpie`。
- `allowHosts`：除 127.0.0.1 之外还允许的 Host，用逗号分隔（例如你自己的反向代理域名）。一般不用填。
- `trustProxy`：是否接受 Magpie 本机代理转发的请求（来源是 127.0.0.1 且带 `X-Forwarded-For`）。magpie web 需要这一项，默认开启。
- `currency`：`auto` 跟随 Magpie 设置里的币种（人民币按 Magpie 缓存的汇率换算），也可以写 `usd` 或 `cny`。

## 结构

- `index.mjs`：Magpie 插件宿主加载的入口，负责启动本机服务。
- `page/`：Magpie 沙箱里的启动页。沙箱禁止发网络请求，所以启动页只负责把页面跳转到本机服务。
- `lib/server.mjs`：本机服务。会校验 Host 和 Origin，数据接口要带页面里的一次性 token 才能访问；接受沙箱 iframe 发出的 `Origin: null` 跨域预检请求。
- `lib/source.mjs`：读取 CLI 导出的 CSV 或 `usage.jsonl`。`lib/aggregate.mjs`：按时间窗口和维度聚合。
- `ui/`：页面本身。`chart.js` 是自己写的 SVG 图表（折线、环形、热力、小走势图），没有任何依赖；`view.js` 负责数字格式、同期对比、预测、洞察和图表数据，不碰 DOM，测试可以直接加载。

## 开发

需要 Node.js 18 以上，没有任何第三方依赖。

```sh
node --test test/*.test.mjs   # 测试
node serve.mjs --port 3517    # 单独运行，浏览器打开 http://127.0.0.1:3517/?lang=zh
```

## License

[MIT](LICENSE)
