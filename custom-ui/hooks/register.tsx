import type { EngineInterface, Register, RenderInput } from 'claude-code'

// When each turn's closing line was first drawn, by the line's id, so a redraw
// keeps its time. The line is drawn as soon as its row is stored, so the first
// draw stands in for the store time. A session.append hook would be exact, but
// a security plugin above this one skips it, and the engine then prints a
// notice in the transcript.
const stamps = new Map<string, number>()

// Lines drawn before the first prompt of this process came from a resume, and
// their first draw is not when they were stored, so they show no pill.
let isLive = false
const resumed = new Set<string>()

// The prompt row's frame. The terminal has no transparency, so the inner rule's
// "50% gold" is the gold blended by hand with the dark backgrounds term-tint
// picks, and it drifts a little on a light one.
const GOLD = '#D4AF37'
const HALF_GOLD = '#776424'
// The background of the prompt text and the two half-gold rules around it, 10%
// gold over term-tint's #121212 base.
const TENTH_GOLD = '#252216'

// A cell holds one glyph in one color, so the two lines of a frame edge sit on
// two rows. Each row paints the eighth of its cell that meets the other row,
// so the lines touch: ▁ fills the bottom of a cell and ▔ the top.
const LOW_EIGHTH = '▁'
const HIGH_EIGHTH = '▔'
// ─ spans its whole cell, so a run of it draws as one unbroken line.
const RULE = '─'

// A prompt row is drawn under ids the stored row does not have: a placeholder
// first, then an id of its own. So a prompt's time is kept by its text until a
// row with that text claims it. A row already drawn before the prompt was sent
// never claims one, so an older prompt with the same text keeps no pill.
const pending: { text: string; at: number }[] = []
const claimed = new Map<string, number>()
const unclaimed = new Set<string>()

// The hooks module may not know the local timezone, so the offset comes from
// the host's own date command.
let offsetMs = 0

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    try {
      const { stdout } = await $.process.run(['date', '+%z'])
      const match = /^([+-])(\d\d)(\d\d)/.exec(stdout.trim())
      if (match) offsetMs = (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3])) * 60_000
    } catch {
      // Without the offset the pills show UTC.
    }
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.origin.kind === 'composer') {
      isLive = true
      pending.push({ text: e.text, at: await $.clock.now() })
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // The frame and the pill both belong to the prompt row, so one hook draws
  // both. Two plugins hooking this row would each have to guess which of them
  // runs first.
  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    if (e.props.origin.kind !== 'composer') return next(e)
    const at = promptTime(e.requestId, e.props.text)
    const { Box, Text } = $.ui.resolve(e)

    // The engine's row paints the grey background, and its tree cannot be
    // restyled, so the terminal row is drawn here from the prompt text, with
    // the time as its first line. Other surfaces keep the engine's row and get
    // the time as a pill beside it.
    if (e.surface !== 'terminal') {
      const drawn = await next(e)
      if (at === undefined) return drawn
      const timePill = <Box flexShrink={0} marginLeft={1}>{pill($, e, at, 'magenta')}</Box>
      // The engine's row opens with a blank margin line, so the pill drops one.
      return (
        <Box flexDirection="row">
          <Box flexGrow={1} flexShrink={1}>{drawn}</Box>
          <Box marginTop={1}>{timePill}</Box>
        </Box>
      )
    }

    const columns = e.viewport?.columns ?? 200
    const low = LOW_EIGHTH.repeat(columns)
    const high = HIGH_EIGHTH.repeat(columns)
    return (
      <Box flexDirection="column" marginTop={1}>
        <Text color={GOLD} wrap="truncate">{low}</Text>
        <Text color={HALF_GOLD} backgroundColor={TENTH_GOLD} wrap="truncate">{high}</Text>
        <Box flexDirection="column" backgroundColor={TENTH_GOLD}>
          {at === undefined ? null : <Box marginBottom={1}>{timeRule($, e, clock(at), GOLD)}</Box>}
          <Box paddingLeft={1}><Text bold italic>{e.props.text}</Text></Box>
        </Box>
        <Text color={HALF_GOLD} backgroundColor={TENTH_GOLD} wrap="truncate">{low}</Text>
        <Text color={GOLD} wrap="truncate">{high}</Text>
      </Box>
    )
  })

  // Claude Code's own line ends with the time already (`· done 1:40 PM`), and
  // that part is no prop, so the line is drawn here in full: in the terminal
  // with the time on a rule like the prompt's, elsewhere with a pill.
  on('ui.render', { component: 'TurnDuration' }, async ($, e, next) => {
    if (!isLive) resumed.add(e.requestId)
    if (resumed.has(e.requestId)) return next(e)
    // While the turn waits on background agents, Claude Code's own line says
    // so, and it is kept. The time is taken once the wait is over.
    if (e.props.waitingFor !== undefined) return next(e)
    let at = stamps.get(e.requestId)
    if (at === undefined) {
      at = await $.clock.now()
      stamps.set(e.requestId, at)
    }
    const { Box, Text } = $.ui.resolve(e)
    const took = duration(e.props.durationMs)
    if (e.surface === 'terminal') {
      return (
        <Box marginTop={1}>{timeRule($, e, `${took} · ${clock(at)}`, 'cyan')}</Box>
      )
    }
    return (
      <Box flexDirection="row" marginTop={1}>
        <Text dimColor>{`✻ ${e.props.word} for ${took} · done `}</Text>
        {pill($, e, at, 'cyan')}
      </Box>
    )
  })
}

