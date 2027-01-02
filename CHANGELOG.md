# 更新日志

这里记的是**用户能看到的变化**，倒序排列。历史更细的改动见 git 提交记录。

## 0.5.0

- 手动添加的网关模型按字段补全：同等匹配下，容量优先看渠道和 models.dev 原厂规格，推理和视觉优先看内置目录。设置页标出容量来源，手动声明仍优先。
- 修复旧快照中重名编号（如 `#2`）影响原厂 id 精确匹配的问题。新快照还保留独立的最大输入 token 数供诊断。

## 0.4.1

### 文档

- 修正 0.4.0 包里 CHANGELOG 的错误说明：`dsh-model-metadata@0.4.0` 已发布到 npm（发布时改用可写的 npm 缓存，npm 默认缓存目录在这个环境只读）；功能与代码与 0.4.0 相同。

## 0.4.0

适配 DSH 0.4.0-rc.2（当前运行版本）。

### 兼容

- **支持 DSH 0.4.0-rc.2**：`engines.dsh` 增加 `^0.4.0-rc.2`（0.1.x / 0.2.x / 0.3.x 的旧范围保留），版本号升到 0.4.0。运行中的 DSH 0.4.0-rc.2 按新范围直接放行，不再需要这个插件的版本豁免。
- **客户端关联服务键兼容 0.4 与旧版**：DSH 0.4.0 把关联服务键从 `remote.settings` 改成 `remote:settings`（运行时仍会把 `.` 规范化成 `:` 的兼容层是临时的）。客户端插件不再把任一种拼写写死在 `inject` 里，而是在读到设置命名空间时通过 `ctx.get()` 依次尝试 `remote:settings` 与 `remote.settings`，所以 0.4.0 和 0.3.x 都能激活；`exports.inject` 为 `["slots", "remote", "locale"]`。0.4.0 上正常只走结论行、不需要这个命名空间；旧版上的「写入」路径照旧工作。
- **DSH 0.4.0 的模型行仍沿用 0.3.0 的结构**：外层是 `[data-row-key]`，里面是行网格（折叠时显示摘要，展开时显示字段和 `modelAdvanced`），所以结论行继续挂在每一行上、折着可见、展开后横跨整列；`settings.models.provider-card` 这个 seat 及其 `provider` owner props 没有变化。
- **pi-ai 1.11/1.12 目录变更**：DSH 0.4 把 pi-ai 升到 1.11（本机解析到 1.12.0），删除了 57 个聊天模型条目、调整了部分容量，并新收录了 `deepseek-v4.1-flash-1214` 等型号。插件「官方路由 → 内置 pi-ai 目录 → opencode → models.dev」的顺序没变，所以这个日期别名现在由内置目录先回答；只有 models.dev 认识、没有档位表的日期别名仍会按家族名到官方 DeepSeek 路由借档位。`verify.mjs` 的 donor 场景改用内置目录没有的合成日期后缀 `deepseek-v4.1-flash-9999`，以免把测试绑在 pi-ai 是否收录某个真实日期上。

### 测试

- 无头套件在 0.4.0-rc.2 上全绿：`node verify.mjs` 81/81；`tests/panel.mjs` 135/135（新增 `remote.settings` / `remote:settings` 两种键名的解析断言）；`tests/unit.mjs` 95/95、`tests/install-plugin.mjs` 134/134、`tests/refresh-policy.mjs` 44/44、`tests/settings-service.mjs` 13/13、`tests/wire-effort.mjs` 12/12、`tests/hot-snapshot.mjs` 11/11、`tests/hot-add-model.mjs` 5/5。
- `tests/panel.mjs` 的模型行替身补上 0.4.0 的 `data-expanded` 标记，并注明 0.3.0 与 0.4.0 共用这套折叠行结构。
- `test-fallback.mjs` 的诊断示例同步改用合成日期后缀。

### 文档

- README 的支持范围、界面说明、容量与档位来源、FAQ、开发表更新到 0.4.0；新增「升级 DSH 0.4 后匹配结果变了」的说明。

### 注意

- 浏览器验收工具 `tests/browser-check.mjs` / `tests/fusion-live.mjs` 没有在 0.4.0-rc.2 上实跑（本环境拿不到运行中服务的登录令牌）；它们按结构识别折叠行，0.4.0 的行结构已按源码核对与 0.3.0 一致。

## 0.3.9

### 修复

