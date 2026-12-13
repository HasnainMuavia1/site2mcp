/*! site-agent: chat widget for site2mcp. MIT License. No dependencies.
 *  <script type="module" src="/agent/widget.js"></script>
 *  <site-agent endpoint="/agent" name="Zimbrel" site="Larkfield Supply"></site-agent>
 *  Attributes: endpoint, name, site, suggestions ("a|b|c"), open, inline, demo.
 *  Theme with CSS variables on the element: --sa-accent, --sa-bg, --sa-fg, --sa-muted, --sa-radius, --sa-font. */
const CSS = `
:host{--sa-accent:#4353ff;--sa-accent-fg:#fff;--sa-bg:#fff;--sa-fg:#14151a;--sa-muted:#6b6f7b;--sa-line:#e7e8ee;--sa-soft:#f5f6fa;--sa-radius:20px;
  --sa-font:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;font-family:var(--sa-font);color:var(--sa-fg);
  position:fixed;right:20px;bottom:20px;z-index:2147483000}
:host([inline]){position:static;display:block;height:100%}
*{box-sizing:border-box}
button{font:inherit;color:inherit;cursor:pointer}
.launch{display:flex;align-items:center;gap:10px;border:0;border-radius:999px;background:var(--sa-fg);color:#fff;padding:12px 18px 12px 12px;box-shadow:0 10px 30px -10px rgba(20,21,26,.45);font-weight:600}
.launch:focus-visible,.btn:focus-visible,.chip:focus-visible,textarea:focus-visible{outline:2px solid var(--sa-accent);outline-offset:2px}
.panel{width:min(400px,calc(100vw - 24px));height:min(640px,calc(100vh - 40px));display:flex;flex-direction:column;background:var(--sa-bg);border:1px solid var(--sa-line);border-radius:var(--sa-radius);box-shadow:0 30px 80px -30px rgba(20,21,26,.35);overflow:hidden}
:host([inline]) .panel{width:100%;height:100%;box-shadow:none}
.head{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid var(--sa-line)}
.mark{width:34px;height:34px;flex:none}
.who{flex:1;min-width:0}.who b{display:block;font-size:15px}.who span{font-size:12px;color:var(--sa-muted);display:flex;align-items:center;gap:6px}
.dot{width:7px;height:7px;border-radius:50%;background:#1fbf75}
.x{border:0;background:transparent;width:34px;height:34px;border-radius:10px;font-size:20px;line-height:1;color:var(--sa-muted)}.x:hover{background:var(--sa-soft)}
.log{flex:1;overflow-y:auto;padding:18px 16px;display:flex;flex-direction:column;gap:14px;scroll-behavior:smooth}
.hello{margin:auto 0 0;color:var(--sa-muted);font-size:14px;line-height:1.5}.hello b{color:var(--sa-fg);font-size:18px;display:block;margin-bottom:4px}
.me{align-self:flex-end;max-width:85%;background:var(--sa-fg);color:#fff;padding:10px 14px;border-radius:18px 18px 6px 18px;font-size:14px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere}
.ai{display:flex;gap:10px;align-items:flex-start}.ai .mark{width:26px;height:26px;margin-top:2px}
.body{flex:1;min-width:0;display:flex;flex-direction:column;gap:10px}
.txt{font-size:14px;line-height:1.55;overflow-wrap:anywhere}.txt p{margin:0 0 8px}.txt p:last-child{margin:0}.txt ul{margin:4px 0 8px;padding-left:18px}
.txt table{border-collapse:collapse;font-size:13px;margin:4px 0}.txt th,.txt td{border:1px solid var(--sa-line);padding:4px 8px;text-align:left}.txt th{background:var(--sa-soft)}
.caret::after{content:"";display:inline-block;width:7px;height:15px;margin-left:2px;vertical-align:-2px;border-radius:2px;background:var(--sa-accent);animation:blink 1s steps(2) infinite}
@keyframes blink{50%{opacity:0}}
.steps{display:flex;flex-direction:column;gap:6px;border:1px solid var(--sa-line);border-radius:14px;padding:10px 12px;background:var(--sa-soft)}
.step{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--sa-muted)}.step.done{color:var(--sa-fg)}
.ic{width:16px;height:16px;flex:none;border-radius:50%;display:grid;place-items:center}
.spin{border:2px solid var(--sa-line);border-top-color:var(--sa-accent);animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.ok{background:var(--sa-accent);color:#fff}.bad{background:#e5484d;color:#fff}
.card{border:1px solid var(--sa-line);border-radius:16px;padding:14px;background:var(--sa-bg);box-shadow:0 1px 0 rgba(20,21,26,.04)}
.card h4{margin:0 0 6px;font-size:14px;display:flex;align-items:center;gap:8px}
.risk{font-size:11px;font-weight:600;border-radius:999px;padding:2px 8px;background:var(--sa-soft);color:var(--sa-muted)}
.risk.destructive,.risk.external{background:#fff1f0;color:#c4282d}
.card p{margin:0 0 12px;font-size:13px;line-height:1.5;color:var(--sa-muted);white-space:pre-wrap}
.row{display:flex;gap:8px;justify-content:flex-end}
.btn{border:1px solid var(--sa-line);background:var(--sa-bg);border-radius:999px;padding:8px 16px;font-size:13px;font-weight:600}
.btn.go{background:var(--sa-accent);border-color:var(--sa-accent);color:var(--sa-accent-fg)}
.btn[disabled]{opacity:.55;cursor:default}
.res{font-size:12px;font-weight:600;color:var(--sa-muted)}.res.yes{color:#138a52}
.chips{display:flex;gap:8px;flex-wrap:wrap;padding:0 16px 10px}
.chip{border:1px solid var(--sa-line);background:var(--sa-bg);border-radius:999px;padding:7px 12px;font-size:12.5px;color:var(--sa-fg)}.chip:hover{background:var(--sa-soft)}
form{display:flex;align-items:flex-end;gap:8px;margin:0 12px 12px;padding:8px 8px 8px 14px;border:1px solid var(--sa-line);border-radius:18px;background:var(--sa-bg)}
form:focus-within{border-color:var(--sa-accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--sa-accent) 18%,transparent)}
textarea{flex:1;border:0;outline:0;resize:none;font:inherit;font-size:16px;line-height:1.4;max-height:120px;padding:6px 0;background:transparent;color:inherit}
.send{border:0;width:36px;height:36px;border-radius:12px;background:var(--sa-accent);color:#fff;display:grid;place-items:center;flex:none}.send[disabled]{opacity:.4}
.foot{font-size:11px;color:var(--sa-muted);text-align:center;padding:0 0 10px}
.err{font-size:13px;color:#c4282d}
@media (prefers-reduced-motion:reduce){.spin,.caret::after{animation:none}.log{scroll-behavior:auto}}
@media (max-width:480px){:host(:not([inline])){right:0;bottom:0;left:0}:host(:not([inline])) .panel{width:100vw;height:100dvh;border-radius:0}:host(:not([inline])) .launch{position:fixed;right:16px;bottom:16px}}
`;

