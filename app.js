const API = "https://" + DEFAULT_HOST;
document.getElementById("dlBtn").href = "https://" + "://github.com";

let allServers = [];
let allAccounts = [];
let session = JSON.parse(localStorage.getItem("cmp_web_auth") || "null");

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
}

function toggleMenu() {
  document.getElementById("navDrawer").classList.toggle("hidden");
}

function nav(page) {
  document.querySelectorAll(".page").forEach(el => el.classList.add("hidden"));
  const target = document.getElementById("page-" + page);
  if (target) target.classList.remove("hidden");
  document.querySelectorAll(".nav-item[data-page]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.page === page);
  });
  document.getElementById("navDrawer").classList.add("hidden");
}

function syncAuthUI() {
  const pill = document.getElementById("userPill");
  const isStaff = session && ["admin", "dev", "system"].includes(session.role);
  document.getElementById("loginView").classList.toggle("hidden", !!session);
  document.getElementById("appView").classList.toggle("hidden", !session);
  document.getElementById("menuToggle").classList.toggle("hidden", !session);
  document.getElementById("navAdmin").classList.toggle("hidden", !isStaff);
  if (session) {
    pill.textContent = `${session.username} [${session.role.toUpperCase()}]`;
    pill.className = `badge r-${session.role}`;
    document.getElementById("adminRank").textContent = session.role.toUpperCase();
    nav("home");
  } else {
    pill.classList.add("hidden");
    document.getElementById("navDrawer").classList.add("hidden");
  }
}

async function doLogin() {
  const username = document.getElementById("loginUser").value.trim();
  const password = document.getElementById("loginPass").value;
  const st = document.getElementById("loginStatus");
  if (!username || !password) { st.textContent = "Enter username and password."; return; }
  st.style.color = "var(--blue)";
  st.textContent = "Logging in...";
  try {
    const r = await fetch(`${API}/api/auth/login`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    const d = await r.json();
    if (!d.ok) { st.style.color = "var(--red)"; st.textContent = d.error || "Login failed."; return; }
    session = { username: d.username || username, role: d.role || "player", token: d.token };
    localStorage.setItem("cmp_web_auth", JSON.stringify(session));
    st.textContent = "";
    syncAuthUI();
  } catch (e) {
    st.style.color = "var(--red)";
    st.textContent = "Server waking up — wait 30s and retry.";
  }
}

function logout() {
  session = null;
  localStorage.removeItem("cmp_web_auth");
  syncAuthUI();
}

async function loadThread() {
  if (!session) return;
  const to = document.getElementById("dmPeer").value.trim();
  if (!to) return;
  const r = await fetch(`${API}/api/dm/thread`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: session.token, to })
  });
  const d = await r.json();
  const box = document.getElementById("dmLog");
  const msgs = d.messages || [];
  box.innerHTML = msgs.length ? msgs.map(m => `<div style="margin-bottom:5px;"><strong class="r-${esc(m.role)}">${esc(m.from)}:</strong> ${esc(m.text)}</div>`).join("") : '<div class="meta">No messages yet.</div>';
  box.scrollTop = box.scrollHeight;
}

async function sendDm() {
  if (!session) return;
  const to = document.getElementById("dmPeer").value.trim();
  const inp = document.getElementById("dmInput");
  const text = inp.value.trim();
  if (!to || !text) return;
  inp.value = "";
  await fetch(`${API}/api/dm/send`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: session.token, to, text })
  });
  loadThread();
}

