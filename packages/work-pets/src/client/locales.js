/**
 * 客户端区域设置字符串。
 * build-client.mjs 内联进 client.js。
 */
export const NS = 'workPets'

export const zh = {
  doorOpen: '打开办公室',
  doorClose: '关闭办公室',
  tabTitle: '办公室',
  tabGuideTitle: '动物办公室',
  tabGuideDesc: '把你的智能体变成坐在工位上的像素小动物。',
  think: '思考中', read: '阅读中', search: '搜索中',
  write: '写入中', terminal: '终端操作', net: '联网中',
  work: '忙碌中', wait: '等待处理',
  cheer: '完成', fail: '出错', idle: '空闲',
  entering: '入座中', leaving: '离开中',
  detailTitle: '智能体：{name}',
  detailAction: '当前：{action}',
  detailDuration: '已运行 {duration}',
  detailCalls: '{count} 个并行调用',
  gotoChild: '进入会话',
  overflow: '还有 {count} 位在忙',
  empty: '全部工位空闲',
}

export const en = {
  doorOpen: 'Open office',
  doorClose: 'Close office',
  tabTitle: 'Office',
  tabGuideTitle: 'Work pets',
  tabGuideDesc: 'See your agents as pixel animals at their desks.',
  think: 'Thinking', read: 'Reading', search: 'Searching',
  write: 'Writing', terminal: 'Terminal', net: 'Networking',
  work: 'Working', wait: 'Waiting for you',
  cheer: 'Done', fail: 'Error', idle: 'Idle',
  entering: 'Entering', leaving: 'Leaving',
  detailTitle: 'Agent: {name}',
  detailAction: 'Current: {action}',
  detailDuration: 'Running for {duration}',
  detailCalls: '{count} parallel calls',
  gotoChild: 'Go to session',
  overflow: '{count} more agents working',
  empty: 'All desks empty',
}
