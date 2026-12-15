const locator = document.getElementById('locator');
window.addEventListener('pagehide', () => locator.stopGuide?.());

const locParams = new URLSearchParams(location.hash.slice(1));
const locations = {casa:'Casa',teatro:'Teatro',cantabria:'Cantabria',andalucia:'Andalucía'};
const requestedLocation = locParams.has('cantabria') ? 'cantabria' : new URL(location.href).searchParams.get('locacion');
const currentLocation = Object.hasOwn(locations, requestedLocation) ? requestedLocation : 'casa';
const currentUrl = new URL(location.href);
if (currentLocation === 'cantabria' && currentUrl.searchParams.get('tarea') === 'calibrar') {
  currentUrl.searchParams.delete('tarea');
  currentUrl.searchParams.set('mode','calibracion');
  history.replaceState(null, '', currentUrl.href);
}
const calibrationOnly = currentLocation === 'cantabria' && currentUrl.searchParams.get('mode') === 'calibracion';
document.getElementById('location-title').textContent = 'Lugares · ' + locations[currentLocation];
for (const [id, name] of Object.entries(locations)) {
  const link = document.createElement('a');
  link.textContent = name;
  const url = new URL(location.href);
  url.searchParams.set('locacion', id);
  url.hash = '';
  link.href = url.href;
  if (id === currentLocation) link.setAttribute('aria-current','page');
  document.getElementById('location-nav').append(link);
}
if (calibrationOnly) {
  document.getElementById('location-title').textContent = 'Calibración de Cantabria';
  document.getElementById('location-nav').hidden = true;
  locator.hidden = true;
}

