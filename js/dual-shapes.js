/* Optional two-colour stroke presets. Widths are relative to the outside track and never alter geometry. */
(function(root){
 const names=['default','thirds','narrow','wide','dash','five'];
 function widths(shape,outer,center){
   const ratio=({thirds:1/3,narrow:.18,wide:.65,dash:.5,five:.6})[shape];
   return {center:ratio?outer*ratio:center,inner:shape==='five'?outer*.2:0,dashArray:shape==='dash'?'10 10':undefined};
 }
 function gradient(shape,a,b){
   if(shape==='five')return 'linear-gradient(to right,'+a+' 0 20%,'+b+' 20% 40%,'+a+' 40% 60%,'+b+' 60% 80%,'+a+' 80% 100%)';
   const ratio=({thirds:1/3,narrow:.18,wide:.65})[shape]||1/3,l=(1-ratio)*50,r=100-l;
   return 'linear-gradient(to right,'+a+' 0 '+l+'%,'+b+' '+l+'% '+r+'%,'+a+' '+r+'% 100%)';
 }
 root.TRTDualShapes={names,widths,gradient};
})(globalThis);