- **DSH 0.3.0 折叠后的模型行里也能看到结论行**：0.3.0 把每个模型行折成一行摘要（id + 可选的显示名），点该行的「模型选项 / Model options」才展开 DSH 自己的「上下文窗口」「最大输出 token 数」「输入类型」「推理等级」和卡片「保存」。在 0.3.0 上，插件原来只在展开后的网格里插结论行，于是折叠时整张卡片看不到任何「自动匹配 / 无匹配」，展开后又挤在第一列里（0.2.2 的行没有折叠这一层，结论行是跟着行一起出现的）。现在结论行挂在**每一行**上，折叠时就看得见；展开后横跨整行（`1 / -1`），折叠、展开都不会把它弄丢；英文设置页里也是英文。旧行结构照旧支持：0.2.2 的只出结论行，0.2.1 及更早仍出两个选择器 +「写入」。
- **新加或改名的行还没保存就能出结论**：编辑器里出现一个存储的配置答不上来的 id（刚点「添加模型」还没保存、或把某一行改成别的名字）时，客户端把这些 id 作为 `draft=<id>`（每次最多 64 个）带在 `/model-metadata/matrix?provider=…` 上，宿主只读地查目录、把它们作为 `{ id }` 行补进这张卡的路由。它不写任何配置；保存过的行不受影响，重复的草稿 id 不会重复追加，草稿也不能凭空造出一条没配置的路由。实测新加一行输入 `probe/glm-5.3` 立刻显示「自动匹配：zai · 1M / 输出 128K · 有推理等级 · 纯文本」，把这一行改成一个目录里没有的名字立刻变成「无匹配」。
- **界面数据路由在 DSH 0.2.2 起不再绕过登录**：0.2.2 起 WebServer 默认只把路由交给已登录会话，`GET /model-metadata/matrix` 因此和 `/api` 一样在登录之后；更早的 DSH 没有插件路由的校验钩子，老版本上这条路由仍然是端口可达就能读。插件自己的 Host / Origin 检查（跨站、跨源拒绝）、`DSH_PI_AI_CATALOG_PANEL=off`、`DSH_PI_AI_CATALOG_PANEL_HOSTS` 和桌面版 `dsh-app://app` 的 loopback 例外都保留。
- **命令行 overlay 里的声明不再被目录值盖掉，声明缓存也会跟着 overlay / home patch 变**：DSH 0.3.0 的 `settings` 服务除了 `user`（profile 覆盖）还给出 `value`（生效配置）和 `base`。以前插件只看 `user`，于是只在 `--patch` overlay 里写的 `contextWindow`、`reasoningEfforts` 等字段会被当成「没声明」而借目录值；缓存也只盯 profile patch。现在有 overlay 时以生效的 `value` 为准，并把 schema 自动补出来的空 `input: []` / 空 `reasoningEfforts` 对象剔掉（否则每个模型都会被当成「已声明」而借不到图/推理），缓存 key 同时看 profile patch、home patch 和 overlay 文件；没有 overlay 的部署照旧走 `user`，行为不变。（真机 `--patch` 场景本环境未跑，由 `tests/settings-service.mjs` 的替身覆盖。）
- **只被 models.dev 认识的型号也能借到完整档位（含 max），结论行会列出实际档位**：models.dev 只回答「会不会推理」，没有档位表；此前这类命中只落到 pi-ai 的默认档位 `off/minimal/low/medium/high`，没有 `max` / `xhigh`。现在命中的来源没有档位表时，会按去掉末尾 4–8 位日期/发布号的家族名，到同一型号自家的上游路由或官方 DeepSeek 目录里找带档位表的行来借——例如 `deepseek-v4.1-flash-1214` 仍取 `models.dev:deepseek` 的容量和输入，档位借官方 DeepSeek 的 `off/low/high/max`；容量、输入和来源仍按原来的排名决定。结论行现在写成 `有推理等级（off / low / high / max）`，不打开模型选择器也能看到这一行实际能用哪些档位（来源没有档位表时仍只写「有推理等级」）。**显式声明 `reasoningEfforts` 的行仍以声明为准**：声明里没有 `max` 就不会出现 `max`，想跟随目录就删掉该行声明（旧版插件点过「写入」或曾批量写入过统一 `off/low/medium/high` 的配置要留意这一点）。
- **「无匹配」把该填的字段说清楚**：DSH 0.3.0 不再有「容量」折叠，两个字段是「上下文窗口」「最大输出 token 数」，原来那句「容量请自己填」指代不清。中文现在是「无匹配：哪里的目录都不认识这个名字，容量请自己填（上下文窗口 / 最大输出 token 数）」，英文是 "No match: no catalog knows this name — set its capacity yourself (context window / max output tokens)"。