(() => {
  const params = locParams;
  const ticket = params.has('place') || params.has('chair');
  const raw = params.get('cantabria') || (currentLocation === 'cantabria' && !ticket ? 'setup' : null);
  if (!raw) return;
  const get = id => document.getElementById(id);
  const panel = get('cantabria'), svg = get('cantabria-plan');
  panel.hidden = false;
  const viewport = get('plan-viewport');
  const zoomSteps = [1,1.5,2,3,4];
  let zoomStep = 0;
  function setPlanZoom(next) {
    const previousWidth = svg.getBoundingClientRect().width;
    const centerX = (viewport.scrollLeft + viewport.clientWidth / 2) / previousWidth;
    const centerY = (viewport.scrollTop + viewport.clientHeight / 2) / previousWidth;
    zoomStep = Math.max(0, Math.min(zoomSteps.length - 1, next));
    svg.style.width = zoomSteps[zoomStep] * 100 + '%';
    svg.style.maxWidth = zoomStep ? 'none' : 'calc(65vh * 1.39475)';
    svg.style.marginInline = zoomStep ? '0' : 'auto';
    const updatedWidth = svg.getBoundingClientRect().width;
    viewport.scrollLeft = zoomStep ? centerX * updatedWidth - viewport.clientWidth / 2 : 0;
    viewport.scrollTop = zoomStep ? centerY * updatedWidth - viewport.clientHeight / 2 : 0;
    get('plan-zoom-out').disabled = zoomStep === 0;
    get('plan-fit').disabled = zoomStep === 0;
    get('plan-zoom-in').disabled = zoomStep === zoomSteps.length - 1;
    get('plan-pan-hint').textContent = zoomStep ?
      'Desliza el mapa con el dedo para moverte. Pulsa Ver todo para volver al plano completo.' :
      'Pulsa + para acercarte. Después podrás deslizar el mapa con el dedo.';
  }
  get('plan-zoom-out').onclick = () => setPlanZoom(zoomStep - 1);
  get('plan-zoom-in').onclick = () => setPlanZoom(zoomStep + 1);
  get('plan-fit').onclick = () => setPlanZoom(0);
  setPlanZoom(0);
  const shapes = JSON.parse(get('cantabria-shapes').textContent);
  const width = 1809, height = 1297;
  const pointOnPlan = point => Array.isArray(point) && point.length === 2 &&
    Number.isFinite(point[0]) && point[0] >= 0 && point[0] <= width &&
    Number.isFinite(point[1]) && point[1] >= 0 && point[1] <= height;
  const validControl = control => Array.isArray(control) && control.length === 5 &&
    pointOnPlan(control.slice(0, 2)) && control.slice(2).every(Number.isFinite) &&
    Math.abs(control[2]) < 85 && Math.abs(control[3]) <= 180 && control[4] >= 0 && control[4] <= 15;
  const stateKey = 'neibora.cantabria.calibration.v1';
  let data;
  try { data = JSON.parse(raw === 'setup' && !ticket ? localStorage.getItem(stateKey) || '{}' : raw); }
  catch { data = {}; }
  let controls = Array.isArray(data?.controls) ? data.controls.filter(validControl).slice(0, 4) : [];
  const references = [
    {point:[166,219], label:'Entrada · esquina del jardín', detail:'Frente a la caseta, del lado de la primera fila de casas. Colócate en la esquina de la banqueta donde termina el jardín triangular.'},
    {point:[172,988], label:'Vuelta junto al área verde · esquina exterior', detail:'En la vuelta al pie del área verde y la alberca, usa la banqueta del lado de las casas, frente a la esquina del jardín. La marca está en la esquina exterior.'},
    {point:[1473,1176], label:'Vuelta del fondo · esquina exterior', detail:'En el extremo opuesto a la caseta, donde se juntan la calle del fondo y la calle de abajo en el plano. Usa la esquina de la banqueta del lado exterior.'},
    {point:[519,676], label:'Cruce peatonal junto a la alberca', detail:'Párate en el extremo del paso peatonal que toca el área verde, junto al cruce de las dos calles, sobre la banqueta.'}
  ];
  let target = pointOnPlan(data?.target) ? data.target : null;
  let selected = typeof data?.area === 'string' && Object.hasOwn(shapes, data.area) ? data.area : null;
  const preset = !controls.length || controls.every((sample, index) =>
    references[index].point.every((value, axis) => value === sample[axis]));
  let picked = !ticket && preset ? references[controls.length]?.point || null : null, busy = false;
  const field = get('field-controls');
  field.hidden = ticket;
  const modeButton = get('plan-mode');
  modeButton.hidden = ticket;
  modeButton.textContent = calibrationOnly ? 'Salir de calibración' : 'Calibrar mapa';
  modeButton.onclick = () => {
    const url = new URL(location.href);
    if (calibrationOnly) url.searchParams.delete('mode');
    else url.searchParams.set('mode','calibracion');
    // Keep incoming and newly recorded references when changing views.
    if (controls.length) url.hash = new URLSearchParams({cantabria:JSON.stringify({controls,area:selected,target})});
    location.assign(url.href);
  };
  get('plan-instructions').textContent = ticket
    ? 'Verde: destino. Azul: ubicación GPS aproximada y su margen. La cámara te ayuda a identificar el punto exacto si se registró.'
    : !calibrationOnly ? 'El punto azul muestra tu ubicación. Si estás fuera del plano, la flecha indica hacia qué lado.' :
      preset ? 'Visita las marcas 1 a 4 en orden. El centro del círculo indica dónde medir. Las primeras tres ajustan el plano y la cuarta comprueba el error.' :
      'De pie en una referencia visible y accesible, toca ese mismo punto en el plano y guarda su GPS. Usa tres referencias separadas y una cuarta para comprobar.';
  const choice = get('plan-area-choice');
  choice.replaceChildren(new Option('Selecciona el destino', ''), ...Object.keys(shapes).map(key =>
    new Option(key.startsWith('lote_') ? 'Lote del plano ' + key.slice(5) : 'Zona de estacionamiento ' + key.split('_').at(-1), key)));
  if (selected) choice.value = selected;

  function affine(a, b, c, values) {
    const [dx1,dy1] = [b[0]-a[0], b[1]-a[1]];
    const [dx2,dy2] = [c[0]-a[0], c[1]-a[1]];
    const det = dx1*dy2-dx2*dy1;
    if (Math.abs(det) < 15000) throw Error('Las tres referencias están muy juntas o casi en línea. Sepáralas por la zona.');
    const d1 = values[1]-values[0], d2 = values[2]-values[0];
    const x = (d1*dy2-d2*dy1)/det, y = (dx1*d2-dx2*d1)/det;
    return [x,y,values[0]-x*a[0]-y*a[1]];
  }
  function calibration(points) {
    if (points.length < 3) return null;
    const [a,b,c,check] = points;
    const metersPerDegree = 111195;
    const eastScale = metersPerDegree * Math.cos(a[2]*Math.PI/180);
    const east = affine(a,b,c,[a,b,c].map(row => (row[3]-a[3])*eastScale));
    const north = affine(a,b,c,[a,b,c].map(row => (row[2]-a[2])*metersPerDegree));
    const det = east[0]*north[1]-east[1]*north[0];
    if (Math.abs(det) < 1e-6) throw Error('Los GPS quedaron casi en línea. Repite los puntos separados.');
    const toMeters = ([x,y]) => [east[0]*x+east[1]*y+east[2],north[0]*x+north[1]*y+north[2]];
    const fitAccuracy = Math.max(a[4],b[4],c[4]);
    let error = null;
    if (check) {
      const [e,n] = toMeters(check);
      error = Math.hypot(e-(check[3]-a[3])*eastScale,n-(check[2]-a[2])*metersPerDegree);
    }
    return {
      error, fitAccuracy, verified:check && error <= Math.max(8, fitAccuracy + check[4]),
      toGps(point) {
        const [e,n] = toMeters(point);
        return {latitude:a[2]+n/metersPerDegree,longitude:a[3]+e/eastScale,accuracy:Math.max(fitAccuracy,error || 0)};
      },
      toPlan({latitude,longitude}) {
        const e = (longitude-a[3])*eastScale-east[2], n = (latitude-a[2])*metersPerDegree-north[2];
        return [(north[1]*e-east[1]*n)/det,(-north[0]*e+east[0]*n)/det];
      },
      // The inverse linear part turns a circle in meters into an ellipse on the image.
      inverse:[north[1]/det,-north[0]/det,-east[1]/det,east[0]/det]
    };
  }
  let fit, positionWatch = null, autoTrackingChecked = false;
  const trackButton = get('track-plan');
  function stopPlanTracking() {
    if (positionWatch == null) return;
    navigator.geolocation.clearWatch(positionWatch);
    positionWatch = null;
    trackButton.textContent = 'Ver mi ubicación en el mapa';
    putPoint('plan-user', null);
    get('plan-accuracy').setAttribute('visibility','hidden');
    get('plan-edge').setAttribute('visibility','hidden');
    get('plan-position').hidden = true;
  }
  function containsPoint(polygon, [x,y]) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const [xi,yi] = polygon[i], [xj,yj] = polygon[j];
      if ((yi > y) !== (yj > y) && x < (xj-xi)*(y-yi)/(yj-yi)+xi) inside = !inside;
    }
    return inside;
  }
  window.cantabriaPlanFor = gps => {
    if (!fit?.verified) return null;
    const point = fit.toPlan(gps);
    if (!pointOnPlan(point)) return null;
    const area = Object.keys(shapes).find(id => containsPoint(shapes[id], point));
    return {controls,target:point,area};
  };
  function putPoint(id, point) {
    const marker = get(id);
    marker.setAttribute('visibility', point ? 'visible' : 'hidden');
    if (point) {
      marker.setAttribute('cx',point[0]);
      marker.setAttribute('cy',point[1]);
    }
  }
  function render() {
    fit = null;
    let message;
    try {
      fit = calibration(controls);
      if (fit?.error != null) {
        message = 'Diferencia en la cuarta referencia: ' + Math.round(fit.error) + ' m. ' +
          (fit.verified ? 'Calibración apta para la prueba.' : 'Repite las referencias antes de guiar.');
      } else message = controls.length < 3 ? 'Referencias guardadas: ' + controls.length + ' de 3.' :
        'Tres referencias guardadas. Añade la cuarta para comprobar la calibración.';
    } catch (error) { message = error.message; }
    get('calibration-status').textContent = calibrationOnly || fit?.verified ? message :
      'Pulsa Calibrar mapa para registrar o revisar las referencias.';
    trackButton.hidden = ticket || !fit?.verified;
    if (trackButton.hidden) stopPlanTracking();
    else if (!autoTrackingChecked && navigator.permissions?.query) {
      autoTrackingChecked = true;
      navigator.permissions.query({name:'geolocation'}).then(permission => {
        if (permission.state === 'granted' && !trackButton.hidden && positionWatch == null) startPlanTracking();
      }).catch(() => {});
    }
    get('plan-destination').hidden = calibrationOnly || !fit?.verified;
    get('calibration-share').hidden = controls.length !== 4;
    get('calibration-keep').hidden = calibrationOnly || ticket || raw === 'setup' || !fit?.verified;
    get('sample-gps').hidden = !calibrationOnly;
    get('sample-gps').disabled = !picked || busy || controls.length === 4;
    const next = calibrationOnly && !ticket && preset ? references[controls.length] : null;
    get('reference-next').hidden = !next;
    get('reference-next').textContent = next ? 'Punto ' + (controls.length + 1) + ' · ' + next.label + '. ' + next.detail : '';
    get('undo-sample').hidden = !calibrationOnly || !controls.length;
    const marks = get('plan-controls');
    marks.replaceChildren();
    if (calibrationOnly && !ticket) (preset ? references.map(ref => ref.point) : controls).forEach(([x,y],index) => {
      if (preset) {
        const pin = document.createElementNS(svg.namespaceURI,'circle');
        pin.setAttribute('cx',x); pin.setAttribute('cy',y); pin.setAttribute('r',17);
        pin.setAttribute('fill',index < controls.length ? '#005c53' : index === 3 ? '#1266bd' : '#f4ab3a');
        pin.setAttribute('stroke','white'); pin.setAttribute('stroke-width',5);
        marks.append(pin);
      }
      const mark = document.createElementNS(svg.namespaceURI,'text');
      mark.setAttribute('x',preset ? x+18 : x); mark.setAttribute('y',preset ? y-14 : y);
      mark.setAttribute('fill','#663900'); mark.setAttribute('stroke','white');
      mark.setAttribute('paint-order','stroke'); mark.setAttribute('stroke-width',7);
      mark.setAttribute('font-size',40); mark.setAttribute('font-weight','bold');
      mark.textContent = index+1;
      marks.append(mark);
    });
    const area = get('plan-area');
    area.setAttribute('visibility', selected ? 'visible' : 'hidden');
    if (selected) area.setAttribute('points', shapes[selected].map(point => point.join(',')).join(' '));
    putPoint('plan-target',target);
    putPoint('plan-picked',calibrationOnly ? picked : null);
  }
  function persist() {
    try { localStorage.setItem(stateKey, JSON.stringify({controls,target,area:selected})); } catch {}
  }
  function showPosition(position, live = false) {
    if (!fit?.verified) return;
    const location = fit.toPlan(position);
    const status = get('plan-position');
    status.hidden = false;
    const onPlan = pointOnPlan(location);
    putPoint('plan-user',onPlan ? location : null);
    const ellipse = get('plan-accuracy');
    ellipse.setAttribute('visibility', onPlan ? 'visible' : 'hidden');
    const edge = get('plan-edge');
    const outside = !onPlan && location.every(Number.isFinite);
    edge.setAttribute('visibility', outside ? 'visible' : 'hidden');
    let marker = onPlan ? location : null;
    if (outside) {
      const center = [width/2,height/2];
      const dx = location[0]-center[0], dy = location[1]-center[1];
      const inset = 38;
      const scale = Math.min((center[0]-inset)/Math.abs(dx), (center[1]-inset)/Math.abs(dy));
      marker = [center[0]+dx*scale,center[1]+dy*scale];
      edge.setAttribute('transform','translate(' + marker.join(' ') + ') rotate(' + Math.atan2(dy,dx)*180/Math.PI + ')');
    }
    const accuracy = Math.max(1,position.accuracy || 0) + Math.max(fit.fitAccuracy,fit.error || 0);
    if (onPlan) {
      ellipse.setAttribute('cx',0); ellipse.setAttribute('cy',0);
      ellipse.setAttribute('rx',accuracy); ellipse.setAttribute('ry',accuracy);
      ellipse.setAttribute('transform','matrix(' + [...fit.inverse,...location].join(' ') + ')');
    }
    if (live && marker && !zoomStep) {
      const left = svg.getBoundingClientRect().width * marker[0] / width;
      if (left < viewport.scrollLeft || left > viewport.scrollLeft + viewport.clientWidth) {
        viewport.scrollLeft = left - viewport.clientWidth / 2;
      }
    }
    status.textContent = onPlan ? (live ? 'Tu ubicación GPS en el plano.' : 'Última ubicación GPS en el plano.') +
      ' Margen aproximado: ±' + Math.round(accuracy) + ' m.' :
      'Estás fuera del plano. La flecha azul indica hacia qué lado.';
  }
  function startPlanTracking() {
    if (positionWatch != null) return;
    if (!fit?.verified) return;
    const status = get('plan-position');
    status.hidden = false;
    if (!navigator.geolocation) { status.textContent = 'El navegador no ofrece ubicación.'; return; }
    trackButton.textContent = 'Detener ubicación';
    status.textContent = 'Buscando tu ubicación GPS…';
    positionWatch = navigator.geolocation.watchPosition(({coords}) => {
      if (positionWatch != null) showPosition(coords, true);
    }, error => {
      if (positionWatch == null) return;
      if (error.code === 1) stopPlanTracking();
      status.hidden = false;
      status.textContent = error.code === 1 ? 'Permite la ubicación precisa en Chrome para verte en el mapa.' :
        'El teléfono todavía no actualiza tu ubicación. Intenta desde una zona abierta.';
    }, {enableHighAccuracy:true, maximumAge:0, timeout:15000});
  }
  trackButton.onclick = () => {
    if (positionWatch != null) stopPlanTracking();
    else startPlanTracking();
  };
  window.addEventListener('pagehide', stopPlanTracking);
  locator.addEventListener('place-position', event => showPosition(event.detail));
  locator.addEventListener('place-gps-captured', event => {
    const status = get('plan-gps-status');
    const point = event.detail && fit?.verified ? fit.toPlan(event.detail) : null;
    const visible = pointOnPlan(point);
    putPoint('plan-gps-pin', visible ? point : null);
    status.hidden = !event.detail || !fit?.verified;
    if (status.hidden) return;
    status.textContent = visible ? 'Marca morada: punto GPS capturado, ±' +
      Math.round(event.detail.accuracy + Math.max(fit.fitAccuracy, fit.error || 0)) + ' m aproximadamente en el plano.' :
      'El punto GPS capturado queda fuera del plano.';
  });
  svg.addEventListener('click', event => {
    if (ticket) return;
    const screen = svg.getScreenCTM();
    if (!screen) return;
    const point = new DOMPoint(event.clientX,event.clientY).matrixTransform(screen.inverse());
    const coordinates = [point.x,point.y];
    if (!pointOnPlan(coordinates)) return;
    if (calibrationOnly && controls.length < 4 && !preset) picked = coordinates;
    else if (!calibrationOnly && fit?.verified && selected) { target = coordinates; persist(); }
    render();
  });
  get('sample-gps').onclick = () => {
    if (!calibrationOnly || !picked || busy || controls.length === 4) return;
    if (!navigator.geolocation) { get('calibration-status').textContent = 'No hay acceso a ubicación.'; return; }
    const mapPoint = picked;
    busy = true;
    render();
    get('undo-sample').disabled = true;
    const status = get('calibration-status');
    status.textContent = 'Buscando GPS. Quédate quieto en el punto marcado.';
    let watch, timer, best, done = false;
    const cancel = () => {
      if (watch != null) navigator.geolocation.clearWatch(watch);
      clearTimeout(timer);
      window.removeEventListener('pagehide', cancel);
    };
    const finish = (message) => {
      if (done) return;
      done = true;
      cancel();
      busy = get('undo-sample').disabled = false;
      if (!message && best && validControl(best)) {
        controls.push(best);
        picked = preset ? references[controls.length]?.point || null : null;
        persist();
      } else if (!message) {
        message = best ? 'La mejor lectura fue de ±' + Math.round(best[4]) +
          ' m. Se necesitan ±15 m o menos. Revisa que Chrome tenga ubicación precisa.' :
          'No llegó una lectura de GPS. Revisa el permiso de ubicación.';
      }
      render();
      if (message) status.textContent = message;
    };
    window.addEventListener('pagehide', cancel, {once:true});
    timer = setTimeout(finish, 25000);
    watch = navigator.geolocation.watchPosition(({coords}) => {
      if (done || !Number.isFinite(coords.accuracy)) return;
      const sample = [...mapPoint, coords.latitude, coords.longitude, coords.accuracy];
      if (!best || sample[4] < best[4]) best = sample;
      if (validControl(best) && best[4] <= 10) finish();
      else status.textContent = 'Mejor lectura: ±' + Math.round(best[4]) + ' m. Sigue quieto mientras buscamos una mejor.';
    }, error => {
      if (error.code === 1) finish('Chrome no tiene permiso de ubicación. Permite la ubicación precisa y vuelve a intentar.');
    }, {enableHighAccuracy:true, maximumAge:0, timeout:25000});
  };
  get('undo-sample').onclick = () => {
    controls.pop();
    target = null;
    picked = preset ? references[controls.length]?.point || null : null;
    persist();
    render();
  };
  choice.onchange = () => {
    selected = choice.value || null;
    target = null;
    if (selected) {
      const polygon = shapes[selected];
      target = [0,1].map(axis => polygon.reduce((sum, p) => sum + p[axis], 0) / polygon.length);
      get('plan-name').value = choice.selectedOptions[0].textContent;
    }
    persist();
    render();
    if (selected) get('calibration-status').textContent = 'Toca en el plano el punto de llegada si prefieres la entrada o el acceso en vez del centro.';
  };
  async function share(options) {
    const url = new URL(location.href);
    url.searchParams.set('locacion','cantabria');
    url.searchParams.delete('tarea');
    url.searchParams.delete('mode');
    url.hash = options.toString();
    const input = get('plan-link');
    input.value = url.href;
    get('plan-link-field').hidden = false;
    try {
      await navigator.clipboard.writeText(url.href);
      get('calibration-status').textContent = 'Enlace copiado.';
    } catch {
      input.focus();
      input.select();
      get('calibration-status').textContent = 'Copia el enlace seleccionado.';
    }
  }
  get('calibration-share').onclick = () => share(new URLSearchParams({cantabria:JSON.stringify({controls,area:selected,target})}));
  get('calibration-keep').onclick = () => {
    if (ticket || !fit?.verified) return;
    try {
      localStorage.setItem(stateKey, JSON.stringify({controls,target,area:selected}));
      get('calibration-status').textContent = 'Plano calibrado guardado en este navegador.';
    } catch { get('calibration-status').textContent = 'No se pudo guardar el plano en este navegador. Conserva el enlace.'; }
  };
  get('plan-share').onclick = async () => {
    if (!fit?.verified || !target || !selected) {
      get('calibration-status').textContent = 'Completa la calibración y selecciona el destino.';
      return;
    }
    const gps = fit.toGps(target);
    const name = get('plan-name').value.trim();
    if (!name) { get('calibration-status').textContent = 'Escribe el nombre del destino.'; return; }
    const options = new URLSearchParams({cantabria:JSON.stringify({controls,area:selected,target})});
    const ar = get('plan-ar').value.trim();
    let place = {name,gps};
    if (ar) {
      try {
        const anchor = JSON.parse(new URLSearchParams(new URL(ar).hash.slice(1)).get('chair'));
        if (!Number.isSafeInteger(anchor?.map) || anchor.map <= 0 ||
            ![anchor.x,anchor.y,anchor.z].every(Number.isFinite)) throw Error();
        const visual = {map:anchor.map,x:anchor.x,y:anchor.y,z:anchor.z};
        Object.assign(place, visual);
        options.set('chair',JSON.stringify({...visual,name}));
        options.set('parking',JSON.stringify(gps));
      } catch {
        get('calibration-status').textContent = 'Pega un enlace válido de un punto registrado con la cámara.';
        return;
      }
    } else options.set('place',JSON.stringify({name,gps}));
    // Create the link immediately, and also keep this destination in Cantabria's list.
    await share(options);
    try {
      if (typeof locator.saveVisualPlace !== 'function') throw Error();
      const synced = await locator.saveVisualPlace(place);
      locator.renderVisualPlaces();
      get('calibration-status').textContent += synced ? ' Destino guardado en la lista compartida.' :
        ' Destino guardado en la lista de este navegador.';
    } catch {
      get('calibration-status').textContent += ' No se pudo guardar en la lista. Conserva el enlace.';
    }
  };
  render();
})();