// The rounded ends are Nerd Font glyphs, which Ghostty ships built in.
function pill($: EngineInterface, e: RenderInput, at: number, color: string) {
  const { Text } = $.ui.resolve(e)
  return (
    <Text>
      <Text color={color}>{''}</Text>
      <Text color="black" backgroundColor={color} bold>{clock(at)}</Text>
      <Text color={color}>{''}</Text>
    </Text>
  )
}

// A row-wide rule of ─ with a label, such as the time, in its middle. Both
// sides start a row wide and shrink by the same amount, so the label sits in
// the middle. A truncated Text ends in an ellipsis, so each side wraps instead
// and its box shows only the first line.
function timeRule($: EngineInterface, e: RenderInput, label: string, color?: string) {
  const { Box, Text } = $.ui.resolve(e)
  const rule = RULE.repeat(e.viewport?.columns ?? 200)
  return (
    <Box flexDirection="row">
      <Box flexGrow={1} flexShrink={1} height={1} overflow="hidden"><Text>{rule}</Text></Box>
      <Box flexShrink={0}><Text color={color}>{` ${label} `}</Text></Box>
      <Box flexGrow={1} flexShrink={1} height={1} overflow="hidden"><Text>{rule}</Text></Box>
    </Box>
  )
}

function promptTime(id: string, text: string): number | undefined {
  const known = claimed.get(id)
  if (known !== undefined) return known
  if (unclaimed.has(id)) return undefined

  // A pasted prompt is drawn shorter than it was sent, so when the text matches
  // nothing, a lone waiting prompt is taken to be this one.
  let index = pending.findIndex(p => p.text === text)
  if (index === -1 && pending.length === 1) index = 0
  const isPlaceholder = id.startsWith('placeholder')
  if (index === -1) {
    if (!isPlaceholder) unclaimed.add(id)
    return undefined
  }

  const at = pending[index]!.at
  // The placeholder row is replaced by the real one, which claims the time.
  if (!isPlaceholder) {
    claimed.set(id, at)
    pending.splice(index, 1)
  }
  return at
}

function duration(ms: number): string {
  const total = Math.round(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}h ${m}m ${s}s`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

function clock(at: number): string {
  const local = new Date(at + offsetMs)
  const hours = local.getUTCHours()
  const minutes = String(local.getUTCMinutes()).padStart(2, '0')
  const seconds = String(local.getUTCSeconds()).padStart(2, '0')
  return `${hours % 12 || 12}:${minutes}:${seconds} ${hours < 12 ? 'am' : 'pm'}`
}
