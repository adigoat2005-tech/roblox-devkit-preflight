// A conservative lexical mask, not a Luau parser. Preserve code positions/newlines.
export function maskLuau(input) {
  let out = '', i = 0;
  const blank = s => s.replace(/[^\r\n]/g, ' ');
  const longOpen = p => { if(input[p]!=='[')return null; let j=p+1; while(input[j]==='=')j++; return input[j]==='['?[input.slice(p,j+1),input.slice(p+1,j)]:null; };
  const longEnd = (p, m) => {
    const close = ']' + m[1] + ']';
    const j = input.indexOf(close, p + m[0].length);
    return j < 0 ? input.length : j + close.length;
  };
  while (i < input.length) {
    if (input.startsWith('--', i)) {
      const m = longOpen(i+2);
      let j; if(m) j=longEnd(i+2,m); else {const n=input.indexOf('\n',i+2), r=input.indexOf('\r',i+2);j=n===-1?r:r===-1?n:Math.min(n,r);}
      if (j < 0) j = input.length;
      out += blank(input.slice(i,j)); i=j; continue;
    }
    const m = input[i]==='[' ? longOpen(i) : null;
    if (m) { const j=longEnd(i,m); out+=blank(input.slice(i,j));i=j;continue; }
    if (["'", '"', '`'].includes(input[i])) {
      const q=input[i]; let j=i+1;
      while(j<input.length && input[j]!==q) {
        if(input[j]==='\\') j+=2; else j++;
      }
      const end=Math.min(j+1,input.length);
      // Retain ordinary quote delimiters so a single literal argument remains identifiable.
      out += q==='`' ? blank(input.slice(i,end)) : q+blank(input.slice(i+1,Math.min(j,input.length)))+(j<input.length?q:'');
      i=end;continue;
    }
    out+=input[i++];
  }
  return out;
}
export function makeLineLookup(source) {
  const starts=[0];for(let i=0;i<source.length;i++)if(source.charCodeAt(i)===10||(source.charCodeAt(i)===13&&source.charCodeAt(i+1)!==10))starts.push(i+1);
  return index=>{let lo=0,hi=starts.length;while(lo+1<hi){const mid=(lo+hi)>>1;if(starts[mid]<=index)lo=mid;else hi=mid;}return lo+1;};
}
