# P1 · C-R4B2 / C-Q7 PlayerGoal kind 与目录版本落点裁定 v1.0

- 日期：2026-12-03
- 授权：owner 指定裁定「C-R4B2／C-Q7 的 PlayerGoal kind 与目录版本落点」；W2、restore 持久化及既有契约缝隙不扩。
- 依据：`P1-C-R4B2开局身份来源流程裁定-v1.0.md` §二；`P1-Q3-Q17全面裁决与契约定稿-v1.0.md` C-Q7；`P1-R4落点与Q17命名对应裁定-v1.0.md`。
- 性质：治理与契约定稿；本轮不改代码、不改存档、不施工。

## 一、事实基线

1. `WorldAggregate.planning.playerGoal` 已存在，但只是空初值；正式事件目录 1.5.0/34 中没有任何 kind 会写入它。
2. 既有 `goal.created` 的 payload 是 NPC/一般 `Goal`（`id/person/statement/priority/visibility`），并受 `goal.status.changed` 与死亡处置链约束；`validateGoal` 要求 `person` 为活人，不能表达 `id='player'` 的单例 `PlayerGoal`。
3. 因此不能用 `goal.created` 冒充 PlayerGoal，也不能把 `PlayerGoal` 塞进 `Person`、`PersonOrigin` 或 `GameState.goalId`。

## 二、裁定

**新增一个正式领域 kind：`player.goal.chosen`。它同时承载首次立志与后续变更；每次变更追加新事件，当前值从事件流派生，历史不覆盖。目录以 1.6.0 次版本新增，kind 数 34 → 35；不原地修改已冻结的 1.5.0。**

### 2.1 命令与事件命名

| 层 | 名称 | 说明 |
|---|---|---|
| 玩家意图 | `player.goal.choose` | 立志或变更当前志向 |
| 领域事件 | `player.goal.chosen` | 一次被确认的 PlayerGoal 选择 |
| 投影字段 | `planning.playerGoal` | 当前志向；变更历史由事件流保留 |
| 类型 | `PlayerGoal` | 不新增 `Aspiration` 类型；Aspiration 只可作 UI 文案 |

不采用 `aspiration.*`、`player.aspiration.*`、`player.goal.created` 或复用 `goal.created`：

- `Aspiration` 被 C-Q7 明确限定为展示词，不是领域类型或 kind；
- `created` 会暗示单例只能建立一次，无法自然表达变更；
- `chosen` 与 `PlayerGoal.chosenAt` 同名同义，首立与改立都是「重新选定」，语义一致。

### 2.2 payload

```ts
interface PlayerGoalChosenPayload {
  readonly playerGoal: PlayerGoal
}

interface PlayerGoal {
  readonly id: 'player'
  readonly aspirationCode: string
  readonly statement: string
  readonly chosenAt: WorldTime
}
```

- payload 只含 `playerGoal` 一个键；`PlayerGoal` 只含上述四键，禁止附加 `person`、`priority`、`status`、`sourceEvent` 或预览侧字段。
- `id` 必须严格等于 `'player'`；`aspirationCode` 与 `statement` trim 后非空。
- `chosenAt` 为 `WorldTime`，必须等于事件的 `requestWorldTime`；不得倒填历史，不得以 `committedAt` 冒充立志时点。
- `aspirationCode` 首版只校验非空字符串，不冻结封闭枚举；正式目录补全前不得把 provisional 码标成正式史实。

### 2.3 目录落点

- registry：`guanyuan.world-domain` **1.5.0 → 1.6.0**；新增后 **35 个 kind**。
- schemaVersion：**1**。
- allowedSources：**仅 `player-command`**。规则层可以校验/拒绝该命令，但不以 `rule` 来源代玩家立志。
- 冻结：新 schema 以 `status='frozen'` 注册后才可提交；未 frozen 不写入。
- 兼容：1.5.0 事件与其 `registryVersion` 原样保留；新事件写入 `registryVersion='1.6.0'`。只新增 kind，不改旧 payload、不需要 upcaster、不回填旧事件。
- 版本断言：断言「当前目录」的测试改为 1.6.0/35；断言「历史事件信封」的夹具仍保持 1.5.0，二者不得混为一谈。

