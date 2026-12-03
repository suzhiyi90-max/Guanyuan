# P1 · C-R4B2 开局身份来源流程裁定 v1.0

- 日期：2026-12-02
- 授权：owner 指定裁定「C-R4B2 开局身份来源流程」，并明确 W2、restore 持久化及既有契约缝隙仍不扩。
- 依据：`P1-待裁总收口-R4B2-业务kind-DEC0203-总纲写回-v1.0.md` §一；`P1-R4落点与Q17命名对应裁定-v1.0.md`；台账「交接 G」阻塞核实。
- 性质：治理与契约定稿；本轮不改代码、不改存档、不施工。

## 一、裁定

**正式开局增加显式二选一：A 新建玩家角色（保留现有默认路径）；B 以预览卷玩家角色开局。B 模式不得先建 genesis 玩家，再把预览人物当第二人导入。**

两种模式共用同一条正式开局链：

```text
显式确认开局
→ 解析/复用本地 Owner
→ reserveWorld（同一 owner 只有一个正式世界预约）
→ world.initialized（只建立世界，不建立玩家）
→ person.created（A: player-character；B: preview-imported + playerCharacter:true）
→ markGenesisEventCommitted（复用既有 checkpoint 写入）
→ finalizeOwnerPersonBinding（复用既有 Owner→Person 绑定）
→ readReceipt / 正式卷可玩
```

判定理由：

1. 现有 reducer 的「一世界一个玩家角色」是正确硬闸，不能为导入放宽。
2. `readReceipt` 与 Owner 绑定硬编码认 `origin.kind='player-character'`，是开局流程缺口，不是必须新增事件或绑定字段的理由。
3. 既有 `person.created`、`preview-imported`、`playerCharacter`、reservation checkpoint 与 binding 已能表达导入身份；复用它们可保持旧卷回放与存档形状不变。

## 二、两种入口的权威边界

| 项 | A：新建玩家角色 | B：预览玩家角色开局 |
|---|---|---|
| 玩家动作 | 输入姓名并确认新建 | 从只读预览卷列表选择一卷并确认 |
| 合法来源 | 玩家当轮输入 | 该预览卷唯一 `origin.kind='player-character'` 人物 |
| 正式人物创建 | 可信 person factory 生成 | 可信 person factory 生成新的正式 PersonId；不复制预览 slug 为正式 id |
| 人物事件 origin | `player-character` | `preview-imported`，必须带 `playerCharacter:true` |
| 姓名 | 当轮输入 trim 后 | 预览玩家 `displayName` trim 后 |
| 出生 | 由正式 provisional genesis 规则补齐 | 仅带预览已确认 `birth`；缺省保持 `Field` 缺省，不伪造 |
| 志向 | 沿用 `player.goal.chosen` 正式通路 | 只作为已确认的开局输入保留；不得塞进 `Person` 或 `origin`，经 `player.goal.chosen` 另立正式 PlayerGoal |
| Owner 绑定 | 绑定新建人物事件 | 绑定导入人物事件；`genesisEventId` 仍指该 `person.created` |
| 旧正式卷 | 原路径不变 | 已有玩家角色的正式卷拒绝导入，不覆盖、不双 id 并存 |

UI 只可提交 `{ mode:'new', displayName }` 或 `{ mode:'preview', previewWorldId, slug }` 两种开局意图。UI 不提交 OwnerId、WorldId、PersonId、actor、source、requestId、expectedHead 或事件 payload。

预览卷列表是只读目录：无玩家角色、玩家角色不唯一、预览数据损坏或尚未完成校验的卷不列为可选。读取列表、切换选项、返回上一步均不得解析/创建 Owner；只有玩家明确确认开局才可调用既有 `identity.resolve()`。

> **PlayerGoal 补充（2026-12-03）**：志向的正式事件落点已另行裁定为 `player.goal.chosen`，目录 1.5.0/34 → **1.6.0/35**；payload 只含 `playerGoal`，不得借用 NPC `goal.created`。完整契约见 `docs/reviews/P1-C-R4B2-C-Q7-PlayerGoal-kind与目录版本裁定-v1.0.md`。

## 三、B 模式的执行契约