### 测试

- 无头套件跟上 DSH 0.3.0：适配器替身补上 `ctx.reflect.provide`（0.3.0 的适配器把 `PiAiProviderRegistry` 注册成 Cordis Service），用 `Config(providers)` 包配置，目录期望值改从当前目录读（`longcat-2.5`、`hy4-flash` 等）。`node verify.mjs` 81/81（新增一个仅 models.dev 知道的 DeepSeek 日期别名场景：容量/输入取 models.dev 行、档位借官方 `off/low/high/max`）；`tests/panel.mjs` 134/134（新增草稿行路由、`draft` 请求参数、去重与字节上限断言，以及结论行列出档位、宿主下发档位断言的补充）；`tests/settings-service.mjs` 13/13（新增 0.3.0 `value`/`base`、overlay 声明生效、schema 投影空 `input` 不算声明、缓存 key 覆盖 overlay/home 文件）；`tests/unit.mjs` 95/95、`tests/install-plugin.mjs` 134/134、`tests/refresh-policy.mjs` 44/44、`tests/wire-effort.mjs` 12/12、`tests/hot-snapshot.mjs` 11/11、`tests/hot-add-model.mjs` 5/5。
- 浏览器验收工具按 0.3.0 折叠行的**结构**认行（`[data-row-key]` + 行自己的「模型选项 / Model options」开关），不再依赖行首 id 输入框；行开关的识别与语言无关，结论行也认英文文本（导航步骤仍是中文标签）。`tests/fusion-live.mjs` 现在要求「任何行展开之前就已有结论行」，否则退出 2。实测：`browser-check` 展开前 16 个结论行、总数 16（展开的行里 1 个），英文读出的结论正确；`fusion-live` 展开前 16 个、展开的行里 1 个。
- `tests/new-route.mjs` 与 `tests/fusion-write.mjs` 没有适配 0.3.0：它们驱动的是旧版 DSH（≤0.2.1）的界面与设置文件，属于已知的遗留工具，README 的开发表已按「旧版 DSH」标注。

### 文档

- README 更新到 0.3.0 的界面：用法讲清折叠行 /「模型选项」/ 每一行都有的结论行、未保存行经 `draft` 立刻出结论；「容量为什么不在这个界面里改」、开关表、注意里的路由鉴权、FAQ（改配置、手机、400 排查）都按「0.2.2 起 DSH 自己的控件和保存，0.2.1 及更早才用插件的选择器和写入」改写；开发表把 `browser-check` / `fusion-live` 标为支持 0.3.0 折叠行，把 `new-route` / `fusion-write` 标为遗留工具；安装节补上支持的 DSH 范围（`engines.dsh`）。

### 注意

- `package.json`：版本 0.3.9，`engines.dsh` 为 `^0.1.0 || ^0.2.0 || ^0.2.2-rc.1 || ^0.3.0-alpha.1`（覆盖 DSH 0.1.x、0.2.x 与 0.3.0 各预览版起直到 0.3.x，不含 0.4.x；运行中的 0.3.0-rc.4 在范围内）；`dsh.client` 补上 `external: ["@deepseek-ai/dsh-client-ui-primitives"]`，不再依赖 primitives 恰好是 immediately 包才加载成功。
- 0.3.8 只在 npm 暂存过、没有公开发布（npm 的暂存批准/拒绝接口对这条记录返回 404，未能批准）；内容不变，本次以 0.3.9 直接发布。旧暂存记录不影响 0.3.9。
- 桌面版在 DSH 0.3.0 上还没有在本环境验证过；`dsh-app://app` 的例外仍在代码里，但 0.2.2 起 Connection 自己的 Host/Origin 检查会先于本插件 handler 运行且只认 `http(s)` 同源，桌面壳若保留该 Origin 会被 DSH 拦下，所以这个例外主要保护更早的 DSH。`DSH_PI_AI_CATALOG_PANEL_HOSTS` 也只是进一步收窄，非 loopback Host 仍需先被 DSH 的 `trustedHosts` 放行。

## 0.3.7

### 修复

