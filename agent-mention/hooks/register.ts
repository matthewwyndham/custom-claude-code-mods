import type { EngineInterface, Register } from 'claude-code'

const PREFIX = '@@'

// A mention starts a line or follows whitespace, so an email address or a
// pasted `a@@b` is never read as one. The captured word is the fallback name,
// used only when no running agent or session's name matches the text after `@@`.
const MENTION = /(?:^|\s)@@([A-Za-z][\w.-]*)/g

type Target = { name: string; kind: string; detail: string }

// The API lists no peer sessions, so they are read from the files each running
// session writes. The format is internal to Claude Code: when a release changes
// it, peers drop out of the menu and nothing else breaks.
async function peerSessions($: EngineInterface): Promise<Target[]> {
  const home = await $.env.get('HOME')
  if (!home) return []
  const dir = `${home}/.claude/sessions`
  const self = await $.session.id()
  const entries = await $.fs.list(dir).catch(() => [])
  const peers: Target[] = []
  for (const entry of entries) {
    if (entry.kind !== 'file' || !/^\d+\.json$/.test(entry.name)) continue
    try {
      const s = JSON.parse(await $.fs.read(`${dir}/${entry.name}`))
      if (typeof s.name !== 'string' || s.sessionId === self) continue
      const cwd = typeof s.cwd === 'string' ? s.cwd.split('/').pop() : ''
      peers.push({ name: s.name, kind: 'session', detail: [s.status, cwd].filter(Boolean).join(' · ') })
    } catch {
      // A file mid-write or of another shape is skipped.
    }
  }
  return peers
}

async function targets($: EngineInterface): Promise<Target[]> {
  const agents = (await $.agent.list())
    .filter(a => a.name && !['completed', 'failed', 'killed'].includes(a.status))
    .map(a => ({ name: a.name!, kind: a.type, detail: a.status }))
  return [...(await peerSessions($)), ...agents]
}

// A name can hold spaces ("I FIX THE LOGIN BUG"), and the
// word after `@@` is then only its first word. So each mention takes the longest
// running name that the text after `@@` starts with, ignoring case, and that
// ends at a word boundary, so `@@Ian` never resolves to a session named "I".
export function mentionedNames(text: string, known: readonly string[]): string[] {
  const byLength = [...known].sort((a, b) => b.length - a.length)
  const names: string[] = []
  for (const m of text.matchAll(MENTION)) {
    const start = m.index! + m[0].indexOf(PREFIX) + PREFIX.length
    const rest = text.slice(start).toLowerCase()
    const match = byLength.find(
      n => rest.startsWith(n.toLowerCase()) && !/^[\w-]/.test(rest.slice(n.length)),
    )
    names.push(match ?? m[1])
  }
  return [...new Set(names)]
}

export const register: Register = on => {
  on('prompt.autocomplete', { token: /^@@/ }, async ($, e, next) => {
    const typed = e.token.slice(PREFIX.length).toLowerCase()
    const mine = (await targets($))
      .filter(t => t.name.toLowerCase().startsWith(typed))
      .map(t => ({ text: `${PREFIX}${t.name}`, label: t.name, description: `${t.kind} · ${t.detail}` }))
    return { suggestions: [...(await next(e)).suggestions, ...mine] }
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.command || !e.text.includes(PREFIX)) return next(e)
    const names = mentionedNames(e.text, (await targets($)).map(t => t.name))
    const refs = names
      .map(
        n =>
          `"${PREFIX}${n}" in this prompt refers to the agent or peer session named "${n}", which SendMessage reaches with to: "${n}". ` +
          `It identifies who the prompt is about; it is not itself a request to message it. Do what the prompt asks with respect to "${n}".`,
      )
      .join('\n')
    const note =
      `${refs}\n` +
      'An agent usually replies only when its task is done, and the user sees it start work about a second after a message is sent. ' +
      'So report a handoff as sent, and never say the message is in its inbox or has not been read yet.'
    return next({ ...e, context: [...(e.context ?? []), note] })
  }).catch(($, e, next) => next(e))
}
