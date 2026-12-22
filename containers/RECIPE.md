# Docker Containers

A side panel that lists the Docker containers you already have. Each one is a card with a switch to start or stop it. Click a card for its ports, logs, a terminal and restart. There is no delete button.

![Docker Containers](preview.png)

## What you see

- **Header, 42px:** Docker icon, "Docker", "N running" in green or "none running" dimmed, and a refresh icon on the right.
- **Groups:** containers without a Compose project come first under "Standalone"; each Compose project follows under its name. The heading shows running/total. Projects also have "Start all", or "Stop all" when any is running. The "Standalone" heading is hidden when it is the only group.
- **Cards, 42px:** a 26px colored icon tile, the name (the service name inside a project), a short note, and a 28x16 switch. Running containers come first in a group and have a tinted background and border.
- **Colors by image:** Redis `ansi5`, Postgres `ansi4`, Mongo, Node and nginx `ansi2`, MySQL `ansi6`, Python `ansi3`, anything else the Docker icon in `ansi6`.
- **Note:** running time (`3h`), or the port when stopped. `failed (1)` and `unhealthy` are red; `starting`, `restarting` and `paused` are yellow.
- **Open card:** image and status, one `localhost:<port>` chip per port, then Logs, and Terminal and Restart while it runs.
- **Docker off:** "Docker isn't running" with an "Open Docker" button.

## How it behaves

- It does not show agent statuses.
- The switch runs `docker start`, `docker stop`, or `docker unpause` for a paused container. A spinner replaces it meanwhile. Errors show as a notification with Docker's own message.
- Clicking a card opens it and closes the one that was open. Clicking a port copies `localhost:<port>` and shows "Copied" for 1.2 seconds.
- Logs and Terminal open new tabs. Terminal uses bash if the container has it, otherwise sh.
- The list refreshes every 3 seconds, only while the window and the panel are visible.
- The switch knob slides for 160ms.

## Built from

- One block in a stack, for example in the side panel, next to Files:

  ```json
  { "id": "docker", "type": "block", "content": { "mod": "containers" } }
  ```

  and a button that selects it, in a tab bar that takes buttons:

  ```json
  { "id": "docker", "label": "Docker", "icon": "icons/docker.svg", "action": { "type": "panel", "container": "panel", "stack": "panel-body", "target": "docker" } }
  ```

- `main.js` draws; `model.js` parses and has no Herdr imports, so `node --test mods/containers/model.test.mjs` covers it. No props.
- From `herdr`: `exec`, `layout`, `notify`, `run`, `theme`, `window`. Command: `tab.new`.
- Programs: `docker` (`ps`, `inspect`, `start`, `stop`, `unpause`, `restart`, `logs`, `exec`) and `open -a Docker`. No network calls of its own, and it writes no files.
- Art: Herdr's `icons/`, shipped `mods/workspace-chrome` icons, and its own `refresh.svg`.

## Watch out

- `docker ps` shows no ports for a stopped container. They come from `HostConfig.PortBindings` through `docker inspect`, read once per container.
- `.HealthStatus` is not available in every Docker version's `ps` format. Health is read from the `Status` text.
- Each `ps` line is a JSON array built with `{{json …}}`, so commas and tabs in values are safe.
- Exit codes 130, 137 and 143 mean the container was stopped, so they are not shown as failures.
- Starting a container does not rebuild it or recreate it with new settings.
- "Open Docker" is for Docker Desktop on macOS.

## Done when

- The list matches `docker ps -a`.
- A stopped container with a published port shows that port.
- Turning a switch on and off changes the container's state in `docker ps`.
- With Docker off, the panel shows "Open Docker" and fills in by itself once Docker is up.
- `node --test mods/containers/model.test.mjs` passes.