1. **先定来源，再建世界。** 应用层先校验所选预览卷及唯一玩家角色，生成可信 `PersonCreationData`；随后才预约正式世界。来源非法时不预约、不初始化、不提交人物事件。
2. **world.initialized 不建玩家。** B 模式只建立世界元数据与 provisional 规则绑定；不得先写 `player-character` 再导入。
3. **导入走既有编排。** `importPreviewPersonOnce` 使用 reservation 的稳定 `clientRequestId` 作为 `importClientRequestId`，`worldTime` 取 reservation 的 `worldStartTime`，`expectedHead` 取 `world.initialized` 后的真实游标，显式传 `playerCharacter:true`。
4. **checkpoint 接受两种合法开局人物事件。** 既有 checkpoint 验证继续强制 world/owner/request/time/source 一致；人物校验接受 `player-character`，或 `preview-imported + playerCharacter:true + 合法来源坐标`。不接受无标记的 `preview-imported` 作为正式玩家。
5. **绑定只认账本。** checkpoint 的 `personId/eventId/streamHead` 必须来自已提交的 `person.created`；随后复用 `markGenesisEventCommitted` 与 `finalizeOwnerPersonBinding`。不得由 UI、预览数据或别名索引直接指定绑定人物。
6. **一世界一个玩家不变。** B 模式导入后，aggregate 的 `playerPersonId` 必须等于绑定人物；第二个玩家角色仍由 reducer 拒绝。
7. **不迁移旧档。** 既有 A 模式正式卷继续按原 `player-character` 回执读取；不得自动补 origin、改事件、重写 binding 或把旧卷升级为 B 模式。

## 四、恢复、冲突与失败

- **预约后未初始化：** 复用同一 reservation/requestId 重试；不新建预约。
- **已 initialized、未 person.created：** 重读账本与真实 head 后重试导入；不得重复初始化。
- **person.created 已提交、checkpoint/binding 未完成：** 从账本发现该事件并恢复 checkpoint，不再次调用 person factory、不重复导入。
- **同 requestId 竞争提交：** 以命令层 duplicate/conflict 回执后重读账本为准；只有账本存在且验证通过的同源事件才可恢复。
- **来源在重试时变化：** 已存在导入事件或已 finalized binding 时，以账本为权威；新选择与既有来源不一致则拒绝，不改绑定。
- **失败不伪造成功：** reservation 可保持未完成态，界面如实显示未完成/拒绝；不删除预约、不回滚已提交事件、不静默清理旧世界。

## 五、readReceipt 契约

`readReceipt` 不再把「第二件必须是 `player-character`」作为唯一合法开局形态，但仍要求正式开局链为：

1. 第 1 件 `world.initialized`；
2. 第 2 件 `person.created`，且其 `clientRequestId/actor/requestWorldTime` 与 reservation 一致；
3. 第 2 件人物 id 等于 Owner binding 的 `personId`，origin 为下述二者之一：
   - `player-character`；或
   - `preview-imported` 且 `playerCharacter:true`，来源坐标非空；
4. aggregate `playerPersonId` 等于 binding 人物。

`genesisEventId` 继续指向第 2 件人物事件，不新增回执字段。B 模式回执显示的人物姓名来自账本，不再次读取预览数据；这样收卷、重开和刷新后不会因预览档变化而漂移。

## 六、验收（≤2 条真实用户路径）

1. **A/B 双路径：** 新上下文分别用「新建姓名」与「选择预览玩家」开局；两者都恰好写入 `world.initialized + person.created` 两件开局事件，Owner 绑定与 aggregate 玩家一致，收卷重开姓名与来源不变。A 路径行为与旧契约逐字一致。
2. **拒绝与恢复：** 无玩家/多玩家预览卷不可选；已有 genesis 玩家的正式卷拒绝导入且零写入；模拟「person.created 已提交、binding 未完成」的恢复时，重试不新增人物、不换 PersonId，最终绑定到原导入事件。

## 七、明确不做

- 不新增事件 kind、registry 版本、信封字段、GameState 或存档字段。
- 不改 WorldTime/历法、provisional 参数口径、genesis 世界元数据、Owner 身份验证规则。
- 不放开「一世界一个玩家角色」，不支持向已有正式玩家角色的世界二次导入。
- 不导入预览 NPC、关系、事件、礼簿、认知或整包预览状态。
- 不读取、写入、删除或迁移 `guanyuan.save.v1`。
- 不扩 W2 哨兵/职权随岗、restore 拒绝记录持久化及 Appointment/RelationEvidence/Organization.rules/Message.understoodAt 等既有契约缝隙。
- 不 push、不建/合 PR、不合 main。

## 八、施工顺序

1. 先补应用层开局输入联合与可信预览来源读取/校验；
2. 改 startup/genesis 编排，使 B 模式跳过预建玩家并复用导入编排；
3. 扩 checkpoint 验证与 readReceipt 的合法 origin 判别；
4. 最后接 UI 二选一入口与上述两条定向契约。

本裁定只解除「C-R4B2 开局身份来源流程」待裁状态；不表示该功能已经实现。
