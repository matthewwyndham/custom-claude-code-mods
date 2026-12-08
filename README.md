# Claude Code mods

Two mods for Claude Code. Each one installs on its own.

## Install

At the prompt of a Claude Code session in a terminal:

```
/plugin install agent-mention --marketplace matthewwyndham/custom-claude-code-mods
/plugin install custom-ui --marketplace matthewwyndham/custom-claude-code-mods
```

Answer `y` to add the marketplace, then choose a scope. From a shell, run
`claude plugin install <mod> --marketplace matthewwyndham/custom-claude-code-mods` instead.

## agent-mention

Type `@@` at the prompt to pick a running subagent or another Claude Code session on the same
machine. When you send the prompt, the mod tells Claude which agent or session the mention names,
so that Claude can reach it with SendMessage. A name can contain spaces.

The mod finds other sessions by reading the files that Claude Code keeps in `~/.claude/sessions/`.
That format is internal to Claude Code. If a release changes it, other sessions drop out of the
`@@` menu, and a mention of one resolves only to the word after `@@`. Subagents keep working.

<img width="845" height="158" alt="image" src="https://github.com/user-attachments/assets/966dfc86-b453-4c66-9452-b3ee42dcdfd9" />
<img width="848" height="135" alt="image" src="https://github.com/user-attachments/assets/3dd91818-b33f-482b-9dcd-47beb4ea89f1" />


## custom-ui

Changes how the terminal draws the conversation:

- Each prompt you send sits between gold rules, with the time you sent it.
- The line that ends each turn shows how long the turn took and when it finished.
- The desktop app and other surfaces show the times as pills beside the rows.

The colours are tuned for a dark background. The pills use rounded end glyphs from a Nerd Font, so
a terminal without one shows them as boxes.
