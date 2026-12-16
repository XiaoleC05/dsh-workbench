export function departure(previous, outcome) {
  if (!previous) return null
  if (outcome && (outcome.since === previous.activity.since || previous.activity.since === null)) {
    if (outcome.ended === 'done') return 'cheer'
    if (outcome.ended === 'failed') return 'fail'
  }
  return 'leave'
}

export function spriteAction(activityAction, transition) {
  if (transition === 'leave') return 'work'
  if (transition === 'cheer' || transition === 'fail') return transition
  if (activityAction === 'preparing') return 'think'
  return activityAction
}

export function nextTransition(action) {
  return action === 'cheer' || action === 'fail' ? 'leave' : null
}

export function entrancePlan(spriteX, spriteY, scale, frameWidth = 32, frameHeight = 32) {
  const offsetX = (185 - spriteX - frameWidth / 2) * scale
  const offsetY = (21 - spriteY - frameHeight / 2) * scale
  const distance = Math.max(
    Math.abs(185 - spriteX - frameWidth / 2),
    Math.abs(21 - spriteY - frameHeight / 2),
  )
  return {
    offsetX,
    offsetY,
    duration: Math.max(320, Math.min(900, Math.round(distance * 6))),
    steps: Math.max(1, Math.ceil(distance * scale / 4)),
  }
}

export function framePlan(info, frameWidth, scale, reduced = false) {
  const stepCount = info.loop ? info.frames : Math.max(1, info.frames - 1)
  return {
    name: 'wp-frames-' + scale + '-' + info.frames + (info.loop ? '-loop' : '-once'),
    offset: -stepCount * frameWidth * scale,
    duration: stepCount / info.fps,
    timing: 'steps(' + stepCount + ',end)',
    iterations: info.loop ? 'infinite' : '1',
    fill: info.loop ? 'none' : 'forwards',
    animation: reduced ? 'none' :
      'wp-frames-' + scale + '-' + info.frames + (info.loop ? '-loop' : '-once') + ' ' +
      (stepCount / info.fps) + 's steps(' + stepCount + ',end) ' +
      (info.loop ? 'infinite' : '1 forwards'),
  }
}
