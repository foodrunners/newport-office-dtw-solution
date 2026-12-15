import { assets } from './assets.ts';

export type XY=[number,number];
export type Zone={id:'NW'|'NE'|'SW'|'SE'; name:string; area:XY[]; badge:XY; terminal:XY; outlet:XY; sensor:XY};
export const zones:Zone[]=[
  {id:'NW',name:'Bernam west',area:[[-44,-20],[-25,-21],[-25,-15],[-39,0],[-49,1]],badge:[-40,-11],terminal:[-31,-17],outlet:[-40,-17],sensor:[-43,-6]},
  {id:'NE',name:'Bernam east',area:[[-24,-22],[5,-23],[6,-11],[-14.6,-10],[-23,-17.6],[-24,-17]],badge:[-0.4,-13.4],terminal:[-10,-19],outlet:[1,-19],sensor:[-5.7,-15]},
  {id:'SW',name:'Keppel west',area:[[-49,2],[-40,1.6],[-44,6],[-33,16],[-30,12.5],[-26,15],[-26,24],[-48,25],[-52,19]],badge:[-44,21.5],terminal:[-34,17],outlet:[-45,17],sensor:[-45,8]},
  {id:'SE',name:'Keppel east',area:[[-25,11],[-6,10],[3,9],[12,19],[6,22],[-25,24]],badge:[3,19.5],terminal:[-15,15],outlet:[-2,15],sensor:[-8,20]},
];
export const layers=['cooling','power','bms'] as const;
export type Layer=typeof layers[number];
export const lines={water:['Chilled supply','#125ea6'],return:['Water return','#4e86bb'],air:['Supply air','#007469'],electric:['Power','#ae5215'],local:['Switch signal','#8446a9'],data:['BMS signal','#6345a7']} as const;
export type Kind=keyof typeof lines;
type Point=[description:string,role:'Reading'|'Status'|'Command echo'|'Setpoint'|'Counter',unit:string];
export type Device={id:string;tag:string;title:string;note:string;scope:string;location?:XY;points?:Record<string,Point>};
export type Run={from:string;to:string;kind:Kind;path:XY[]};
export type Trace={zone:Zone;layer:Layer;steps:Device[];branches:Device[];runs:Run[]};

