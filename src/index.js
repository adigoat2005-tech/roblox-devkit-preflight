import fs from 'node:fs';
import path from 'node:path';
import {maskLuau, makeLineLookup} from './lex.js';

const MAX_ENTRIES=20000, MAX_BYTES=2*1024*1024, MAX_DEPTH=100, MAX_DIAGNOSTICS=5000;
const scriptRE=/\.(?:lua|luau)$/;
const initRE=/^init(?:\.(?:server|client))?\.(?:lua|luau)$/;
const skipNames=new Set(['.git','.svn','node_modules','.hg']);
const projectFields=new Set(['$schema','name','tree','servePort','servePlaceIds','blockedPlaceIds','placeId','gameId','serveAddress','serveAllowedHosts','emitLegacyScripts','globIgnorePaths','syncbackRules','syncRules']);
const nodeFields=new Set(['$className','$path','$properties','$attributes','$ignoreUnknownInstances','$id']);
const commonServices=new Set(['Workspace','Lighting','ReplicatedStorage','ReplicatedFirst','ServerScriptService','ServerStorage','StarterGui','StarterPack','StarterPlayer','Teams','SoundService','LocalizationService','TextChatService','HttpService','Players','Chat','TestService','MaterialService','CollectionService','PhysicsService','RunService','DataStoreService','MemoryStoreService','MarketplaceService','TeleportService','BadgeService','MessagingService','GroupService','UserInputService','GuiService','ContextActionService','TweenService','StarterPlayerScripts','StarterCharacterScripts','VoiceChatService']);
const own=(obj,k)=>Object.hasOwn(obj,k);
const isRecord=x=>x!==null && typeof x==='object' && !Array.isArray(x);
const forward=x=>x.split(path.sep).join('/');
const rules={
  PROJECT_JSON:'Project JSON is invalid. Fix JSON syntax.',
  PROJECT_SHAPE:'Rojo requires an instance tree; its optional name must be a string.',
  PROJECT_FIELD:'Project field is not recognized by the tested Rojo version. Check the manifest.',
  PROJECT_OPTION:'A known project option has an invalid type or value.',
  CUSTOM_SYNC_RULES:'Custom Rojo sync rules are not interpreted; source coverage is partial.',
  NODE_SHAPE:'A child in the instance tree must be an object.',
  PATH_TYPE:'Use a relative string or a supported optional path object.',
  OPTIONAL_MISSING:'Optional path is absent; Rojo may intentionally omit it.',
  NODE_DEFINITION:'Instance has no class or mapped path; Rojo might not be able to infer its class.',
  MAPPED_CLASS_CONFLICT:'Explicit class and a mapped non-Folder instance conflict in Rojo.',
  RESERVED_KEY:'Keys starting with $ are reserved by Rojo; review this node.',
  ATTRIBUTE_TYPE:'Attributes must be a JSON object.',
  NODE_OPTION_TYPE:'Instance ID or ignoreUnknownInstances has an invalid type.',
  PROJECT_CYCLE:'Project files refer to one another recursively; remove the cycle.',
  UTF8_INVALID:'File is not valid UTF-8; source was not interpreted.',
  PATH_OUTSIDE:'Path is outside the selected project root; not inspected.',
  PATH_MISSING:'Mapped path does not exist. Restore it or fix the mapping.',
  PATH_UNREADABLE:'Path could not be safely read.',
  SYMLINK_SKIPPED:'Symbolic link or junction was not followed.',
  CLASS_TYPE:'Instance class must be a non-empty string.',
  PROPERTY_TYPE:'Properties must be a JSON object.',
  IGNORE_TYPE:'globIgnorePaths should be an array of strings.',
  NESTED_PROJECT:'Nested Rojo project inspected from its own directory.',
  INIT_CONFLICT:'Multiple init scripts in one folder are ambiguous in Rojo. Keep only one.',
  CASE_COLLISION:'Names differ only in case. Check cross-platform portability.',
  SCRIPT_EXTENSION_CASE:'Uppercase Lua/Luau extension was ignored by Rojo 7.8.1 on Linux; rename to lowercase for portability.',
  INSTANCE_COLLISION:'Multiple source entries may map to the same instance name. Check Rojo output.',
  MODEL_INVALID:'JSON model needs a ClassName and valid child objects.',
  META_INVALID:'Rojo metadata must be an object; check properties/className types.',
  EMPTY_SCRIPT:'Script contains no executable-looking text.',
  WAIT_NO_TIMEOUT:'Review whether this WaitForChild may wait forever; add a timeout where appropriate.',
  REMOTE_HANDLER:'Review server-side input validation, permissions and rate limiting for this handler.',
  DATASTORE_REVIEW:'Review persistence error handling, retries, and server-only access for this async operation.',
  EXTERNAL_REQUIRE:'Review provenance and trust of numeric asset requires before release.',
  DYNAMIC_CODE:'Review dynamic code execution; avoid loading untrusted code.',
  RELATIVE_REQUIRE:'A simple sibling module reference was not found on disk; verify Rojo/Studio mapping.',
  READ_LIMIT:'Entry, depth, or file-size safety limit reached; scan is incomplete.',
  GLOB_UNSUPPORTED:'Ignore pattern could not be processed; review excluded files manually.'
};
const sevRank={error:0,warning:1,info:2};