async function admPost(path, body) {
  const st = document.getElementById("admStatus");
  const r = await fetch(`${API}${path}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token: session.token, ...body })
  });
  const d = await r.json();
  st.style.color = d.ok ? "var(--green)" : "var(--red)";
  st.textContent = d.ok ? "Action applied." : (d.error || "Failed.");
  refreshAll();
}

function admSetRole() { admPost("/api/admin/role", { username: document.getElementById("admUser").value.trim(), role: document.getElementById("admRole").value }); }
function admBan() { admPost("/api/admin/ban", { username: document.getElementById("admUser").value.trim(), duration: document.getElementById("admDur").value, reason: document.getElementById("admReason").value.trim() }); }
function admUnban() { admPost("/api/admin/unban", { username: document.getElementById("admUser").value.trim() }); }

function renderServers() {
  const q = document.getElementById("srvSearch").value.trim().toLowerCase();
  const f = document.getElementById("srvFilter").value;
  const list = allServers.filter(s => {
    const fe = s.filtering_enabled !== false;
    if (f === "fe_on" && !fe) return false;
    if (f === "fe_off" && fe) return false;
    if (q && !`${s.name || ""} ${s.motd || ""} ${s.owner || ""} ${s.id || ""}`.toLowerCase().includes(q)) return false;
    return true;
  });
  document.getElementById("serverList").innerHTML = list.length ? list.map(s => {
    const fe = s.filtering_enabled !== false;
    const on = Array.isArray(s.players) ? s.players.length : (Number(s.online ?? s.player_count ?? s.players) || 0);
    const plist = Array.isArray(s.players) && s.players.length ? `<div class="meta" style="margin-top:4px;">Online: ${s.players.map(p => `<span class="r-${esc(p.role)}">${esc(p.username)}</span>`).join(", ")}</div>` : ""; return `<div class="row-item"><div><div class="title">${esc(s.name)}</div><div class="meta">${esc(s.motd || s.owner || "System")} • ID: ${esc(s.id)}</div>${plist}</div><div style="text-align:right;"><div class="pill">${on}/${s.max_players || 30}</div><div class="meta ${fe ? "fe-on" : "fe-off"}">${fe ? "FE: ON" : "FE: OFF"}</div></div></div>`;
  }).join("") : '<div class="meta">No matching servers.</div>';
}

function renderAccounts() {
  const q = document.getElementById("accSearch").value.trim().toLowerCase();
  const f = document.getElementById("accFilter").value;
  const list = allAccounts.filter(a => {
    const staff = ["system", "dev", "admin"].includes(a.role);
    if (f === "staff" && !staff) return false;
    if (f === "player" && a.role !== "player") return false;
    if (f === "banned" && !a.banned) return false;
    if (q && !String(a.username || "").toLowerCase().includes(q)) return false;
    return true;
  });
  document.getElementById("accountList").innerHTML = list.length ? list.map(a => `<div class="row-item"><div><div class="title r-${esc(a.role)}">${esc(a.username)}</div><div class="meta">${a.banned ? '<span class="banned">BANNED</span>' : 'Active'}</div></div><div class="pill r-${esc(a.role)}">${esc(a.role.toUpperCase())}</div></div>`).join("") : '<div class="meta">No matching accounts.</div>';
}

async function refreshAll() {
  const badge = document.getElementById("apiBadge");
  try {
    const [sr, ar] = await Promise.all([fetch(`${API}/api/servers`), fetch(`${API}/api/accounts`)]);
    const sd = await sr.json();
    const ad = await ar.json();
    badge.textContent = "Online";
    badge.className = "badge ok";
    allServers = sd.servers || [];
    allAccounts = ad.accounts || [];
    document.getElementById("stOnline").textContent = allServers.reduce((n, s) => n + (Array.isArray(s.players) ? s.players.length : (Number(s.online ?? s.player_count ?? s.players) || 0)), 0);
    document.getElementById("stServers").textContent = allServers.length;
    document.getElementById("stUsers").textContent = allAccounts.length;
    const staff = allAccounts.filter(a => ["system", "dev", "admin"].includes(a.role)).length;
    document.getElementById("staffCount").textContent = `${staff} staff`;
    renderServers();
    renderAccounts();
  } catch (e) {
    badge.textContent = "Offline";
    badge.className = "badge";
  }
}

syncAuthUI();
refreshAll();
setInterval(refreshAll, 2000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshAll(); });
setInterval(() => { if (session && document.getElementById("dmPeer").value.trim()) loadThread(); }, 4000);
