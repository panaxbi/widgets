// Temporary preview: expose only the demo component and the XOver runtime.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const listDirectory = process.env.PLACE_GUIDE_LIST_DIR || path.join(os.homedir(), '.neibora-place-guide', 'lists');
const configuredMaps = process.env.IMMERSAL_MAPS_JSON ? JSON.parse(process.env.IMMERSAL_MAPS_JSON) : [
  {id:Number(process.env.IMMERSAL_MAP_ID), name:'SalaSilla', token:process.env.IMMERSAL_MAP_TOKEN}
];
const activeMaps = configuredMaps.filter(({id, token}) => Number.isSafeInteger(id) && id > 0 && token);

function normalizePlace(place) {
  if (typeof place?.name !== 'string' || !place.name.trim() || place.name.length > 100) return null;
  const visual = Number.isSafeInteger(place.map) && place.map > 0 && [place.x, place.y, place.z].every(Number.isFinite);
  const {gps} = place;
  if (gps != null && !(Number.isFinite(gps.latitude) && Math.abs(gps.latitude) <= 90 &&
      Number.isFinite(gps.longitude) && Math.abs(gps.longitude) <= 180 &&
      Number.isFinite(gps.accuracy) && gps.accuracy >= 0 && gps.accuracy <= 100)) return null;
  if (!visual && !gps) return null;
  const result = {name:place.name};
  if (visual) Object.assign(result, {map:place.map,x:place.x,y:place.y,z:place.z});
  if (gps) result.gps = {latitude:gps.latitude,longitude:gps.longitude,accuracy:gps.accuracy};
  return result;
}

function sharedPlaceKey(place) {
  return JSON.stringify(place.map ?
    [place.map, place.x, place.y, place.z, place.name] : [place.name, place.gps.latitude, place.gps.longitude]);
}

async function sharedPlaces(req, res) {
  const reply = (status, data) => {
    res.writeHead(status, {'Content-Type':'application/json', 'Cache-Control':'no-store'});
    res.end(JSON.stringify(data));
  };
  const key = req.headers['x-place-list'];
  if (typeof key !== 'string' || !/^[a-f0-9]{48}$/.test(key)) return reply(401, {});
  const file = path.join(listDirectory, key + '.json');
  try {
    let additions = [];
    if (req.method === 'POST' && req.headers['content-type'] === 'application/json') {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 128000) return reply(413, {});
        chunks.push(chunk);
      }
      try { additions = JSON.parse(Buffer.concat(chunks)); }
      catch { return reply(400, {}); }
      if (!Array.isArray(additions) || additions.length > 500) return reply(400, {});
      additions = additions.map(normalizePlace);
      if (additions.includes(null)) return reply(400, {});
    } else if (req.method !== 'GET') {
      return reply(405, {});
    }

    // Read, merge and replace synchronously so simultaneous devices do not lose entries.
    let existing = [];
    try { existing = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (req.method === 'GET') return reply(200, existing);
    const unique = new Map();
    for (const place of [...additions, ...existing.map(normalizePlace).filter(Boolean)]) {
      const id = sharedPlaceKey(place);
      const prior = unique.get(id);
      if (!prior) unique.set(id, place);
      else if (!prior.gps && place.gps) unique.set(id, {...prior,gps:place.gps});
    }
    if (unique.size > 500) return reply(409, {message:'La lista alcanzó el límite de 500 lugares.'});
    const places = [...unique.values()];
    fs.mkdirSync(listDirectory, {recursive:true});
    fs.writeFileSync(file + '.tmp', JSON.stringify(places), {mode:0o600});
    fs.renameSync(file + '.tmp', file);
    return reply(200, places);
  } catch { return reply(500, {message:'No se pudo acceder a la lista compartida.'}); }
}
const routes = {
  '/': ['demo.html', 'text/html'],
  '/widgets/place-guide/demo.html': ['demo.html', 'text/html'],
  '/widgets/place-guide/demo.js': ['demo.js', 'text/javascript'],
  '/widgets/place-guide/demo-manifest.json': ['demo-manifest.json', 'application/json'],
  '/widgets/place-guide/place-guide.xhtml': ['place-guide.xhtml', 'text/html'],
  '/xover/xo.js': [path.resolve(__dirname, '../..', 'development/xover/xo.js'), 'text/javascript']
};
async function localize(req, res) {
  const reply = (code, data) => {
    res.writeHead(code, {'Content-Type':'application/json', 'Cache-Control':'no-store'});
    res.end(JSON.stringify(data));
  };
  if (req.method === 'GET') return reply(200, activeMaps.map(({id, name}) => ({id, name})));
  if (!activeMaps.length) return reply(503, {message:'Falta configurar el mapa de Immersal de esta casa en el servidor.'});
  if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') return reply(405, {});
  try {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 4000000) return reply(413, {});
      chunks.push(chunk);
    }
    const {b64, fx, fy, ox, oy, expectedMap} = JSON.parse(Buffer.concat(chunks));
    const selected = expectedMap == null ? activeMaps[0] : activeMaps.find(({id}) => id === expectedMap);
    if (!selected) return reply(409, {message:'El mapa de este lugar no está disponible en la demo.'});
    const {id:map, token} = selected;
    if (typeof b64 !== 'string' || !b64.startsWith('iVBOR') || ![fx,fy,ox,oy].every(v => Number.isFinite(v) && v > 0)) return reply(400, {});
    const response = await fetch('https://api.immersal.com/localizeb64', {
      method:'POST', headers:{'Content-Type':'application/json'}, signal:AbortSignal.timeout(20000),
      body:JSON.stringify({token, mapIds:[{id:map}], b64, fx, fy, ox, oy})
    });
    const pose = await response.json();
    if (pose.error === 'auth') return reply(502, {message:'Immersal rechazó el acceso al mapa.'});
    if (!response.ok || pose.success !== true || pose.map !== map) return reply(422, {message:'No se reconoció esta vista. Enfoca detalles fijos de la zona escaneada.'});
    return reply(200, pose);
  } catch { return reply(502, {message:'No se pudo completar la consulta a Immersal.'}); }
}
http.createServer((req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (pathname === '/api/place-guide/localize') return localize(req, res);
  if (pathname === '/api/place-guide/places') return sharedPlaces(req, res);
  if (pathname === '/') { res.writeHead(302, {Location:'/widgets/place-guide/demo.html'}); return res.end(); }
  let route = routes[pathname];
  // Only framework compatibility assets are exposed, never arbitrary workspace files.
  if (!route && pathname.startsWith('/xover/polyfills/')) {
    const root = path.resolve(__dirname, '../../development/xover/polyfills');
    const file = path.resolve(root, decodeURIComponent(pathname.slice('/xover/polyfills/'.length)));
    if (file.startsWith(root + path.sep)) {
      const mime = {'.js':'text/javascript','.wasm':'application/wasm','.json':'application/json'}[path.extname(file)];
      if (mime) route = [file, mime];
    }
  }
  if (!route) { res.writeHead(404); return res.end(); }
  fs.readFile(path.resolve(__dirname, route[0]), (error, data) => {
    res.writeHead(error ? 404 : 200, {'Content-Type':route[1] + '; charset=utf-8', 'Cache-Control':'no-store'});
    res.end(error ? 'Not found' : data);
  });
}).listen(Number(process.env.PLACE_GUIDE_PORT || 8766), '127.0.0.1', () => console.log('Preview ready'));
