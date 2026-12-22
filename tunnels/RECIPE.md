# Tunnels

A sidebar section with a switch for every SSH tunnel shortcut in your `~/.zshrc`. Open tunnels light up and show their ports and how long they have been open.

![Tunnels](preview.png)

## What you see

- **Heading, 38px:** "Tunnels". While any is open, a pulsing green dot, "N open" and "Close all".
- **Rows, 32px:** a 22px colored icon tile, a readable name (`ssh-local-api` becomes "Local API"), the local port or "N ports", and a 28x16 switch.
- **Colors by name:** local `ansi6`, prod `ansi1` (red), stage `ansi3`, dev `ansi4`, admin `ansi5`, others `ansi2`. The first match in that order wins.
- **Icon by remote port:** 5432 Postgres, 27017 Mongo, 6379 Redis, otherwise a globe.
- **Open rows** become a tinted card with the time open and a second line with up to three port chips, then "+N".
- **Under 160px wide**, only one globe icon shows, green when a tunnel is open.

## How it behaves

- It does not show agent statuses.
- Clicking a row opens or closes that tunnel. A spinner and "Opening…" or "Closing…" show meanwhile. Errors show as a notification.
- Clicking a port chip copies `localhost:<port>`. Clicking the heading folds the section.
- "Close all" ends every `ssh -L` process that is listening, including ones started in a terminal.
- Tunnels stay open when Herdr closes.
- Commands: `tunnels.close-all` (also in the command palette) and `tunnels.toggle-<name>`, where `ssh-dev` is `tunnels.toggle-dev`.
- State refreshes every 10 seconds while the window is visible. The shortcuts are read again when `~/.zshrc` changes.

## Built from

- One block in a sidebar column:

  ```json
  { "id": "tunnels", "type": "block", "content": { "mod": "tunnels" }, "size": { "px": 304 }, "min": 38 }
  ```

  The id must be `tunnels`, because folding resizes that block.

- `main.js` draws and `tunnel.sh` does the work: `list`, `status`, `close [name]`, or a name to open. No props.
- From `herdr`: `appHome`, `exec`, `nextCommand`, `notify`, `run`, `theme`, `window`. Command: `layout.resize`.
- Programs: `bash`, `zsh`, `ssh`, `lsof`, `ps`. It reads `~/.zshrc` and starts an interactive zsh, which runs that file. The only network use is the `ssh` command in your own shortcut.
- Art: Herdr's `icons/` and the shipped `mods/workspace-chrome` spinner.

Shortcuts are aliases or functions like this:

```sh
alias ssh-dev='ssh -f -N -L 5433:db.example:5432 me@jump.example'
```

## Watch out

- macOS and zsh only. It uses `stat -f`, and only finds shortcuts defined in `~/.zshrc` itself.
- Use `ssh -f -N`, so the tunnel goes to the background, and write forwards as `-L port:host:port`. A listening address in front (`127.0.0.1:5433:…`) is not recognized.
- `ssh` runs in batch mode, so it cannot ask for a password or passphrase. Use a key that is in your agent.
- The whole shortcut runs, so anything else in it runs too.
- Two shortcuts with the same forward look the same and light up together.
- A shortcut that cannot be found must never fall through to closing every tunnel.

## Done when

- Every `ssh -L` shortcut in `~/.zshrc` has a row.
- Switching one on makes its ports listen; switching it off frees them.
- A port used by another program gives an error naming that program, and nothing is opened.
- Adding a shortcut to `~/.zshrc` adds a row within 10 seconds.