- **最新 DSH（0.2.2-rc.1）的设置页里「自动匹配」那行不见了**：0.2.2 给每个模型行加了个拖拽手柄，还把 id / 名称两个输入框包进了 `<label>`，于是行的第一个子元素再也不是 id 输入框——插件原来正是靠"行首是 id 输入框"来认行的，一行都认不出来，网格里的推理等级/视觉/结论行全部没挂上去（页面上看起来就是"插件装了但什么都不显示"）。现在按"行内第一个文本框"取 id，两种行结构（0.2.1 的行首输入框、0.2.2 的拖拽手柄 + label）都认；除了设置页，没有别的行为变化。
- **0.2.2 起不再画第二套推理等级 / 视觉控件**：新版 DSH 自己就在模型行里画「推理等级」「输入类型」，保存也归它自己的「保存」。插件在这类行里只保留结论行——哪条路由匹配、匹配到的容量、能不能推理/看图——即你这次想要的「自动匹配：…」。旧版 DSH（行首仍是 id 输入框）上两个选择器和「写入」照旧，一个字段仍然只有一个控件。

### 测试

- `tests/browser-check.mjs` 更新到 0.2.2 的设置入口（左下角 **账号菜单 → 设置 → 模型**，不再是侧栏「更多」里的设置），并检查展开行里的结论行文本；新增 `tests/fusion-live.mjs`：只在"展开的模型行里确实挂上了结论行、且文本含自动匹配/无匹配"时退出 0。
- `tests/panel.mjs` 加了两套假 DOM 行结构：0.2.1 的 `[id, 名称, 模型选项, 删除]` 与 0.2.2 的 `[拖拽, label(id), 模型选项, 删除, label(名称)]`，断言两种都能认行、0.2.2 的行只出结论行、0.2.1 的行仍出两个选择器。
- 回归套件不再把**安装里的数值**写死：`verify.mjs` 的"路由默认容量"、`tests/hot-snapshot.mjs`、`tests/hot-add-model.mjs` 改从同一份安装的 pi-ai 适配器与官方目录读（0.2.2 把路由默认容量改成 1M、官方 V4 窗口改成 1048576，旧的字面量会让套件在没改代码的情况下变红）。`node verify.mjs` 现在 79/79。

## 0.3.6

### 文档

- **新增排障段落：「新会话一开口就报 400，怎么判断是不是插件干的？」**——按可独立下结论的顺序写：先 `DSH_PI_AI_CATALOG_FALLBACK=off` 重启试一次（好了就是"借来的元数据"的问题，一样错就与插件无关）；再看插件已经兜过的两条**线级**差异（`off` 一律发 `none`、系统提示词一律发 `role: "system"`）；还不行就在那一行显式声明等级，让插件完全不介入；最后提醒同一网关的不同路由行为可能不同（实测一条路由拒收 `developer`、同型号的 `-self` 路由接受）。
- 同段落里记下排查手法：临时把路由的 `baseURL` 指到本地转发代理，看 `input[0].role` / `reasoning.effort` / `max_output_tokens`——插件包在中间，不看请求体很难判断是谁的问题。

## 0.3.5

### 修复

- **网关模型不再因为系统提示词换了个名字就整轮失败**：pi-ai 给"会推理"的模型把系统提示词写成 `role: "developer"`，给不会推理的写 `role: "system"`。你在网关上手写的模型本来是"不会推理"，端点只见过 `system`；插件把推理能力补上之后，这个拼写也跟着变成了 `developer`，于是新会话第一轮就 `400 {"code":3000101,"msg":"invalid parameter"}`（同一条网关的 `-self` 路由反而接受 `developer`，所以只有一部分模型炸，看起来像随机故障）。现在补全推理能力的同时，把这条拼写钉回 `system`；路由自己声明过 `compat` 的照它说的算。
- **回归测试**：`tests/wire-effort.mjs` 现在也断言"系统提示词必须作为 `system` 发送"，并且这条断言在去掉修复后会精确复现 `developer`。

## 0.3.4

### 修复

