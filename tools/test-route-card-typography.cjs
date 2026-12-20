'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const css=fs.readFileSync('css/platform-design.css','utf8');
const html=fs.readFileSync('index.html','utf8');
const needle='css/platform-design.css';
assert.equal(html.split(needle).length,2,'One shared typography stylesheet');
assert.ok(html.indexOf(needle)>html.indexOf('css/native-line-name-fix.css'),'Load after native name override');
let depth=0;for(const ch of css){if(ch==='{')depth++;if(ch==='}'){depth--;assert.ok(depth>=0,'Unmatched }')}}assert.equal(depth,0,'Unbalanced CSS');
const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722};
for(const selector of [/:root\s*\{([^}]+)\}/,/:root\[data-theme="dark"\]\s*\{([^}]+)\}/]){
 const declarations=css.match(selector)?.[1];assert.ok(declarations,'missing semantic theme tokens');
 const values=Object.fromEntries([...declarations.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map(m=>[m[1],m[2]]));
 for(const [foreground,background,minimum] of [['--text-primary','--surface',4.5],['--text-secondary','--surface',4.5],['--text-muted','--surface',4.5],['--text-primary','--surface-selected',4.5],['--on-accent','--accent',4.5],['--border','--surface',3]]){
  assert(values[foreground]&&values[background],`${foreground}/${background} missing`);
  const x=lum(values[foreground]),y=lum(values[background]);assert.ok((Math.max(x,y)+.05)/(Math.min(x,y)+.05)>=minimum,`WCAG contrast: ${foreground}/${background}`);
 }
}
console.log('PASS: shared typography stylesheet order and semantic theme contrast');