export function scanProject(projectFile) {
  const absolute=path.resolve(projectFile);
  const root=fs.realpathSync(path.dirname(absolute));
  const rootProject=path.join(root,path.basename(absolute));
  const diagnostics=[], seen=new Set(), scanned=new Set(), folders=new Set(), projects=new Set(), active=new Set();
  const counts={projects:0, mappedPaths:0, scripts:0, models:0, metadata:0, opaqueModels:0, explicitSpawns:0};
  let complete=true, entries=0;
  const inside=p=>{const rel=path.relative(root,p);return rel!== '..' && !rel.startsWith('..'+path.sep) && !path.isAbsolute(rel)};
  const relative=p=>inside(p)?forward(path.relative(root,p))||'.':'(outside project root)';
  function add(code,severity,p,line=null,detail='') {
    if(diagnostics.length>=MAX_DIAGNOSTICS){
      complete=false; const marker='diagnostic-limit';
      if(!seen.has(marker)){seen.add(marker);diagnostics.push({code:'READ_LIMIT',severity:'warning',file:relative(rootProject),message:rules.READ_LIMIT,detail:'diagnostic limit'});}
      return;
    }
    const file=relative(p), k=JSON.stringify([code,file,line,detail]);
    if(seen.has(k)) return;seen.add(k);
    diagnostics.push({code,severity,file,...(line===null?{}:{line}),message:rules[code],...(detail?{detail}: {})});
  }
  // Check every component before opening. Explicitly selected root itself is resolved once.
  function statSafe(p,context=p,required=false,optionalWhere=null) {
    if(!inside(p)){complete=false;add('PATH_OUTSIDE','warning',context);return null;}
    let cur=root;
    try {
      for(const part of path.relative(root,p).split(path.sep).filter(Boolean)){
        cur=path.join(cur,part);const st=fs.lstatSync(cur);
        if(st.isSymbolicLink()){complete=false;add('SYMLINK_SKIPPED','warning',cur);return null;}
      }
      return fs.lstatSync(p);
    }catch(e){
      if(e.code==='ENOENT'||e.code==='ENOTDIR'){if(required)add('PATH_MISSING','error',context,null,relative(p));else if(optionalWhere!==null)add('OPTIONAL_MISSING','info',context,null,optionalWhere);}
      else {complete=false;add('PATH_UNREADABLE','warning',context);}
      return null;
    }
  }
  function readText(p) {
    const s=statSafe(p);
    if(!s||!s.isFile()) return null;
    if(s.size>MAX_BYTES){complete=false;add('READ_LIMIT','warning',p);return null;}
    try {
      const bytes=fs.readFileSync(p);
      try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/^\uFEFF/,'');}
      catch{complete=false;add('UTF8_INVALID','error',p);return null;}
    }catch {complete=false;add('PATH_UNREADABLE','warning',p);return null;}
  }
  function json(p,code,type='error') {
    const t=readText(p);if(t===null)return null;
    try {return {value:JSON.parse(t)};}
    catch {add(code,type,p);return null;}
  }
  function countEntry(p,depth) {
    if(depth>MAX_DEPTH||++entries>MAX_ENTRIES){complete=false;add('READ_LIMIT','warning',rootProject);return false;}
    return true;
  }
  const ignore=(p,patterns,base)=>patterns.some(g=>{
    try{return path.posix.matchesGlob(forward(path.relative(base,p)),g);}
    catch{complete=false;add('GLOB_UNSUPPORTED','warning',rootProject);return false;}
  });
  function scanScript(p) {
    counts.scripts++;
    const source=readText(p);if(source===null)return;
    const mask=maskLuau(source), lineOf=makeLineLookup(mask);
    if(!mask.trim()){add('EMPTY_SCRIPT','info',p);return;}
    const patterns=[
      ['WAIT_NO_TIMEOUT','info',/\bWaitForChild\s*\(\s*(?:"[^"\r\n]*"|'[^'\r\n]*')\s*\)/g],
      ['REMOTE_HANDLER','info',/\.\s*OnServerEvent\s*:\s*(?:Connect|Once|ConnectParallel)\s*\(|\.\s*OnServerInvoke\s*=/g],
      ['DATASTORE_REVIEW','info',/:\s*(?:UpdateAsync|SetAsync|IncrementAsync|RemoveAsync|GetSortedAsync)\s*\(/g],
      ['EXTERNAL_REQUIRE','warning',/\brequire\s*\(\s*\d[\d_]*\s*\)/g],
      ['DYNAMIC_CODE','warning',/\bloadstring\s*\(/g],
    ];
    // Deduplicate repeated review prompts on the same line.
    for(const [code,sev,re] of patterns){for(const m of mask.matchAll(re)){add(code,sev,p,lineOf(m.index));if(diagnostics.length>=MAX_DIAGNOSTICS){add('READ_LIMIT','warning',rootProject,null,'diagnostic limit');break;}}}
    // Limit sibling checks to simple non-init scripts. Dynamic aliases, nested parents
    // and Studio-managed objects are not statically provable; report as review only.
    if(!initRE.test(path.basename(p))){
      const direct=[...mask.matchAll(/\brequire\s*\(\s*script\s*\.\s*Parent\s*\.\s*([A-Za-z_]\w*)\s*\)/g)].map(m=>({name:m[1],index:m.index}));
      for(const m of mask.matchAll(/\brequire\s*\(\s*script\s*\.\s*Parent\s*:\s*WaitForChild\s*\(\s*(?:"[^"\r\n]*"|'[^'\r\n]*')\s*\)\s*\)/g)){
        const original=source.slice(m.index,m.index+m[0].length), name=/WaitForChild\s*\(\s*['"]([A-Za-z_]\w*)['"]/.exec(original)?.[1];
        if(name)direct.push({name,index:m.index});
      }
      const checked=new Map();
      for(const m of direct){
        const name=m.name, parent=path.dirname(p);
        let exists=checked.get(name);
        if(exists===undefined){exists=false;
        for(const ext of ['','.lua','.luau','.model.json','.rbxm','.rbxmx','.json','.toml','.server.lua','.client.lua','.server.luau','.client.luau']){
          if(statSafe(path.join(parent,name+ext))) {exists=true;break;}
        }checked.set(name,exists);}
        if(!exists)add('RELATIVE_REQUIRE','warning',p,lineOf(m.index),name);
        if(diagnostics.length>=MAX_DIAGNOSTICS){add('READ_LIMIT','warning',rootProject,null,'diagnostic limit');break;}
      }
    }
  }
  function validateModel(p) {
    counts.models++;
    const parsed=json(p,'MODEL_INVALID');if(!parsed)return;
    const queue=[parsed.value];let visited=0;
    while(queue.length){
      const n=queue.pop();
      if(++visited>MAX_ENTRIES){add('READ_LIMIT','warning',p);complete=false;return;}
      if(!isRecord(n)||typeof n.ClassName!=='string'||!n.ClassName.trim()||(own(n,'Children')&&!Array.isArray(n.Children))){add('MODEL_INVALID','error',p);continue;}
      if(n.ClassName==='SpawnLocation')counts.explicitSpawns++;
      if(Array.isArray(n.Children))for(const child of n.Children)queue.push(child);
    }
  }
  function validateMeta(p) {
    counts.metadata++;
    const parsed=json(p,'META_INVALID');if(!parsed)return;
    const n=parsed.value;
    if(!isRecord(n)||(own(n,'properties')&&!isRecord(n.properties))||(own(n,'className')&&(typeof n.className!=='string'||!n.className.trim())))add('META_INVALID','error',p);
    else if(n.className==='SpawnLocation')counts.explicitSpawns++;
  }
  function scanFile(p,patterns,base,depth,explicit=false) {
    if(!explicit&&ignore(p,patterns,base))return;
    if(p.endsWith('.project.json')&&active.has(p)){add('PROJECT_CYCLE','error',p);return;}
    if(scanned.has(p))return;
    scanned.add(p);
    const n=path.basename(p);
    if(n.endsWith('.project.json')){loadProject(p,depth+1);return;}
    if(scriptRE.test(n))scanScript(p);
    else if(/\.(?:lua|luau)$/i.test(n))add('SCRIPT_EXTENSION_CASE','warning',p);
    else if(n.endsWith('.model.json'))validateModel(p);
    else if(n.endsWith('.meta.json'))validateMeta(p);
    else if(/\.(?:rbxm|rbxmx|rbxl|rbxlx)$/i.test(n))counts.opaqueModels++;
  }
  function instanceName(n,isDir) {
    if(isDir)return n;
    if(initRE.test(n)||n.endsWith('.meta.json')||n.endsWith('.project.json'))return null;
    if(scriptRE.test(n))return n.replace(/(?:\.(?:server|client))?\.(?:lua|luau)$/,'');
    if(n.endsWith('.model.json'))return n.slice(0,-11);
    if(/\.(?:json|toml|txt|csv|rbxm|rbxmx)$/i.test(n))return n.replace(/\.[^.]+$/,'');
    return null;
  }
  const specialFile=n=>initRE.test(n)||n==='init.meta.json'||n==='default.project.json';
  function scanDir(p,patterns,base,depth,activeProject,explicit=false) {
    if(!explicit&&ignore(p,patterns,base))return;
    const key=p+'\u0000'+base+'\u0000'+JSON.stringify(patterns)+'\u0000'+activeProject;
    if(folders.has(key))return;folders.add(key);
    let list;
    try {list=fs.readdirSync(p,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name,'en'));}
    catch{complete=false;add('PATH_UNREADABLE','warning',p);return;}
    const valid=list.filter(d=>!skipNames.has(d.name)&&(specialFile(d.name)||!ignore(path.join(p,d.name),patterns,base)));
    const nested=valid.find(d=>d.name==='default.project.json'&&d.isFile());
    if(nested && path.join(p,nested.name)!==activeProject){
      add('NESTED_PROJECT','info',path.join(p,nested.name));loadProject(path.join(p,nested.name),depth+1);return;
    }
    const inits=valid.filter(d=>d.isFile()&&initRE.test(d.name));
    if(inits.length>1)add('INIT_CONFLICT','error',p,null,inits.map(d=>d.name).join(', '));
    const byCase=new Map(), byInstance=new Map();
    for(const d of valid){
      const q=path.join(p,d.name);
      if(!countEntry(q,depth))break;
      const c=d.name.toLowerCase();
      if(byCase.has(c)&&byCase.get(c)!==d.name)add('CASE_COLLISION','warning',p,null,byCase.get(c)+' / '+d.name);
      else byCase.set(c,d.name);
      const name=instanceName(d.name,d.isDirectory());
      if(name!==null){if(byInstance.has(name))add('INSTANCE_COLLISION','warning',p,null,byInstance.get(name)+' / '+d.name);else byInstance.set(name,d.name);}
      const st=statSafe(q);if(!st)continue;
      if(st.isDirectory())scanDir(q,patterns,base,depth+1,activeProject);
      else if(st.isFile()&&q!==activeProject){if(q.endsWith('.project.json')&&active.has(q)){add('PROJECT_CYCLE','error',q);}else scanFile(q,patterns,base,depth,specialFile(d.name));}
    }
  }
  function checkMappedClass(q,st,project,where,patterns,base) {
    const conflict=()=>add('MAPPED_CLASS_CONFLICT','error',project,null,where);
    const n=path.basename(q);
    if(st.isFile()&&scriptRE.test(n)){conflict();return;}
    if(st.isFile()&&n.endsWith('.model.json')){
      const t=json(q,'MODEL_INVALID');
      if(t&&isRecord(t.value)&&typeof t.value.ClassName==='string'&&t.value.ClassName!=='Folder')conflict();
      return;
    }
    if(st.isDirectory()){
      let list;
      try{list=fs.readdirSync(q,{withFileTypes:true});}catch{complete=false;add('PATH_UNREADABLE','warning',q);return;}
      const candidates=list.filter(x=>specialFile(x.name)||!ignore(path.join(q,x.name),patterns,base));
      // Nested project overrides other contents. Its class cannot be inferred reliably here.
      if(candidates.some(x=>x.isFile()&&x.name==='default.project.json'&&path.join(q,x.name)!==project))return;
      if(candidates.some(x=>x.isFile()&&initRE.test(x.name))){conflict();return;}
      const meta=path.join(q,'init.meta.json');
      if(candidates.some(x=>x.name==='init.meta.json'&&x.isFile())){
        const t=json(meta,'META_INVALID');
        if(t&&isRecord(t.value)&&typeof t.value.className==='string'&&t.value.className!=='Folder')conflict();
      }
    }
  }
  function loadProject(p,depth=0) {
    if(active.has(p)){add('PROJECT_CYCLE','error',p);return;}
    if(projects.has(p))return;projects.add(p);active.add(p);
    try {
    if(!countEntry(p,depth))return;
    if(!statSafe(p,p,true))return;
    const parsed=json(p,'PROJECT_JSON');if(!parsed){complete=false;return;}
    const doc=parsed.value;
    if(!isRecord(doc)||(doc.name!=null&&typeof doc.name!=='string')||!isRecord(doc.tree)){add('PROJECT_SHAPE','error',p);complete=false;return;}
    counts.projects++;
    for(const k of Object.keys(doc))if(!projectFields.has(k))add('PROJECT_FIELD','warning',p,null,k);
    if((doc.servePort!=null&&(!Number.isInteger(doc.servePort)||doc.servePort<0||doc.servePort>65535))||(doc.emitLegacyScripts!=null&&typeof doc.emitLegacyScripts!=='boolean'))add('PROJECT_OPTION','error',p);
    if(own(doc,'syncRules')&&(!Array.isArray(doc.syncRules)||doc.syncRules.length>0)){complete=false;add('CUSTOM_SYNC_RULES','warning',p);}
    let patterns=own(doc,'globIgnorePaths')?doc.globIgnorePaths:[];
    if(!Array.isArray(patterns)||patterns.some(g=>typeof g!=='string')){add('IGNORE_TYPE','error',p);patterns=[];}
    const base=path.dirname(p), pending=[{node:doc.tree,depth,where:'tree',parentClass:null,name:null,rootNode:true}];
    while(pending.length) {
      const {node,depth:d,where,parentClass,name,rootNode}=pending.pop();
      if(!countEntry(p,d))break;
      if(!isRecord(node)){add('NODE_SHAPE','error',p,null,where);continue;}
      if(node.$className!=null){
        if(typeof node.$className!=='string'||!node.$className.trim())add('CLASS_TYPE','error',p,null,where);
        else if(node.$className==='SpawnLocation')counts.explicitSpawns++;
      }
      if(own(node,'$properties')&&!isRecord(node.$properties))add('PROPERTY_TYPE','error',p,null,where);
      if(own(node,'$attributes')&&!isRecord(node.$attributes))add('ATTRIBUTE_TYPE','error',p,null,where);
      if((node.$id!=null&&typeof node.$id!=='string')||(node.$ignoreUnknownInstances!=null&&typeof node.$ignoreUnknownInstances!=='boolean'))add('NODE_OPTION_TYPE','error',p,null,where);
      if(node.$className==null&&node.$path==null){
        const starterChild=parentClass==='StarterPlayer'&&['StarterPlayerScripts','StarterCharacterScripts'].includes(name);
        if(rootNode||(parentClass&&parentClass!=='DataModel'&&!starterChild))add('NODE_DEFINITION','error',p,null,where);
        else if(!starterChild&&!commonServices.has(name))add('NODE_DEFINITION','warning',p,null,where);
      }
      if(node.$path!=null){
        counts.mappedPaths++;
        const optional=isRecord(node.$path)&&typeof node.$path.optional==='string';
        const raw=optional?node.$path.optional:node.$path;
        if(typeof raw!=='string'||!raw.trim()) {complete=false;add('PATH_TYPE','warning',p,null,where);}
        else {
          if(path.isAbsolute(raw)||path.win32.isAbsolute(raw)){complete=false;add('PATH_OUTSIDE','warning',p,null,where);}
          else{
            const q=path.resolve(base,raw);
            if(!inside(q)){complete=false;add('PATH_OUTSIDE','warning',p,null,where);}
            else{
              const s=statSafe(q,p,!optional,optional?where:null);
              if(!s) { /* missing or symlink was reported, never read outside scope */ }
              else if(s.isDirectory()||s.isFile()){
                if(typeof node.$className==='string'&&node.$className.trim())checkMappedClass(q,s,p,where,patterns,base);
                if(s.isDirectory())scanDir(q,patterns,base,d+1,p,true);else scanFile(q,patterns,base,d+1,true);
              }
              else {complete=false;add('PATH_UNREADABLE','warning',p,null,where);}
            }
          }
        }
      }
      for(const [k,v] of Object.entries(node).reverse())if(!nodeFields.has(k)){
        if(k.startsWith('$'))add('RESERVED_KEY','warning',p,null,where+'.'+k);
        pending.push({node:v,depth:d+1,where:where+'.'+k,parentClass:typeof node.$className==='string'?node.$className:null,name:k,rootNode:false});
      }
    }
    }finally{active.delete(p);}
  }
  loadProject(rootProject);
  diagnostics.sort((a,b)=>sevRank[a.severity]-sevRank[b.severity]||a.file.localeCompare(b.file,'en')||(a.line??0)-(b.line??0)||a.code.localeCompare(b.code,'en')||(a.detail??'').localeCompare(b.detail??'','en'));
  const summary={errors:0,warnings:0,info:0};
  for(const d of diagnostics)summary[d.severity==='error'?'errors':d.severity==='warning'?'warnings':'info']++;
  return {schemaVersion:1,project:path.basename(rootProject),complete,counts,summary,diagnostics,manualChecks:[
    'Run Rojo build and open the generated place in Roblox Studio.',
    'Playtest spawn, respawn, client/server and multiplayer behavior.',
    'Verify remote input validation, permissions, rate limits and DataStore behavior.',
    'Verify asset ownership, experience access, content questionnaire and publishing eligibility.'
  ]};
}

export const RULES=Object.freeze({...rules});
export {textReport, htmlReport} from './report.js';
