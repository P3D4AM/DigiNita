#!/usr/bin/env python3
"""Inspect DigiStore header DOM inside real Firefox via Marionette protocol."""
import socket, json, time, sys

class Marionette:
    def __init__(self, port=2828, host="127.0.0.1"):
        self.sock = socket.create_connection((host, port), timeout=30)
        self.buf = b""
        self.cmd_id = 0
        self._handshake()

    def _recv_obj(self):
        while b":" not in self.buf:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise ConnectionError("closed")
            self.buf += chunk
        length_str, self.buf = self.buf.split(b":", 1)
        length = int(length_str)
        while len(self.buf) < length:
            chunk = self.sock.recv(65536)
            if not chunk:
                raise ConnectionError("closed")
            self.buf += chunk
        data, self.buf = self.buf[:length], self.buf[length:]
        return json.loads(data.decode("utf-8"))

    def _handshake(self):
        hello = self._recv_obj()
        print("hello:", hello.get("applicationType"), hello.get("marionetteProtocol"), file=sys.stderr)
        self.marionette_protocol = hello.get("marionetteProtocol", 3)

    def send(self, name, params=None):
        self.cmd_id += 1
        msg = [0, self.cmd_id, name, params or {}]
        self.sock.sendall((str(len(json.dumps(msg)))+":").encode() + json.dumps(msg).encode())
        while True:
            resp = self._recv_obj()
            if resp[1] == self.cmd_id:
                if resp[2] is not None:
                    raise RuntimeError(f"Marionette error: {resp}")
                return resp[3]

    # protocol level 3 helpers
    def get_context(self):
        return self.send("WebDriver:GetContext")

    def switch_to_window(self, handle):
        return self.send("WebDriver:SwitchToWindow", {"handle": handle, "focus": True})

    def get_windows(self):
        return self.send("WebDriver:GetWindowHandles")

    def execute(self, script, args=None, sandbox="system"):
        return self.send("WebDriver:ExecuteScript", {
            "script": script, "args": args or [], "sandbox": sandbox
        })

m = Marionette()

# create a session
try:
    m.send("WebDriver:NewSession", {"capabilities": {}})
except Exception as e:
    print("newsession fallback:", e, file=sys.stderr)
    try:
        m.send("Marionette:NewSession", {"capabilities": {}})
    except Exception as e2:
        print("marionette newsession:", e2, file=sys.stderr)

# find the window handle for our page
handles = m.get_windows()
for h in handles:
    m.switch_to_window(h)
    try:
        url = m.execute("return window.location.href")
        if url and "localhost:3000" in url:
            break
    except Exception as e:
        print("err", e, file=sys.stderr)

time.sleep(3)

result = m.execute(r"""
(() => {
  const out = { viewport: {w: innerWidth, h: innerHeight}, headerEls: [], fixedEls: [], logoBox: null};
  const header = document.querySelector("header");
  const logo = document.querySelector('header button[aria-label="صفحه اصلی دیجی‌استور"], header button[aria-label*="صفحه اصلی"]');
  if (logo) {
    const r = logo.getBoundingClientRect();
    out.logoBox = {t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), l: Math.round(r.left)};
  }
  // all direct children of the header top bar with boxes
  if (header) {
    header.querySelectorAll("*").forEach(el => {
      const cs = getComputedStyle(el);
      if (cs.display === "none") return;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      if (el.querySelector("*")) return; // leaf-ish nodes only
      out.headerEls.push({
        tag: el.tagName,
        aria: el.getAttribute("aria-label") || "",
        cls: (el.className.baseVal !== undefined ? el.className.baseVal : el.className || "").toString().slice(0, 50),
        box: {t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), l: Math.round(r.left)}
      });
    });
  }
  // fixed/absolute elements in whole doc
  document.querySelectorAll("body *").forEach(el => {
    const cs = getComputedStyle(el);
    if (cs.position !== "fixed" && cs.position !== "absolute") return;
    if (cs.display === "none" || cs.visibility === "hidden") return;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return;
    // direct text or svg only
    out.fixedEls.push({
      tag: el.tagName,
      id: el.id || "",
      cls: (el.className.baseVal !== undefined ? el.className.baseVal : el.className || "").toString().slice(0, 60),
      pos: cs.position,
      box: {t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), l: Math.round(r.left)}
    });
  });
  out.fixedEls = out.fixedEls.slice(0, 30);
  return JSON.stringify(out);
})()
""")
print("=== RESULT ===")
print(result)
