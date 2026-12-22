const label = (name) => `{{json (.Label "com.docker.compose.${name}")}}`;
export const PS_FORMAT = `[{{json .ID}},{{json .Names}},{{json .Image}},{{json .State}},{{json .Status}},{{json .Ports}},${label("project")},${label("service")}]`;
export const PORTS_FORMAT = "[{{json .Id}},{{json .HostConfig.PortBindings}}]";

const KINDS = [
  [/redis|valkey|dragonfly/, "redis-cli", "ansi5"],
  [/postgres|postgis|timescale|pgvector/, "psql", "ansi4"],
  [/mongo/, "mongosh", "ansi2"],
  [/mysql|mariadb/, "mysql", "ansi6"],
  [/nginx/, "nginx", "ansi2"],
  [/node/, "node", "ansi2"],
  [/python|django|airflow/, "python", "ansi3"],
];

export function kindOf(image) {
  const name = image.split("@")[0].toLowerCase();
  const [, icon, color] = KINDS.find(([test]) => test.test(name)) ?? [null, "docker", "ansi6"];
  return { icon, color };
}

export function livePorts(text) {
  const ports = [...(text ?? "").matchAll(/:(\d+(?:-\d+)?)->(\d+(?:-\d+)?)\//g)].map((m) => ({ host: m[1], inside: m[2] }));
  return ports.filter((p, i) => ports.findIndex((q) => q.host === p.host) === i);
}

export function boundPorts(bindings) {
  return Object.entries(bindings ?? {}).flatMap(([inside, hosts]) =>
    [...new Set((hosts ?? []).map((h) => h.HostPort).filter((p) => p && p !== "0"))].map((host) => ({
      host,
      inside: inside.split("/")[0],
    })),
  );
}

export function parseContainers(stdout) {
  return stdout
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const [id, name, image, state, status, ports, project, service] = JSON.parse(line);
      const code = Number(/Exited \((\d+)\)/.exec(status)?.[1] ?? 0);
      return {
        id,
        name,
        image,
        state,
        status,
        ports: livePorts(ports),
        project,
        service,
        up: ["running", "paused", "restarting"].includes(state),
        failed: state === "exited" && ![0, 130, 137, 143].includes(code) ? code : null,
        health: /\((?:health: )?(healthy|unhealthy|starting)\)/.exec(status)?.[1] ?? null,
      };
    });
}

export function parseBindings(stdout) {
  return new Map(
    stdout
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line))
      .map(([id, bindings]) => [id, boundPorts(bindings)]),
  );
}

export function noteOf(c) {
  if (c.failed !== null) return { text: `failed (${c.failed})`, tone: "danger" };
  if (c.state === "restarting") return { text: "restarting", tone: "waiting" };
  if (c.state === "paused") return { text: "paused", tone: "waiting" };
  if (c.health === "unhealthy") return { text: "unhealthy", tone: "danger" };
  if (c.health === "starting") return { text: "starting", tone: "waiting" };
  if (c.up) return { text: uptimeOf(c.status), tone: "live" };
  if (c.ports.length > 1) return { text: `${c.ports.length} ports`, tone: "none" };
  return { text: c.ports[0]?.host ?? "", tone: "none" };
}

export function uptimeOf(status) {
  const text = status.replace(/^Up /, "").replace(/ \(.*\)$/, "");
  if (/second/i.test(text)) return "just now";
  if (/^about an hour/i.test(text)) return "1h";
  if (/^about a minute/i.test(text)) return "1m";
  const [, count, unit] = /^(\d+) (minute|hour|day|week|month|year)/.exec(text) ?? [];
  return count ? `${count}${unit === "month" ? "mo" : unit[0]}` : text;
}

export function groupsOf(containers) {
  const groups = new Map();
  for (const c of containers) {
    if (!groups.has(c.project)) groups.set(c.project, []);
    groups.get(c.project).push(c);
  }
  return [...groups]
    .map(([project, list]) => ({
      project,
      list: list.sort((a, b) => Number(b.up) - Number(a.up) || a.name.localeCompare(b.name)),
      up: list.filter((c) => c.up).length,
    }))
    .sort((a, b) => Number(Boolean(a.project)) - Number(Boolean(b.project)) || a.project.localeCompare(b.project));
}

export function problemOf(text) {
  if (/cannot connect to the docker daemon|failed to connect to the docker api|daemon is not running|error during connect/i.test(text)) return "off";
  if (/not found|no such file|ENOENT/i.test(text)) return "missing";
  return "error";
}

export function shown(node, mod, visible = true) {
  if (!node) return false;
  const here = visible && !node.hidden;
  if (node.content?.mod === mod) return here;
  const children = node.children ?? [];
  const active = node.type === "stack" ? (node.active ?? children[0]?.id) : null;
  return children.some((c) => shown(c, mod, here && (active === null || c.id === active)));
}
