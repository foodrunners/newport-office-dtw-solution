import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {assets} from '../02_build/output/assets.ts';

test('district cooling reaches two separate L8 air handlers and individual zone terminals',async()=>{
  assert.ok(existsSync('02_build/output/services.ts'),'Missing Level 8 service topology');
  const {zones,trace}=await import('../02_build/output/services.ts');
  assert.deepEqual(zones.map(z=>z.id),['NW','NE','SW','SE']);
  for(const z of zones){
    const t=trace(z,'cooling');
    const ids=t.steps.map(s=>s.id);
    const ahu=z.id.startsWith('N')?'L08-AHU-N':'L08-AHU';
    assert.deepEqual(ids,['DCS','HX','PUMP','CHW',ahu,`VAV-${z.id}`,`DIF-${z.id}`]);
    assert.equal(t.steps[0].location,undefined,'Do not invent a district plant on the floor');
    assert.ok(assets.some(a=>a.id===ahu && a.x===t.steps[4].location?.[0] && a.z===t.steps[4].location?.[1]));
    assert.equal(t.runs.filter(r=>r.kind==='return'&&r.from===ahu&&r.to==='CHW').length,1);
  }
});

test('switch requests do not feed socket loads and mechanical supply bypasses the tenant meter',async()=>{
  const {zones,trace}=await import('../02_build/output/services.ts');
  for(const z of zones){
    const t=trace(z,'power');
    assert.deepEqual(t.steps.map(s=>s.id),['IN','LV','MTR','L08-DB',`RLY-${z.id}`,`LT-${z.id}`]);
    const incoming=(id:string)=>t.runs.filter(e=>e.to===id).map(e=>e.from);
    assert.deepEqual(incoming(`SO-${z.id}`),['L08-DB']);
    assert.deepEqual(incoming(z.id.startsWith('N')?'L08-AHU-N':'L08-AHU'),['MCC']);
    assert.ok(t.runs.some(e=>e.kind==='local' && e.from===`SW-${z.id}` && e.to===`RLY-${z.id}`));
  }
});

test('BMS is an observation path; the proposed schedule has no telemetry and counts shared points once',async()=>{
  const services=await import('../02_build/output/services.ts');
  for(const z of services.zones){
    const t=services.trace(z,'bms');
    assert.equal(t.steps.at(-1)?.id,'BMS');
    assert.ok(t.runs.length>0 && t.runs.every(e=>e.kind==='data' && e.to==='DDC'));
  }
  const list=services.pointList();
  assert.equal(list.length,new Set(list.map(row=>row.id)).size);
  assert.equal(list.filter(row=>row.label==='Room temperature').length,4);
  assert.equal(list.filter(row=>row.label==='Electrical energy').length,1);
  assert.equal(list.find(row=>row.id==='L08-AHU.FAN_REQ')?.role,'Command echo');
  assert.equal(list.find(row=>row.id==='L08-AHU.FAN_RUN')?.role,'Status');
  assert.ok(list.every(row=>row.state==='Proposed' && row.unit && !('value'in row)));
});

test('zone footprints exclude the diagonal lift core and contain their own devices',async()=>{
  const {zones,layers,trace}=await import('../02_build/output/services.ts');
  for(const zone of zones){
    for(const [i,[x,z]] of zone.area.entries()){
      const [u,v]=zone.area[(i+1)%zone.area.length];
      for(let j=0;j<=100;j++){
        const dx=x+28+(u-x)*j/100,dz=z+1+(v-z)*j/100;
        const a=0.84;
        assert.ok(Math.abs(dx*Math.cos(a)-dz*Math.sin(a))>15 || Math.abs(dx*Math.sin(a)+dz*Math.cos(a))>6.5,`${zone.id} overlaps the lift core`);
      }
    }
    for(const layer of layers){
      const t=trace(zone,layer);
      for(const d of [...t.steps,...t.branches]){
        if(d.scope!==zone.name || !d.location)continue;
        const [x,z]=d.location;
        let inside=false;
        zone.area.forEach(([a,b],i)=>{
          const [c,e]=zone.area[(i+1)%zone.area.length];
          if(b>z!==e>z && x<a+(c-a)*(z-b)/(e-b))inside=!inside;
        });
        assert.ok(inside,`${d.id} not within ${zone.id}`);
      }
    }
  }
});

