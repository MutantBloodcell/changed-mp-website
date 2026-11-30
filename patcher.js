const DEFAULT_HOST = "changed-mp-repository" + "." + "onrender.com";
const DEFAULT_DB = "changed-mp-default-" + "rtdb.firebaseio.com";

function setPatchMode(mode) {
  document.getElementById("tabClient").classList.toggle("active", mode === "client");
  document.getElementById("tabConfig").classList.toggle("active", mode === "config");
  document.getElementById("tabServer").classList.toggle("active", mode === "server");
  document.getElementById("clientPane").classList.toggle("hidden", mode !== "client");
  document.getElementById("configPane").classList.toggle("hidden", mode !== "config");
  document.getElementById("serverPane").classList.toggle("hidden", mode !== "server");
  const labels = { client: "Client", config: "Config", server: "Server DB" };
  document.getElementById("modeBadge").textContent = labels[mode] || "Client";
  document.getElementById("patchStatus").textContent = "";
}

function splitHost(raw) {
  const clean = raw.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const dot = clean.indexOf(".");
  if (dot <= 0) return { h: clean, d: "", full: clean };
  return { h: clean.slice(0, dot), d: clean.slice(dot + 1), full: clean };
}

function rewriteConfigSrc(src, hostInput) {
  const { h, d, full } = splitHost(hostInput);
  let out = src;
  let hit = false;
  if (/H\s*=\s*["']changed-mp-repository["']/.test(out)) {
    out = out.replace(/H\s*=\s*["']changed-mp-repository["']/, `H = "${h}"`);
    hit = true;
  }
  if (d && /D\s*=\s*["']onrender\.com["']/.test(out)) {
    out = out.replace(/D\s*=\s*["']onrender\.com["']/, `D = "${d}"`);
    hit = true;
  }
  const rxFull = new RegExp("https?:\/\/" + DEFAULT_HOST.replace(/\./g, "\."), "gi");
  if (rxFull.test(out)) {
    const proto = /^http:\/\//i.test(hostInput.trim()) ? "http://" : "https://";
    out = out.replace(rxFull, proto + full);
    hit = true;
  }
  return { out, hit };
}

async function zlibCodec(bytes, mode) {
  const ds = mode === "inflate"
    ? new DecompressionStream("deflate")
    : new CompressionStream("deflate");
  const w = ds.writable.getWriter();
  w.write(bytes);
  w.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}

function writeFixnum(n) {
  if (n === 0) return;
  if (n > 0 && n < 123) return [n + 5];
  if (n < 0 && n > -124) return [(n - 5) & 0xff];
  const out = [];
  let v = n;
  for (let i = 0; i < 4; i++) {
    out.push(v & 0xff);
    v >>= 8;
    if (n > 0 && v === 0) break;
    if (n < 0 && v === -1 && (out[out.length - 1] & 0x80)) break;
  }
  return [n > 0 ? out.length : (256 - out.length), ...out];
}
async function patchRvdata() {
  const st = document.getElementById("patchStatus");
  const file = document.getElementById("rvFile").files;
  const target = document.getElementById("cmppsUrl").value.trim().replace(/\/+$/, "");
  const cDb = document.getElementById("clientDbUrl").value.trim().replace(/\/+$/, "");

  if (!file) { st.style.color = "var(--red)"; st.textContent = "Select Data/Scripts.rvdata first."; return; }
  if (!/^https?:\/\/[^/]+/i.test(target)) { st.style.color = "var(--red)"; st.textContent = "Enter a valid Server API URL."; return; }
  if (cDb && !/^https?:\/\/[^/]+/i.test(cDb)) { st.style.color = "var(--red)"; st.textContent = "Invalid Database URL."; return; }

  st.style.color = "var(--blue)";
  st.textContent = "Patching Scripts.rvdata...";

  try {
    const raw = new Uint8Array(await file.arrayBuffer());
    if (raw !== 4 || raw !== 8 || raw !== 0x5b) throw new Error("Invalid Scripts.rvdata.");

    let pos = 3;
    const readFix = () => {
      const c = raw[pos++] << 24 >> 24;
      if (c === 0) return 0;
      if (c > 4) return c - 5;
      if (c < -4) return c + 5;
      if (c > 0) { let v = 0; for (let i = 0; i < c; i++) v |= raw[pos++] << (8 * i); return v; }
      let v = -1;
      for (let i = 0; i < -c; i++) { v &= ~(0xff << (8 * i)); v |= raw[pos++] << (8 * i); }
      return v;
    };

    const skip = () => {
      const t = raw[pos++];
      if (t === 0x54 || t === 0x46 || t === 0x30) return;
      if (t === 0x69 || t === 0x3b) { readFix(); return; }
      if (t === 0x3a || t === 0x22) { pos += readFix(); return; }
      if (t === 0x49) { skip(); const c = readFix(); for (let i = 0; i < c * 2; i++) skip(); return; }
      if (t === 0x5b) { const c = readFix(); for (let i = 0; i < c; i++) skip(); return; }
      if (t === 0x7b) { const c = readFix(); for (let i = 0; i < c * 2; i++) skip(); return; }
      throw new Error("Bad tag 0x" + t.toString(16));
    };

    const readStr = () => {
      const t = raw[pos++];
      if (t === 0x22) { const l = readFix(); const b = raw.slice(pos, pos + l); pos += l; return b; }
      if (t === 0x49) { const b = readStr(); const c = readFix(); for (let i = 0; i < c * 2; i++) skip(); return b; }
      throw new Error("Expected String");
    };

    const count = readFix();
    const chunks = [new Uint8Array([4, 8, 0x5b, ...writeFixnum(count)])];
    const dec = new TextDecoder("utf-8", { fatal: false });
    const enc = new TextEncoder();
    let patched = 0;

    for (let i = 0; i < count; i++) {
      const eStart = pos;
      if (raw[pos++] !== 0x5b) throw new Error("Bad entry " + i);
      const tLen = readFix();
      const idStart = pos;
      skip();
      readStr();
      const nameEnd = pos;
      const code = readStr();
      const eEnd = pos;

      let done = false;
      if (code.length > 2) {
        try {
          let src = dec.decode(await zlibCodec(code, "inflate"));
          const rxD = new RegExp("https?:\/\/" + DEFAULT_DB.replace(/\./g, "\."), "gi");
          const cfgRes = rewriteConfigSrc(src, target);
          src = cfgRes.out;
          let hit = cfgRes.hit;
          if (cDb && rxD.test(src)) { src = src.replace(rxD, cDb); hit = true; }
          if (hit) {
            const z = await zlibCodec(enc.encode(src), "deflate");
            chunks.push(new Uint8Array([0x5b, ...writeFixnum(tLen)]));
            chunks.push(raw.slice(idStart, nameEnd));
            chunks.push(new Uint8Array([0x22, ...writeFixnum(z.length)]));
            chunks.push(z);
            patched++;
            done = true;
          }
        } catch (_) {}
      }
      if (!done) chunks.push(raw.slice(eStart, eEnd));
    }

    if (!patched) { st.style.color = "var(--red)"; st.textContent = "Default server URL not found in file."; return; }

    const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
    let off = 0;
    chunks.forEach(c => { out.set(c, off); off += c.length; });

    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([out], { type: "application/octet-stream" }));
    a.download = "Scripts.rvdata";
    a.click();

    st.style.color = "var(--green)";
    st.textContent = `Patched (${patched} script)! Replace Data/Scripts.rvdata.`;
  } catch (e) {
    st.style.color = "var(--red)";
    st.textContent = "Error: " + e.message;
  }
}

async function patchFirebase() {
  const st = document.getElementById("patchStatus");
  const file = document.getElementById("fbFile").files;
  const dbUrl = document.getElementById("dbUrl").value.trim().replace(/\/+$/, "");
  const dbSec = document.getElementById("dbSecret").value.trim();

  if (!file) { st.style.color = "var(--red)"; st.textContent = "Select cmpnet/firebase.rb first."; return; }
  if (!/^https?:\/\/[^/]+/i.test(dbUrl)) { st.style.color = "var(--red)"; st.textContent = "Enter a valid Firebase URL."; return; }

  try {
    let code = await file.text();
    const host = dbUrl.replace(/^https?:\/\//i, "");
    code = code.replace(/FB_H\s*=\s*['"][^'"]+['"]/, `FB_H = '${host.replace(/'/g, "\\'")}'`);
    code = code.replace(/ENV\['FIREBASE_URL'\]/, `(ENV['FIREBASE_URL'] || '${dbUrl.replace(/'/g, "\\'")}')`);
    if (dbSec) code = code.replace(/ENV\['FIREBASE_SECRET'\]/, `(ENV['FIREBASE_SECRET'] || '${dbSec.replace(/'/g, "\\'")}')`);

    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([code], { type: "text/plain" }));
    a.download = "firebase.rb";
    a.click();

    st.style.color = "var(--green)";
    st.textContent = "Patched firebase.rb! Replace cmpnet/firebase.rb on your server.";
  } catch (e) {
    st.style.color = "var(--red)";
    st.textContent = "Error: " + e.message;
  }
}

async function patchConfig() {
  const st = document.getElementById("patchStatus");
  const file = document.getElementById("cfgFile").files[0];
  const hostInput = document.getElementById("cfgHost").value.trim();

  if (!file) { st.style.color = "var(--red)"; st.textContent = "Select Scripts/CMP_Config.rb first."; return; }
  if (!hostInput) { st.style.color = "var(--red)"; st.textContent = "Enter a custom server host or URL."; return; }

  try {
    const src = await file.text();
    const res = rewriteConfigSrc(src, hostInput);
    if (!res.hit) {
      st.style.color = "var(--red)";
      st.textContent = "Default host constants (H / D) not found in CMP_Config.rb.";
      return;
    }

    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([res.out], { type: "text/plain" }));
    a.download = "CMP_Config.rb";
    a.click();

    st.style.color = "var(--green)";
    st.textContent = "Patched CMP_Config.rb! Replace Scripts/CMP_Config.rb and repack.";
  } catch (e) {
    st.style.color = "var(--red)";
    st.textContent = "Error: " + e.message;
  }
}
