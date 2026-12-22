# Herdr mods

Three mods for the [Herdr](https://herdr.dev) desktop app.

| Mod | What it does |
| --- | --- |
| [Docker Containers](containers/RECIPE.md) | A side panel that lists your containers, with a switch to start or stop each one, plus logs, a terminal and restart. |
| [Tunnels](tunnels/RECIPE.md) | A sidebar section that opens and closes the `ssh -L` shortcuts in your `~/.zshrc`. |
| [CI Runs](ci-runs/RECIPE.md) | A side panel for GitHub Actions: runs, manual dispatch and artifacts, with a count of the runs that failed in the last 24 hours. Needs the `gh` CLI. |

To add one, ask your agent in Herdr:

> Read ~/.config/herdr-app/AGENTS.md, then add this mod: https://github.com/emanzurv/herdr-mods/tree/main/containers

Use `tunnels` or `ci-runs` at the end for the others. Built and tried on macOS.

MIT licensed. CI Runs is based on [ci-dash](https://github.com/cybertron288/herdr-mods); see its [notices](ci-runs/mods/ci-runs/THIRD_PARTY_NOTICES.md).