- **网关不再收到 `level "off"` 而整轮失败**：借来的等级表原来整份照抄，包括 `off` 的写法。官方 DeepSeek 目录里的 `off` 只是**等级 id**（它自己发的是 `thinking.type: disabled`，从不发这个字符串），抄到 OpenAI 兼容网关上就成了每次请求都带 `reasoning.effort: "off"`——尤其是**没选等级**的那些（新会话第一轮、会话标题、会话压缩），网关只认 `low / medium / high`，于是 `400: {"message":"level \"off\" not supported, valid levels: low, medium, high"}`。现在借来的等级表把 `off` 统一写成 `none`（pi-ai 给缺省 `off` 用的拼写，也是 OpenAI 协议族里"不思考"的值），`low / high / max` 等照旧按名字发；目录里本来就写 `off: null`（意思是"这条路由没法表达关闭，别发这个字段"）的保持原样。
- **回归测试 `tests/wire-effort.mjs`**：用真的 `PiAiAdapter` 模型 + 真的 pi-ai `openai-responses` 请求构造器，抓 `onPayload` 断言网关真正收到的请求体——"没选等级""选了 off"都必须发 `none`，并且遍历三个来源（官方目录、写着 `none` 的目录、写着 `null` 的目录）确认任何组合都不会出现 `effort: "off"`。去掉修复后这个套件会精确复现那两条 `off`。

### 注意

- `none` 只是"网关肯接受、最接近关闭"的写法，不是"一定不思考"的保证。实测同一网关：`claude-*` 收到 `none` 就停止思考；`deepseek-*` / `glm-*` / `minimax-*` 无论发 `none`、发 `high`、还是干脆不发这个字段，返回里照样带 reasoning（连 DeepSeek 原生的 `thinking.type: disabled` 也被忽略）。这类端点行为插件无法从目录里判断，所以「关闭推理」在这些模型上不会报错，但也省不下推理 token。

## 0.3.3

### 修复

- **带部署限定词的网关别名也能匹配了**：`marvis/deepseek-v4.1-flash-self` 这种在模型名后面多写一个 `-self`（或 `-official`）的行，以前一律「无匹配」——目录里只有 `deepseek-v4.1-flash`。现在这两类部署限定词会在**前面所有查法都没命中**时从你写的名字上剥掉再查一次，于是这一行拿到官方路由的 1M / 256K / 推理等级 / 视觉。限制是有意写死的：只从你写的名字上剥，不给目录名加；`-free` 不在其列（它是另一套部署，目录里它自己的行优先）；目录里真有名字带 `-self` 的条目时，也仍然优先于剥掉后的兄弟型号。
- **手动刷新覆盖报告与运行时一致**：`refresh-snapshot.mjs --settings` 的「仍然没覆盖」不再把这类行报成未覆盖。

## 0.3.2

### 修复

- **桌面版能读到设置卡片的数据了**：DeepSeek Harness Desktop 的页面 origin 是 `dsh-app://app`，而 Host 监听的是 `127.0.0.1:<随机端口>`。有的桌面版转发请求时会保留 `Origin`（或把它标成 cross-site），插件原来的同源检查因此回 403，设置卡片只剩「读取匹配结果失败」。现在 `dsh-app://app` 在 loopback Host 上按同源处理；公网 Host 上的这个 origin 仍然拒绝，`DSH_PI_AI_CATALOG_PANEL_HOSTS` 对公网 Host 也仍然照旧。
- **文档不再让桌面版用户装错 profile**：安装/更新/卸载都补上了 `--profile desktop` 的命令和顺序（先完全退出桌面版，用应用菜单装出来的 `dsh` 操作，再打开）。桌面版不读 `web` profile 的插件，只按旧文档安装会在桌面版里完全没有控件。

## 0.3.1

### 修复

- **DSH 0.2.1 起插件不再"装上但什么都不补"**：DSH 0.2.1 把设置文档从 `$DSH_HOME/settings.yaml` 移进了当前 profile 的配置，并把它自己的旧文件改名成 `settings.yaml.imported`。插件仍按旧路径找文件，找不到就按"读不到声明"的规则**完全关闭补全**，界面卡片也只剩空列表。现在声明优先从 DSH 的 `settings` 服务读取（`user` 层，也就是这个 profile 的覆盖值），`DSH_PI_AI_SETTINGS_FILE` 仍然可以强制指定一个 YAML 文档；更早的 DSH 版本继续读 `settings.yaml`。
- **界面每行不再报"此行的元数据控件加载失败"**：DSH 0.2.1 把 `@deepseek-ai/dsh-client-ui-primitives` 的下拉箭头从 `IconChevronDownOutline14` 改名为 `IconChevronDownOutlineRegular`。插件只读旧名字，组件变成 `undefined`，React 的 "element type is invalid" 被每一行自己的错误边界接住，于是每行都显示那句失败提示。现在两个名字都认，都没有时干脆不画箭头而不是渲染一个非法元素。
- **回归测试**：新增 `tests/settings-service.mjs`，在没有设置文件、只有 `settings` 服务的情况下断言"声明仍优先、未声明的字段照借、面板列出配置的路由"；`hot-snapshot` / `hot-add-model` 的适配器替身补上 0.2.1 新增的 `fiber` / `on` 与 `Config(...)` 包装；React 替身的 `createElement` 现在和 React 一样拒绝 `undefined` 组件类型，面板套件会明确断言每个选择器恰好一个 DSH 箭头。
- **目录期望值随 0.2.1 更新**：`zai-coding-cn/glm-5v-turbo` 已不在自带目录里，视觉用例改用 `openrouter` 的对应行；hot-add 的第二个模型改用仍在官方目录里的 `DeepSeek-V4-Pro`。

