#!/usr/bin/env node
import {scanProject} from '../src/index.js';
import {textReport,htmlReport} from '../src/report.js';
const help=`Usage: rbx-preflight [path/to/default.project.json] [--format text|json|html] [--fail-on error|warning]

Read-only Rojo source checks. Default project: default.project.json.
Exit codes: 0 no matching failures; 1 errors (or warnings with --fail-on warning);
2 invalid arguments, unreadable project root, or incomplete scan without a matching failure.
No Studio execution, external requests, or edits.`;
function parse(args){
 const o={project:'default.project.json',format:'text',failOn:'error'};let positional=false;
 for(let i=0;i<args.length;i++){
  const a=args[i];
  if(a==='--help'||a==='-h')return {help:true};
  if(a==='--format'||a==='--fail-on'){
   const value=args[++i];if(a==='--format'&&['text','json','html'].includes(value))o.format=value;
   else if(a==='--fail-on'&&['error','warning'].includes(value))o.failOn=value;
   else throw Error('Invalid or missing option value.');
  }else if(a.startsWith('-')||positional)throw Error('Unexpected argument.');
  else {o.project=a;positional=true;}
 }
 return o;
}
try{
 const o=parse(process.argv.slice(2));
 if(o.help){console.log(help);}
 else{
  const report=scanProject(o.project);
  console.log(o.format==='json'?JSON.stringify(report,null,2):o.format==='html'?htmlReport(report):textReport(report).trimEnd());
  process.exitCode=report.summary.errors||(o.failOn==='warning'&&report.summary.warnings)?1:report.complete?0:2;
 }
}catch(e){console.error('Preflight could not run. Check the project path or command arguments.\n'+help);process.exitCode=2;}