function assetPosition(id:string):XY{
  const anchor=assets.find(a=>a.id===id);
  if(!anchor)throw new Error('Unknown L8 reference');
  return [anchor.x,anchor.z];
}
function run(from:Device,to:Device,kind:Kind,...via:XY[]):Run{
  if(!from.location||!to.location)throw new Error('No geometry for off-floor equipment');
  return {from:from.id,to:to.id,kind,path:[from.location,...via,to.location]};
}
const plant='Base building',floor='Level 8',tenant='Tenant fit-out';
const riser:Device={id:'CHW',tag:'CHW',title:'Chilled-water riser',scope:floor,location:[-28,-1],note:'Separate supply and return lines link the building circuit to each coil. Confirm the riser position and metering boundary.',points:{CHWS:['Supply water temperature','Reading','°C'],CHWR:['Return water temperature','Reading','°C'],FLOW:['Water flow','Reading','L/s']}};
const supply:Device[]=[
  {id:'DCS',tag:'DCS',title:'District cooling',scope:'External supply',note:'The brochure specifies 24-hour chilled water. This does not mean the air handlers run continuously. No local chiller is assumed.'},
  {id:'HX',tag:'HX',title:'Heat transfer interface',scope:plant,note:'Proposed heat exchanger boundary. Confirm the primary and secondary circuits and the provider’s thermal meter.',points:{ENERGY:['Delivered cooling energy','Counter','kWh thermal']}},
  {id:'PUMP',tag:'P',title:'Secondary pump',scope:plant,note:'A proposed building pump circulates water to the floor riser. Verify the hydraulic arrangement before assuming pump ownership.',points:{RUN:['Pump run proof','Status','On/off'],DP:['Differential pressure','Reading','kPa']}},
  riser,
];
function airHandler(zone:Zone):Device{
  const north=zone.id.startsWith('N');
  const id=north?'L08-AHU-N':'L08-AHU';
  return {id,tag:north?'AHU-N':'AHU-S',title:`${north?'North':'South'} air handler`,scope:plant,location:assetPosition(id),note:'Pre-cooled fresh air is specified. Mixing with return air, the coil and the fan arrangement are proposed. Compare fan proof with the request.',points:{SAT:['Supply air temperature','Reading','°C'],FAN_REQ:['Fan request','Command echo','On/off'],FAN_RUN:['Fan run proof','Status','On/off'],VALVE:['Coil valve feedback','Reading','%']}};
}
function terminal(z:Zone):Device{
  return {id:`VAV-${z.id}`,tag:'VAV',title:'Variable air volume box',scope:z.name,location:z.terminal,note:'Proposed terminal modulating the air delivered to this zone. Confirm terminal type, actuator and airflow sensor.',points:{FLOW:['Airflow','Reading','L/s'],FLOW_SP:['Airflow target','Setpoint','L/s'],DAMPER:['Damper feedback','Reading','%']}};
}
const meter:Device={id:'MTR',tag:'MTR',title:'Tenant submeter',scope:tenant,location:[-34,-4],note:'Proposed floor meter for lighting and socket loads. Verify coverage, current transformer ratio and interval data. Excludes the mechanical feeder in this study.',points:{KW:['Active power','Reading','kW'],KWH:['Electrical energy','Counter','kWh']}};
const board:Device={id:'L08-DB',tag:'DB',title:'Distribution board',scope:tenant,location:assetPosition('L08-DB'),note:'Separate lighting and socket circuits are proposed. Confirm panel location, protection and circuit schedules.'};
const electrical:Device[]=[
  {id:'IN',tag:'IN',title:'Dual 22 kV intake',scope:'Building intake',note:'Published incoming supply, not the voltage at the office board. The switching arrangement is unknown.'},
  {id:'LV',tag:'LV',title:'Building LV distribution',scope:plant,note:'Proposed transformation to low voltage upstream. Tenant metering and landlord mechanical power branch separately here.'},
  meter,board,
];
// Keep each relay's incoming power, switch input and lamp output distinct.
// These bends provide diagram clearance, not cable routes or lengths.
const circuits:Record<Zone['id'],{switchAt:XY;socket:XY;feed:XY[];socketFeed:XY[]}>= {
  NW:{switchAt:[-25.5,-15.5],socket:[-46,-8],feed:[[-31,-13]],socketFeed:[[-40,-7]]},
  NE:{switchAt:[-6,-15],socket:[4.5,-14],feed:[[-34,-19]],socketFeed:[[-37,-18],[-34,-21],[-21,-22.5],[4.5,-22.5]]},
  SW:{switchAt:[-34,22],socket:[-46,10],feed:[[-39,-5],[-39,9],[-34,12]],socketFeed:[[-45,-10]]},
  SE:{switchAt:[-15,19.5],socket:[-4,20],feed:[[-39,-5],[-39,10],[-34,15]],socketFeed:[[-41,-4],[-41,12],[-31,22.5],[-4,22.5]]},
};
function power(zone:Zone,ahu:Device):Trace{
  const {switchAt,socket,feed,socketFeed}=circuits[zone.id];
  const relay:Device={id:`RLY-${zone.id}`,tag:'RLY',title:'Lighting relay',scope:tenant,location:zone.terminal,note:'A local switch requests the relay. Its contact feedback is not proof of delivered illumination.',points:{FB:['Relay contact feedback','Status','Open/closed']}};
  const lights:Device={id:`LT-${zone.id}`,tag:'LT',title:'Lighting group',scope:zone.name,location:zone.outlet,note:'Representative luminaires only. The brochure’s 500 lux average is a design reference, not a measured value.'};
  const sw:Device={id:`SW-${zone.id}`,tag:'LS',title:'Local switch',scope:zone.name,location:switchAt,note:'Local input to the relay. No remote BMS switching is assumed.'};
  const outlets:Device={id:`SO-${zone.id}`,tag:'SO',title:'Socket outlets',scope:zone.name,location:socket,note:'Independent branch from the tenant board. Verify outlet grouping and tenant loads.'};
  const motor:Device={id:'MCC',tag:'MCC',title:'Mechanical board',scope:plant,location:[-25,-5],note:'A separate landlord feeder from the LV distribution supplies the AHU fan, not the tenant submeter.'};
  const mechanical:XY[]=zone.id.startsWith('N')?[[-19,-12]]:[[-34,5],[-30,11.6]];
  return {zone,layer:'power',steps:[...electrical,relay,lights],branches:[sw,outlets,motor,ahu],runs:[run(meter,board,'electric'),run(board,relay,'electric',...feed),run(relay,lights,'electric'),run(sw,relay,'local'),run(board,outlets,'electric',...socketFeed),run(motor,ahu,'electric',...mechanical)]};
}
function signals(zone:Zone,ahu:Device,vav:Device):Trace{
  const sensor:Device={id:zone.id==='SE'?'L08-IAQ':`IAQ-${zone.id}`,tag:'IAQ',title:'Zone air sensor',scope:zone.name,location:zone.id==='SE'?assetPosition('L08-IAQ'):zone.sensor,note:'Proposed temperature, humidity and carbon dioxide monitoring. Verify placement, calibration and units for this area.',points:{TEMP:['Room temperature','Reading','°C'],RH:['Relative humidity','Reading','% RH'],CO2:['Carbon dioxide','Reading','ppm']}};
  const controller:Device={id:'DDC',tag:'DDC',title:'Floor controller',scope:floor,location:[-33,3],note:'Candidate direct digital controller. Dashed lines show logical observations, not network cabling. Confirm which signals reach the head end.',points:{COMMS:['Controller communications','Status','Available/lost']}};
  const bms:Device={id:'BMS',tag:'BMS',title:'Supervisory BMS',scope:plant,note:'Integrated monitoring is specified. Point visibility, history, update frequency and access rights are unverified. No control path.'};
  const north=zone.id.startsWith('N'),west=zone.id.endsWith('W');
  const via:XY[]=north?[[-26,-12]]:[[-30,12]];
  const sensorPath:XY[]=west?[[-39,zone.sensor[1]]]:north?[[-19,-15],[-30,-4]]:[[-27,20],[-36,10]];
  const terminalPath:XY[]=north?[[-29,zone.terminal[1]],[-29,-4]]:[[-36,zone.terminal[1]]];
  return {zone,layer:'bms',steps:[sensor,controller,bms],branches:[vav,ahu,meter],runs:[run(sensor,controller,'data',...sensorPath),run(vav,controller,'data',...terminalPath),run(ahu,controller,'data',...via),run(meter,controller,'data')]};
}
export function pointList(){
  const devices=new Map<string,Device>();
  for(const zone of zones)for(const layer of layers){
    const {steps,branches}=trace(zone,layer);
    for(const device of [...steps,...branches])devices.set(device.id,device);
  }
  return Array.from(devices.values()).flatMap(d=>Object.entries(d.points??{}).map(([key,[label,role,unit]])=>({id:`${d.id}.${key}`,device:d.title,scope:d.scope,label,role,unit,state:'Proposed'})));
}
export function formatPointScheduleCsv(rows = pointList()): string {
  const encode = (fields: readonly string[]) => fields.map((s) => `"${s.replaceAll('"', '""')}"`).join(",");
  const headers = ["id", "device", "scope", "label", "role", "unit", "state"];
  return [
    encode(headers),
    ...rows.map((item) => encode([item.id, item.device, item.scope, item.label, item.role, item.unit, item.state])),
  ].join("\r\n");
}
export function trace(zone:Zone,layer:Layer):Trace{
  const ahu=airHandler(zone),vav=terminal(zone);
  if(layer==='power')return power(zone,ahu);
  if(layer==='bms')return signals(zone,ahu,vav);
  const north=zone.id.startsWith('N');
  const diffuser:Device={id:`DIF-${zone.id}`,tag:'DIF',title:'Supply diffusers',scope:zone.name,location:zone.outlet,note:'Representative outlet group, not a count or a duct sizing calculation. Confirm against the reflected ceiling plan.'};
  const feed:XY[]=north?[[-21,-10]]:[[-33,5],[-29,11.6]];
  const back:XY[]=north?[[-18.7,-8.3],[-25.2,0.3]]:[[-30,13.6],[-36,4.5],[-32,0]];
  return {zone,layer,steps:[...supply,ahu,vav,diffuser],branches:[],runs:[run(riser,ahu,'water',...feed),run(ahu,riser,'return',...back),run(ahu,vav,'air',[north?-12:-26,zone.terminal[1]]),run(vav,diffuser,'air')]};
}
// Join only the selected supply duct. Water return is not return air.
export function supplyPath(route: Trace) {
  if (route.layer !== "cooling") return;
  const ducts = route.runs.filter((r) => r.kind === "air");
  const [feed, delivery] = ducts;
  if (ducts.length !== 2 || feed.to !== delivery.from) return;
  const ahu = route.steps.find((d) => d.id === feed.from);
  if (!ahu || feed.to !== `VAV-${route.zone.id}` || delivery.to !== `DIF-${route.zone.id}`) return;
  return {
    source: ahu.tag, terminal: feed.to, outlet: delivery.to,
    points: [...feed.path, ...delivery.path.slice(1)],
  };
}

