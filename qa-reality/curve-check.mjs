// Independent check of coaster control-point geometry (no spline math needed).
// Three.js centripetal Catmull-Rom passes through control points, so control-point
// geometry bounds what the curve can do locally; used to sanity-check claims:
//  - cantilever beyond island edge (world r > 42, ISLE_R=42)
//  - loop top ~20m local (claim: highest point 30.1m world = 20.07*1.5)
//  - dive below island (-8m world claim)
//  - pillar-skip threshold hardcoded 40 vs ISLE_R 42
const P = [
  [4,1.6,8],[2,2.0,10.5],[-2,3.4,10.5],[-6,7,9],[-9,12,6.5],
  [-10.5,17,3],[-10,20,0],
  [-8.5,19,-2.5],[-6,13,-4.5],[-3.5,6.5,-5],[-1.5,3.2,-4.5],
  [1.5,2.6,-4],[4.2,3.6,-4],[5.6,6,-4],[5.9,8.2,-4],
  [5.6,10.4,-4],[4.2,12.8,-4],[1.5,13.6,-4],[-1.2,12.8,-4],
  [-2.6,10.4,-4],[-2.9,8.2,-3.6],[-1.2,4.6,-3.2],[1.5,3.0,-2.8],
  [0,2.6,-2.6],[-3,2.4,-4.2],[-6,2.6,-6],
  [-9.5,3.2,-7.5],[-12.5,2.0,-9],[-15,-1.5,-10.5],[-17.5,-4.5,-12],
  [-19,-5.5,-14.5],[-19.5,-5,-17.5],[-18,-4,-20],[-15.5,-2.5,-21],
  [-13,-1,-19.5],[-11.5,0.5,-17],
  [-10.5,2.5,-14.5],[-9.5,5.5,-12],[-8,3.0,-9.5],[-7,6.0,-7],
  [-7.5,3.2,-4.5],[-9,5.5,-2.5],
  [-10.5,4.0,0],[-11,2.6,3],[-9.5,2.0,5.5],[-6.5,1.8,7],
  [-2.5,1.7,7.5],[1.5,1.6,7.8],
];
const SCALE = 1.5, OFFX = -20, OFFZ = -10, ISLE_R = 42, SKIP_R = 40;
let maxR = 0, maxLY = -1e9, minWY = 1e9;
const cant = [], gap4042 = [];
P.forEach((p, i) => {
  const wx = p[0] * SCALE + OFFX, wz = p[2] * SCALE + OFFZ, wy = p[1] * SCALE;
  const r = Math.hypot(wx, wz);
  if (r > maxR) maxR = r;
  if (p[1] > maxLY) maxLY = p[1];
  if (wy < minWY) minWY = wy;
  if (r > ISLE_R) cant.push(`#${i} r=${r.toFixed(1)} y=${wy.toFixed(1)}`);
  if (r > SKIP_R && r <= ISLE_R) gap4042.push(`#${i} r=${r.toFixed(1)} y=${wy.toFixed(1)}`);
});
console.log('n control points:', P.length);
console.log('max control world radius:', maxR.toFixed(2), '| ISLE_R:', ISLE_R);
console.log('loop-top local y max:', maxLY, '=> world', (maxLY * SCALE).toFixed(2), '(claim 30.1)');
console.log('min control world y:', minWY.toFixed(2), '(claim dive to -8)');
console.log('cantilever pts (world r>42):', cant.join(' ; '));
console.log('pts r in (40,42] -> pillar skipped by hardcoded 40 though over island:', gap4042.join(' ; ') || 'none');
// loop plane sanity: loop pts idx 11..22 all z≈-4..-2.8, x 1.5±4.4, y 2.6..13.6
const loop = P.slice(11, 23);
console.log('loop local bbox x:', Math.min(...loop.map(p=>p[0])).toFixed(1), Math.max(...loop.map(p=>p[0])).toFixed(1),
  'y:', Math.min(...loop.map(p=>p[1])).toFixed(1), Math.max(...loop.map(p=>p[1])).toFixed(1),
  'z:', Math.min(...loop.map(p=>p[2])).toFixed(1), Math.max(...loop.map(p=>p[2])).toFixed(1));
// train speed at station (code model): v=sqrt(V_MIN^2+2*G*max(0,H_REF-y)), y local
const V_MIN=7.5, G=18.2, H_REF=30;
for (const y of [1.6, 20.07, -5.5]) console.log(`speed at local y=${y}:`, Math.sqrt(V_MIN*V_MIN + 2*G*Math.max(0,H_REF-y)).toFixed(1), 'local u/s =>', (Math.sqrt(V_MIN*V_MIN + 2*G*Math.max(0,H_REF-y))*SCALE).toFixed(1), 'world m/s');
