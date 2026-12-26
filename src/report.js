const escaped=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Avoid rendering untrusted filenames as terminal control sequences.
const terminal=s=>String(s).replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
export function textReport(r){
  const {summary:s,counts:c}=r;
  const rows=r.diagnostics.map(d=>`${d.severity.toUpperCase()} ${d.code} — ${terminal(d.file)}${d.line?':'+d.line:''}\n  ${d.message}${d.detail?' ('+terminal(d.detail)+')':''}`);
  return [`Roblox DevKit • Preflight: ${terminal(r.project)}`,
    `Scanned ${c.projects} project(s), ${c.mappedPaths} mapping(s), ${c.scripts} script(s), ${c.models} JSON model(s), ${c.metadata} metadata file(s).`,
    `Explicit SpawnLocations: ${c.explicitSpawns}; opaque model/place files: ${c.opaqueModels}. Runtime spawn locations are not verified.`,
    `${s.errors} error(s) · ${s.warnings} warning(s) · ${s.info} review/info item(s)`,
    r.complete?'Scan coverage complete within the supported scope.':'PARTIAL SCAN — coverage was limited.',
    '',...rows,'','Studio checks still required:',...r.manualChecks.map(x=>'  • '+x),'','Read-only static checks, not a security or publish certification.'].join('\n')+'\n';
}
export function htmlReport(r){
  const s=r.summary,c=r.counts;
  const rows=r.diagnostics.map(d=>`<article class="row"><span class="pill ${d.severity}">${escaped(d.severity.toUpperCase())}</span><div><strong>${escaped(d.code)}</strong><p>${escaped(d.message)}${d.detail?' ('+escaped(d.detail)+')':''}</p><code>${escaped(d.file)}${d.line?':'+d.line:''}</code></div></article>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>Roblox DevKit · Preflight report</title><style>
  *{box-sizing:border-box}body{background:#0d1420;color:#e7edf5;font:15px/1.6 system-ui,sans-serif;margin:0}main{max-width:940px;margin:auto;padding:28px 16px}header{padding:30px;background:linear-gradient(125deg,#192b40,#101924);border:1px solid #324359;border-radius:16px}h1{font-size:clamp(28px,6vw,42px);line-height:1.1;margin:8px 0}h2{margin-top:28px}.eyebrow{color:#9dcbff;font-weight:bold;font-size:12px;letter-spacing:.16em}.muted{color:#adbed2}code{color:#b5cce6;overflow-wrap:anywhere}.metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:16px 0}.metric,.row,.note{background:#152231;border:1px solid #2f4054;border-radius:10px;padding:14px}.metric b{font-size:30px;display:block}.metric span{font-size:13px}.error{color:#ffb2ad}.warning{color:#ffdc9a}.info{color:#a9d7ff}.row{display:flex;gap:12px;margin-top:10px}.row p{margin:4px 0}.row>div{min-width:0;overflow-wrap:anywhere}.pill{font-size:11px;letter-spacing:.05em;font-weight:bold;align-self:start}.note{margin:16px 0}.note ul{padding-left:20px}@media(max-width:500px){header{padding:19px}.metric{padding:9px}.metric b{font-size:26px}.row{display:block}.pill{display:block;margin-bottom:5px}}
  </style></head><body><main><header><div class="eyebrow">ROBLOX DEVKIT / LOCAL REPORT</div><h1>Project Preflight</h1><p><code>${escaped(r.project)}</code></p><p class="muted">${c.projects} project(s) · ${c.mappedPaths} mappings · ${c.scripts} scripts · ${c.models} JSON models · ${c.metadata} metadata files</p><p class="muted">Explicit SpawnLocations: ${c.explicitSpawns} · opaque model/place files: ${c.opaqueModels}. Runtime spawns are not verified.</p></header>
  <div class="metrics"><div class="metric error"><b>${s.errors}</b><span>Errors</span></div><div class="metric warning"><b>${s.warnings}</b><span>Warnings</span></div><div class="metric info"><b>${s.info}</b><span>Review/info</span></div></div>
  <div class="note"><strong>${r.complete?'Supported scan completed':'Partial scan'}</strong><br>Static source checks only. A zero-error report does not establish that the place is secure or ready to publish.</div><h2>Findings</h2>${rows||'<p>No findings within supported checks.</p>'}<div class="note"><strong>Still verify in Roblox Studio</strong><ul>${r.manualChecks.map(x=>'<li>'+escaped(x)+'</li>').join('')}</ul><p>Read-only. No scripts executed. No network requests.</p></div></main></body></html>`;
}
