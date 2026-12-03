# P1 · P7b 正式科举最小三事件链裁定 v1.0

- 日期：2026-12-03
- 授权：owner 明确解除本项项目级闸门，只开放本文三个 kind 与目录 **1.7.0/38**；要求先落独立裁定再施工。
- 范围：正式卷「报名 → 考试 → 放榜 → 候补」最小可回放链；不连带开放任官、关系或完整官场。
- 依据：`P1-C-R4B2-C-Q7-PlayerGoal-kind与目录版本裁定-v1.0.md` 的版本治理；`P1-待裁总收口-R4B2-业务kind-DEC0203-总纲写回-v1.0.md` 的账本只读投影模式；总计划 P7 的 provisional 参数边界。

## 一、事实基线与落点

1. P7a 的 `registration.submitted / exam.sat / results.checked / branch.confirmed` 属于预览事件流，未进入正式 WorldDomain；`results.checked` 甚至不产生事件。
2. 正式目录 1.6.0/35 没有科举业务事实。文书、报部、PlayerGoal 与 NPC Goal 都不能无歧义承载考试与放榜。
3. 因此新增且只新增下列三个正式 kind；目录 `guanyuan.world-domain` 从 **1.6.0/35 → 1.7.0/38**，schemaVersion 均为 1，冻结后才可提交。
4. 旧事件及其 registryVersion 原样保留；不原地修改 1.5.0 或 1.6.0 已冻结 schema，不回填、不伪造 upcaster。

## 二、命令、事件与 payload

| 玩家/规则意图 | 领域 kind | allowedSources | payload |
|---|---|---|---|
| `exam.registration.submit` | `exam.registration.submitted` | 仅 `player-command` | `{ candidate, examCode, registeredAt }` |
| `exam.sit` | `exam.sat` | 仅 `player-command` | `{ candidate, examCode, satAt, resultAvailableAt }` |
| `exam.result.publish` | `exam.result.published` | 仅 `rule` | `{ candidate, examCode, outcome, publishedAt }` |

字段约束：

- `candidate: PersonId`，三条事件必须都是当前世界的正式玩家；不得替 NPC 或其他人物报名、赴考、放榜。
- `examCode: string`，trim 后非空；同一最小链三事件必须一致。首版一个正式玩家只开这一条科次链，不预支多届、补考或再试。
- `outcome: 'passed' | 'not-listed'`。`passed` 是放榜事实，`not-listed` 是未列名事实；后者不等于玩家已选择再试，也不自动形成计划或关系。
- payload 只含表列键，不含分数、题目、录取概率、官职、座师、同年、关系、薪酬或预览分支字段。

## 三、时间与顺序

1. `registeredAt`、`satAt` 必须等于各自事件的 `requestWorldTime`。
2. `resultAvailableAt > satAt`，由单一 provisional 配置的候榜节奏计算；它表示「可以查到正式结果的时点」，不是放榜事件已发生。
3. 只有聚合当前世界时达到 `resultAvailableAt`，规则才可提交放榜；`publishedAt` 必须等于 `resultAvailableAt`。若玩家晚些查阅，事件的 `requestWorldTime/committedAt` 可晚于 `publishedAt`，以迟报口径保留发生与入卷两时点，不倒填请求时间。
4. 顺序固定为报名 → 赴考 → 放榜。重复报名、重复赴考、重复放榜、未报名赴考、未赴考放榜、科次或考生不一致、提前放榜均拒绝且零写入。
5. `clientRequestId` 幂等仍由既有命令层保证；同请求重放返回 duplicate，不追加第二件。

## 四、reducer 与只读投影

1. 三个 reducer 分支只推进聚合世界时与游标，**不新增 WorldAggregate 字段**。
2. 新建 `domain/world/exam.ts` 从账本顺序重建唯一科举投影：当前考生、科次、报名/赴考时点、可查放榜时点、结果与阶段。
3. 阶段只读派生：未报名 `idle`；已报名 `registered`；已赴考待放榜 `awaiting-result`；`passed` 为 `candidate`；`not-listed` 为 `not-listed`。
4. 「候补」仅是 `passed` 的投影，不是任命、官职、任官资格审批或任官事件；不新增关系、PlayerGoal、NPC Goal、日程、债务或存档字段。
5. 命令前置与 UI 共用同一只读投影；UI 不维护第二份阶段，不根据按钮或文案反推事实。

## 五、正式卷入口与 provisional 边界

1. 新建/预览玩家完成正式开局后，共用同一回执中的科举纸；不导入预览考试事件、关系、NPC、认知或整包状态。
2. 报名与赴考由玩家明确点击；放榜由可信应用层按账本状态和 provisional 配置发起 `rule` 命令，玩家不能选择结果或伪造来源。
3. 首版可查结果由单一 provisional 配置给出，只验证正式事件链，不标正式史实；候榜节奏与结果配置进入 genesis 参数指纹，旧参数卷继续只读，不按新配置重解。
4. 世界时仍由既有 `world.time.advanced` 逐时段推进；科举命令本身不偷偷走时，不做政务、人物日程或完整官场结算。

## 六、验收（≤2 条真实路径）

1. **候补路径：** 正式开局 → 报名 → 赴考 → 既有走时到放榜时点 → 规则放榜；账本依次新增三个 1.7.0/schema 1 事件，界面投影为候补，刷新/重开保持同源，关系与 PlayerGoal 不变，`guanyuan.save.v1` 不读写。
2. **拒绝路径：** 未报名赴考、未到放榜时点放榜、代 NPC 操作、错误来源、科次不一致及重复动作均零写入；恢复合法顺序后仍可完成，旧事件保持原 registryVersion。

## 七、明确不做

- 不新增第四 kind、信封字段、WorldAggregate 字段、GameState 字段或存档字段。
- 不做任官、考成、处分、官职、座师/同年关系、分数题目、录取概率、多届再试或完整官场。
- 不改 WorldTime/历法、genesis 世界元数据、Owner 验证、一世界一个玩家闸、`guanyuan.save.v1` 读写删/迁移。
- 不扩 W2 哨兵/职权随岗、restore 拒绝记录持久化及其他未批契约缝隙。
- 不 push、不建/合 PR、不合 main/feat/g1-engine。
