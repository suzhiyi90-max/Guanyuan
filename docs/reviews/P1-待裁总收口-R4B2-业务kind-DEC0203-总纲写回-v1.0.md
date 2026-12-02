# P1 · 待裁总收口：R4-B-2、正式卷业务 kind、DEC-P1-02/03、总纲写回 v1.0

- 日期：2026-12-02
- 授权：owner 指示「把待裁裁完」，明确列出四项：R4-B-2 预览侧人物选取来源；正式卷业务命令的 C-R3 目录外业务 kind；DEC-P1-02/03；总纲 9.6 写回。
- 性质：**治理裁定与契约定稿**，不施工代码；裁定后施工线即可按序开工。
- 事实基线（已核实）：
  - `preview-person-import.ts` 的 `PreviewPersonImportRequest` 需要完整 `PersonCreationData`，当前无界面入口、无来源契约；
  - 正式 reducer 只把 `origin.kind='player-character'` 的 `person.created` 计入 `aggregate.playerPersonId`，且一世界只允许一个；
  - 正式目录 30 kind 无文书、事务、报部类业务 kind；正式聚合无 Document/Affair 实体；
  - 《设计总纲》§8.4 已定义文书六种（呈文/禀帖/详文/批/委任状/考语）与揭、札、题销册，要求签发人、持有人、副本、签押用印、流转路径、版本号；
  - DEC-P1-02/03 的登记建议见 `P1-域契约综合验收与裁决依赖登记-v0.1.md`。

---

## 一、R4-B-2｜预览侧人物选取来源契约（C-R4B2）

**裁定：只允许从预览卷导入「玩家角色」，不导入 NPC、关系、事件或阶段；导入的是开局身份参数，不是预览人物数据的整包复制。**

1. **合法来源**：预览卷中 `origin.kind='player-character'` 的那一个人物。一个预览卷至多一个玩家角色；无玩家角色、已导入未回滚、已回滚的卷按状态禁用。
2. **选择单位**：界面列出可选预览卷（卷名、玩家姓名、日数、导入状态），玩家选一卷即选定其玩家角色；不提供 NPC 勾选列表。
3. **携带字段**：只带 `displayName`、`aspirationCode`（若预览已有志向）、已确认的 `birth`（无则 `Field` 缺省，不伪造）。`capability/stateDomains` 等正式字段由正式 genesis 的 provisional 规则补齐，不从预览夹具复制。
4. **身份语义**：`PersonOrigin` 的 `preview-imported` 分支补 `playerCharacter: true`；R4-B-2 施工时 reducer 按契约把该分支视作玩家角色候选，仍保证一世界一个玩家角色；正式卷已有玩家角色时拒绝导入，不覆盖。
5. **映射**：`previewWorldId+slug → PersonId` 只读别名索引；导入事件 `person.created` 携带来源坐标；不双 id 并存；回滚走 `person.import.rolled_back`。
6. **边界**：不导入预览 NPC、礼簿、事件、关系、关系证据、认知；不迁移旧档；`guanyuan.save.v1` 不读不写不删。
7. **验收（≤2 条真实路径）**：①选一卷有玩家角色的预览卷→导入→正式卷玩家姓名与志向一致、映射可回查；②无玩家角色/已导入卷禁用或拒绝且账本零写入。

> 本裁定补充 R4 v1.0：`preview-imported` 分支必须带 `playerCharacter` 标记；旧文档的 origin 结构以本文件为准。
>
> **开局流程补充（2026-12-02）**：正式开局显式二选一「新建玩家角色 / 以预览卷玩家角色开局」；导入模式不预建 genesis 玩家，复用 `world.initialized → person.created(preview-imported + playerCharacter:true) → 既有 checkpoint/binding`。完整契约见 `docs/reviews/P1-C-R4B2开局身份来源流程裁定-v1.0.md`。本补充不改变 §一「只导预览玩家角色」的来源裁定。

## 二、正式卷首批目录外业务 kind（C-BIZ）

**裁定：首批只做文书链与报部三个 kind；不新增 Affair 实体，事务盘首版由既有 schedule/debt 投影＋文书命令驱动。**

### 2.1 Document 最小实体（事件 payload 内，不新增存档字段）

```ts
type DocumentId = string & { readonly __brand: 'DocumentId' }
type DocumentKind =
  | 'chengwen'   // 呈文
  | 'bingtie'    // 禀帖
  | 'xiangwen'   // 详文
  | 'pi'         // 批
  | 'weiren'     // 委任状/委牌
  | 'kaoyu'      // 考语
  | 'jie'        // 揭
  | 'zha'        // 札
  | 'tixiao'     // 题销册/报部册

interface Document {
  id: DocumentId
  kind: DocumentKind
  issuer: PersonId
  holder: PersonId
  copyOf: Field<DocumentId>
  version: number                  // ≥1；每次流转递增
  subjectRefs: EntityRef[]
  visibility: Visibility
  status: 'issued' | 'endorsed' | 'rejected' | 'sealed' | 'filed'
}
```

- 权威对象：Document 事实只由下述事件授权；投影可重建；不写入 `guanyuan.save.v1`。
- 唯一写入者：规则/命令层经 `WorldCommandPort` 提交；UI/Projection/AI 不得写。
- 首版启用：`chengwen / xiangwen / pi / jie / tixiao`；其余 kind 只登记枚举，不启用。
- 首版 Document 不扩 `EntityRef` 联合；认知引用暂用 event id，未来需扩时单独裁定。

### 2.2 三个业务 kind