## 0.3.0

### 修复

- **读不到设置文档时不再静默覆盖你的声明**：文件不在它找的位置、机器上没有 YAML 解析器、或者你正编辑到一半 YAML 语法坏了——这些情况下它**完全不补**，并在日志里说明原因，启动摘要也会标出 `enrichment off (…)`。以前这些情况下"你有没有亲手声明"是它看不见的事实，于是它会照借：实测一个声明了 `contextWindow: 64000`、`reasoningEfforts: false` 的行会变成目录里的 272000 和"会推理"。
- **"每天"这个更新时机真的存在了**：新增每小时检查一次年龄的定时器，超过 `DSH_PI_AI_CATALOG_REFRESH` 小时才去更新（`0` 仍是总开关）。此前文档里写着"每天"，代码里却没有任何调度——一直不重启、也不打开设置页的部署会永远用最初那份数据。
- **`--apply` 不再在 pre-flight 被跳过时报错**：以前它会打印 `FAIL pre-flight: skipped …` 并退出 2，尽管文件和插件行都已经就位，脚本化安装会把它读成失败。
- **`--check` 真的是只读的**：`--check --vision off` 以前会写 systemd drop-in 并执行 `daemon-reload`；现在只报告"会写什么、会删什么"。
- **两个动作开关同时给会被拒绝**：`--apply --uninstall` 以前是"后一个赢"，也就是默默卸载；现在是用法错误，并指出是哪两个。
- **卸载/清除的失败有说法**：只读目录下 `--purge` 以前抛 `EACCES` 栈并退出 1（而且插件行已经删掉了，处在半卸载状态）；现在是一行失败、退出码 2。
- **`--purge` 删的是插件真正读的那个快照**：你设过 `DSH_PI_AI_CATALOG_SNAPSHOT` 就删那个路径（以前删的是默认名字那个，把无关文件删掉、真正的数据留着）。顺带清掉它自己建空的目录。
- **`refresh-snapshot.mjs` 的默认位置跟随开关**：`--out` / `--url` 现在读 `DSH_PI_AI_CATALOG_SNAPSHOT` / `DSH_PI_AI_CATALOG_SNAPSHOT_URL`，手动刷新不再写到插件不读的文件。
- **面板路由的 HEAD 请求不再构造整个正文**，也不再被当成"界面打开了"而可能触发一次数兆下载；正文长度因此不再随 HEAD 一起给出。
- **客户端：一行的输入不再重渲染整张卡的所有行**：memo 之前被"每次渲染都新建的 choice 对象"打穿，逐键重渲染每行。
- **客户端：id 输入之外的键入不再触发整卡 DOM 扫描**（捕获阶段的监听之前对任何输入都重扫一遍所有行）。
- **英文界面里不再出现中文**：`约 123K` 的"约"、兄弟型号之间用的"、"、以及英文 `readout.noMatch` 里的"容量"都进了字典。

### 改进

- **解析路径的性能**：一次模型解析的文件探测从 5 次降到 2 次，而且一次 `listModels` 只探一次（与模型数无关）。实测：`getModels`（4 个模型）52.9µs → 8.4µs，`listModels`（200 个模型，热态）4.55ms → 0.26ms、冷态 8.79ms → 2.17ms，单个 `getModel` 15.4µs → 8.5µs。
- 声明字段的查找改为按路由预先建表，不再是每个模型一次线性扫描。
- 未匹配名字的"同家族提示"不再按目录规模开销：改为前缀分桶查找，并把提示按名称规则去重（同一个型号的多种拼写只占一个位置）。实测（3698 行快照、单个未匹配名字）：同族很多时 0.248 → 0.177 ms，同族没有时 0.195 → 0.036 ms；提示内容与改动前逐字相同（含 README 里 `doubao-seedream-5-lite` 的例子）。候选池保持 200 不变：压到 40 试过，提示反而退化成同一个型号的几种拼写，省下的 0.1 ms 不值。