const MARK = `<svg class="mark" viewBox="0 0 34 34" aria-hidden="true"><rect width="34" height="34" rx="11" fill="var(--sa-accent)"/><path d="M10 11.5h14l-14 11h14" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="25" cy="9" r="2.2" fill="#fff" opacity=".9"/></svg>`;
const CHECK = `<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 5.2 4.1 7.3 8 2.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const SEND = `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/** Small, safe Markdown: text is escaped first, then **bold**, bullet lists and pipe tables. No links or HTML from the model. */
function md(src) {
  const lines = esc(src).split("\n"); const out = []; let list = false, table = [];
  const flushTable = () => { if (!table.length) return; const rows = table.filter((r) => !/^\|?\s*:?-{2,}/.test(r)); const cells = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
    out.push(`<table><tr>${cells(rows[0]).map((c) => `<th>${c}</th>`).join("")}</tr>${rows.slice(1).map((r) => `<tr>${cells(r).map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`); table = []; };
  for (const l of lines) {
    if (/^\s*\|.*\|\s*$/.test(l)) { if (list) { out.push("</ul>"); list = false; } table.push(l.trim()); continue; }
    flushTable();
    const b = /^\s*[-*]\s+(.*)$/.exec(l);
    if (b) { if (!list) { out.push("<ul>"); list = true; } out.push(`<li>${b[1]}</li>`); continue; }
    if (list) { out.push("</ul>"); list = false; }
    if (l.trim()) out.push(`<p>${l}</p>`);
  }
  flushTable(); if (list) out.push("</ul>");
  return out.join("").replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
}

class SiteAgent extends HTMLElement {
  static observedAttributes = ["open"];
  #root; #conversation = ""; #busy = false; #turn = null;

  connectedCallback() {
    this.#root = this.attachShadow({ mode: "open" });
    this.#render();
  }
  attributeChangedCallback() { if (this.#root) this.#render(); }

  get #name() { return this.getAttribute("name") || "Assistant"; }
  get #site() { return this.getAttribute("site") || ""; }
  get #open() { return this.hasAttribute("open") || this.hasAttribute("inline"); }

  #render() {
    const r = this.#root;
    if (!this.#open) {
      r.innerHTML = `<style>${CSS}</style><button class="launch" aria-label="Open ${esc(this.#name)}">${MARK}<span>Ask ${esc(this.#name)}</span></button>`;
      r.querySelector(".launch").onclick = () => this.setAttribute("open", "");
      return;
    }
    if (r.querySelector(".panel")) return;
    const chips = (this.getAttribute("suggestions") || "").split("|").filter(Boolean);
    r.innerHTML = `<style>${CSS}</style>
      <section class="panel" role="dialog" aria-label="${esc(this.#name)} chat">
        <header class="head">${MARK}<div class="who"><b>${esc(this.#name)}</b><span><i class="dot"></i>Works with your ${esc(this.#site || "account")} access</span></div>
          ${this.hasAttribute("inline") ? "" : `<button class="x" aria-label="Close">×</button>`}</header>
        <div class="log" aria-live="polite"><div class="hello"><b>Hi, I'm ${esc(this.#name)}.</b>I can look things up and, with your OK, make changes${this.#site ? ` in ${esc(this.#site)}` : ""}.</div></div>
        ${chips.length ? `<div class="chips">${chips.map((c) => `<button class="chip">${esc(c)}</button>`).join("")}</div>` : ""}
        <form><textarea rows="1" placeholder="Ask ${esc(this.#name)}…" aria-label="Message"></textarea><button class="send" aria-label="Send">${SEND}</button></form>
        <div class="foot">I ask before changing anything.</div>
      </section>`;
    r.querySelector(".x")?.addEventListener("click", () => this.removeAttribute("open"));
    const ta = r.querySelector("textarea");
    ta.addEventListener("input", () => { ta.style.height = "auto"; ta.style.height = `${ta.scrollHeight}px`; });
    ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); r.querySelector("form").requestSubmit(); } });
    r.querySelector("form").addEventListener("submit", (e) => { e.preventDefault(); const v = ta.value.trim(); if (v) { ta.value = ""; ta.style.height = "auto"; this.ask(v); } });
    r.querySelectorAll(".chip").forEach((c) => c.addEventListener("click", () => this.ask(c.textContent)));
    ta.focus();
  }

  /** Public: send a message (also used by suggestion chips and the demo recorder). */
  async ask(text) {
    if (this.#busy) return;
    this.#busy = true; this.#lock(true);
    this.#root.querySelector(".chips")?.remove();
    const log = this.#root.querySelector(".log");
    log.querySelector(".hello")?.remove();
    log.insertAdjacentHTML("beforeend", `<div class="me">${esc(text)}</div>`);
    this.#newTurn();
    await this.#stream("chat", { conversation_id: this.#conversation, message: text });
  }

  #newTurn() {
    const log = this.#root.querySelector(".log");
    log.insertAdjacentHTML("beforeend", `<div class="ai">${MARK}<div class="body"></div></div>`);
    this.#turn = { body: log.lastElementChild.querySelector(".body"), text: "", txt: null, steps: null };
  }

  #lock(on) { const r = this.#root; r.querySelector(".send").disabled = on; }

  async #stream(path, payload) {
    try {
      const events = this.hasAttribute("demo") ? demoEvents(path, payload) : this.#fetchEvents(path, payload);
      for await (const e of events) this.#apply(e);
    } catch {
      this.#apply({ type: "error", message: "Could not reach the assistant. Try again." });
    }
    if (this.#turn?.txt) this.#turn.txt.classList.remove("caret");
    this.#busy = false; this.#lock(false);
  }

  async *#fetchEvents(path, payload) {
    const res = await fetch(`${this.getAttribute("endpoint") || "/agent"}/${path}`, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    if (res.status === 401) { yield { type: "error", message: "Please sign in to use the assistant." }; return; }
    if (!res.ok || !res.body) throw new Error(String(res.status));
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader(); let buf = "";
    for (;;) {
      const { value, done } = await reader.read(); if (done) break;
      buf += value; let i;
      while ((i = buf.indexOf("\n\n")) >= 0) { const chunk = buf.slice(0, i); buf = buf.slice(i + 2); const d = chunk.split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).join(""); if (d) yield JSON.parse(d); }
    }
  }

  #apply(e) {
    const t = this.#turn; const log = this.#root.querySelector(".log");
    if (e.type === "conversation") this.#conversation = e.id;
    else if (e.type === "step") {
      if (t.txt) t.txt.classList.remove("caret");
      if (!t.steps) { t.body.insertAdjacentHTML("beforeend", `<div class="steps"></div>`); t.steps = t.body.lastElementChild; t.txt = null; }
      let row = t.steps.querySelector(`[data-id="${CSS_ID(e.id)}"]`);
      if (!row) { t.steps.insertAdjacentHTML("beforeend", `<div class="step" data-id="${esc(e.id)}"><i class="ic"></i><span>${esc(e.title)}</span></div>`); row = t.steps.lastElementChild; }
      row.className = `step ${e.status === "done" ? "done" : ""}`;
      row.querySelector(".ic").className = `ic ${e.status === "running" ? "spin" : e.status === "done" ? "ok" : "bad"}`;
      row.querySelector(".ic").innerHTML = e.status === "done" ? CHECK : e.status === "error" ? "!" : "";
    } else if (e.type === "text") {
      if (!t.txt) { t.body.insertAdjacentHTML("beforeend", `<div class="txt caret"></div>`); t.txt = t.body.lastElementChild; t.text = ""; t.steps = null; }
      t.text += e.delta; t.txt.innerHTML = md(t.text);
    } else if (e.type === "approval") {
      // The approval card takes the place of that tool's spinner.
      const pend = t.body.querySelector(`.step[data-id="${CSS_ID(e.id)}"]`);
      if (pend) { const box = pend.parentElement; pend.remove(); if (!box.childElementCount) box.remove(); }
      t.body.insertAdjacentHTML("beforeend", `<div class="card" data-approval="${esc(e.id)}"><h4>${esc(e.title)} <span class="risk ${esc(e.risk)}">${e.risk === "destructive" ? "Can't be undone" : e.risk === "external" ? "Reaches people" : "Changes data"}</span></h4><p>${esc(e.preview)}</p><div class="row"><button class="btn no">Decline</button><button class="btn go">Approve</button></div></div>`);
      const card = t.body.lastElementChild; t.txt = null; t.steps = null;
      const decide = (approve) => { card.querySelectorAll("button").forEach((b) => (b.disabled = true)); this.#busy = true; this.#lock(true); this.#newTurn(); this.#stream("approve", { conversation_id: this.#conversation, approval_id: e.id, approve }); };
      card.querySelector(".go").onclick = () => decide(true);
      card.querySelector(".no").onclick = () => decide(false);
      card.querySelector(".go").focus({ preventScroll: true });
    } else if (e.type === "approved") {
      const row = this.#root.querySelector(`[data-approval="${CSS_ID(e.id)}"] .row`);
      if (row) row.outerHTML = `<div class="res ${e.outcome === "approved" ? "yes" : ""}">${e.outcome === "approved" ? "✓ Approved" : "Declined"}</div>`;
    } else if (e.type === "error") {
      if (!t) this.#newTurn();
      this.#turn.body.insertAdjacentHTML("beforeend", `<div class="err">${esc(e.message)}</div>`);
    }
    log.scrollTop = log.scrollHeight;
  }
}
const CSS_ID = (s) => String(s).replace(/["\\]/g, "\\$&");

/* ---------- Demo mode: scripted replies for a fictional shop, so the widget can be tried and recorded without a backend. ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function* typeOut(text, speed = 14) { for (const w of text.match(/\S+\s*/g)) { yield { type: "text", delta: w }; await sleep(speed * w.length); } }
async function* demoEvents(path, payload) {
  if (path === "chat") {
    yield { type: "conversation", id: "demo" };
    const q = String(payload.message).toLowerCase();
    if (q.includes("stock") || q.includes("lantern")) {
      yield { type: "step", id: "s1", title: "Search products", status: "running" }; await sleep(700);
      yield { type: "step", id: "s1", title: "Search products", status: "done" };
      yield* typeOut("**USB lantern** is out of stock (0 left). I'll add the 20 that arrived today.");
      await sleep(300);
      yield { type: "step", id: "a1", title: "Adjust stock", status: "running" }; await sleep(600);
      yield { type: "approval", id: "a1", title: "Adjust stock", risk: "write", preview: "Change stock of USB lantern from 0 to 20 (Delivery from supplier)." };
      return;
    }
    yield { type: "step", id: "s1", title: "Sales summary", status: "running" }; await sleep(650);
    yield { type: "step", id: "s1", title: "Sales summary", status: "done" };
    yield { type: "step", id: "s2", title: "Search support tickets", status: "running" }; await sleep(600);
    yield { type: "step", id: "s2", title: "Search support tickets", status: "done" };
    yield* typeOut("This month so far:\n| Revenue | Orders | Avg order |\n|---|---|---|\n| 2,140.00 | 11 | 194.55 |\n- Best seller: **Trail tent, 2 person**\n- 1 high-priority ticket: bent tent pole from Jonas Lindqvist");
    yield { type: "done", stop: "end_turn" };
    return;
  }
  yield { type: "approved", id: payload.approval_id, outcome: payload.approve ? "approved" : "declined" };
  if (!payload.approve) { yield* typeOut("Okay, I left the stock as it was."); yield { type: "done", stop: "end_turn" }; return; }
  yield { type: "step", id: "s3", title: "Adjust stock", status: "running" }; await sleep(600);
  yield { type: "step", id: "s3", title: "Adjust stock", status: "done" };
  yield* typeOut("Done. **USB lantern** now has **20** in stock. Want me to tell the 2 customers waiting on it?");
  yield { type: "done", stop: "end_turn" };
}

if (!customElements.get("site-agent")) customElements.define("site-agent", SiteAgent);
export { SiteAgent };