| kind | payload | allowedSources | 说明 |
|---|---|---|---|
| `document.issued` | `{ document: Document }` | rule, player-command | 文书签发/入卷；须有签发人、持有人、版本 |
| `document.transitioned` | `{ documentId; action:'presented'\|'endorsed'\|'rejected'\|'sealed'\|'filed'; actor; at: WorldTime; note: Field<string> }` | rule, player-command | 出示/批/驳/用印/归档；version 递增 |
| `ledger.reported` | `{ choice:'book'\|'actual' }` | player-command | 报部只记所选一个数；差额仍待定性，不改证据真相 |

- 准入：按 C-R3 在生产目录新版本登记 schema/validator/allowedSources，`status='frozen'` 后才可提交；未 frozen 不提交。
- 时间：按 C-R6；`document.transitioned.at` 为发生时间，`committedAt` 为入账时间。
- 回放：Document 状态由 issued＋transitioned 事件重建；`ledger.reported` 幂等（已报拒绝重复）。
- 边界：不做完整政务/财政/司法系统；不做揭帖；不做附件、篡改、烧毁链（后续单独裁定）。
- 验收（≤2 条真实路径）：①案头签发一份详文→批（准/驳）→入卷回放一致；②账房报部二选一→重复/非法拒绝且状态不变。

## 三、DEC-P1-02｜结算阶段唯一责任（C-DEC02）

**裁定：10.6 是唯一机器执行顺序；9.3 仅作夜间规则说明并引用 10.6。**

| 阶段 | 唯一责任 | 不做什么 |
|---|---|---|
| 3 | 只处理 `TaskDeadline` | 不处理世界期限、义务期限 |
| 4 | 只处理 `WorldDeadline` | 不处理任务期限、义务期限 |
| 7 | 只处理 `ObligationDue` | 不重复结算任务/世界期限 |
| 9 | 睡眠/恢复/日期边界；家庭与内宅夜间事件作为其子流程 | 不跳过 3/4/7 的期限结算；不重复扣成本 |
| 10 | 只读汇总 | 不产生新事实、不改账 |

- 每个期限对象只在一个阶段结算一次；结算事件保留 `requestWorldTime/occurredAt/committedAt`（C-R6）。
- 结算失败按 C-R5：受理前零事实零成本；受理后已发生成本不回滚；未发生后续成本不预扣。
- 家庭/内宅夜间事件纳入阶段 9 子流程，但只处理“发生/未发生”和恢复，不替代期限结算。
- 验收：跨日一次只结算一次；期限不重复；阶段 10 零写入。

## 四、DEC-P1-03｜认知五轴与四档展示（C-DEC03）

**裁定：四档只作玩家情报台账展示标签，不作底层枚举；底层按对象分轴，状态不自动互推。**

1. **展示四档**：沿用 `闻名 / 相识 / 共事 / 深交`（C-Q9），只属 C 层。
2. **底层对象**：`Fact / Claim / Evidence / SourceAssessment / Exposure / Comprehension / Belief / Verification / Memory / Rumor·Transmission` 分轴；不得压成一个“认知等级”。
3. **状态独立**：送达、阅读、理解、相信、核验、行动各自独立，不因前一状态自动推出后一状态；`message.stage.recorded` 的 delivered/read/understood 只证明对应阶段，不自动写 Belief。
4. **证据更新**：新证据可使信念/核验升级、降级、维持或转为冲突；必须保留证据依据、范围、时间与历史，不覆盖旧结论。
5. **写入边界**：A 层事实只由事件写；B 层 Knowledge 按 holder 隔离、只由获知/传播事件写；C 层只读投影。
6. **验收**：送达≠阅读≠相信；holder 隔离；旧结论可回查；四档不反写底层。

## 五、总纲 9.6→9.10 写回（C-TOTAL）

**裁定：写回责任归 owner，施工侧交付可粘贴替换文本；写回前不阻塞施工。**

1. 《设计总纲.md》是设计权威，施工侧不直接改正文；owner 在下一版（v0.17）把 9.6 旧三层替换为对 9.10 的引用，并保留变更记录。
2. 施工侧现在起在代码、日志、测试、模块单使用 `SIM-LOD-0..3` 与 `AI-COST-0..3` 完整命名；旧称只作历史注记，不做字符串盲替换（C-R9）。
3. 本文件附「9.6 替换文本」供 owner 直接粘贴；owner 确认即视为写回闭环，不再作为施工闸门。
4. 验收：总纲下一版出现 9.6→9.10 引用；代码与模块单无新增旧三层裸称。

### 附：9.6 替换文本（供 owner 粘贴）

> **9.6 分层模拟（已并入 9.10）**
> 本节旧三层（宏观/中观/微观）定义退出当前规则，统一引用 9.10 的世界 LOD 与成本分层。工程命名使用 `SIM-LOD-0..3`（近场/关系圈/地域圈/远端）与 `AI-COST-0..3`（确定性/模板/小模型/大模型），二者分名，不互相替代。历史文档中的旧三层只作沿革背景，不再作为运行时枚举。

## 六、回执、写回与剩余闸门

- **回执**：`R4-B-2=A`、`BIZ=A`、`DEC-P1-02=A`、`DEC-P1-03=A`、`TOTAL=owner-writeback`。
- **写回**：本文件；R4 v1.0 补 `playerCharacter` 勘误；15 台账待裁清单清零；16 Changelog 治理节点；00 索引行数同步。
- **剩余闸门**：仅正式美术（`场景美术资产矩阵-v0.1.md` §七 M2-A 九图）与真人验收；Q/ DEC 待裁项清零。
- **施工顺序**：R4-B-2 导入入口 → 正式卷文书/报部三 kind 登记与命令通路 → 案头/事务盘/存档接线。