### 测试与打包

- 回归套件不再把"已安装 DSH 目录里的数值"写死：这些期望值现在从同一份目录读出来，DSH 升级不会再莫名判定失败，而断言说的正是插件该做的事——这个名字取的是**那条路由**的数值。
- `verify.mjs` 缺了 fixture 会直接失败（以前会静默改用机器上的真实快照，结论随数据和日期变化）；子进程环境会剥掉 `DSH_PI_AI_CATALOG_*` / `DSH_CATALOG_*`，开发机上导出的开关不会再改变被测分支（`DSH_PI_AI_CATALOG_SNAPSHOT` 尤其：它会让安装器套件的 `--purge` 删掉仓库里的 fixture）。
- 新增场景：插件读不到声明时必须保留适配器解析出的值、以及读得到但不声明时照常补全。
- 安装器套件 +12 条断言、面板套件 +10 条（双语字符串、memo 恒等、HEAD、认不出的开关值、按天检查的调度）、刷新策略 +2 条（按天规则与尝试下限）。
- `package.json`：去掉两个没人使用的 `exports` 条目（`./cordis.patch.yml`、`./refresh-snapshot`）；加 `sideEffects`（`lib/client.js` 是导入即注册）；把运行时要解析的 `@deepseek-ai/dsh-llm-pi-ai` 与 `js-yaml` 声明成**可选** peer，让"插件装在一个拿不到它们的布局里"这件事在装的时候就说得清。
- README 修正：`FALLBACK=context` 的真实行为（图片照补）、认不出的取值各落到哪一端、`DSH_PI_AI_CATALOG_PANEL=off` 会连带关掉"打开界面更新"、安装器的其它选项、开发用环境变量（`PLAYWRIGHT_CHROME`、`LIVE_REFRESH_DEADLINE_MS`）、启动日志示例；文件地图里去掉了已被 `.gitignore` 排除的 `OPTIMIZATION-AUDIT.md`。

## 0.2.0

### 修复

- **双击「写入」只写一次**：以前第一次写入成功、第二次拿到设置层的冲突，于是你看到「写入失败（请关闭这张卡片再打开，重试一次）」——而那次写入其实成功了。现在保存状态是**按行**的，重复点击直接忽略，按钮同时置灰兜底。
- **写一行不再带走别的行**：写入前会重读一次当前配置再合并，别的行还没写入的改动、以及插件不管的字段都原样保留；写入成功后，这一行的写入结果会留在原地，不会顺手把整张卡片刷新掉。
- **只读的部署有明确说法**：设置页本身不允许写的地方，点「写入」会告诉你「这张卡片是只读的，无法写入」，而不是把设置层的错误原样抛出来。
- **新加/改名的模型行立刻有结论**：卡片开着时输入 id 也会重新问一次目录（以前要等卡片别处发生 DOM 变化，改名的行更糟）。
- **控件出错不再带走整张卡片**：某一行的控件渲染失败时，只有那一行显示「此行的元数据控件加载失败，请刷新页面」，同卡片其它行照常；整份界面数据读不到时，卡片上写一行原因，而不是一片空白。
- **运行中新增的模型会被补全**：卡片开着点「添加模型」、或保存后重新打开，都立刻生效，不用重启。
- **写错的开关不再"猜"**：取值不在文档里时会在日志里报一次，然后落到保守的那一端——`DSH_PI_AI_CATALOG_FALLBACK_INPUT` 认不出算 `off`（以前会当成"可以收图"，代价是整轮对话失败）、`DSH_PI_AI_CATALOG_REFRESH_ON_START` 认不出算 `off`、`DSH_PI_AI_CATALOG_FALLBACK` 认不出算 `full`。
- **小时数只认普通的非负十进制**：`0x10` 这种写法会被拒绝并按默认值处理，不再被读成 `0`（那等于关掉自动更新）。
- **下载失败不再被反复重试**：自动触发的两次尝试之间至少隔 5 分钟。以前网络不通时，每打开一次界面都可能再发一次约 5 MB 的请求。
- **数据没变就不重新下载**：请求带上本地存的 ETag，models.dev 回 304 时只重新盖一次时间戳。
- **同一个模型名有多家 provider 时不再互相盖掉**：models.dev 里重复的 id 都会保留下来参与排序，不会只剩先读到的那一行。
- **匹配顺序更合理**：models.dev 那一层现在优先"这个模型自家厂商发布的行"，其次"id 正好等于裸名的行"，最后才是不像聊天模型的端点（图片、embedding、语音）；这类端点只是排在后面，不会让能匹配的名字变成「无匹配」。
- **装饰后缀只朝一个方向放宽**：目录里的名字可以多带 `-exp` 这类后缀，你自己写的名字多带则不算同一个（`gpt-4o-free` 不再是 `gpt-4o`）。
- **坏掉的目录数据不再安静**：读不出来时受影响的模型照旧读作「无匹配」，但日志里会说一次（以前每次解析都可能报一次，也可能什么都不说）。
- **容量显示**：1048576 这类整 MiB 的窗口现在读作 `1M`，不再显示成 `1024K`。