// Equal distances along the polyline, not equal times per segment. One
// illustrative phase drives both renderers; this is not a flow rate.
export function airMarkers(points: XY[], phase: number) {
  if (!Number.isFinite(phase) || points.length < 2) return [];
  let length = 0;
  const spans = points.slice(1).map(([u, v], i) => {
    const [x, z] = points[i];
    const start = length;
    length += Math.hypot(u - x, v - z);
    return { x, z, start, end: length, angle: Math.atan2(v - z, u - x) };
  });
  if (!Number.isFinite(length) || length <= 0) return [];
  const normalizedPhase = ((phase % length) + length) % length;
  const count = Math.max(3, Math.round(length / 4.5));
  return Array.from({ length: count }, (_, i) => {
    const at = (normalizedPhase + (i * length) / count) % length;
    const span = spans.find((s) => at < s.end) ?? spans[spans.length - 1];
    const d = at - span.start;
    return { x: span.x + d * Math.cos(span.angle), z: span.z + d * Math.sin(span.angle), angle: span.angle };
  });
}

export function deviceOn(route: Trace, deviceId?: string) {
  const { layer } = route;
  const preferred = layer === "cooling" ? route.steps.find((d) => d.tag.startsWith("AHU")) : layer === "power" ? route.steps.find((d) => d.id === "L08-DB") : undefined;
  return [...route.steps, ...route.branches].find((d) => d.id === deviceId) ?? preferred ?? route.steps[0];
}
