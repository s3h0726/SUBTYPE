'use strict';
// Confirm the same TS-BIS company ID against a previously published card in
// this municipality. The caller separately checks route number and both ends.
const wando=[
 ['고금여객',1194,/^(?:[1-5]|[135]-1|1\d|2[0-6])$/],
 ['완도교통',1199,/^(?:10[0-8]|12[0-7]|13[01]|14[1-8]|15[1-5]|201|21[012])$/],
 ['청산여객',1201,/^(301|303)$/],
 ['청산마을버스',1200,/^(311|312|313)$/],
 ['노화교통',1196,/^4(?:0[1-79]|1[01])$/],
 ['보길여객',1196,/^50[1-5]$/],
 ['소안농협',1198,/^(511|521)$/],
 ['금당공영버스',1195,/^531$/],
 ['생일마을버스',1197,/^54[12]$/]
];
function assignment(row,old,current){
 const city=row.adminNm2;
 if(city==='완도군'&&old?.company_id==='343000001'){
  const match=wando.find(([,page,re])=>re.test(row.routeNm));
  if(!match)return;
  const [name,page]=match;
  return {name,operatorId:'kr-wando-'+page+(name==='보길여객'?'-bogil':''),cities:[city],
   region:['jeonnam','전라남도'],url:'https://www.wando.go.kr/wando/sub.cs?m='+page};
 }
 if(city==='하동군'&&old?.company_id==='394000001')return {
  name:'영화여객',cities:[city],region:['gyeongnam','경상남도'],
  url:'https://www.hadong-pti.kr/index.php?mm=road&mp=p2_3&mt=page&cmd=table&tid=1',
  allocation:'https://www.newsis.com/view/NISX20240329_0002680487'};
 if(city==='의령군'&&row.adminId==='389'&&['777','888','999'].includes(row.routeNm))
  return {name:'의령군청',operatorId:'kr-ts-bis-operator-389000003',cities:[city],
   region:['gyeongnam','경상남도'],publicSystem:true,url:'https://www.uiryeong.go.kr/board/view.uiryeong?boardId=BBS_0000080&dataSid=1108700&menuCd=DOM_000000203001005000'};
 if(!['당진시','정읍시','영주시','상주시','봉화군'].includes(city)||!old?.company_id)return;
 const id='kr-ts-bis-operator-'+old.company_id;
 const matches=current.filter(r=>r.municipalityKo===city&&r.operatorId===id);
 if(!matches.length||new Set(matches.map(m=>m.operator.ko)).size!==1)return;
 const ref=matches[0];
 return {name:ref.operator.ko,cities:[city],operatorId:id,region:[ref.regionId,ref.regionKo],
  url:'https://tsbis.kr/api/routes/'+ref.sourceRouteIds[0]+'/timetables',identitySource:ref.id};
}
module.exports={assignment};