## 三、reducer 与投影契约

1. `player.goal.chosen` 只在已有正式玩家角色的世界中接受；没有 `playerPersonId` 时拒绝。
2. reducer 将 `planning.playerGoal` 设为该事件 payload 的 `PlayerGoal`；**不新增 history 数组、不改 aggregate 形状**。完整变更历史由账本中同 kind 的事件序列回放得出。
3. 每次变更追加一条新事件；旧事件逐字保留，不覆盖、不删除、不合并。回放取最后一条合法 `player.goal.chosen` 为当前值。
4. `player.goal.chosen` 不得改变 `Goal` 集合、`goal.status.changed`、死亡处置或日程；NPC `Goal` 与 `PlayerGoal` 两条链互不写入。
5. Projection/UI/AI 只读。界面显示志向时读取账本投影，不从文案反推、不在本地先写再补事件。
6. 旧预览 `GameState.goalId` 与正式 `PlayerGoal` 不双写、不自动迁移；旧预览档未显式进入正式导入链时，不生成 `player.goal.chosen`。

## 四、命令层边界

- `player.goal.choose` 进入 `command-processor` 的意图映射，只接受 `player-command`；授权仍由既有 player boundary 与 `expectedHead` 执行。
- 提交前校验：有正式玩家、`id='player'`、字段非空、`chosenAt` 与请求世界时一致；不合法时零写入。
- 幂等仍由 `clientRequestId` 保证；同一请求重放返回 duplicate，不追加第二条。语义相同的再次立志是否产生新事件不由 UI 猜测，按真实新请求处理。
- 不改 `WorldCommandRequest`／回执／信封字段；新 kind 只使用既有信封。

## 五、验收（≤2 条真实用户路径）

1. **首次立志：** 正式开局完成后选择志向，账本恰新增一条 `player.goal.chosen`，`registryVersion='1.6.0'`、`schemaVersion=1`，aggregate 当前 `playerGoal` 与输入一致；刷新/重开后仍同值，`Goal` 集合不变，`guanyuan.save.v1` 不读写。
2. **变更与边界：** 再选一个不同志向，追加第二条事件，当前值更新而第一条仍在账本，回放可重建两次选择；无正式玩家、`id!='player'`、空志向、倒填 `chosenAt` 或 `rule` 来源均零写入；既有 `goal.created` 仍只创建 NPC Goal，不写入 `planning.playerGoal`。

## 六、明确不做

- 不新增 `Aspiration` 类型、kind、字段或枚举。
- 不修改 1.5.0 已冻结 schema，不重写旧事件，不新增 upcaster。
- 不新增 `PlayerGoal` history 数组、GameState 字段、存档字段或信封字段。
- 不把 NPC `Goal` 与 `PlayerGoal` 合并，不借用 `goal.created` / `goal.status.changed`。
- 不扩 W2 哨兵/职权随岗、restore 拒绝记录持久化、Appointment/RelationEvidence/Organization.rules/Message.understoodAt 等既有契约缝隙。
- 不 push、不建/合 PR、不合 main。

## 七、施工顺序

1. 在 `event-catalog.ts` 增 `player.goal.chosen` 类型、payload、validator、factory 与 registry 1.6.0 登记；
2. 在 `command-processor.ts` 接 `player.goal.choose` 意图与来源/前置闸；
3. 在 `reducer.ts` 写 `planning.playerGoal`，保持 aggregate 形状不变；
4. 更新当前目录版本断言与新增两条定向契约，再接正式开局志向 UI。

本裁定只解除「PlayerGoal kind 与目录版本落点」待裁状态；不表示该事件或 UI 已实现。
