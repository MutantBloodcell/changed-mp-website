const API = "https://" + DEFAULT_HOST;
document.getElementById("dlBtn").href = "https://" + "://github.com";

let allServers = [];
let allAccounts = [];

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
}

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
    const on = s.online ?? s.players ?? 0;
    return `<div class="row-item">
      <div><div class="title">${esc(s.name)}</div><div class="meta">${esc(s.motd || s.owner || "System")} • ID: ${esc(s.id)}</div></div>
      <div style="text-align:right;"><div class="pill">${on}/${s.max_players || 30}</div><div class="meta ${fe ? "fe-on" : "fe-off"}">${fe ? "FE: ON" : "FE: OFF"}</div></div>
    </div>`;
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

  document.getElementById("accountList").innerHTML = list.length ? list.map(a => `
    <div class="row-item">
      <div><div class="title r-${esc(a.role)}">${esc(a.username)}</div><div class="meta">${a.banned ? '<span class="banned">BANNED</span>' : 'Active'}</div></div>
      <div class="pill r-${esc(a.role)}">${esc(a.role.toUpperCase())}</div>
    </div>`).join("") : '<div class="meta">No matching accounts.</div>';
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
    document.getElementById("stOnline").textContent = allServers.reduce((n, s) => n + (s.online ?? s.players ?? 0), 0);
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

refreshAll();
setInterval(refreshAll, 5000);