### 改进

- **界面支持中英双语**：推理等级、视觉、结论行和写入提示都跟随设置页的语言（简体中文是键集来源，英文已提供），不再固定中文。
- **新增推理等级开关 `DSH_PI_AI_CATALOG_FALLBACK_LEVELS`**：`on`（默认）谁匹配上都能声明等级，`bundled` 只让自带目录声明（models.dev 只补容量），`off` 完全不碰推理；写错的取值算 `bundled`。存在的原因是镜像站常常只给一个裸的"会推理"标记，把它扩成五个等级可能给端点送去它当场拒绝的那个。
- **新增界面数据开关**：`DSH_PI_AI_CATALOG_PANEL=off` 可以完全不注册界面数据路由（补全本身不受影响）；`DSH_PI_AI_CATALOG_PANEL_HOSTS` 可以限定只在列出的 Host 上回应，跨站浏览器请求一律拒绝。
- **模型名规则集中到一处**：`lib/names.mjs` 是宿主端、刷新 CLI 和测试共用的唯一实现，不会这边修好、那边还是旧规则。
- **npm 包内容补齐**：`files` 现在也发 `lib/names.mjs`，以及 `install-plugin.mjs`、`packaging.mjs`、`dev-paths.mjs`，所以"复制文件"装法在 npm 装好的副本里也能用；`CHANGELOG.md` 也一起发。
- **`--purge` 就是"卸载并删除"**：它不再顺手把插件装回来，和它冲突的其它动作会被当成用法错误拒绝；`--update` 等同 `--apply`，跑完会告诉你只需刷新页面还是必须重启。
- **刷新 CLI 更像个工具**：`--help` 列出全部选项；缺值或认不出的参数会被拒绝，不再悄悄用默认值把数据写到别处；`--timeout-ms` 写错不会再变成一次"网络失败"；`--settings` 的覆盖报告改用和运行时同一套名字规则，不会再把你明明匹配得上的模型报成"还没覆盖"；写文件改成"先写临时文件再改名"，中断不会留下半个快照。
- **测试与打包自检**：各套件共用一套脚手架，每个套件都打印 `N/M assertions passed`，`verify.mjs` 还会检查"套件一个断言都没做就退出 0""插件 import 的模块没被发布""有开关没写进 README""README 的后缀列表和实现不一致"。
- **CI**：Node 22 / 24 上先跑不需要 DSH 安装的套件，再装一份公开的 `@deepseek-ai/dsh` 跑完整回归。

### 文档

- README 补上全部开关：默认值、全部取值，以及写错取值时的行为；新增 `DSH_CATALOG_FALLBACK_NODE_MODULES` 和 `DSH_PI_AI_SETTINGS_FILE` 的说明。
- 改正"删一行源码来去掉界面数据路由"的说法：现在是 `DSH_PI_AI_CATALOG_PANEL=off`，并把暴露面写明白——端口对别人可达的部署，别人能读到"你配置了哪些模型"；跨站浏览器请求被拒绝，可以用 Host 白名单收窄。
- 补上刷新时机的真实行为（304、失败重试的下限）、`--update` 与 `--purge` 的真实行为、`test-fallback.mjs` 需要 `--source`、更完整的套件清单与各自依赖。
- 写明白"更新插件只替换插件目录，DSH home 里的目录数据不会被碰"，以及 npm 包里到底发了哪些文件（开发工具不在包里，要源码检出）。
- 新增本文件。