test('all floor runs remain on the L8 plate, avoiding the void, canopy and terrace',async()=>{
  const {zones,layers,trace}=await import('../02_build/output/services.ts');
  const {plate}=await import('../02_build/output/plans.ts');
  const polygon=plate(8);
  function check(x:number,z:number,label:string){
    let inside=false;
    polygon.forEach(([a,b],i)=>{
      const [c,d]=polygon[(i+1)%polygon.length];
      if(b>z!==d>z && x<a+(c-a)*(z-b)/(d-b))inside=!inside;
    });
    assert.ok(inside,`${label} outside at ${x},${z}`);
  }
  for(const z of zones)for(const layer of layers){
    const t=trace(z,layer);
    const nodes=[...t.steps,...t.branches];
    for(const [x,y] of [...z.area,z.badge])check(x,y,z.id);
    for(const e of t.runs){
      assert.deepEqual(e.path[0],nodes.find(n=>n.id===e.from)?.location);
      assert.deepEqual(e.path.at(-1),nodes.find(n=>n.id===e.to)?.location);
      for(let i=1;i<e.path.length;i++){
        const [x,y]=e.path[i-1],[u,v]=e.path[i];
        for(let j=0;j<=100;j++)check(x+(u-x)*j/100,y+(v-y)*j/100,e.to);
      }
    }
  }
});

test('a trace does not pass beneath another device label or its area stamp',async()=>{
  const {zones,layers,trace}=await import('../02_build/output/services.ts');
  const issues=new Set<string>();
  for(const z of zones)for(const layer of layers){
    const t=trace(z,layer);
    for(const r of t.runs){
      const other=[...t.steps,...t.branches].filter(d=>d.location && d.id!==r.from && d.id!==r.to);
      for(let i=1;i<r.path.length;i++){
        const [a,b]=r.path[i-1],[c,d]=r.path[i];
        for(let j=0;j<=100;j++){
          const x=a+(c-a)*j/100,y=b+(d-b)*j/100;
          if(Math.hypot(x-z.badge[0],y-z.badge[1])<2.15)issues.add(`${r.to} under ${z.id}`);
          for(const device of other){
            if(!device.location)continue;
            const [u,v]=device.location;
            if(Math.abs(x-u)<(device.tag.length>3?3.35:2.35) && Math.abs(y-v)<1.5)issues.add(`${r.from} to ${r.to} under ${device.id}`);
          }
        }
      }
    }
    if(layer==='power'){
      const input=t.runs.find(r=>r.to===`RLY-${z.id}`)?.path;
      const output=t.runs.find(r=>r.to===`LT-${z.id}`)?.path;
      assert.ok(input && output);
      const [x,y]=input[input.length-2], [a,b]=output[0], [u,v]=output[1];
      if((x-a)*(u-a)+(y-b)*(v-b)>0)issues.add(`Relay ${z.id} doubles back over its own feed`);
    }
  }
  assert.deepEqual([...issues],[]);
});

test('cutaway displays exactly the selected floor path and its zonal footprint',async()=>{
  const {trace,zones,layers}=await import('../02_build/output/services.ts');
  const model=await import('../02_build/output/model.ts');
  assert.ok('serviceGroup' in model,'Missing cutaway overlay');
  for(const z of zones)for(const layer of layers){
    const t=trace(z,layer);
    const overlay=model.serviceGroup(t,t.steps[0].id);
    assert.ok(overlay.getObjectByName(`zone-${z.id}`));
    for(const d of [...t.steps,...t.branches])assert.equal(Boolean(overlay.getObjectByName(d.id)),Boolean(d.location));
    for(const run of t.runs)assert.ok(overlay.getObjectByName(`${run.from}/${run.to}`));
  }
});

test('airMarkers wraps negative phases cleanly and fails closed on non-finite phases or short paths',async()=>{
  const {airMarkers}=await import('../02_build/output/services.ts');
  const line: [number, number][] = [[0, 0], [10, 0]];
  assert.deepEqual(airMarkers([], 0), []);
  assert.deepEqual(airMarkers([[0, 0]], 0), []);
  assert.deepEqual(airMarkers(line, Number.NaN), []);
  assert.deepEqual(airMarkers(line, Number.POSITIVE_INFINITY), []);
  const wrapped = airMarkers(line, -2);
  assert.ok(wrapped.length >= 3);
  for (const marker of wrapped) {
    assert.ok(Number.isFinite(marker.x) && Number.isFinite(marker.z) && Number.isFinite(marker.angle));
    assert.ok(marker.x >= 0 && marker.x <= 10, `Expected marker x in [0, 10], got ${marker.x}`);
  }
});
