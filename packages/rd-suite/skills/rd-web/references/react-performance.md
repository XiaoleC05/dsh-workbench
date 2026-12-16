# React / Next.js 性能规则（Vercel）

接入自 vercel-react-best-practices（作者 vercel，MIT，本机技能库 `D:\06_Projects\Skills\vercel-react-best-practices`）。
这里是 70 条规则的速查表；每条的详解与正反代码示例在源技能 `rules/<规则名>.md`，需要时按名去读。
写或改 React/Next.js 代码、做数据获取、优化包体积与加载时对照本表。

## 规则分类（按影响排序）

| 优先级 | 类别 | 影响 | 前缀 |
|---|---|---|---|
| 1 | 消除瀑布请求 | CRITICAL | `async-` |
| 2 | 包体积优化 | CRITICAL | `bundle-` |
| 3 | 服务端性能 | HIGH | `server-` |
| 4 | 客户端数据获取 | MEDIUM-HIGH | `client-` |
| 5 | 重渲染优化 | MEDIUM | `rerender-` |
| 6 | 渲染性能 | MEDIUM | `rendering-` |
| 7 | JavaScript 性能 | LOW-MEDIUM | `js-` |
| 8 | 高级模式 | LOW | `advanced-` |

## 1 消除瀑布请求（CRITICAL）

- `async-cheap-condition-before-await`：先查便宜的同步条件，再 await 标志位或远程值
- `async-defer-await`：把 await 挪进真正用到它的分支
- `async-parallel`：互不依赖的操作用 Promise.all()
- `async-dependencies`：部分依赖用 better-all
- `async-api-routes`：API 路由里尽早启动 promise、尽晚 await
- `async-suspense-boundaries`：用 Suspense 流式输出内容

## 2 包体积优化（CRITICAL）

- `bundle-barrel-imports`：直接导入，避开 barrel 文件
- `bundle-analyzable-paths`：导入与文件系统路径用静态可分析写法，避免宽打包与 trace
- `bundle-dynamic-imports`：重组件用 next/dynamic
- `bundle-defer-third-party`：分析/日志类第三方脚本在水合后加载
- `bundle-conditional`：功能激活时才加载对应模块
- `bundle-preload`：hover/focus 时预加载，提升体感速度

## 3 服务端性能（HIGH）

- `server-auth-actions`：server action 像 API 路由一样做鉴权
- `server-cache-react`：React.cache() 做单请求内去重
- `server-cache-lru`：跨请求缓存用 LRU
- `server-dedup-props`：避免 RSC props 重复序列化
- `server-hoist-static-io`：静态 I/O（字体、logo）提升到模块级
- `server-no-shared-module-state`：RSC/SSR 不用模块级可变请求状态
- `server-serialization`：传给客户端组件的数据最小化
- `server-parallel-fetching`：调整组件结构让 fetch 并行
- `server-parallel-nested-fetching`：嵌套 fetch 按条目链进 Promise.all
- `server-after-nonblocking`：非阻塞操作用 after()

## 4 客户端数据获取（MEDIUM-HIGH）

- `client-swr-dedup`：用 SWR 自动去重请求
- `client-event-listeners`：全局事件监听去重
- `client-passive-event-listeners`：滚动监听用 passive
- `client-localstorage-schema`：localStorage 数据带版本并最小化

## 5 重渲染优化（MEDIUM）

- `rerender-defer-reads`：只在回调里用的状态不要订阅
- `rerender-memo`：昂贵计算抽成 memo 组件
- `rerender-memo-with-default-value`：非原始类型的默认 props 提升为常量
- `rerender-dependencies`：effect 依赖用原始值
- `rerender-derived-state`：订阅派生布尔值，不订阅原始值
- `rerender-derived-state-no-effect`：派生状态在渲染期算，不用 effect
- `rerender-functional-setstate`：函数式 setState 换稳定回调
- `rerender-lazy-state-init`：昂贵初值给 useState 传函数
- `rerender-simple-expression-in-memo`：简单原始值不必 memo
- `rerender-split-combined-hooks`：依赖独立的 hook 拆开
- `rerender-move-effect-to-event`：交互逻辑放事件处理器
- `rerender-transitions`：非紧急更新用 startTransition
- `rerender-use-deferred-value`：昂贵渲染用 useDeferredValue 保住输入响应
- `rerender-use-ref-transient-values`：高频瞬态值用 ref
- `rerender-no-inline-components`：不在组件里定义组件

## 6 渲染性能（MEDIUM）

- `rendering-animate-svg-wrapper`：动画加在 div 包装上，不动 SVG 元素
- `rendering-content-visibility`：长列表用 content-visibility
- `rendering-hoist-jsx`：静态 JSX 提到组件外
- `rendering-svg-precision`：降低 SVG 坐标精度
- `rendering-hydration-no-flicker`：仅客户端数据用内联脚本防闪烁
- `rendering-hydration-suppress-warning`：预期内的不匹配用 suppress 标注
- `rendering-activity`：显隐用 Activity 组件
- `rendering-conditional-render`：条件渲染用三元，不用 &&
- `rendering-usetransition-loading`：加载态优先 useTransition
- `rendering-resource-hints`：预加载用 React DOM resource hints
- `rendering-script-defer-async`：script 标签用 defer/async

## 7 JavaScript 性能（LOW-MEDIUM）

- `js-batch-dom-css`：CSS 改动经 class 或 cssText 批量做
- `js-index-maps`：重复查找建 Map
- `js-cache-property-access`：循环里缓存对象属性
- `js-cache-function-results`：函数结果用模块级 Map 缓存
- `js-cache-storage`：localStorage/sessionStorage 读取缓存
- `js-combine-iterations`：多个 filter/map 合成一次循环
- `js-length-check-first`：昂贵比较前先查数组长度
- `js-early-exit`：函数尽早返回
- `js-hoist-regexp`：RegExp 创建提到循环外
- `js-min-max-loop`：求最值用循环，不用 sort
- `js-set-map-lookups`：O(1) 查找用 Set/Map
- `js-tosorted-immutable`：不可变排序用 toSorted()
- `js-flatmap-filter`：flatMap 一趟完成映射加过滤
- `js-request-idle-callback`：非关键工作推迟到浏览器空闲

## 8 高级模式（LOW）

- `advanced-effect-event-deps`：useEffectEvent 的结果不进 effect 依赖
- `advanced-event-handler-refs`：事件处理器存 ref
- `advanced-init-once`：应用每次加载只初始化一次
- `advanced-use-latest`：稳定回调引用用 useLatest
