# CI Runs

A side panel with the GitHub Actions of the repository you are working in: the latest runs, starting a workflow by hand, and build artifacts. It counts the runs that failed in the last 24 hours, and asks before it reruns or cancels anything.

![CI Runs](preview.png)

Based on [ci-dash](https://github.com/cybertron288/herdr-mods/tree/main/ci-dash) by cybertron288, itself from [herdr-plugins](https://github.com/dougcunha/herdr-plugins) by Douglas Cunha, both MIT. This version adds the 24-hour failure banner, the failure count for a tab bar and the confirm step, and saves downloads outside the repository.

## What you see

- **Header, 38px:** "CI runs", the repository in `dim`, and a refresh button. On Artifacts, also a button that opens the downloads folder.
- **Tabs, 40px:** Runs, Dispatch and Artifacts, each with a count once loaded.
- **Failure banner:** "9 failed runs in the last 24h" in `ansi1` on a tint of it, with "View" on the right. Hidden at zero.
- **Runs:** a filter box, chips (All, Running, Failed, Passed, Other) and the 30 latest runs, newest first. A row has a status icon, title, number and age, then pills for branch, status, duration and trigger.
- **Open run:** Open, and Cancel or Rerun, then its jobs, steps and artifacts.
- **Confirm bar:** under those buttons, "Rerun <workflow> #<number> on <branch>?" with "Go back" and "Yes, rerun" (or "Yes, cancel run").
- **Dispatch:** four steps: Workflow, Branch, Inputs, Review.
- **Artifacts:** grouped by workflow, with status and file type chips.

## How it behaves

- It does not show agent statuses. It follows the focused terminal's folder.
- Clicking the banner lists only the failed runs, up to 100 for each status. "Show all" or "Clear filters" goes back.
- The count covers everyone's runs on every branch created in the last 24 hours that ended as `failure` or `timed_out`. A run that passes on a rerun leaves the count. It refreshes every 60 seconds while the window is visible.
- Unfinished runs refresh every 5 seconds. A notification shows when one you watched finishes.
- Rerun and Cancel do nothing until confirmed. Dispatch starts only from the Review step.
- Clicking an artifact downloads it to `~/Downloads/ci-runs/<owner>/<repo>/<run id>/<name>`.
- If the active `gh` login can't see the repository, the other logins are tried. The active login is not changed.

## Built from

- One block in a stack, for example in the side panel:

  ```json
  { "id": "ci-runs", "type": "block", "content": { "mod": "ci-runs", "props": { "panel": true } } }
  ```

  and a button that selects it, in a tab bar that takes buttons:

  ```json
  { "id": "ci", "label": "CI", "icon": "mods/ci-runs/ci.svg", "badge": "ci-runs.failed", "action": { "type": "panel", "container": "panel", "stack": "panel-body", "target": "ci-runs" } }
  ```

- Optional, to keep the count fresh before the panel is first opened, a block with no size:

  ```json
  { "id": "ci-runs-watch", "type": "block", "content": { "mod": "ci-runs", "props": { "part": "watch" } }, "size": { "px": 0 } }
  ```

- The count is shared as `shared("ci-runs.failed")`: `{ repo, count, at }`, or `null` when there is no repository.
- Props, read once: `panel`, `part` (`"watch"`), `tab`, `repo` (pin `owner/repo`), `workflow`, `ref`, `filter`, `status`, `type`.
- `main.js` is the view, `dispatch.js` the Dispatch tab, `gh.js` the GitHub calls, `workflow-inputs.js` and `yaml.js` read workflow files, `ui.js` and `format.js` are helpers.
- From `herdr`: `exec`, `focused`, `home`, `notify`, `panes`, `props`, `setShared`, `settings`, `shared`, `spaces`, `theme`, `window`.
- Programs: `gh` (all network access, through your login), `sh`, `test`, and `open`, `xdg-open` or `explorer.exe`. It stores no token.
- Art: its own SVG icons.

## Watch out

- The `badge` key on a button is not standard. The tab bar mod has to read `shared(button.badge)?.count` and draw it; otherwise the button simply has no count.
- Rerun, Cancel and Dispatch change real runs and need a login that can write to Actions.
- The Failed chip also counts runs waiting for approval (`action required`). The 24-hour count does not.
- A copy pinned with `repo` keeps its own count and does not share it.
- `exec` stops after 30 seconds, so a very large artifact can fail to download.
- Dispatch lists branches, not tags. Mouse only, apart from the text boxes.
- The fallback to other logins uses `sh`, so it does not work on Windows.

## Done when

- `herdr-app check mods/ci-runs` passes.
- The banner's number matches `gh api "repos/<owner>/<repo>/actions/runs?status=failure&created=>=<24h ago>"` plus the same for `timed_out`, and View lists those runs.
- Rerun shows the confirm bar, and "Go back" sends nothing.
- A downloaded artifact is in `~/Downloads/ci-runs`, and `git status` in the repository is unchanged.
