import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, layout, notify, run, theme, window } from "herdr";
import { PORTS_FORMAT, PS_FORMAT, groupsOf, kindOf, noteOf, parseBindings, parseContainers, problemOf, shown } from "./model.js";

const DOCKER = "docker";
const POLL_MS = 3000;
const START_LIMIT_MS = 120000;
const SHELL = "command -v bash >/dev/null 2>&1 && exec bash || exec sh";

const tint = (color, alpha) => (/^#[0-9a-f]{6}$/i.test(color || "") ? color + alpha : color);
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function docker(args, timeout = 20000) {
  try {
    const r = await exec(DOCKER, args, { timeout });
    return { ok: r.code === 0, stdout: r.stdout, error: (r.stderr || r.stdout).trim() };
  } catch (e) {
    return { ok: false, stdout: "", error: String(e?.message ?? e) };
  }
}

export default class Containers extends View {
  init(_props, cx) {
    this.containers = [];
    this.bindings = new Map();
    this.problem = null;
    this.message = "";
    this.loaded = false;
    this.reading = false;
    this.openingSince = 0;
    this.busy = new Map();
    this.expanded = null;
    this.copied = null;
    cx.timer.every(POLL_MS, (cx) => {
      if (window()?.visible !== false && shown(layout(), "containers")) this.refresh(cx);
    });
    this.refresh(cx);
  }

  refresh(cx) {
    if (this.reading) return;
    this.reading = true;
    cx.spawn(async (cx) => {
      try {
        await this.read();
      } finally {
        this.reading = false;
        cx.notify();
      }
    });
  }

  async read() {
    const answer = await docker(["ps", "-a", "--no-trunc", "--format", PS_FORMAT]);
    this.loaded = true;
    if (!answer.ok) {
      this.problem = problemOf(answer.error);
      this.message = answer.error.split("\n")[0];
      if (this.openingSince && Date.now() - this.openingSince > START_LIMIT_MS) this.openingSince = 0;
      return;
    }
    const list = parseContainers(answer.stdout);
    const unknown = list.filter((c) => !this.bindings.has(c.id)).map((c) => c.id);
    if (unknown.length) {
      const inspected = await docker(["inspect", "--type", "container", "--format", PORTS_FORMAT, ...unknown]);
      for (const [id, ports] of parseBindings(inspected.stdout)) this.bindings.set(id, ports);
    }
    for (const c of list) if (!c.ports.length) c.ports = this.bindings.get(c.id) ?? [];
    this.containers = list;
    this.problem = null;
    this.openingSince = 0;
  }

  openDocker(cx) {
    this.openingSince = Date.now();
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const r = await exec("open", ["-a", "Docker"]);
        if (r.code !== 0) throw new Error(r.stderr.trim());
      } catch (e) {
        this.openingSince = 0;
        notify({ title: "Couldn't open Docker", body: String(e?.message ?? e), level: "error" });
      }
      cx.notify();
    });
  }

  act(verb, list, word, cx) {
    const todo = list.filter((c) => !this.busy.has(c.id));
    if (!todo.length) return;
    for (const c of todo) this.busy.set(c.id, word);
    cx.notify();
    cx.spawn(async (cx) => {
      const r = await docker([verb, ...todo.map((c) => c.id)], 120000);
      await this.read();
      for (const c of todo) this.busy.delete(c.id);
      if (!r.ok)
        notify({
          title: `Couldn't ${verb} ${todo.length === 1 ? todo[0].name : plural(todo.length, "container")}`,
          body: r.error.split("\n").slice(-4).join("\n"),
          level: "error",
        });
      cx.notify();
    });
  }

  toggle(c, cx) {
    if (c.state === "paused") this.act("unpause", [c], "Resuming", cx);
    else if (c.up) this.act("stop", [c], "Stopping", cx);
    else this.act("start", [c], "Starting", cx);
  }

  copy(port, cx) {
    cx.write_to_clipboard(`localhost:${port}`);
    this.copied = port;
    cx.notify();
    cx.timer.after(1200, (cx) => {
      if (this.copied === port) this.copied = null;
      cx.notify();
    });
  }

  toggleSwitch(c, t, color) {
    const busy = this.busy.has(c.id);
    return h_flex()
      .id(`container-switch-${c.id}`)
      .w(34)
      .h(26)
      .flex_none()
      .items_center()
      .justify_center()
      .cursor_pointer()
      .tooltip(busy ? this.busy.get(c.id) : c.state === "paused" ? "Resume" : c.up ? "Stop" : "Start")
      .on_click((_e, cx) => {
        cx.stop_propagation();
        this.toggle(c, cx);
      })
      .child(
        busy
          ? svg("mods/workspace-chrome/spinner.svg").size(14).text_color(color).spin(900)
          : div()
              .relative()
              .w(28)
              .h(16)
              .rounded(8)
              .bg(c.up ? color : t.raised)
              .border_1()
              .border_color(c.up ? color : t.border)
              .child(
                div()
                  .absolute()
                  .top(2)
                  .left(c.up ? 14 : 2)
                  .size(10)
                  .rounded(5)
                  .bg(c.up ? t.background : t.dim)
                  .transition("left", { duration: 160, easing: "ease-out" }),
              ),
      );
  }

  button(t, { id, icon, label, onClick }) {
    return h_flex()
      .id(id)
      .h(26)
      .px(9)
      .gap(6)
      .flex_none()
      .items_center()
      .rounded(6)
      .border_1()
      .border_color(t.border)
      .text_size(12)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => {
        cx.stop_propagation();
        onClick(cx);
      })
      .child(svg(icon).size(12).flex_none().text_color(t.muted))
      .child(label);
  }

  details(c, t, color) {
    const chrome = (name) => `mods/workspace-chrome/${name}.svg`;
    return v_flex()
      .px(8)
      .pb(9)
      .gap(8)
      .child(div().text_size(11.5).text_color(t.dim).whitespace_normal().child(`${c.image} · ${c.status}`))
      .when(c.ports.length > 0, (el) =>
        el.child(
          h_flex()
            .gap(5)
            .flex_wrap()
            .children(
              c.ports.map((p) =>
                h_flex()
                  .id(`container-port-${c.id}-${p.host}`)
                  .h(20)
                  .px(7)
                  .items_center()
                  .rounded(5)
                  .bg(tint(color, "22"))
                  .text_size(11)
                  .text_color(this.copied === p.host ? t.ansi2 : t.foreground)
                  .cursor_pointer()
                  .hover((s) => s.bg(tint(color, "44")))
                  .tooltip("Click to copy")
                  .on_click((_e, cx) => {
                    cx.stop_propagation();
                    this.copy(p.host, cx);
                  })
                  .child(this.copied === p.host ? "Copied" : `localhost:${p.host}`),
              ),
            ),
        ),
      )
      .child(
        h_flex()
          .gap(6)
          .flex_wrap()
          .child(
            this.button(t, {
              id: `container-logs-${c.id}`,
              icon: chrome("file-text"),
              label: "Logs",
              onClick: () => run("tab.new", { name: `${c.name} logs`, argv: [DOCKER, "logs", "-f", "--tail", "300", c.id], focus: true }),
            }),
          )
          .when(c.state === "running", (el) =>
            el
              .child(
                this.button(t, {
                  id: `container-shell-${c.id}`,
                  icon: chrome("terminal"),
                  label: "Terminal",
                  onClick: () => run("tab.new", { name: c.name, argv: [DOCKER, "exec", "-it", c.id, "sh", "-c", SHELL], focus: true }),
                }),
              )
              .child(
                this.button(t, {
                  id: `container-restart-${c.id}`,
                  icon: "mods/containers/refresh.svg",
                  label: "Restart",
                  onClick: (cx) => this.act("restart", [c], "Restarting", cx),
                }),
              ),
          ),
      );
  }

  card(c, t) {
    const kind = kindOf(c.image);
    const color = t[kind.color];
    const note = noteOf(c);
    const tone = { danger: t.ansi1, waiting: t.ansi3, live: color, none: t.dim }[note.tone];
    const open = this.expanded === c.id;
    return v_flex()
      .id(`container-${c.id}`)
      .flex_none()
      .mb(4)
      .rounded(8)
      .border_1()
      .border_color(c.up ? tint(color, "40") : t.border)
      .when(c.up, (el) => el.bg(tint(color, "12")))
      .cursor_pointer()
      .hover((s) => s.bg(c.up ? tint(color, "1e") : t.hover))
      .on_click((_e, cx) => {
        this.expanded = open ? null : c.id;
        cx.notify();
      })
      .child(
        h_flex()
          .h(42)
          .pl(8)
          .pr(5)
          .gap(10)
          .items_center()
          .child(
            h_flex()
              .size(26)
              .flex_none()
              .items_center()
              .justify_center()
              .rounded(7)
              .bg(tint(color, c.up ? "38" : "1c"))
              .child(svg(`icons/${kind.icon}.svg`).size(14).text_color(color).opacity(c.up ? 1 : 0.75)),
          )
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_color(c.up ? t.foreground : t.muted)
              .when(c.up, (el) => el.font_medium())
              .child(c.project && c.service ? c.service : c.name),
          )
          .child(div().flex_none().text_size(11.5).text_color(tone).child(this.busy.has(c.id) ? `${this.busy.get(c.id)}…` : note.text))
          .child(this.toggleSwitch(c, t, color)),
      )
      .when(open, (el) => el.child(this.details(c, t, color)));
  }

  group(g, t, only) {
    const all = g.up > 0;
    return v_flex()
      .flex_none()
      .mb(8)
      .when(!only || Boolean(g.project), (el) =>
        el.child(
          h_flex()
            .h(28)
            .px(4)
            .gap(6)
            .items_center()
            .text_size(11.5)
            .font_medium()
            .text_color(t.dim)
            .child(div().truncate().child(g.project || "Standalone"))
            .child(div().opacity(0.8).child(`${g.up}/${g.list.length}`))
            .child(div().flex_1())
            .when(Boolean(g.project), (row) =>
              row.child(
                div()
                  .id(`container-group-${g.project}`)
                  .px(6)
                  .py(3)
                  .rounded(6)
                  .cursor_pointer()
                  .hover((s) => s.bg(t.hover).text_color(t.foreground))
                  .on_click((_e, cx) =>
                    all
                      ? this.act("stop", g.list.filter((c) => c.up), "Stopping", cx)
                      : this.act("start", g.list, "Starting", cx),
                  )
                  .child(all ? "Stop all" : "Start all"),
              ),
            ),
        ),
      )
      .children(g.list.map((c) => this.card(c, t)));
  }

  empty(t, title, body, action) {
    return v_flex()
      .flex_1()
      .items_center()
      .justify_center()
      .gap(10)
      .px(28)
      .child(svg("icons/docker.svg").size(38).text_color(tint(t.ansi4, "99")))
      .child(div().text_size(14).font_medium().child(title))
      .child(div().text_size(12).text_color(t.dim).text_center().whitespace_normal().child(body))
      .when(Boolean(action), (el) => el.child(action));
  }

  openButton(t) {
    if (this.openingSince)
      return h_flex()
        .h(32)
        .gap(8)
        .items_center()
        .text_size(12.5)
        .text_color(t.muted)
        .child(svg("mods/workspace-chrome/spinner.svg").size(14).text_color(t.working).spin(900))
        .child("Starting Docker…");
    return h_flex()
      .id("containers-open-docker")
      .h(32)
      .px(16)
      .items_center()
      .rounded(8)
      .bg(t.solid)
      .text_color(t.solid_foreground)
      .text_size(12.5)
      .font_medium()
      .cursor_pointer()
      .hover((s) => s.opacity(0.88))
      .on_click((_e, cx) => this.openDocker(cx))
      .child("Open Docker");
  }

  content(t) {
    if (!this.loaded) return this.empty(t, "Checking Docker…", "");
    if (this.problem === "off") return this.empty(t, "Docker isn't running", "Open Docker Desktop to see and start your containers.", this.openButton(t));
    if (this.problem === "missing") return this.empty(t, "Docker wasn't found", "The docker command isn't installed or isn't on your PATH.");
    if (this.problem) return this.empty(t, "Couldn't read containers", this.message);
    if (!this.containers.length) return this.empty(t, "No containers yet", "Containers you create show up here.");
    const groups = groupsOf(this.containers);
    return v_flex()
      .id("containers-list")
      .flex_1()
      .min_h(0)
      .p(10)
      .overflow_y_scrollbar()
      .children(groups.map((g) => this.group(g, t, groups.length === 1)));
  }

  render() {
    const t = theme();
    const up = this.containers.filter((c) => c.up).length;
    const live = this.loaded && !this.problem;
    return v_flex()
      .size_full()
      .min_h(0)
      .text_size(13)
      .text_color(t.foreground)
      .child(
        h_flex()
          .h(42)
          .flex_none()
          .px(14)
          .gap(8)
          .items_center()
          .border_b(1)
          .border_color(t.border)
          .child(svg("icons/docker.svg").size(16).flex_none().text_color(t.ansi4))
          .child(div().font_medium().child("Docker"))
          .when(live, (el) =>
            el.child(
              div()
                .text_size(12)
                .text_color(up ? t.ansi2 : t.dim)
                .child(up ? `${up} running` : "none running"),
            ),
          )
          .child(div().flex_1())
          .child(
            h_flex()
              .id("containers-refresh")
              .size(26)
              .items_center()
              .justify_center()
              .rounded(6)
              .text_color(t.dim)
              .cursor_pointer()
              .tooltip("Refresh")
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .on_click((_e, cx) => this.refresh(cx))
              .child(svg("mods/containers/refresh.svg").size(14)),
          ),
      )
      .child(this.content(t));
  }
}
