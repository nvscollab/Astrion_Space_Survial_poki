const a=require("assert");global.window=global;global.matchMedia=()=>({matches:false});
let v='{"coins":"x","owned":5,"selected":"halo"}';global.localStorage={getItem:()=>v,setItem:(k,s)=>v=s};
require(process.cwd()+"/js/storage.js");require(process.cwd()+"/js/progress.js");
const d=ASTRION_SAVE.data;a.strictEqual(d.coins,0);a.deepStrictEqual(d.owned,["pioneer"]);a.strictEqual(d.selected,"pioneer");
ASTRION_PROGRESS.tick(1,{score:9,events:Array(60).fill({type:"break"})});
["daily","daily","rock1","rock1","rock2"].forEach(i=>ASTRION_PROGRESS.claim(i));a.strictEqual(d.coins,200);
a(!ASTRION_SAVE.importText("junk"));a(ASTRION_SAVE.importText(ASTRION_SAVE.exportText()));console.log("progress/save ok");
