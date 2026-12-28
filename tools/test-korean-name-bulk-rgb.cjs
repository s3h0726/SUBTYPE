'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const html=fs.readFileSync('reports/korean-names/editor.html','utf8');
for(const id of ['bulk-rgb-bar','bulk-rgb-picker','bulk-rgb-text','bulk-rgb-page','bulk-rgb-results']){
  assert(html.includes('id="'+id+'"'),'Missing bulk RGB control: '+id);
}
assert(html.includes("bulkRgbBar.hidden=!(['lines','services'].includes(file)&&rgb>=0)"),
  'Bulk RGB controls must be available for route and service tables');
assert(html.includes("visible.slice(page*size,(page+1)*size)"),
  'Current-page bulk application must use only the current filtered page');
assert(html.includes("scope==='page'?visible.slice(page*size,(page+1)*size):visible.slice()"),
  'Search-results bulk application must include filtered rows across every page');
assert(html.includes("heads.indexOf('RGB 색상')"),
  'Bulk operation must target the route RGB column, not label RGB');
assert(html.includes('persist();render();'),
  'Bulk changes must persist to the browser draft and refresh the table');
assert(html.includes('if(!confirm(scopeName+'),
  'Bulk changes must require confirmation');
assert(html.includes('/^#[0-9a-f]{6}$/i')&&html.includes('/^#[0-9a-f]{3}$/i'),
  'RGB input must validate #RRGGBB and #RGB values');

const inline=html.split('<script>').slice(1).map(source=>source.split('</script>')[0]).filter(Boolean);
assert(inline.filter(source=>source.includes('bulkRgbBar.hidden')).length===1,'Expected one bulk RGB editor script');
for(const source of inline) new vm.Script(source,{filename:'reports/korean-names/editor.html'});
console.log('PASS: bulk RGB controls, page/search scopes, validation, persistence, and editor JavaScript syntax.');
