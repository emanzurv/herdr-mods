import test from "node:test";
import assert from "node:assert/strict";
import * as m from "./model.js";

const line = (o) => JSON.stringify([o.id ?? "a", o.name ?? "redis", o.image ?? "redis:7", o.state ?? "running", o.status ?? "Up 3 hours", o.ports ?? "", o.project ?? "", o.service ?? ""]);
const one = (o) => m.parseContainers(line(o))[0];

test("ports are read once for IPv4 and IPv6, and from bindings when stopped", () => {
  assert.deepEqual(one({ ports: "0.0.0.0:6380->6379/tcp, [::]:6380->6379/tcp, 9000/tcp" }).ports, [{ host: "6380", inside: "6379" }]);
  const map = m.parseBindings('["a",{"6379/tcp":[{"HostIp":"","HostPort":"6379"}],"80/tcp":null}]\n["b",null]');
  assert.deepEqual(map.get("a"), [{ host: "6379", inside: "6379" }]);
  assert.deepEqual(map.get("b"), []);
});

test("notes say what matters most", () => {
  const note = (o) => m.noteOf(one(o)).text;
  assert.equal(note({}), "3h");
  assert.equal(note({ status: "Up 2 days (unhealthy)" }), "unhealthy");
  assert.equal(note({ status: "Up 5 seconds (health: starting)" }), "starting");
  assert.equal(note({ status: "Up About an hour" }), "1h");
  assert.equal(note({ state: "exited", status: "Exited (1) 2 days ago" }), "failed (1)");
  assert.equal(note({ state: "exited", status: "Exited (143) 2 days ago" }), "");
  assert.equal(note({ state: "paused", status: "Up 2 hours (Paused)" }), "paused");
});

test("standalone containers come first, running ones on top", () => {
  const list = m.parseContainers([line({ name: "z", project: "app" }), line({ name: "b", state: "exited", status: "Exited (0) 1 day ago" }), line({ name: "c" })].join("\n"));
  assert.deepEqual(m.groupsOf(list).map((g) => [g.project, g.up, g.list.map((c) => c.name)]), [["", 1, ["c", "b"]], ["app", 1, ["z"]]]);
});

test("images get their icon, and Docker being off is told apart", () => {
  assert.equal(m.kindOf("redis/redis-stack-server:latest").icon, "redis-cli");
  assert.equal(m.kindOf("postgres:17").icon, "psql");
  assert.equal(m.kindOf("acme/thing").icon, "docker");
  assert.equal(m.problemOf("Cannot connect to the Docker daemon at unix:///x"), "off");
  assert.equal(m.problemOf("Error response from daemon: port is already allocated"), "error");
});

test("reads only while its panel is on screen", () => {
  const tree = (active, hidden) => ({ children: [{ hidden, children: [{ type: "stack", active, children: [{ id: "files", content: { mod: "f" } }, { id: "docker", content: { mod: "containers" } }] }] }] });
  assert.equal(m.shown(tree("docker", false), "containers"), true);
  assert.equal(m.shown(tree("files", false), "containers"), false);
  assert.equal(m.shown(tree("docker", true), "containers"), false);
});
