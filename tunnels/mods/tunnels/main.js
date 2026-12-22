import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { appHome, exec, nextCommand, notify, run, theme, window } from "herdr";

const POLL_MS = 10000;
const HEADER_PX = 38;
const ROW_PX = 32;
const OPEN_EXTRA_PX = 26;
const MAX_CHIPS = 3;
const RAIL_PX = 160;

const script = (...args) => exec("bash", [`${appHome()}/mods/tunnels/tunnel.sh`, ...args], { timeout: 60000 });
const tint = (color, alpha) => (/^#[0-9a-f]{6}$/i.test(color || "") ? color + alpha : color);
const SERVICES = {
  5432: { icon: "psql", name: "Postgres" },
  27017: { icon: "mongosh", name: "Mongo" },
  6379: { icon: "redis-cli", name: "Redis" },
  7687: { icon: "ssh", name: "Neo4j" },
  7474: { icon: "ssh", name: "Neo4j web" },
};
const serviceOf = (spec) => SERVICES[spec.split(":").at(-1)] ?? { icon: "ssh", name: "Port" };
const ENVIRONMENTS = [
  [/local/, "ansi6"],
  [/prod/, "ansi1"],
  [/stage/, "ansi3"],
  [/dev/, "ansi4"],
  [/admin/, "ansi5"],
];
const colorOf = (name, t) => t[ENVIRONMENTS.find(([test]) => test.test(name))?.[1] ?? "ansi2"];
const titleOf = (name) => {
  const words = labelOf(name).replace(/[-_]+/g, " ").replace(/\b(api|aws|db|gcp|qa|tms|vpn)\b/gi, (w) => w.toUpperCase());
  return words[0].toUpperCase() + words.slice(1);
};
function uptimeOf(etime) {
  const [, days, hours, minutes] = /^(?:(\d+)-)?(?:(\d+):)?(\d+):\d+$/.exec(etime ?? "") ?? [];
  if (Number(days)) return `${Number(days)}d`;
  if (Number(hours)) return `${Number(hours)}h ${Number(minutes)}m`;
  return Number(minutes) ? `${Number(minutes)}m` : "just now";
}
const labelOf = (name) => name.replace(/^ssh-/, "");
const portOf = (spec) => spec.split(":")[0];

export default class Tunnels extends View {
  init(_props, cx) {
    this.tunnels = [];
    this.commands = [];
    this.busy = new Map();
    this.zshrc = null;
    this.loaded = false;
    this.size = null;
    this.copied = null;
    cx.timer.every(POLL_MS, (cx) => {
      if (window()?.visible !== false) this.refresh(cx);
    });
    this.refresh(cx);
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "close-all") this.closeAll(cx);
        const label = /^toggle-(.+)$/.exec(command)?.[1];
        const tunnel = this.tunnels.find((x) => labelOf(x.name) === label);
        if (tunnel) this.toggle(tunnel, cx);
      }
    });
  }

  refresh(cx) {
    cx.spawn(async (cx) => {
      await this.read();
      cx.notify();
    });
  }

  async read() {
    try {
      const status = await script("status");
      if (status.code !== 0) return;
      const [stamp, ...commands] = status.stdout.trim().split("\n");
      this.commands = commands.map((line) => {
        const [, etime, command] = /^\s*(\S+)\s+(.*)$/.exec(line) ?? [];
        return { etime, command: ` ${command} ` };
      });
      if (stamp === this.zshrc) return;
      const list = await script("list");
      if (list.code !== 0) return;
      this.tunnels = list.stdout
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          const [name, specs] = line.split("\t");
          return { name, specs: specs.split(" ") };
        });
      this.zshrc = stamp;
      this.loaded = true;
    } catch {}
  }

  stateOf(tunnel) {
    const open = tunnel.specs.filter((s) => this.commands.some((c) => c.command.includes(` ${s} `))).length;
    return open === 0 ? "closed" : open === tunnel.specs.length ? "open" : "partial";
  }

  toggle(tunnel, cx) {
    if (this.busy.has(tunnel.name)) return;
    const closing = this.stateOf(tunnel) !== "closed";
    this.act(tunnel.name, closing ? ["close", tunnel.name] : [tunnel.name], closing, cx);
  }

  closeAll(cx) {
    this.act("*", ["close"], true, cx);
  }

  act(key, args, closing, cx) {
    if (this.busy.has(key)) return;
    this.busy.set(key, closing ? "Closing" : "Opening");
    cx.notify();
    cx.spawn(async (cx) => {
      let error = null;
      try {
        const result = await script(...args);
        if (result.code !== 0) error = (result.stdout.trim() || result.stderr.trim()).split("\n").slice(-6).join("\n");
      } catch (e) {
        error = String(e?.message ?? e);
      }
      await this.read();
      this.busy.delete(key);
      if (error !== null)
        notify({
          title: `Couldn't ${closing ? "close" : "open"} ${key === "*" ? "tunnels" : labelOf(key)}`,
          body: error,
          level: "error",
        });
      cx.notify();
    });
  }

  fold() {
    const folded = (this.size?.height ?? Infinity) < HEADER_PX + ROW_PX;
    run("layout.resize", {
      id: "tunnels",
      px: folded ? HEADER_PX + this.tunnels.length * (ROW_PX + 2) + OPEN_EXTRA_PX + 6 : HEADER_PX,
    });
  }

  uptime(tunnel) {
    const found = this.commands.find((c) => tunnel.specs.some((s) => c.command.includes(` ${s} `)));
    return found ? uptimeOf(found.etime) : "";
  }

  copy(spec, cx) {
    const address = `localhost:${portOf(spec)}`;
    cx.stop_propagation();
    cx.write_to_clipboard(address);
    this.copied = spec;
    cx.notify();
    cx.timer.after(1200, (cx) => {
      if (this.copied === spec) this.copied = null;
      cx.notify();
    });
  }

  tile(tunnel, t, color, lit) {
    return h_flex()
      .size(22)
      .flex_none()
      .items_center()
      .justify_center()
      .rounded(6)
      .bg(tint(color, lit ? "38" : "1c"))
      .child(
        svg(`icons/${serviceOf(tunnel.specs[0]).icon}.svg`)
          .size(12)
          .text_color(color)
          .opacity(lit ? 1 : 0.75),
      );
  }

  toggleSwitch(t, color, lit, busy) {
    if (busy)
      return h_flex()
        .w(28)
        .flex_none()
        .justify_center()
        .child(svg("mods/workspace-chrome/spinner.svg").size(13).text_color(color).spin(900));
    return div()
      .relative()
      .w(28)
      .h(16)
      .flex_none()
      .rounded(8)
      .bg(lit ? color : t.raised)
      .border_1()
      .border_color(lit ? color : t.border)
      .child(
        div()
          .absolute()
          .top(2)
          .left(lit ? 14 : 2)
          .size(10)
          .rounded(5)
          .bg(lit ? t.background : t.dim)
          .transition("left", { duration: 160, easing: "ease-out" }),
      );
  }

  chip(spec, t, color) {
    const service = serviceOf(spec);
    const copied = this.copied === spec;
    return h_flex()
      .id(`tunnel-port-${spec}`)
      .h(18)
      .flex_none()
      .px(6)
      .gap(4)
      .items_center()
      .rounded(5)
      .bg(tint(color, "22"))
      .text_size(10.5)
      .text_color(copied ? t.ansi2 : t.foreground)
      .cursor_pointer()
      .hover((s) => s.bg(tint(color, "44")))
      .tooltip(`${service.name}: localhost:${portOf(spec)} → ${spec.slice(portOf(spec).length + 1)}\nClick to copy`)
      .on_click((_e, cx) => this.copy(spec, cx))
      .child(svg(`icons/${service.icon}.svg`).size(9).flex_none().text_color(color))
      .child(copied ? "Copied" : portOf(spec));
  }

  row(tunnel, t) {
    const state = this.stateOf(tunnel);
    const busy = this.busy.get(tunnel.name) ?? (state !== "closed" ? this.busy.get("*") : null);
    const lit = state !== "closed";
    const color = colorOf(tunnel.name, t);
    const services = [...new Set(tunnel.specs.map((s) => serviceOf(s).name))].join(", ");
    const ports = tunnel.specs.map(portOf);
    const extra = tunnel.specs.length - MAX_CHIPS;
    return v_flex()
      .id(`tunnel-${tunnel.name}`)
      .flex_none()
      .mb(2)
      .px(7)
      .rounded(8)
      .cursor_pointer()
      .when(lit, (el) => el.bg(tint(color, "14")).border_1().border_color(tint(color, "40")))
      .when(!lit, (el) => el.border_1().border_color(tint(t.border, "00")).hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => this.toggle(tunnel, cx))
      .child(
        h_flex()
          .h(ROW_PX - 2)
          .gap(9)
          .items_center()
          .child(this.tile(tunnel, t, color, lit))
          .child(
            div()
              .flex_1()
              .min_w(0)
              .truncate()
              .text_color(lit ? t.foreground : t.muted)
              .when(lit, (el) => el.font_medium())
              .child(titleOf(tunnel.name)),
          )
          .child(
            div()
              .id(`tunnel-note-${tunnel.name}`)
              .flex_none()
              .text_size(11)
              .text_color(busy || lit ? color : t.dim)
              .tooltip(`${services} on ${ports.join(", ")}`)
              .child(
                busy
                  ? `${busy}…`
                  : state === "partial"
                    ? "partly open"
                    : lit
                      ? this.uptime(tunnel)
                      : ports.length > 1
                        ? `${ports.length} ports`
                        : ports[0],
              ),
          )
          .child(this.toggleSwitch(t, color, lit, busy)),
      )
      .when(lit, (el) =>
        el.child(
          h_flex()
            .h(OPEN_EXTRA_PX)
            .pl(31)
            .pb(6)
            .gap(5)
            .items_center()
            .children(tunnel.specs.slice(0, MAX_CHIPS).map((s) => this.chip(s, t, color)))
            .when(extra > 0, (row) =>
              row.child(
                div()
                  .id(`tunnel-more-${tunnel.name}`)
                  .text_size(10.5)
                  .text_color(t.dim)
                  .tooltip(tunnel.specs.slice(MAX_CHIPS).map((s) => `${serviceOf(s).name}: localhost:${portOf(s)}`).join("\n"))
                  .child(`+${extra}`),
              ),
            ),
        ),
      );
  }

  render() {
    const t = theme();
    const root = v_flex()
      .id("tunnels-root")
      .size_full()
      .min_h(0)
      .overflow_hidden()
      .text_size(13)
      .on_size_change((size, cx) => {
        this.size = size;
        cx.notify();
      });
    const open = this.tunnels.filter((x) => this.stateOf(x) !== "closed").length;
    if ((this.size?.width ?? Infinity) < RAIL_PX)
      return root.child(
        h_flex()
          .id("tunnels-rail")
          .h(HEADER_PX)
          .flex_none()
          .items_center()
          .justify_center()
          .tooltip(open ? `${open} tunnel${open === 1 ? "" : "s"} open` : "No tunnels open")
          .child(svg("icons/ssh.svg").size(15).text_color(open ? t.ansi2 : t.dim)),
      );
    return root
      .child(
        h_flex()
          .h(30)
          .flex_none()
          .mx(8)
          .mt(4)
          .px(8)
          .items_center()
          .justify_between()
          .text_size(11.5)
          .font_medium()
          .text_color(t.dim)
          .child(
            h_flex()
              .id("tunnels-heading")
              .flex_1()
              .gap(6)
              .items_center()
              .cursor_pointer()
              .hover((s) => s.text_color(t.foreground))
              .tooltip("Fold or unfold")
              .on_click(() => this.fold())
              .child("Tunnels")
              .when(open > 0, (el) =>
                el
                  .child(
                    div()
                      .size(6)
                      .rounded(3)
                      .bg(t.ansi2)
                      .loop("opacity", { from: 0.35, to: 1, period: 1600 }),
                  )
                  .child(div().text_color(t.ansi2).child(`${open} open`)),
              ),
          )
          .when(open > 0, (el) =>
            el.child(
              div()
                .id("tunnels-close-all")
                .px(6)
                .py(3)
                .rounded(6)
                .cursor_pointer()
                .hover((s) => s.bg(t.hover).text_color(t.foreground))
                .on_click((_e, cx) => this.closeAll(cx))
                .child(this.busy.has("*") ? "Closing…" : "Close all"),
            ),
          ),
      )
      .child(
        v_flex()
          .id("tunnels-list")
          .flex_1()
          .min_h(0)
          .px(8)
          .overflow_y_scrollbar()
          .mode("hover")
          .children(this.tunnels.map((x) => this.row(x, t)))
          .when(this.loaded && !this.tunnels.length, (el) =>
            el.child(div().px(8).text_size(12).text_color(t.dim).child("No ssh -L shortcuts in ~/.zshrc.")),
          ),
      );
  }
}
