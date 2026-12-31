import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {Script} from 'node:vm';
import {minifyJs} from './minify-pages-assets.mjs';
import {splitVenueMap} from './venue-map-split.mjs';

test('venue map and routes isolated; travel analysis and public entry points retained',async()=>{
 const source=readFileSync('app.js','utf8');
 const {app,file,code}=await splitVenueMap(source);
 assert.equal(file,'venue-map.js');
 new Script(app);new Script(code);
 for(const name of ['getVenueEntries','populateVenueMap','decodeRoutePolyline','drawVenueRouteOn','renderVenuesList','highlightVenueMarker'])assert.ok(!app.includes('function '+name+'('),name);
 for(const name of ['renderVenuesView','applyVenueMode','setVenueMode','renderTravelImpactCard','getVenueRouteInfo','renderVenueLeafletMap','renderVenueLeafletMapLarge','openVenueMapModal','closeVenueMapModal','setVenueSort'])assert.ok(app.includes('function '+name+'('),name);
 assert.ok(app.includes(file+'?v='+createHash('sha256').update(code).digest('hex').slice(0,16)));
 const before=await minifyJs(source),after=await minifyJs(app);
 const savings=gzipSync(before).length-gzipSync(after).length;
 assert.ok(savings>0);
 console.log('Venue map initial app bytes saved: '+(Buffer.byteLength(before)-Buffer.byteLength(after))+'; gzip bytes saved: '+savings+'; optional asset bytes: '+Buffer.byteLength(code));
 await assert.rejects(()=>splitVenueMap('bad'));
});

test('current and historical mainland venues resolve to matching road routes and matrix entries', () => {
  const data = readFileSync('data.js', 'utf8');
  const read = (name, body) => JSON.parse(JSON.stringify(new Script(body + '\n;' + name).runInNewContext()));
  const rows = name => read(name, data.match(new RegExp('^const ' + name + ' = \\[.*?^\\];', 'ms'))[0]);
  const matrix = read('venueMatrix', readFileSync('venue-matrix.js', 'utf8'));
  const {port, routes} = read('venueRoutes', readFileSync('venue-routes.js', 'utf8'));
  assert.deepEqual(matrix, JSON.parse(readFileSync('venue-matrix.json', 'utf8')));
  const teams = rows('leagueData');
  const key = v => [v.lat, v.lng].map(n => n.toFixed(5)).join(',');
  const mainland = teams.filter(t => t.nameEn !== 'Chizumulu United FC');
  const grounds = [...mainland, ...mainland.flatMap(t => t.venueHistory || []), ...rows('extraVenues')];
  const keys = new Set(grounds.map(e => key(e.venue)));
  const {points, distanceKm, durationMin} = matrix;
  assert.equal(key(points[0]), key(port));
  assert.equal(points[0].key, 'port');
  assert.equal(points.length, keys.size + 1);
  assert.deepEqual(new Set(points.slice(1).map(p => p.key)), keys);
  assert.deepEqual(new Set(Object.keys(routes)), keys);
  for (const table of [distanceKm, durationMin]) {
    assert.equal(table.length, points.length);
    table.forEach((row, i) => {
      assert.equal(row.length, points.length);
      assert.equal(row[i], 0);
      assert.ok(row.every(v => Number.isFinite(v) && v >= 0));
    });
  }
  points.forEach((p, i) => {
    if (!i) return;
    assert.equal(p.key, key(p));
    const route = routes[p.key];
    assert.ok(route.line.length > 0, p.nameEn);
    assert.equal(route.roadKm, distanceKm[0][i], p.nameEn);
    assert.equal(route.roadMin, durationMin[0][i], p.nameEn);
  });
});
