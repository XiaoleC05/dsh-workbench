/**
 * 工位分配：纯函数，不碰 DOM。
 *
 * - 主工位（index 0）只给根智能体。
 * - 子工位 1-5 给活跃子智能体，按首次占用顺序。
 * - 超过 5 个子智能体的进入溢出名单。
 * - 离场状态（cheer/fail/leave）暂占工位直到过渡结束。
 */

export const SEAT_COUNT = 6
export const SUB_SEAT_COUNT = 5

/**
 * @typedef {object} AgentSnapshot
 * @property {string} id          会话 id
 * @property {string} name        显示名
 * @property {boolean} isRoot     是否根智能体
 * @property {boolean} active     是否占座（running 或 pendingInteraction）
 * @property {string|null} phase  当前阶段：'thinking'|'tool'|null
 * @property {string|null} category 工具类别
 * @property {number} callCount   并行调用数
 * @property {number|null} turnStartedAt 回合开始时间
 * @property {string|null} lastOutcome   最后结果
 * @property {boolean} pendingInteraction 是否等待用户
 * @property {string|null} parentSessionId 父会话 id
 * @property {string|null} mode   子智能体模式
 */

/**
 * @typedef {object} SeatAssignment
 * @property {number} seatIndex   0-5
 * @property {AgentSnapshot} agent
 * @property {string} action      动画动作名
 */

/**
 * @typedef {object} SeatPlan
 * @property {(SeatAssignment|null)[]} seats   长度 6，null 表示空座
 * @property {AgentSnapshot[]} overflow        溢出名单
 */

/**
 * 状态 → 动画动作名。
 */
export function resolveAction(agent) {
  if (!agent.active) return null
  if (agent.pendingInteraction) return 'wait'
  if (agent.phase === 'tool' && agent.category) {
    // 搜索归入 read 动画行
    if (agent.category === 'search') return 'read'
    return agent.category
  }
  if (agent.phase === 'thinking') return 'think'
  return 'think'
}

/**
 * 计算工位分配。
 *
 * @param {AgentSnapshot[]} agents 全部已知智能体
 * @param {Map<string, number>} prevSeats 上一轮的 agentId → seatIndex
 * @returns {{ plan: SeatPlan, seatMap: Map<string, number> }}
 */
export function assignSeats(agents, prevSeats = new Map()) {
  const seats = new Array(SEAT_COUNT).fill(null)
  const overflow = []
  const seatMap = new Map()

  const root = agents.find(a => a.isRoot && a.active)
  const activeSubs = agents.filter(a => !a.isRoot && a.active)

  // 根智能体占主工位
  if (root) {
    seats[0] = { seatIndex: 0, agent: root, action: resolveAction(root) }
    seatMap.set(root.id, 0)
  }

  // 子智能体：先恢复旧座位
  const seated = new Set()
  for (const sub of activeSubs) {
    const prev = prevSeats.get(sub.id)
    if (prev !== undefined && prev >= 1 && prev < SEAT_COUNT && seats[prev] === null) {
      seats[prev] = { seatIndex: prev, agent: sub, action: resolveAction(sub) }
      seatMap.set(sub.id, prev)
      seated.add(sub.id)
    }
  }

  // 剩余子智能体找空位
  for (const sub of activeSubs) {
    if (seated.has(sub.id)) continue
    let placed = false
    for (let i = 1; i < SEAT_COUNT; i++) {
      if (seats[i] === null) {
        seats[i] = { seatIndex: i, agent: sub, action: resolveAction(sub) }
        seatMap.set(sub.id, i)
        placed = true
        break
      }
    }
    if (!placed) overflow.push(sub)
  }

  return { plan: { seats, overflow }, seatMap }
}
