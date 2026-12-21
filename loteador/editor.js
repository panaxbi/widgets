'use strict';

function sameOriginUrl(value) {
	 const url = new URL(value, window.location.href);
	 if (url.origin !== window.location.origin) throw new Error('La configuración del loteador debe usar el mismo origen.');
	 return url;
}

async function loadLoteador() {
	 const configPath = new URLSearchParams(location.search).get('config');
	 if (!configPath) throw new Error('Indica la configuración de este loteador.');
	 const configUrl = sameOriginUrl(configPath);
	 const response = await fetch(configUrl, { cache: 'no-store' });
	 if (!response.ok) throw new Error('No se pudo cargar la configuración del loteador.');
	 const settings = await response.json();
	 if (settings.projectMode) {
		 const id = configUrl.searchParams.get('project');
		 if (!id || !/^[a-f0-9-]{36}$/i.test(id)) throw new Error('Proyecto no válido.');
		 settings.storageName = (settings.projectStoragePrefix || settings.storageName || 'panax') + '-' + id;
		 if (settings.mapsKeyStorage) {
				settings.mapsKey = localStorage.getItem(settings.mapsKeyStorage) || settings.mapsKey;
		 }
		 settings.parcelOnly = configUrl.searchParams.get('parcelOnly') === '1';
	 }
	 if (settings.tileBackend && (!settings.mapsKey || configUrl.searchParams.get('tiles') === '1')) {
       const provider = sameOriginUrl(settings.tileBackend);
       if (!window.createLeafletBackend) await import(provider.href);
       mountLoteador(settings, window.createLeafletBackend(window.L));
       return;
   }
   if (!settings.mapsKey) throw new Error('La configuración requiere una clave de Google Maps.');
	 mountLoteador(settings);
}

function mountLoteador(settings, backend) {
    let maps = backend;
	const features = new URLSearchParams(location.search);
    const driveEnabled = (features.get('storage') || settings.storage) === 'google-drive';
    let driveProject, driveLocalKey;
	const featureEnabled = name => features.get(name) !== 'false';
	var map;
	var geocoder;
	var storesRepoLoaded = false;
	let storesRepoLoad;
	let savedMapRevision = 0;
	let savingMap = false;
	let noticeTimer;
	let savedGeometry;
	let drawingWithButton = false;
	const dataBase = sameOriginUrl(settings.dataBase || './');
	const projectLayer = settings.projectLayer || 'trazado';
	const serverBase = settings.serverUrl ? new URL(settings.serverUrl) : null;
	const sharedApi = !driveEnabled && !serverBase && settings.sharedApi ? sameOriginUrl(settings.sharedApi) : null;
	const usesSharedMap = !!sharedApi && location.protocol === 'https:';
	const storageName = settings.storageName || 'panax';
	const storagePrefix = storageName + ':loteador:';
	if (serverBase && (serverBase.protocol !== 'https:' || serverBase.username || serverBase.password || serverBase.search || serverBase.hash)) {
		 throw new Error('Usa una dirección HTTPS de servidor sin credenciales ni parámetros.');
	}
	if (serverBase && !serverBase.pathname.endsWith('/')) serverBase.pathname += '/';
	const projectRoot = settings.serverProject || storageName;
	let serverProject = projectRoot;
	let projectName = settings.label || 'Loteador';
	const sharedShapes = [];
	let serverRevision = 0;
	let serverOwner = null;

	function restoreServerRevision(snapshot) {
		 const matched = serverBase && snapshot?.serverUrl === serverBase.href && snapshot.serverProject === serverProject;
		 serverRevision = matched ? snapshot.serverRevision ?? 0 : 0;
		 serverOwner = matched ? snapshot.serverOwner : null;
	}
	const sharedMapKeyName = storagePrefix + 'shared-key';
	const openServerCopyFlag = storagePrefix + 'open-server-copy';
	let sharedMapKey = usesSharedMap ? sessionStorage.getItem(sharedMapKeyName) : null;
	let sharedMapRevision = null;
	let mapAccessIntent = 'open';
	let mapAccessAttempt = 0;
	const markerPreferenceKey = storagePrefix + 'ultimo-marcador';
	let markerPreference = { markerStyle: 'default' };
	var showStreetNames = false;

	// Cada store representa una capa lógica
	var stores = {
		 trazado: { name: 'trazado', type: 'polygon', layer: [], visible: true, loaded: false }
	};

	// Capa activa para edición
	var currentStore = 'trazado';
	var last_selection = null;
	var selectedItems = [];
	let selectHls;
	let drawingOrigin = null;
	let polygonDraft = null;
	const drawingHistory = [];
	const drawingRedo = [];
	const polygonMoves = new WeakMap();
	let drawingPointer = null;
	const handledMapContextMenus = new WeakSet();
	let selectionStyleBeforeChange = null;
	let networkLinkDraft = null;
	const networkMarkers = new Map();
	const networkLinks = [];
	const markerStyles = {
		 default: { name: 'Predeterminado', image: 'https://maps.gstatic.com/mapfiles/api-3/images/spotlight-poi-dotless3.png' },
		 router: { name: 'Router', device: true, glyph: 'M9 14h14v8H9Zm3 4h1m3 0h1m3 0h1M11 14V9m10 5V9' },
		 switch: { name: 'Switch', device: true, glyph: 'M8 12h16v10H8Zm3 4h2v3h-2zm4 0h2v3h-2zm4 0h2v3h-2z' },
		 accessPoint: { name: 'Punto de acceso', device: true, glyph: 'M8 12a12 12 0 0 1 16 0m-13 3a7.5 7.5 0 0 1 10 0m-7 3a3 3 0 0 1 4 0m-2 3v.2' },
		 firewall: { name: 'Firewall', device: true, glyph: 'M9 10h14v12H9zm0 4h14M9 18h14m-9-8v4m4 0v4m-4 0v4' },
		 server: { name: 'Servidor', device: true, glyph: 'M9 9h14v6H9zm0 9h14v6H9zm3-6h1m-1 9h1m4-9h3m-3 9h3' },
		 lock: { name: 'Chapa electr\u00f3nica', device: true, glyph: 'M10 15h12v9H10zm2 0v-4a4 4 0 0 1 8 0v4m-4 3v3' },
		 reader: { name: 'Lector', device: true, glyph: 'M10 8h12v16H10zm3 4a4 4 0 0 1 6 0m-4 3h2m-3 5h4' },
		 button: { name: 'Bot\u00f3n', device: true, glyph: 'M9 9h14v14H9zm7 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z' },
		 qr: { name: 'QR', device: true, glyph: 'M9 9h5v5H9zm9 0h5v5h-5zm-9 9h5v5H9zm9 0h2v2h3v3h-4m4-6v.5' },
		 custom: { name: 'Pin personalizable', glyph: 'M16 12a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z' },
		 red: { name: 'Rojo', file: 'red-dot.png' },
		 green: { name: 'Verde (atendida)', file: 'green-dot.png' },
		 yellow: { name: 'Amarillo', file: 'yellow-dot.png' },
		 blue: { name: 'Azul', file: 'blue-dot.png' },
		 caution: { name: 'Precauci\u00f3n', file: 'caution.png' },
		 info: { name: 'Informaci\u00f3n', file: 'info.png' },
		 parking: { name: 'Estacionamiento', file: 'parkinglot.png' }
	};
	const defaultMarkerColors = { fillColor: '#36688f', strokeColor: '#ffffff' };

	async function setCurrentStore(name) {
		 if (!stores[name]) return;
		 if (name !== currentStore) clearDrawingDraft();
		 currentStore = name;
		 var label = document.getElementById('current-store-label');
		 if (label) label.textContent = name;
		 await ensureStoreLoaded(name);
		 // al activar una capa para edición, asegurar que quede visible
		 stores[name].visible = true;
		 refreshStoreVisibility();
	}

	function refreshStoreVisibility() {
		 if (!map) return;
		 for (const name in stores) {
				const store = stores[name];
				const visible = !!store.visible;
				for (const shape of store.layer) {
					 shape.setMap(visible ? map : null);
					 if (shape instanceof maps.Polygon) {
							if (shape.labelMarker) {
								 shape.labelMarker.setMap(visible ? map : null);
							} else if (visible && shape.label) {
								 updatePolygonLabelMarker(shape);
							}
					 }
				}
		 }
		 updateLayerVisibilityControls();
		 refreshNetworkLinks();
	}

	async function loadStore(name, data) {
		 const store = stores[name];
		 if (!store) return;
		 if (store.loaded) return;

		 data = data || (settings.projectMode ? [] : await loadData(name));
		 if (!data) {
				store.loaded = true;
				return;
		 }

		 try {
				if (data.constructor === [].constructor) {
					 for (const el of data) {
							if (store.type === 'marker') {
								 initMarker(el, store.layer);
							} else {
								 initLayer(el, store.layer);
							}
					 }
				} else if (data.constructor === {}.constructor) {
					 for (const childName in data) {
							loadStore(childName, data[childName]);
					 }
				}
		 } catch (e) {
				console.warn('No data para store', name, e);
		 }
		 store.loaded = true;
	}

	function loadStoresRepo() {
		 return storesRepoLoad ??= readStoresRepo();
	}

	async function readStoresRepo() {
		 let saved;
		 try {
				saved = await browserMapSnapshot();
		 } catch (error) {
				console.warn('No se pudo leer la copia del navegador.', error);
				setMapStatus('No se pudo leer el mapa guardado en este navegador.', true);
		 }

		 if (sharedApi && !usesSharedMap && !saved) {
				if (window.parent === window) location.replace(secureMapUrl());
				else window.parent.postMessage({ type: 'px-loteador:https' }, location.origin);
				return;
		 }
		 savedMapRevision = saved?.revision ?? 0;
		 if ((settings.projectMode || driveEnabled) && saved?.view) {
			 map.setCenter({ lat: saved.view.lat, lng: saved.view.lng });
			 map.setZoom(saved.view.zoom);
		 }
		 // A local draft keeps the server revision it was edited from, even across sessions.
		 const openLegacy = sessionStorage.getItem(openServerCopyFlag);
		 const useLocalDraft = usesSharedMap && saved?.pendingPublish && !openLegacy;
		 if (useLocalDraft) {
				sharedMapRevision = saved.baseSharedRevision ?? null;
				setMapStatus('Copia local cargada. Tus cambios quedan guardados en este navegador.');
		 } else if (usesSharedMap && sharedMapKey) {
				try {
					 const shared = await readSharedMap(sharedMapKey);
					 sharedMapRevision = shared.revision;
					 if (shared.snapshot) {
							saved = shared.snapshot;
							setMapStatus('Mapa cargado desde el servidor.');
					 }
				} catch (error) {
					 setMapStatus(error.message, true);
				}
		 }

		 sessionStorage.removeItem(openServerCopyFlag);
		 restoreServerRevision(saved);
		 await mountSnapshot(saved);
	}

	async function mountSnapshot(saved) {
		 let config = saved?.config;
		 if (saved) {
				currentStore = saved.currentStore;
		 } else {
				try {
					 config = settings.projectMode ? { [projectLayer]: { type: 'polygon', visible: true } } : await loadData('stores');
				} catch (error) {
					 console.warn('No se pudo cargar stores.json.', error);
				}
		 }

		 // Si existe un stores.json válido, construir las capas dinámicamente
		 if (config && typeof config === 'object' && !Array.isArray(config)) {
				const newStores = Object.create(null);
				for (const name in config) {
					 const def = config[name] || {};
					 newStores[name] = {
							name,
							type: def.type || 'polygon',
							layer: [],
							visible: !!def.visible,
							loaded: false
					 };
				}
				stores = newStores;
		 }

		 if (!Object.hasOwn(stores, currentStore)) {
				currentStore = Object.keys(stores)[0] || 'trazado';
		 }
		 const label = document.getElementById('current-store-label');
		 if (label) label.textContent = currentStore;

		 for (const name in stores) {
				await loadStore(name, saved?.layers[name]);
		 }

		 storesRepoLoaded = true;

		 // Refrescar UI dependiente de stores
		 if (typeof renderLayersList === 'function') renderLayersList();
		 if (typeof rebuildReclassSelect === 'function') rebuildReclassSelect();
	}

	async function ensureStoreLoaded(name) {
		 await loadStoresRepo();
		 const store = stores[name];
		 if (!store) return null;
		 if (store.loaded) return store.layer;

		 if (settings.projectMode) {
			 store.loaded = true;
			 return store.layer;
		 }
		 // Fallback legacy: archivo individual por store
		 let data;
		 try {
				data = await loadData(store.name);
		 } catch (e) {
				console.warn('No data para store', name, e);
		 }

		 if (data) {
				for (const el of data) {
					 if (store.type === 'marker') {
							initMarker(el, store.layer);
					 } else {
							initLayer(el, store.layer);
					 }
				}
				store.loaded = true;
		 }

		 return store.layer;
	}

	// Compatibilidad de menú, sólo cambian la capa activa
	async function toggleStore(name) {
		 return setCurrentStore(name);
	}

	async function toggleStoreVisibility(name) {
		 const store = stores[name];
		 if (!store) return;
		 await ensureStoreLoaded(name);
		 store.visible = !store.visible;
		 refreshStoreVisibility();
	}

	function captureMapSnapshot() {
		 const entries = Object.entries(stores);
		 const config = Object.fromEntries(entries.map(([name, store]) => [
				name, { type: store.type, visible: !!store.visible }
		 ]));
		 const layers = Object.fromEntries(entries.map(([name, store]) => [name, getAllCoordinates(store.layer)]));
		 return { currentStore, config, layers };
	}

	// The revision check and the write run in the same transaction.
	function browserMapSnapshot(snapshot, customKey) {
		 return new Promise((resolve, reject) => {
				const open = indexedDB.open(storageName + '-loteador', 1);
				open.onupgradeneeded = () => open.result.createObjectStore('mapas');
				open.onerror = () => reject(open.error);
				open.onsuccess = () => {
					 const db = open.result;
					 const tx = db.transaction('mapas', snapshot ? 'readwrite' : 'readonly');
					 const store = tx.objectStore('mapas');
					 const key = customKey || driveLocalKey || (serverProject === projectRoot ? 'mapa-actual' : serverBase.href + ':' + serverProject);
					 const read = store.get(key);
					 let result;
					 let conflict = false;
					 tx.oncomplete = () => {
							db.close();
							resolve(result);
					 };
					 tx.onabort = () => {
							db.close();
							if (conflict) {
								 const error = new Error('Otra pesta\u00f1a guard\u00f3 cambios. Descarga tu copia o recarga antes de volver a guardar.');
								 error.name = 'MapSaveConflict';
								 reject(error);
							} else {
								 reject(tx.error);
							}
					 };
					 read.onsuccess = () => {
							result = read.result;
							if (!snapshot) return;
							if ((result?.revision ?? 0) !== savedMapRevision) {
								 conflict = true;
								 tx.abort();
								 return;
							}
							result = { ...snapshot, revision: savedMapRevision + 1 };
							store.put(result, key);
					 };
				};
		 });
	}

	function initProjects() {
		 if (!serverBase) return;
		 document.querySelectorAll('[data-project-action]').forEach(item => { item.hidden = false; });
		 const dialog = document.getElementById('project-dialog');
		 const title = document.getElementById('project-title');
		 const list = document.getElementById('project-list');
		 const form = document.getElementById('project-form');
		 const field = document.getElementById('project-value');
		 const error = document.getElementById('project-error');
		 const submit = form.querySelector('button');
		 let mode;

		 function show(action, heading) {
			 mode = action;
			 title.textContent = heading;
			 list.replaceChildren();
			 error.textContent = '';
			 form.hidden = action === 'list';
			 document.getElementById('sharing-help').hidden = action !== 'invite';
			 field.value = '';
			 field.type = action === 'invite' ? 'email' : 'text';
			 field.maxLength = action === 'invite' ? 254 : 100;
			 document.getElementById('project-label').textContent = action === 'invite' ? 'Correo de Google' : 'Nombre del proyecto';
			 submit.textContent = action === 'invite' ? 'Autorizar' : 'Crear';
			 dialog.showModal();
		 }

		 function row(label, command, handler) {
			 const item = document.createElement('li');
			 item.className = 'list-group-item d-flex align-items-center gap-2 justify-content-between text-break';
			 item.append(label);
			 if (command) {
				 const button = document.createElement('button');
				 button.className = 'btn btn-outline-primary btn-sm flex-shrink-0';
				 button.textContent = command;
				 button.onclick = handler;
				 item.append(button);
			 }
			 list.append(item);
		 }

		 function renderMembers(result) {
			 list.replaceChildren();
			 for (const member of result.querySelectorAll('member')) {
				 const email = member.getAttribute('email');
				 if (member.getAttribute('owner') === '1') row(email + ' · Propietario');
				 else row(email + (member.getAttribute('status') === 'pending' ? ' · Pendiente' : ''), 'Retirar acceso', () => {
					 if (confirm('¿Retirar el acceso de ' + email + '?')) manage('revoke', { email });
				 });
			 }
		 }

		 async function manage(action, extra = {}) {
			 if (savingMap || !storesRepoLoaded || drawingOrigin || networkLinkDraft) {
				 setMapStatus('Termina la operación actual antes de cambiar de proyecto.');
				 return;
			 }
			 savingMap = true;
			 error.textContent = '';
			 dialog.inert = true;
			 try {
				 const payload = { action, map: action === 'list' || action === 'create' ? projectRoot : serverProject, ...extra };
				 const { result, owner } = await serverRequest(payload);
				 if (action === 'list') {
					 if (result.localName !== 'projects') throw new Error('No se recibió la lista de proyectos.');
					 show('list', 'Abrir proyecto');
					 for (const project of result.querySelectorAll('project')) {
						 const name = project.getAttribute('name');
						 const id = project.getAttribute('id');
						 row(name + (project.getAttribute('owner') === '1' ? ' · Propietario' : ' · Compartido'), 'Abrir', async () => {
							 if (savingMap) return;
							 try {
								 if (await exchangeMap('load', id, name, true)) dialog.close();
							 } catch (err) {
								 error.textContent = err.message;
							 }
						 });
					 }
					 if (!list.childElementCount) row('Aún no tienes proyectos.');
				 } else if (action === 'create') {
					 if (result.localName !== 'project' || !result.getAttribute('id')) throw new Error('No se confirmó la creación.');
					 await replaceMap(emptyMap(), true);
					 activateProject(result.getAttribute('id'), result.getAttribute('name') || extra.name);
					 serverOwner = owner;
					 serverRevision = 0;
					 sharedMapRevision = null;
					 dialog.close();
					 setMapStatus('Proyecto creado.');
				 } else {
					 if (result.localName !== 'members') throw new Error('No se recibieron los permisos del proyecto.');
					 if (action === 'members') show('invite', 'Compartir · ' + projectName);
					 renderMembers(result);
					 field.value = '';
				 }
			 } catch (err) {
				 if (dialog.open) error.textContent = err.message;
				 else setMapStatus(err.message, true);
			 } finally {
				 dialog.inert = false;
				 savingMap = false;
			 }
		 }

		 document.getElementById('project-new').onclick = () => {
			 if (savingMap || drawingOrigin || networkLinkDraft || !storesRepoLoaded) {
				 setMapStatus('Termina la operación actual antes de crear un proyecto.');
				 return;
			 }
			 if (hasUnsavedChanges() && !confirm('¿Descartar los cambios sin guardar y comenzar un proyecto vacío?')) return;
			 show('create', 'Nuevo proyecto');
		 };
		 document.getElementById('project-open').onclick = () => manage('list');
		 document.getElementById('project-share').onclick = () => manage('members');
		 dialog.oncancel = event => { if (savingMap) event.preventDefault(); };
		 form.onsubmit = event => {
			 event.preventDefault();
			 if (!field.value.trim()) return;
			 manage(mode, mode === 'create' ? { name: field.value.trim() } : { email: field.value.trim().toLowerCase() });
		 };
	}

	function activateProject(id, name) {
		 if (serverProject !== id) savedMapRevision = 0;
		 serverProject = id;
		 projectName = name;
		 document.getElementById('loteador-title').textContent = name;
		 document.getElementById('loteador-title').title = name;
	}

	function emptyMap() {
		 return {
			 currentStore: projectLayer,
			 config: { [projectLayer]: { type: 'polygon', visible: true } },
			 layers: { [projectLayer]: [] }
		 };
	}

	function decodeMap(encoded) {
		 const bytes = Uint8Array.from(atob(encoded.trim()), char => char.charCodeAt(0));
		 return JSON.parse(new TextDecoder().decode(bytes));
	}

	// Las figuras ajenas quedan fuera de las capas que se editan y se guardan.
	function showSharedShapes(snapshots) {
		 for (const shape of sharedShapes) { shape.setMap(null); shape.labelMarker?.setMap(null); }
		 sharedShapes.length = 0;
		 for (const snapshot of snapshots) {
             const devices = new Map(), lines = [];
			 for (const [name, layer] of Object.entries(snapshot.layers)) {
				 const definition = snapshot.config[name];
				 if (!definition?.visible) continue;
				 for (const item of layer) {
					 const options = { map, clickable: false, draggable: false, editable: false, zIndex: -1 };
					 if (definition.type === 'marker') {
						 const marker = new maps.Marker({ ...options, position: item.point || item.position || item.coord || item, title: item.label || '' });
						 setMarkerStyle(marker, item.markerStyle || 'default', item.markerColors);
						 if (item.label) marker.setLabel(buildMarkerLabel(item.label));
                         if (item.networkId) {
                             devices.set(item.networkId, marker);
                             if (Array.isArray(item.networkLinks)) {
                                 for (const link of item.networkLinks) if (link?.to) lines.push([marker, link.to]);
                             }
                         }
                         sharedShapes.push(marker);
					 } else {
						 const paths = item.coord || item.coordinates || item;
						 const polygon = new maps.Polygon({
							 ...options, paths, strokeWeight: 2, strokeOpacity: .9, fillOpacity: .25,
							 fillColor: normalizePolygonColor(item.fillColor) || '#6559a4',
							 strokeColor: normalizePolygonColor(item.strokeColor) || '#514489'
						 });
                         polygon.label = item.label;
                         updatePolygonLabelMarker(polygon, true);
                         sharedShapes.push(polygon);
                     }
                 }
             }
             for (const [from, id] of lines) {
                 const to = devices.get(id);
                 if (to) sharedShapes.push(new maps.Polyline({
                     map, path: [from.getPosition(), to.getPosition()], strokeColor: '#50d5ff',
                     strokeWeight: 3, clickable: false, editable: false, draggable: false
                 }));
             }
         }
    }

    async function serverRequest(payload) {
		 const { owner, status, body } = await requestThroughBridge(payload);
		 if (status === 401 || status === 403) {
			 showSharedShapes([]);
			 throw new Error('Tu cuenta no tiene permiso para esta operación.');
		 }
		 if (status === 400) throw new Error('Verifica los datos ingresados.');
		 if (status !== 200) throw mapServerError(status);
		 const result = new DOMParser().parseFromString(body, 'application/xml').documentElement;
		 if (result.getAttribute('status') === 'conflict') throw mapServerError(409);
		 return { owner, result };
	}


	function initDrive(ready) {
        if (!driveEnabled) return;
        const get = id => document.getElementById(id);
        const api = loteadorDrive(features.get('google-client-id') || settings.googleClientId,
            features.get('drive-folder') || settings.driveFolder || 'Loteador', settings.googlePickerKey);
        const sharing = (features.get('sharing') ?? String(settings.sharing ?? true)) !== 'false';
        const auto = (features.get('autosave') ?? String(settings.autosave ?? true)) === 'true';
        const menu = get('file-menu');
        const dialog = get('drive-dialog');
        const content = get('drive-content');
        const message = get('drive-error');
        const actions = {};
        const parentTitle = get('loteador-title');
        let busy = false;
        let account;
        let timer;
        const projectNameOf = file => file.name.replace(/\.loteador$/i, '');
        function button(text, action, style = 'btn-outline-primary') {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn btn-sm ' + style;
            b.textContent = text;
            b.onclick = () => run(action);
            return b;
        }
        function show(title) {
            get('drive-title').textContent = title;
            get('drive-account').textContent = account?.emailAddress || '';
            message.textContent = '';
            dialog.classList.remove('drive-wide');
            content.replaceChildren();
            if (!dialog.open) dialog.showModal();
        }
        function row(text, ...buttons) {
            const entry = document.createElement('div');
            entry.className = 'd-flex align-items-center flex-wrap gap-2 py-2 border-bottom';
            const label = document.createElement('span');
            label.className = 'text-break flex-grow-1';
            label.textContent = text;
            entry.append(label, ...buttons);
            content.append(entry);
        }
        function option(id, text, action) {
            const li = document.createElement('li');
            const b = button(text, action);
            b.id = 'drive-' + id;
            b.className = 'dropdown-item';
            actions[id] = b;
            li.append(b);
            menu.insertBefore(li, get('save-local').parentElement);
        }
        async function run(action) {
            if (busy || !ready()) return;
            busy = savingMap = true;
            content.inert = true;
            message.textContent = '';
            try {
                if (action !== closeDrive && action !== disconnect) {
                    account = await api.connect();
                    if (driveProject && driveProject.user !== account.permissionId)
                        throw new Error('Cuenta distinta. Vuelve a elegir la cuenta del proyecto o ciérralo.');
                }
                await action();
            } catch (err) {
                if (dialog.open) message.textContent = err.message;
                else setMapStatus(err.message, true);
            } finally {
                content.inert = false;
                busy = savingMap = false;
            }
        }
        function update() {
            const active = !!driveProject;
            actions.share.parentElement.hidden = !sharing || !driveProject?.main.ownedByMe;
            actions.save.disabled = active && !driveProject.own;
            for (const id of ['save-local', 'load-local']) get(id).disabled = actions.save.disabled;
            document.querySelectorAll('[data-save-local]').forEach(b => b.disabled = actions.save.disabled);
            actions.close.parentElement.hidden = !active;
            actions.disconnect.parentElement.hidden = active;
            for (const b of document.querySelectorAll('[data-project-action]')) b.hidden = active || !serverBase;
            for (const id of ['save-server', 'load-server']) get(id).parentElement.hidden = active || !(serverBase || usesSharedMap);
            for (const b of document.querySelectorAll('[data-save-map]')) {
                b.textContent = 'Guardar en Google Drive';
                b.disabled = actions.save.disabled;
                b.onclick = () => actions.save.click();
            }
            if (active) {
                const title = projectNameOf(driveProject.main) + (driveProject.own ? '' : ' · Solo lectura');
                parentTitle.title = parentTitle.textContent = title;
            }
        }
        function capture() {
            if (last_selection) applyPolygonLabel();
            return snapshotForSave();
        }
        function serialize({ currentStore, config, layers }) {
            return JSON.stringify({ currentStore, config, layers });
        }
        async function local(snapshot, pending) {
            const record = await browserMapSnapshot({ ...snapshot, driveVersion: driveProject.own.version, drivePending: pending });
            savedMapRevision = record.revision;
            savedGeometry = serialize(snapshot);
        }
        async function activate(project, snapshot, replace) {
            let draft;
            const key = 'drive:' + project.user + ':' + project.main.id;
            if (project.own) draft = await browserMapSnapshot(null, key);
            let recover = false;
            if (draft?.drivePending && replace) {
                recover = confirm('Hay cambios locales sin publicar. ¿Recuperarlos? Cancelar abre la copia de Drive.');
                if (recover) {
                    snapshot = draft;
                    project.own.version = draft.driveVersion;
                }
            }
            if (replace && !await replaceMap(snapshot, !project.base)) return false;
            driveProject = project;
            driveLocalKey = key;
            savedMapRevision = draft?.revision || 0;
            showSharedShapes(project.others);
            update();
            dialog.close();
            if (project.own && !recover && !draft?.drivePending) {
                try { await local(snapshot, false); }
                catch { setMapStatus('Proyecto en Drive. No se pudo actualizar la copia local.', true); return false; }
            }
            return true;
        }
        async function open(id) {
            const project = await api.open(id);
            const own = project.map || emptyMap();
            for (const other of project.others) validateSnapshot(other);
            if (!project.map) own.view = project.base.view;
            if (await activate(project, own, true)) setMapStatus(project.own ? 'Proyecto abierto.' : 'Proyecto de solo lectura.');
        }
        function element(tag, text, style) {
            const node = document.createElement(tag);
            if (text) node.textContent = text;
            if (style) node.className = style;
            return node;
        }
        function drawPreview(project) {
            const polygons = [], markers = [], links = [];
            let west = Infinity, east = -Infinity, north = -Infinity, south = Infinity;
            function include(point) {
                west = Math.min(west, point.lng);
                east = Math.max(east, point.lng);
                north = Math.max(north, point.lat);
                south = Math.min(south, point.lat);
            }
            for (const snapshot of [project.map, ...project.others].filter(Boolean)) {
                validateSnapshot(snapshot);
                const devices = new Map();
                for (const [name, layer] of Object.entries(snapshot.config)) {
                    for (const item of snapshot.layers[name]) {
                        if (layer.type === 'marker') {
                            const point = item.point || item.position || item.coord || item;
                            include(point);
                            markers.push(point);
                            if (item.networkId) devices.set(item.networkId, point);
                            for (const link of item.networkLinks || []) links.push([point, devices, link.to]);
                        } else {
                            const path = item.coord || item.coordinates || item;
                            path.forEach(include);
                            polygons.push(path);
                        }
                    }
                }
            }
            const box = element('div', '', 'drive-preview');
            if (!markers.length && !polygons.length) {
                box.append(element('p', 'Proyecto vacío'));
                return box;
            }
            const canvas = element('canvas');
            canvas.width = 1200;
            canvas.height = 520;
            canvas.setAttribute('aria-label', 'Vista previa de todas las capas, incluidas las ocultas');
            const ctx = canvas.getContext('2d');
            const ratio = Math.cos((north + south) * Math.PI / 360);
            const scale = Math.min(1140 / Math.max((east - west) * ratio, 1e-9), 460 / Math.max(north - south, 1e-9));
            const xy = p => [600 + (p.lng - (west + east) / 2) * scale * ratio, 260 - (p.lat - (north + south) / 2) * scale];
            ctx.strokeStyle = '#326486';
            ctx.fillStyle = 'rgba(53,128,177,.14)';
            ctx.lineWidth = 1.5;
            for (const path of polygons) {
                ctx.beginPath();
                for (const point of path) ctx.lineTo(...xy(point));
                ctx.closePath();
                ctx.fill();
                ctx.stroke();
            }
            ctx.strokeStyle = '#008477';
            ctx.lineWidth = 4;
            for (const [from, devices, to] of links) {
                if (!devices.has(to)) continue;
                ctx.beginPath();
                ctx.moveTo(...xy(from));
                ctx.lineTo(...xy(devices.get(to)));
                ctx.stroke();
            }
            ctx.fillStyle = '#bf411e';
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            for (const p of markers) {
                ctx.beginPath();
                ctx.arc(...xy(p), 8, 0, 2 * Math.PI);
                ctx.fill();
                ctx.stroke();
            }
            box.append(canvas, element('p', 'Todas las capas · Polígonos: ' + polygons.length +
                ' · Marcadores: ' + markers.length + ' · Conexiones: ' + links.length, 'small mt-2'));
            return box;
        }
        const driveIcons = {
            'Vista previa': 'M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
            Abrir: 'M3 18V5h7l2 3h8v3 M3 19l3-8h16l-3 8Z',
            Renombrar: 'M4 16 16 4l4 4L8 20l-5 1Z M13 7l4 4 M13 20h8',
            Duplicar: 'M9 9h12v12H9Z M5 15H3V3h12v2',
            Borrar: 'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
            Volver: 'M20 12H4 M11 5l-7 7 7 7'
        };
        function iconButton(label, action, blocked = '') {
            const b = button('', action, 'drive-icon');
            b.title = blocked || label;
            b.setAttribute('aria-label', label);
            b.disabled = !!blocked;
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('aria-hidden', 'true');
            const path = document.createElementNS(svg.namespaceURI, 'path');
            path.setAttribute('d', driveIcons[label]);
            svg.append(path);
            b.append(svg);
            return b;
        }
        function projectActions(f, recent, previewing = false) {
            const controls = element('div', '', 'drive-actions drive-tools');
            const active = driveProject?.main.id === f.id;
            const name = projectNameOf(f);
            const back = () => browse(recent);
            const preview = async () => {
                const project = await api.open(f.id);
                const box = drawPreview(project);
                if (!dialog.open) return;
                show('Vista previa');
                dialog.classList.add('drive-wide');
                content.append(element('h6', projectNameOf(project.main), 'text-break'), box,
                    projectActions(project.main, recent, true));
            };
            const cancel = () => button('Cancelar', previewing ? preview : back, 'btn-outline-secondary');
            function manage(copy) {
                show(copy ? 'Duplicar proyecto' : 'Renombrar proyecto');
                const form = element('form');
                const input = element('input', '', 'form-control my-3');
                input.required = true;
                input.maxLength = 100;
                input.placeholder = 'Nombre del proyecto';
                input.setAttribute('aria-label', input.placeholder);
                input.value = copy ? ('Copia de ' + name).slice(0, 100) : name;
                if (copy) form.append(element('p', 'Se copiará la versión guardada en Drive con todas sus capas y aportaciones. La copia será privada.', 'small'));
                const footer = element('div', '', 'drive-actions');
                const submit = element('button', copy ? 'Crear copia' : 'Guardar nombre', 'btn btn-primary btn-sm');
                footer.append(cancel(), submit);
                form.append(input, footer);
                content.append(form);
                requestAnimationFrame(() => { if (input.isConnected && dialog.open) input.select(); });
                form.onsubmit = event => {
                    event.preventDefault();
                    run(async () => {
                        const next = input.value.trim();
                        if (!next || next === name) throw new Error('Escribe un nombre diferente.');
                        if (copy) {
                            const project = await api.open(f.id);
                            if (!project.canCopy) throw new Error('Drive no permite copiar todos los archivos del proyecto.');
                            if (project.main.version !== f.version) throw new Error('El proyecto cambió. Vuelve a consultar la lista.');
                            await api.create(next, duplicateSnapshot(project));
                        } else {
                            if (active && driveProject.own?.version !== f.version)
                                throw new Error('El proyecto abierto cambió en Drive. Vuelve a abrirlo antes de renombrarlo.');
                            const renamed = await api.rename(f, next);
                            if (active) {
                                driveProject.main = driveProject.own = renamed;
                                update();
                            }
                        }
                        submit.disabled = true;
                        await browse(recent);
                        setMapStatus(copy ? 'Copia privada creada en Drive.' : 'Proyecto renombrado.');
                    });
                };
            }
            function removeProject() {
                show('¿Mover a la papelera?');
                const confirmTrash = button('Mover a la papelera', async () => {
                    await api.trash(f);
                    await browse(recent);
                    setMapStatus('Proyecto enviado a la papelera de Drive.');
                }, 'btn-danger');
                const footer = element('div', '', 'drive-actions');
                footer.append(cancel(), confirmTrash);
                content.append(element('p', 'Se moverá la carpeta de «' + name +
                    '» y sus aportaciones a la papelera de Google Drive. Puedes restaurarla desde Drive.', 'text-break'), footer);
            }
            controls.append(previewing ? iconButton('Volver', back) : iconButton('Vista previa', preview),
                iconButton('Abrir', () => open(f.id)),
                iconButton('Renombrar', () => manage(false), !f.ownedByMe ? 'Solo el propietario puede renombrar' : ''),
                iconButton('Duplicar', () => manage(true), !f.capabilities?.canCopy ? 'Drive no permite duplicar este proyecto' : ''),
                iconButton('Borrar', removeProject, active ? 'Cierra el proyecto antes de borrarlo' : !f.ownedByMe ? 'Solo el propietario puede borrar' : ''));
            return controls;
        }
        function duplicateSnapshot(project) {
            const { currentStore, config, layers, view } = project.base;
            validateSnapshot(project.base);
            const copy = { currentStore, config: { ...config }, layers: { ...layers }, view };
            // Keep each contribution editable without inheriting its Drive permissions.
            for (const [index, part] of project.contributions.entries()) {
                validateSnapshot(part);
                for (const [key, items] of Object.entries(part.layers)) {
                    if (!items.length) continue;
                    let label = key, suffix = 2;
                    while (Object.hasOwn(copy.config, label)) label = key + '_' + suffix++;
                    copy.config[label] = part.config[key];
                    copy.layers[label] = items.map(item => {
                        if (!item.networkId) return item;
                        const prefix = 'copy_' + index + '_';
                        return { ...item, networkId: prefix + item.networkId,
                            networkLinks: item.networkLinks?.map(link => ({ ...link, to: prefix + link.to })) };
                    });
                }
            }
            validateSnapshot(copy);
            return copy;
        }
        async function browse(recent = false) {
            const files = await api.projects();
            show(recent ? 'Proyectos recientes' : 'Abrir desde Google Drive');
            dialog.classList.add('drive-wide');
            if (!files.length) row('No hay proyectos autorizados todavía.');
            const table = element('table', '', 'drive-files');
            table.setAttribute('aria-label', 'Proyectos de Google Drive');
            const header = table.createTHead().insertRow();
            for (const name of ['Proyecto', 'Modificado', 'Acciones']) header.append(element('th', name));
            const body = table.createTBody();
            if (files.length) content.append(table);
            for (const f of files.slice(0, recent ? 8 : undefined)) {
                const name = projectNameOf(f);
                const entry = body.insertRow();
                const active = driveProject?.main.id === f.id;
                const title = element('th', name);
                title.scope = 'row';
                if (active) title.append(element('small', 'Abierto', 'd-block text-primary'));
                entry.append(title);
                const date = entry.insertCell();
                date.textContent = new Date(f.modifiedTime).toLocaleDateString('es-MX');
                entry.insertCell().append(projectActions(f, recent));
            }
            if (!recent) {
                content.append(button('Buscar compartidos en Drive…', async () => {
                    dialog.close();
                    const selected = await api.pick();
                    if (!selected.length) return;
                    const match = (await api.projects()).find(f => selected.includes(f.id));
                    if (!match) throw new Error('Selecciona el archivo principal y las aportaciones de su carpeta.');
                    await open(match.id);
                }, 'btn-link'));
            }
        }
        function nameProject(blank) {
            show(blank ? 'Nuevo proyecto en Drive' : 'Guardar como en Drive');
            const form = document.createElement('form');
            const input = document.createElement('input');
            input.className = 'form-control my-2';
            input.placeholder = 'Nombre del proyecto';
            input.setAttribute('aria-label', input.placeholder);
            input.required = true;
            input.maxLength = 100;
            input.value = blank ? '' : parentTitle.textContent.trim();
            const submit = document.createElement('button');
            submit.className = 'btn btn-primary';
            submit.textContent = blank ? 'Crear' : 'Guardar copia';
            form.append(input, submit);
            if (driveProject) form.prepend(document.createTextNode('La copia solo incluye tus propios elementos.'));
            content.append(form);
            form.onsubmit = event => {
                event.preventDefault();
                run(async () => {
                    const name = input.value.trim();
                    if (!name) throw new Error('Escribe un nombre.');
                    if (blank && hasUnsavedChangesForLoad() && !confirm('¿Descartar los cambios sin guardar?')) return;
                    const snapshot = blank ? emptyMap() : capture();
                    const p = await api.create(name, snapshot);
                    if (await activate(p, snapshot, blank)) setMapStatus('Proyecto guardado en Google Drive.');
                });
            };
        }
        async function save() {
            if (!driveProject) return nameProject(false);
            const snapshot = capture();
            await api.save(driveProject, snapshot);
            try { await local(snapshot, false); }
            catch { return setMapStatus('Guardado en Drive. No se actualizó la copia local.', true); }
            setMapStatus('Cambios guardados en Google Drive.');
        }
        async function share() {
            const users = await api.members(driveProject);
            show('Compartir ' + projectNameOf(driveProject.main));
            const form = document.createElement('form');
            form.innerHTML = '<p class="small">Google notificará por correo y compartirá toda la carpeta del proyecto. Cada editor podrá modificar su propia aportación.</p>' +
                '<input aria-label="Correo de Google" type="email" required placeholder="Correo de Google" class="form-control mb-2">' +
                '<div class="input-group"><select aria-label="Permiso" class="form-select"><option value="read">Lector</option><option value="write">Editor</option></select>' +
                '<button class="btn btn-primary">Invitar</button></div>';
            content.append(form);
            form.onsubmit = event => {
                event.preventDefault();
                run(async () => {
                    const email = form.elements[0].value.trim().toLowerCase();
                    if ([account, ...users].some(u => u.emailAddress?.toLowerCase() === email))
                        throw new Error('Esta persona ya tiene acceso. Retíralo antes de cambiar el permiso.');
                    try {
                        await api.share(driveProject, email, form.elements[1].value === 'write', emptyMap());
                    } catch (e) {
                        await share();
                        throw new Error(e.message + ' Revisa la lista de accesos antes de reintentar.');
                    }
                    await share();
                });
            };
            for (const user of users) row(user.emailAddress + (user.editor ? ' · Editor' : ' · Lector'),
                button('Retirar acceso', async () => {
                    if (!confirm('¿Retirar el acceso de ' + user.emailAddress + '?')) return;
                    await api.revoke(driveProject, user.id);
                    await share();
                }, 'btn-outline-danger'));
        }
        function disconnect() {
            api.disconnect();
            account = null;
            setMapStatus('Cuenta desconectada del loteador.');
        }
        function closeDrive() {
            if (!hasUnsavedChangesForLoad() || confirm('¿Cerrar el proyecto y descartar los cambios sin guardar?')) {
                disconnect();
                location.reload();
            }
        }
        option('new', 'Nuevo proyecto en Drive…', () => nameProject(true));
        option('open', 'Abrir desde Google Drive…', () => browse());
        option('recent', 'Proyectos recientes', () => browse(true));
        option('save', 'Guardar en Google Drive', save);
        option('copy', 'Guardar como en Drive…', () => nameProject(false));
        option('share', 'Compartir en Drive…', share);
        option('close', 'Cerrar proyecto de Drive', closeDrive);
        option('disconnect', 'Desconectar Google Drive', disconnect);
        if (serverBase) {
            get('project-new').textContent = 'Nuevo proyecto en servidor…';
            get('project-open').textContent = 'Abrir proyecto del servidor…';
            get('project-share').textContent = 'Compartir en servidor…';
        }
        update();
        menu.parentElement.addEventListener('show.bs.dropdown', () => api.prepare().catch(() => {}));
        if (auto) {
            timer = setInterval(async () => {
                if (!driveProject?.own || savingMap || drawingOrigin || networkLinkDraft || !storesRepoLoaded || document.hidden) return;
                if (!hasUnsavedChangesForLoad()) return;
                savingMap = true;
                try { await local(snapshotForSave(), true); }
                catch (e) { clearInterval(timer); setMapStatus(e.message, true); }
                finally { savingMap = false; }
            }, 15000);
        }
    }


    function initFileMenu() {
		 initProjects();
		 function ready() {
			 if (savingMap || !storesRepoLoaded) {
				 setMapStatus('Espera a que termine la operación actual.');
				 return false;
			 }
			 if (drawingOrigin || networkLinkDraft) {
				 setMapStatus('Termina o cancela el trazado o la conexión primero.');
				 return false;
			 }
			 return true;
		 }

		 document.getElementById('save-local').onclick = () => {
			 if (ready()) saveStores(true);
		 };
		 document.getElementById('load-local').onclick = async () => {
			 if (!ready()) return;
			 try {
				 const local = await browserMapSnapshot();
				 if (!local) return setMapStatus('Todavía no hay un mapa guardado en este navegador.');
				 if (!ready() || !(await replaceMap(local))) return;
				 savedMapRevision = local.revision;
				 sharedMapRevision = local.baseSharedRevision ?? null;
				 if (driveProject) {
                     if (driveProject.own && local.driveVersion) driveProject.own.version = local.driveVersion;
                     showSharedShapes(driveProject.others);
                 } else restoreServerRevision(local);
				 sessionStorage.removeItem(openServerCopyFlag);
				 setMapStatus('Mapa cargado desde este navegador.');
			 } catch (err) {
				 setMapStatus(err.message, true);
			 }
		 };
		 for (const operation of ['load', 'save']) {
			 const button = document.getElementById(operation + '-server');
			 button.disabled = !serverBase && !usesSharedMap;
			 if (button.disabled) button.title = 'Falta configurar el servidor del mapa.';
			 button.onclick = () => {
				 if (!ready()) return;
				 if (!serverBase) {
					 if (operation === 'save') saveStores();
					 else if (!hasUnsavedChanges() || confirm('¿Descartar los cambios sin guardar?')) showSharedMapAccess('open');
					 return;
				 }
				 exchangeMap(operation).catch(error => setMapStatus(error.message, true));
			 };
		 }
		 if (serverBase) {
			 for (const button of document.querySelectorAll('[data-save-map]')) {
				 button.textContent = 'Guardar en el servidor';
				 button.onclick = () => document.getElementById('save-server').click();
			 }
		 }
         initDrive(ready);
	}

	function validateSnapshot(snapshot) {
		 const names = Object.keys(snapshot?.config || {});
		 const validPoint = point => Number.isFinite(point?.lat) && Number.isFinite(point?.lng);
		 for (const name of names) {
			 const layer = snapshot.layers?.[name];
			 if (!Array.isArray(layer)) throw new Error('Faltan los datos de la capa ' + name);
			 for (const item of layer) {
				 const points = snapshot.config[name]?.type === 'marker'
					 ? [item?.point || item?.position || item?.coord || item]
					 : item?.coord || item?.coordinates || item;
				 if (!Array.isArray(points) || !points.length || !points.every(validPoint)) {
					 throw new Error('Coordenadas incorrectas en la capa ' + name);
				 }
			 }
		 }
		 if (!names.includes(snapshot?.currentStore) || names.some(name =>
			 !['marker', 'polygon'].includes(snapshot.config[name]?.type) || !Array.isArray(snapshot.layers?.[name]))) {
			 throw new Error('La copia del mapa está incompleta.');
		 }
		 if (snapshot.view && (!validPoint(snapshot.view) || !Number.isFinite(snapshot.view.zoom))) throw new Error('Vista incorrecta.');
    }
    async function replaceMap(snapshot, confirmed = false) {
         validateSnapshot(snapshot);
         if ((drawingOrigin || networkLinkDraft) || (!confirmed && hasUnsavedChangesForLoad() && !confirm('¿Descartar los cambios sin guardar y cargar el mapa?'))) return false;
		 clearDrawingDraft();
		 clearSelection();
		 for (const store of Object.values(stores)) {
			 for (const shape of store.layer) {
				 shape.setMap(null);
				 shape.labelMarker?.setMap(null);
			 }
		 }
		 for (const link of networkLinks) link.line?.setMap(null);
		 networkLinks.length = 0;
		 networkMarkers.clear();
		 showSharedShapes([]);
		 await mountSnapshot(snapshot);
		 refreshStoreVisibility();
		 if ((settings.projectMode || serverBase || driveEnabled) && snapshot.view) {
			 map.setCenter({ lat: snapshot.view.lat, lng: snapshot.view.lng });
			 map.setZoom(snapshot.view.zoom);
		 }
		 savedGeometry = JSON.stringify(captureMapSnapshot());
		 return true;
	}

	function encodeText(value) {
		 const bytes = new TextEncoder().encode(value);
		 let binary = '';
		 for (let offset = 0; offset < bytes.length; offset += 32768) {
			 binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
		 }
		 return btoa(binary);
	}

	function requestThroughBridge(payload) {
		 const bridge = new URL('bridge', serverBase);
		 bridge.searchParams.set('project', projectRoot);
		 const popup = window.open(bridge.href, '_blank', 'popup,width=560,height=720');
		 if (!popup) throw new Error('Permite la ventana de inicio de sesión para continuar.');
		 setMapStatus('Conectando con el servidor mediante Google…');
		 const id = crypto.randomUUID();
		 return new Promise((resolve, reject) => {
			 let owner;
			 const timeout = setTimeout(() => finish(new Error('Se agotó el tiempo de conexión al servidor.')), 180000);
			 const closed = setInterval(() => {
				 if (popup.closed) finish(new Error('Se cerró la ventana del servidor.'));
			 }, 500);

			 function finish(error, result) {
				 clearTimeout(timeout);
				 clearInterval(closed);
				 window.removeEventListener('message', receive);
				 popup.close();
				 if (error) reject(error);
				 else resolve(result);
			 }

			 function receive(event) {
				 if (event.origin !== bridge.origin || event.source !== popup) return;
				 const message = event.data;
				 if (message?.type === 'px-loteador:ready' && !owner) {
					 if (message.project !== projectRoot || !message.user) {
						 finish(new Error('Verifica el proyecto y la cuenta del servidor.'));
						 return;
					 }
					 owner = message.user;
					 if (['save', 'invite', 'revoke'].includes(payload.action) && serverOwner && owner !== serverOwner) {
						 finish(new Error('La cuenta cambió. Carga tu mapa antes de guardar.'));
						 return;
					 }
					 popup.postMessage({ type: 'px-loteador:request', id, payload }, bridge.origin);
				 } else if (message?.type === 'px-loteador:result' && owner && message.id === id) {
					 finish(null, { owner, status: message.status, body: message.body });
				 }
			 }
			 window.addEventListener('message', receive);
		 });
	}

	async function exchangeMap(action, id = serverProject, name = projectName, openingProject = false) {
		 const payload = { action, map: id };
		 let snapshot;
		 if (action === 'save') {
			 if (last_selection) applyPolygonLabel();
			 snapshot = snapshotForSave();
			 payload.revision = serverRevision;
			 const json = JSON.stringify(snapshot);
			 if (new Blob([json]).size > 8 * 1024 * 1024) throw mapServerError(413);
			 payload.data = encodeText(json);
		 }
		 savingMap = true;
		 try {
			 const { owner, result } = await serverRequest(payload);
			 const revision = Number(result.getAttribute('revision'));
			 if (result.localName !== 'map' || result.getAttribute('status') !== 'ok' || !result.hasAttribute('revision')
				 || !Number.isSafeInteger(revision) || revision < 0 || (snapshot && revision !== serverRevision + 1)) {
				 throw new Error('El servidor no confirmó la operación.');
			 }
			 if (snapshot) {
				 const { currentStore, config, layers } = snapshot;
				 savedGeometry = JSON.stringify({ currentStore, config, layers });
				 resetSelectionStyleChanges();
				 setMapStatus('Mapa guardado en el servidor.');
			 } else {
				 const encoded = result.querySelector('own')?.textContent ?? result.textContent;
				 const others = Array.from(result.querySelectorAll('others > map'), node => decodeMap(node.textContent));
				 if (!revision && !others.length && id === serverProject && !serverOwner && !openingProject) throw new Error('Todavía no hay un mapa guardado para esta cuenta.');
				 if (!revision && id === serverProject && !confirm('Tu cuenta aún no tiene elementos guardados. ¿Abrir el proyecto vacío de elementos propios?')) return false;
				 if (!await replaceMap(revision ? decodeMap(encoded) : emptyMap(), !revision && id === serverProject)) return false;
				 activateProject(id, name);
				 showSharedShapes(others);
				 sharedMapRevision = null;
				 setMapStatus('Mapa cargado del servidor.');
			 }
			 serverRevision = revision;
			 serverOwner = owner;
			 return true;
		 } finally {
			 savingMap = false;
		 }
	}

	function snapshotForSave() {
		 const snapshot = captureMapSnapshot();
		 if (settings.projectMode || serverBase || driveEnabled) {
			 const center = map.getCenter();
			 snapshot.view = { lat: center.lat(), lng: center.lng(), zoom: map.getZoom() };
		 }
		 return snapshot;
	}


	function setMapStatus(message, error = false) {
		 const notice = document.getElementById('map-notice');
		 notice.textContent = message;
		 notice.classList.toggle('error', error);
		 notice.hidden = false;
		 clearTimeout(noticeTimer);
		 noticeTimer = setTimeout(() => { notice.hidden = true; }, error ? 9000 : 3500);
		 for (const status of document.querySelectorAll('[data-map-save-status]')) {
				status.textContent = message;
				status.classList.toggle('text-danger', error);
				status.classList.toggle('text-muted', !error);
		 }
	}

	function mapServerError(status) {
		 if (status === 401) return new Error('Clave incorrecta. Verifica la clave del mapa.');
		 if (status === 409) return new Error('Otra pesta\u00f1a o equipo guard\u00f3 cambios. Guarda tus cambios en este navegador antes de abrir la versi\u00f3n del servidor.');
		 if (status === 413) return new Error('El mapa excede el tama\u00f1o admitido por el servidor.');
		 return new Error('El servidor no pudo completar la operaci\u00f3n (' + status + ').');
	}

	async function sharedMapRequest(key, options = {}) {
		 const endpoint = new URL(sharedApi);
		 if (options.query) {
				for (const [name, value] of new URLSearchParams(options.query)) endpoint.searchParams.set(name, value);
		 }
		 const response = await fetch(endpoint, {
				method: options.method || 'GET',
				cache: 'no-store',
				body: options.body,
				headers: { 'X-Map-Key': key, ...options.headers }
		 });
		 if (!response.ok) throw mapServerError(response.status);
		 return response;
	}

	async function readSharedMap(key) {
		 const response = await sharedMapRequest(key);
		 const revision = Number(response.headers.get('X-Map-Revision'));
		 const snapshot = response.status === 204 ? null : await response.json();
		 return { revision, snapshot };
	}

	async function writeSharedMap(snapshot) {
		 const bytes = new TextEncoder().encode(JSON.stringify(snapshot));
		 if (bytes.length > 8 * 1024 * 1024) throw mapServerError(413);
		 const chunkSize = 120000;
		 const count = Math.ceil(bytes.length / chunkSize);
		 const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
		 const headers = { 'X-Map-Revision': String(sharedMapRevision) };
		 for (let part = 0; part < count; part++) {
				await sharedMapRequest(sharedMapKey, {
					 method: 'POST',
					 query: '?action=part&id=' + id + '&count=' + count + '&part=' + part,
					 headers,
					 body: bytes.subarray(part * chunkSize, (part + 1) * chunkSize)
				});
		 }
		 const response = await sharedMapRequest(sharedMapKey, {
				method: 'POST',
				query: '?action=commit&id=' + id + '&count=' + count,
				headers
		 });
		 sharedMapRevision = Number(response.headers.get('X-Map-Revision'));
	}

	function showSharedMapAccess(intent) {
		 mapAccessIntent = intent;
		 mapAccessAttempt++;
		 document.querySelector('#map-access-form [type=submit]').disabled = false;
		 document.getElementById('map-access-title').textContent = intent === 'save'
				? 'Guardar mapa compartido' : 'Abrir mapa compartido';
		 document.getElementById('map-access-legend').textContent = intent === 'save'
				? 'Autoriza el guardado en el servidor.' : 'Carga la versi\u00f3n guardada en el servidor.';
		 document.getElementById('map-access-error').textContent = '';
		 document.getElementById('map-editor-key').value = '';
		 document.getElementById('map-access-local-actions').hidden = intent !== 'save';
		 document.getElementById('map-access-dialog').showModal();
	}

	async function submitSharedMapAccess(event) {
		 event.preventDefault();
		 const form = event.currentTarget;
		 const dialog = form.closest('dialog');
		 const attempt = ++mapAccessAttempt;
		 const keyInput = document.getElementById('map-editor-key');
		 const key = keyInput.value.trim();
		 const submitButton = form.querySelector('[type=submit]');
		 submitButton.disabled = true;
		 try {
				const shared = await readSharedMap(key);
				if (!dialog.open || attempt !== mapAccessAttempt) return;
				if (mapAccessIntent === 'save' && sharedMapRevision === null && shared.revision > 0) {
					 throw new Error('Ya hay una copia compartida. Puedes guardar tus cambios en este navegador o descargar un respaldo.');
				}
				sharedMapKey = key;
				sessionStorage.setItem(sharedMapKeyName, key);
				dialog.close();
				if (mapAccessIntent === 'open') {
					 sessionStorage.setItem(openServerCopyFlag, '1');
					 window.location.reload();
					 return;
				}
				sharedMapRevision ??= shared.revision;
				await saveStores();
		 } catch (error) {
				if (dialog.open && attempt === mapAccessAttempt) {
					 document.getElementById('map-access-error').textContent = error.message;
				}
		 } finally {
				if (attempt === mapAccessAttempt) {
					 submitButton.disabled = false;
					 keyInput.value = '';
				}
		 }
	}

	function secureMapUrl() {
		 const url = new URL(location.href);
		 url.protocol = 'https:';
		 return url.href;
	}

	function initSharedMap() {
		 initFileMenu();
		 document.getElementById('map-access-form').addEventListener('submit', submitSharedMapAccess);
		 const dialog = document.getElementById('map-access-dialog');
		 dialog.querySelector('form').insertAdjacentHTML('beforeend', `
				<div id="map-access-local-actions" class="mt-2" hidden>
					 <button type="button" class="btn btn-outline-primary btn-sm mt-1" data-save-local>Guardar en este navegador</button>
					 <button type="button" class="btn btn-outline-secondary btn-sm mt-1" id="map-download-backup">Descargar respaldo</button>
				</div>`);
		 dialog.querySelector('#map-download-backup').addEventListener('click', downloadMapBackup);
		 dialog.querySelector('[data-save-local]').addEventListener('click', async () => {
				mapAccessAttempt++;
				dialog.querySelector('[type=submit]').disabled = false;
				document.getElementById('map-editor-key').value = '';
				if (await saveStores(true)) dialog.close();
		 });

		 if (usesSharedMap || serverBase || driveEnabled) {
				for (const button of document.querySelectorAll('[data-save-map]')) {
					 button.insertAdjacentHTML('afterend',
							'<button type="button" class="btn btn-outline-secondary btn-sm" data-save-local>Guardar en este navegador</button>');
					 if (button.classList.contains('w-100')) button.nextElementSibling.classList.add('w-100', 'mt-1');
					 button.nextElementSibling.addEventListener('click', () => saveStores(true));
				}
		 } else if (sharedApi) {
				const link = document.getElementById('map-https-link');
				link.href = secureMapUrl();
				link.target = window.parent === window ? '_self' : '_parent';
				if (window.parent !== window) {
					 link.addEventListener('click', event => {
							event.preventDefault();
							window.parent.postMessage({ type: 'px-loteador:https' }, location.origin);
					 });
				}
				document.getElementById('http-map-banner').hidden = false;
				for (const button of document.querySelectorAll('[data-save-map]')) button.textContent = 'Guardar copia local';
		 }
	}

	function hasUnsavedChanges() {
		 return savingMap || hasUnsavedChangesForLoad();
	}

	function hasUnsavedChangesForLoad() {
		 if (!storesRepoLoaded) return false;
		 if (drawingOrigin || networkLinkDraft) return true;
		 if (last_selection) applyPolygonLabel();
		 return JSON.stringify(captureMapSnapshot()) !== savedGeometry;
	}

	async function saveStores(localOnly = false) {
		 if (drawingOrigin || savingMap || !storesRepoLoaded || (driveProject && !driveProject.own)) return false;
		 if (driveEnabled && !localOnly) {
             document.getElementById('drive-save').click();
             return false;
         }
         if (serverBase && !localOnly) {
			 try {
				 return await exchangeMap('save');
			 } catch (error) {
				 setMapStatus(error.message, true);
				 return false;
			 }
		 }
		 const publish = usesSharedMap && !localOnly;
		 if (publish && (!sharedMapKey || sharedMapRevision === null)) {
				showSharedMapAccess('save');
				return false;
		 }
		 if (last_selection) applyPolygonLabel();
		 savingMap = true;
		 setMapStatus('Guardando…');
		 try {
				const snapshot = snapshotForSave();
				if (publish) {
					 await writeSharedMap(snapshot);
					 try {
							const saved = await browserMapSnapshot({ ...snapshot, baseSharedRevision: sharedMapRevision });
							savedMapRevision = saved.revision;
					 } catch (backupError) {
							console.warn('No se pudo actualizar la copia local.', backupError);
					 }
					 setMapStatus('Mapa guardado en el servidor.');
				} else {
					 if (driveProject) {
                         snapshot.driveVersion = driveProject.own?.version;
                         snapshot.drivePending = true;
                     } else if (serverBase) {
                         snapshot.serverUrl = serverBase.href;
						 snapshot.serverRevision = serverRevision;
						 snapshot.serverProject = serverProject;
						 snapshot.serverOwner = serverOwner;
					 }
					 const draft = usesSharedMap
							? { ...snapshot, pendingPublish: true, baseSharedRevision: sharedMapRevision }
							: snapshot;
					 const saved = await browserMapSnapshot(draft);
					 savedMapRevision = saved.revision;
					 if (usesSharedMap) sessionStorage.removeItem(openServerCopyFlag);
					 setMapStatus('Mapa guardado en este navegador.');
				}
				const { currentStore, config, layers } = snapshot;
				savedGeometry = JSON.stringify({ currentStore, config, layers });
				resetSelectionStyleChanges();
				updateSelectionPanelListing();
				return true;
		 } catch (error) {
				console.error('No se pudo guardar el mapa.', error);
				const message = publish || error?.name === 'MapSaveConflict'
					 ? error.message : 'No se pudo guardar en este navegador. Puedes descargar una copia JSON.';
				const dialog = document.getElementById('map-access-dialog');
				if (dialog.open) document.getElementById('map-access-error').textContent = message;
				setMapStatus(message, true);
				return false;
		 } finally {
				savingMap = false;
		 }
	}

	function downloadMapBackup() {
		 if (!storesRepoLoaded) return;
		 if (last_selection) applyPolygonLabel();
		 const backup = { format: 'panax-loteador-v1', ...captureMapSnapshot() };
		 download(JSON.stringify(backup), 'mapa-loteador.json', 'application/json');
	}

	function exportStores() {
		 if (!storesRepoLoaded) return;
		 const { config, layers } = captureMapSnapshot();
		 download(JSON.stringify(config), 'stores.json', 'application/json');
		 for (const [name, layer] of Object.entries(layers)) {
				download(JSON.stringify(layer), name + '.json', 'application/json');
		 }
	}

	async function restoreStores(fileInput) {
		 const files = Array.from(fileInput.files);
		 fileInput.value = '';
		 if (driveProject) return setMapStatus('Cierra el proyecto de Drive antes de importar JSON.', true);
         if (!files.length || savingMap || drawingOrigin || !storesRepoLoaded) return;

		 savingMap = true;
		 try {
				const data = new Map();
				for (const file of files) {
					 const name = file.name.replace(/(?: \(\d+\))?\.json$/i, '');
					 if (data.has(name)) throw new Error('Selecciona una sola copia de cada archivo JSON.');
					 data.set(name, JSON.parse(await file.text()));
				}
				const entry = files.length === 1 ? data.values().next().value : null;
				const backup = ['panax-loteador-v1', 'sanleonel-loteador-v1'].includes(entry?.format) ? entry : null;
				const config = backup?.config ?? data.get('stores');
				if (!config || Array.isArray(config) || typeof config !== 'object') {
					 throw new Error('Selecciona stores.json junto con los archivos JSON de sus capas.');
				}
				const names = Object.keys(config);
				const layers = backup?.layers ?? Object.fromEntries(data);
				const missing = names.find(name => !Array.isArray(layers[name]));
				if (missing) throw new Error('Falta el archivo de la capa ' + missing + '.json.');
				if (!confirm('\u00bfRecuperar este mapa? Se reemplazar\u00e1 la copia guardada en este navegador.')) return;

				const restored = await browserMapSnapshot({
					 currentStore: names.includes(backup?.currentStore) ? backup.currentStore : (names.includes(currentStore) ? currentStore : names[0]),
					 config,
					 layers: Object.fromEntries(names.map(name => [name, layers[name]])),
					 pendingPublish: usesSharedMap,
					 baseSharedRevision: sharedMapRevision,
					 ...(serverBase ? { serverUrl: serverBase.href, serverProject, serverOwner, serverRevision } : {})
				});
				if (usesSharedMap) sessionStorage.removeItem(openServerCopyFlag);
				savedMapRevision = restored.revision;
				await replaceMap(restored, true);
				setMapStatus('Copia JSON recuperada en este navegador.');
		 } catch (error) {
				setMapStatus(error?.message || 'No se pudieron recuperar los archivos JSON.', true);
		 } finally {
				savingMap = false;
		 }
	}

	function loadData(set_name = 'elements') {
		 return fetch(new URL(encodeURIComponent(set_name) + '.json', dataBase)).then(response => {
				if (response.status === 404) return null;
				if (!response.ok) throw new Error('No se pudo cargar la capa ' + set_name);
				return response.json();
		 });
	}

	function toggleStreetNames() {
		 if (!map) return;
		 showStreetNames = !showStreetNames;
		 map.setMapTypeId(showStreetNames ? 'hybrid' : 'satellite');
	}

	async function toggleDemarcaciones() {
		 return toggleStoreVisibility('demarcaciones');
	}

	async function toggleBaches() {
		 return toggleStoreVisibility('baches');
	}

	async function toggleLuminarias() {
		 return toggleStoreVisibility('luminarias');
	}

	async function toggleSelection() {
		 // hook para "Solicitar pipa" u otros reportes
	}

	async function initMap() {
		 const params = new URLSearchParams(window.location.search);
		 const coordinates = params.has('center')
				? params.get('center').split(',')
				: [params.get('lat'), params.get('lng')];
		 const [lat, lng] = coordinates.map(value => Number(value?.trim() || NaN));
		 const center = coordinates.length === 2 && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
				? { lat, lng }
				: settings.center || { lat: 0, lng: 0 };
		 const zoomParam = params.get('zoom')?.trim() || '';
		 const zoom = /^\d{1,2}(?:\.\d+)?$/.test(zoomParam) && Number(zoomParam) <= 22 ? Number(zoomParam) : (settings.zoom ?? 17);

		 map = new maps.Map(document.getElementById('map'), {
				zoom,
				center,
				streetViewControl: false,
				cameraControl: false,
				zoomControl: false,
				tilt: 0,
				mapTypeId: 'satellite'
		 });

		 if (featureEnabled('map-zoom')) {
				map.getDiv().insertAdjacentHTML('afterend', `
   <div id="map-zoom-controls" class="btn-group-vertical shadow-sm" role="group" aria-label="Zoom del mapa">
      <button type="button" class="btn btn-light" aria-label="Acercar" title="Acercar" data-zoom-step="1">+</button>
      <button type="button" class="btn btn-light" aria-label="Alejar" title="Alejar" data-zoom-step="-1">−</button>
   </div>`);
				document.getElementById('map-zoom-controls').addEventListener('click', event => {
					 const button = event.target.closest('button[data-zoom-step]');
					 if (button) map.setZoom(map.getZoom() + Number(button.dataset.zoomStep));
				});
		 }
		 map.addListener('idle', updateMapViewUrl);
		 bindDrawingHistory(map.getDiv());
		 bindSelection(map.getDiv());
		 geocoder = maps.Geocoder ? new maps.Geocoder() : null;
		 if (settings.projectMode) bindMapSearch();

		 // Cargar stores completos
		 await loadStoresRepo();

		 maps.event.addListener(map, "click", function (event) {
				if (networkLinkDraft) {
					 event.stop();
					 return;
				}
				if (drawingOrigin) {
					 event.stop();
					 addPolygonVertex(event.latLng);
					 return;
				}

				if (drawingWithButton) beginDrawing(event.latLng);
				else unselect(last_selection);
		 });

		 map.addListener("contextmenu", toggleDrawing);

		 // Mostrar capas según su bandera visible
		 refreshStoreVisibility();
		 savedGeometry = JSON.stringify(captureMapSnapshot());
		 if (settings.projectMode) {
			 if (settings.parcelExtension) {
				 import(sameOriginUrl(settings.parcelExtension).href)
					 .then(() => {
						 selectHls = window.mountParcelHls(map, maps);
						 updateHlsSelection();
					 })
					 .catch(error => console.warn('No se cargó la extensión del loteador.', error));
			 }
			 if (new URL(params.get('config'), location.href).searchParams.get('selectParcel') === '1') {
				 const parcel = stores[projectLayer]?.layer.find(shape => shape instanceof maps.Polygon);
				 if (parcel && stores.Predios.visible) {
					 selectShape.call(parcel);
					 if (settings.parcelOnly) zoomToPolygon(parcel);
				 }
			 }
			 window.parent.postMessage({ type: 'px-loteador:project-ready' }, location.origin);
		 }
	}

	function zoomToPolygon(polygon) {
		 const bounds = new maps.LatLngBounds();
		 polygon.getPaths().forEach(path => path.forEach(point => bounds.extend(point)));
		 if (bounds.isEmpty()) return;

		 const panel = document.getElementById('polygon-panel');
		 const mapElement = map.getDiv();
		 const panelWidth = Math.min(panel.offsetWidth, Math.floor(mapElement.clientWidth * .46));
		 map.fitBounds(bounds, {
				top: 60, left: 24, right: panelWidth ? panelWidth + 36 : 24, bottom: 48
		 });
	}

	function bindMapSearch() {
		 const form = document.getElementById('map-search');
		 const input = document.getElementById('map-search-query');
		 const status = document.getElementById('map-search-status');
		 let searchRevision = 0;
		 form.hidden = false;
		 input.addEventListener('input', () => {
				searchRevision++;
				status.textContent = '';
		 });
		 form.addEventListener('submit', async event => {
				event.preventDefault();
				const revision = ++searchRevision;
				const query = input.value.trim();
				if (!query) {
					 status.textContent = 'Escribe un domicilio o un par de coordenadas.';
					 return;
				}

				const coordinates = query.match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(?:\s*[,;]\s*|\s+)([+-]?(?:\d+(?:\.\d+)?|\.\d+))$/);
				if (coordinates) {
					 const lat = Number(coordinates[1]);
					 const lng = Number(coordinates[2]);
					 if (Math.abs(lat) > 90 || Math.abs(lng) > 180) {
							status.textContent = 'Usa una latitud entre −90 y 90 y una longitud entre −180 y 180.';
							return;
					 }
					 map.moveCamera({ center: { lat, lng }, zoom: 17 });
					 status.textContent = 'Mapa centrado en ' + lat + ', ' + lng + '.';
					 return;
				}
				if (/^[+\-\d\s.,;]+$/.test(query)) {
					 status.textContent = 'Ingresa latitud y longitud en decimal, por ejemplo 22.5, -100.5.';
					 return;
				}

				if (!geocoder) { status.textContent = 'Usa latitud y longitud. La búsqueda por domicilio requiere Google Maps.'; return; }
                status.textContent = 'Buscando domicilio…';
				geocoder.geocode({ address: query, region: 'mx' }, (results, code) => {
					 if (revision !== searchRevision) return;
					 const result = results?.[0];
					 if (code === 'OK' && result) {
							map.fitBounds(result.geometry.viewport);
							status.textContent = result.formatted_address;
					 } else if (code === 'ZERO_RESULTS') {
							status.textContent = 'Sin coincidencias. Prueba con calle, municipio y estado.';
					 } else {
							status.textContent = 'La búsqueda por domicilio no está disponible. Puedes usar coordenadas.';
					 }
				});
		 });
	}

	function updateMapViewUrl() {
		 const center = map.getCenter();
		 const zoom = map.getZoom();
		 if (!center || !Number.isFinite(zoom)) return;

		 const url = new URL(window.location.href);
		 url.searchParams.delete('center');
		 url.searchParams.set('lat', center.lat().toFixed(7));
		 url.searchParams.set('lng', center.lng().toFixed(7));
		 url.searchParams.set('zoom', String(zoom));
		 if (url.href === window.location.href) return;
		 history.replaceState(history.state, '', url);
		 if (window.parent !== window) {
				window.parent.postMessage({
					 type: 'px-loteador:view',
					 lat: url.searchParams.get('lat'),
					 lng: url.searchParams.get('lng'),
					 zoom: url.searchParams.get('zoom')
				}, location.origin);
		 }
	}

	function claimMapContextMenu(event) {
		 const nativeEvent = event.domEvent;
		 if (!(nativeEvent instanceof MouseEvent) || nativeEvent.type !== 'contextmenu' || nativeEvent.button !== 2) {
				return false;
		 }

		 const mapElement = map.getDiv();
		 const targetUnderPointer = document.elementFromPoint(nativeEvent.clientX, nativeEvent.clientY);
		 if (!mapElement.contains(nativeEvent.target) || !mapElement.contains(targetUnderPointer)
				|| handledMapContextMenus.has(nativeEvent)) {
				return false;
		 }

		 handledMapContextMenus.add(nativeEvent);
		 nativeEvent.preventDefault();
		 event.stop();
		 return true;
	}

	let selectionDrag = null;
	let ignoreContextUntil = 0;

	function selectGroup(items) {
		 clearSelection();
		 if (!items.length) {
			 setMapStatus('No hay elementos en esta selección.');
			 return;
		 }
		 if (items.length === 1) {
			 selectShape.call(items[0]);
			 return;
		 }
		 selectedItems = items;
		 last_selection = items.at(-1);
		 for (const shape of items) {
			 if (shape instanceof maps.Polygon) shape.setOptions({ strokeWeight: 5 });
		 }
		 showPolygonPanel(true);
		 updateSelectionPanelListing();
	}

	function selectByFilter(filter, inside) {
		 if (!storesRepoLoaded || drawingOrigin || networkLinkDraft) return;
		 if (drawingWithButton) setProjectDrawing(false);
		 if (filter === 'none') return clearSelection();
		 if (filter === 'delete') {
			 if (selectedItems.length !== 1) return setMapStatus('Selecciona un solo elemento para eliminarlo.');
			 if (confirm('¿Deseas borrar el elemento seleccionado?')) {
				 removeShape(last_selection);
				 renderLayersList();
			 }
			 return;
		 }
		 const items = [];
		 for (const [name, store] of Object.entries(stores)) {
			 if (filter === 'active' && currentStore !== name) continue;
			 if (filter !== 'all' && filter !== 'active' && !store.visible) continue;
			 if ((filter === 'marker' || filter === 'polygon') && filter !== store.type) continue;
			 for (const shape of store.layer) {
				 if (!inside || inside(shape)) items.push(shape);
			 }
		 }
		 selectGroup(items);
	}

	function cancelSelectionDrag() {
		 selectionDrag = null;
		 document.getElementById('selection-box').hidden = true;
		 ignoreContextUntil = performance.now() + 500;
	}

	function bindSelection(element) {
		 const box = document.getElementById('selection-box');
		 document.getElementById('selection-menu').addEventListener('click', event => {
			 const choice = event.target.closest('[data-select]');
			 if (!choice) return;
			 if (drawingOrigin || networkLinkDraft) return setMapStatus('Termina o cancela el trazado o la conexión primero.');
			 selectByFilter(choice.dataset.select);
		 });
		 // Impide que Maps desplace el mapa durante la selección con botón derecho.
		 element.addEventListener('mousedown', event => {
			 if (selectionDrag && event.button === 2) event.stopPropagation();
		 }, true);
		 element.addEventListener('pointerdown', event => {
			 if (event.button !== 2 || drawingOrigin || networkLinkDraft) return;
			 event.stopPropagation();
			 ignoreContextUntil = 0;
			 selectionDrag = { id: event.pointerId, x: event.clientX, y: event.clientY };
		 }, true);
		 document.addEventListener('pointermove', event => {
			 if (event.pointerId !== selectionDrag?.id) return;
			 const { x, y } = selectionDrag;
			 const width = Math.abs(event.clientX - x);
			 const height = Math.abs(event.clientY - y);
			 if (box.hidden && Math.max(width, height) < 6) return;
			 box.hidden = false;
			 Object.assign(box.style, {
				 left: Math.min(x, event.clientX) + 'px', top: Math.min(y, event.clientY) + 'px',
				 width: width + 'px', height: height + 'px'
			 });
		 }, true);
		 document.addEventListener('pointerup', event => {
			 if (event.pointerId !== selectionDrag?.id) return;
			 const click = selectionDrag.click;
			 selectionDrag = null;
			 if (box.hidden) {
				 click?.();
				 return;
			 }
			 const rect = box.getBoundingClientRect();
			 cancelSelectionDrag();
			 const viewport = element.getBoundingClientRect();
			 const center = map.getCenter();
			 const scale = 256 * 2 ** map.getZoom();
			 const mercator = lat => Math.asinh(Math.tan(lat * Math.PI / 180)) / (2 * Math.PI);
			 const inBox = point => {
				 const longitude = (point.lng() - center.lng() + 540) % 360 - 180;
				 const x = viewport.left + viewport.width / 2 + scale * longitude / 360;
				 const y = viewport.top + viewport.height / 2 + scale * (mercator(center.lat()) - mercator(point.lat()));
				 return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
			 };
			 selectByFilter('visible', shape => shape instanceof maps.Marker
				 ? inBox(shape.getPosition())
				 : shape.getPath().getArray().every(inBox));
		 }, true);
		 document.addEventListener('pointercancel', event => {
			 if (event.pointerId === selectionDrag?.id) cancelSelectionDrag();
		 }, true);
		 window.addEventListener('blur', () => { if (selectionDrag) cancelSelectionDrag(); });
	}

	function shapeContextMenu(shape, event) {
		 if (drawingOrigin) return toggleDrawing(event);
		 if (!claimMapContextMenu(event) || networkLinkDraft || performance.now() < ignoreContextUntil) return;
		 if (selectionDrag) {
			 selectionDrag.click = () => toggleShapeSelection(shape, event);
			 return;
		 }
		 toggleShapeSelection(shape, event);
	}

	function toggleShapeSelection(shape, event) {
		 if (shape instanceof maps.Polygon && shape === last_selection && event.vertex != null) {
			 const path = shape.getPath();
			 if (path.getLength() > 2) path.removeAt(event.vertex);
			 return;
		 }
		 if (drawingWithButton) setProjectDrawing(false);
		 if (selectedItems.includes(shape)) removeFromSelection(shape);
		 else if (!selectedItems.length) selectShape.call(shape);
		 else addToSelection(shape);
	}

	function toggleDrawing(event) {
		 if (!event.latLng || !claimMapContextMenu(event) || networkLinkDraft || performance.now() < ignoreContextUntil) return;
		 if (selectionDrag) {
			 selectionDrag.click = () => beginDrawing(event.latLng);
			 return;
		 }
		 if (drawingOrigin) finishDrawingDraft();
		 else beginDrawing(event.latLng);
	}


	function beginDrawing(point, record = true) {
				clearSelection();
				drawingOrigin = new maps.Marker({
					 map,
					 position: point,
					 clickable: false,
					 zIndex: maps.Marker.MAX_ZINDEX + 2
				});
				setMarkerStyle(drawingOrigin, markerPreference.markerStyle, markerPreference.markerColors);
				map.setOptions({ draggableCursor: 'crosshair' });
				addToSelection(drawingOrigin);
				document.getElementById('drawing-controls').hidden = false;
				if (record) recordDrawingGeometry();
	}

	function setProjectDrawing(enabled) {
		 drawingWithButton = enabled;
		 const button = document.getElementById('project-draw');
		 button.textContent = enabled ? 'Finalizar' : 'Trazar';
		 button.setAttribute('aria-pressed', String(enabled));
		 map.setOptions({ draggableCursor: enabled ? 'crosshair' : null });
	}

	function toggleProjectDrawing() {
		 if (!storesRepoLoaded || networkLinkDraft) return;
		 if (!drawingOrigin) {
			 if (!drawingWithButton) clearSelection();
			 setProjectDrawing(!drawingWithButton);
		 } else {
			 finishDrawingDraft({ allowPartial: true });
		 }
	}

	function bindDrawingHistory(mapElement) {
		 mapElement.addEventListener('pointerdown', event => {
				if (event.button !== 0 || !drawingOrigin) return;
				drawingPointer = { id: event.pointerId };
		 }, true);

		 function finishPointerEdit(event) {
				const pointer = drawingPointer;
				if (!pointer || event.pointerId !== pointer.id) return;
				// Google Maps can finish inserting or moving a vertex on pointer release.
				setTimeout(() => {
					 if (drawingPointer !== pointer) return;
					 drawingPointer = null;
					 recordDrawingGeometry();
				}, 0);
		 }

		 document.addEventListener('pointerup', finishPointerEdit, true);
		 document.addEventListener('pointercancel', finishPointerEdit, true);
	}

	function recordDrawingGeometry() {
		 if (!drawingOrigin || drawingPointer) return;
		 const points = polygonDraft ? polygonDraft.getPath().getArray().slice() : [drawingOrigin.getPosition()];
		 const previous = drawingHistory.at(-1);
		 if (previous?.length === points.length && previous.every((point, i) => point.equals(points[i]))) return;
		 drawingHistory.push(points);
		 drawingRedo.length = 0;
	}

	function observeDraftPath(path) {
		 function geometryChanged() {
				updateSelectionCoordinates();
				recordDrawingGeometry();
		 }
		 path.addListener('insert_at', geometryChanged);
		 path.addListener('set_at', geometryChanged);
		 path.addListener('remove_at', geometryChanged);
	}

	function undoDrawingChange() {
		 if (drawingPointer || !drawingHistory.length) return;
		 drawingRedo.push(drawingHistory.pop());
		 const points = drawingHistory.at(-1);
		 if (points) restoreDrawingGeometry(points);
		 else clearDrawingDraft(false, { keepRedo: true });
	}

	function redoDrawingChange() {
		 if (drawingPointer || !drawingRedo.length) return;
		 const points = drawingRedo.pop();
		 drawingHistory.push(points);
		 restoreDrawingGeometry(points);
	}

	function restoreDrawingGeometry(points) {
		 if (!drawingOrigin) {
				beginDrawing(points[0], false);
				if (points.length > 1) showDraftPolygon(points.slice());
		 } else if (points.length === 1 && polygonDraft) {
				showDraftMarker(points[0]);
		 } else if (polygonDraft) {
				polygonDraft.setPath(points.slice());
				observeDraftPath(polygonDraft.getPath());
				updateSelectionCoordinates();
		 } else {
				showDraftPolygon(points.slice());
		 }
	}

	function finishDrawingDraft({ fromPanel = false, allowPartial = fromPanel } = {}) {
		 if (!drawingOrigin) return false;
		 if (!allowPartial && polygonDraft && polygonDraft.getPath().getLength() < 3) return false;

		 const isPolygon = !!polygonDraft;
		 const [data] = getAllCoordinates([polygonDraft || drawingOrigin]);
		 const store = getDrawingStore(isPolygon ? 'polygon' : 'marker');
		 clearDrawingDraft(fromPanel);
		 if (!store.visible) {
				store.visible = true;
				refreshStoreVisibility();
		 }
		 const shape = isPolygon ? initLayer(data, store.layer) : initMarker(data, store.layer);
		 selectShape.call(shape, undefined, fromPanel);
		 renderLayersList();
		 return true;
	}

	function bindDrawingPanelFocus() {
		 const panel = document.getElementById('polygon-panel');
		 let pointerId;
		 let pendingOrigin;

		 panel.addEventListener('pointerdown', event => {
				pointerId = event.pointerId;
		 }, true);
		 panel.addEventListener('focusin', event => {
				if (event.target.closest('[data-lot-view-control]')) return;
				if (pointerId === undefined) finishDrawingOnPanelFocus();
				else pendingOrigin = drawingOrigin;
		 });

		 function finishAfterPointer(event) {
				if (event.pointerId !== pointerId) return;
				pointerId = undefined;
				const origin = pendingOrigin;
				pendingOrigin = null;
				if (origin) {
					 // Let the pressed control receive its click before the card content changes.
					 setTimeout(() => {
							if (drawingOrigin === origin) finishDrawingOnPanelFocus();
					 }, 0);
				}
		 }

		 document.addEventListener('pointerup', finishAfterPointer, true);
		 document.addEventListener('pointercancel', finishAfterPointer, true);
	}

	function finishDrawingOnPanelFocus() {
		 if (!drawingOrigin) return;

		 const label = document.getElementById('polygon-label-input');
		 const draftLabel = label.value;
		 if (finishDrawingDraft({ fromPanel: true })) label.value = draftLabel;
	}

	function getDrawingStore(type) {
		 const active = stores[currentStore];
		 if (active?.type === type) return active;

		 const baseName = type === 'marker' ? 'marcadores' : 'trazado';
		 let name = baseName;
		 for (let suffix = 2; stores[name] && stores[name].type !== type; suffix++) {
				name = baseName + '_' + suffix;
		 }
		 if (!stores[name]) {
				stores[name] = { name, type, layer: [], visible: false, loaded: true };
				rebuildReclassSelect();
		 }
		 return stores[name];
	}

	function addPolygonVertex(point) {
		 if (!point) return;
		 if (polygonDraft) {
				const path = polygonDraft.getPath();
				if (path.getAt(0).equals(point)) {
					 finishDrawingDraft();
					 return;
				}
				if (!path.getArray().some(vertex => vertex.equals(point))) {
					 path.push(point);
				}
				return;
		 }

		 const origin = drawingOrigin.getPosition();
		 if (origin.equals(point)) return;
		 showDraftPolygon([origin, point]);
		 recordDrawingGeometry();
	}

	function showDraftPolygon(points) {
		 drawingOrigin.setMap(null);
		 polygonDraft = new maps.Polygon({
				map,
				paths: points,
				editable: true,
				strokeColor: '#36688f',
				strokeOpacity: 0.8,
				strokeWeight: 3,
				fillColor: '#36688f',
				fillOpacity: 0.35
		 });
		 polygonDraft.label = drawingOrigin.labelText;
		 polygonDraft.addListener('click', event => {
				event.stop();
				if (event.vertex === 0) finishDrawingDraft();
				else if (event.vertex == null && event.edge == null) addPolygonVertex(event.latLng);
		 });
		 polygonDraft.addListener('contextmenu', event => {
				if (event.vertex == null) {
					 toggleDrawing(event);
					 return;
				}
				if (!claimMapContextMenu(event)) return;

				const path = polygonDraft.getPath();
				path.removeAt(event.vertex);
				if (path.getLength() === 1) showDraftMarker(path.getAt(0));
		 });
		 observeDraftPath(polygonDraft.getPath());
		 clearSelection();
		 addToSelection(polygonDraft);
	}

	function showDraftMarker(point) {
		 drawingOrigin.setPosition(point);
		 drawingOrigin.labelText = polygonDraft.label;
		 drawingOrigin.setLabel(buildMarkerLabel(polygonDraft.label));
		 drawingOrigin.setMap(map);
		 polygonDraft.setMap(null);
		 polygonDraft = null;
		 clearSelection();
		 addToSelection(drawingOrigin);
	}

	function clearDrawingDraft(keepPanel = false, { keepRedo = false } = {}) {
		 if (!keepRedo) drawingRedo.length = 0;
		 if (drawingWithButton) setProjectDrawing(false);
		 if (!drawingOrigin) return;
		 document.getElementById('drawing-controls').hidden = true;
		 drawingPointer = null;
		 drawingHistory.length = 0;
		 drawingOrigin.setMap(null);
		 drawingOrigin = null;
		 if (polygonDraft) {
				polygonDraft.setMap(null);
				polygonDraft = null;
		 }
		 map.setOptions({ draggableCursor: null });
		 clearSelection(keepPanel);
	}

	document.addEventListener('keydown', event => {
		 const key = event.key.toLowerCase();
		 const undo = key === 'z' && !event.shiftKey;
		 const redo = (key === 'y' && !event.shiftKey) || (key === 'z' && event.shiftKey);
		 if (featureEnabled('drawing-shortcuts') && (undo || redo) && (event.ctrlKey || event.metaKey) && !event.altKey
				&& !event.target.closest?.('input, textarea, select, [contenteditable]')) {
				const draft = undo ? drawingOrigin : drawingRedo.length;
				const move = polygonMoves.get(last_selection);
				if (draft || (!drawingOrigin && move?.[undo ? 'undo' : 'redo'].length)) {
					 event.preventDefault();
					 event.stopPropagation();
					 if (draft) {
							if (undo) undoDrawingChange();
							else redoDrawingChange();
					 } else {
							replayPolygonMove(last_selection, move, undo);
					 }
					 return;
				}
		 }
		 if (event.key !== 'Escape' || document.querySelector('dialog[open]')) return;
		 if (selectionDrag) {
			 cancelSelectionDrag();
			 return;
		 }
		 if (drawingOrigin || drawingWithButton || drawingRedo.length) {
				event.preventDefault();
				clearDrawingDraft();
		 } else if (networkLinkDraft) {
				event.preventDefault();
				cancelNetworkLink();
		 } else {
			 clearSelection();
		 }
	}, true);

	function getCoordinates(polygon) {
		 if (!(polygon instanceof maps.Polygon)) return [];
		 const vertices = polygon.getPath();
		 let coordinates = [];
		 for (let i = 0; i < vertices.getLength(); i++) {
				const xy = vertices.getAt(i);
				coordinates.push({ lat: xy.lat(), lng: xy.lng() });
		 }
		 return coordinates;
	}

	function polygonPositions(polygon) {
		 return polygon.getPaths().getArray().map(path => path.getArray().slice());
	}

	function replayPolygonMove(polygon, history, undo) {
		 const from = undo ? history.undo : history.redo;
		 const to = undo ? history.redo : history.undo;
		 const positions = from.pop();
		 to.push(polygonPositions(polygon));
		 history.replaying = true;
		 try {
				polygon.getPaths().forEach((path, i) => {
					 positions[i].forEach((point, j) => path.setAt(j, point));
				});
		 } finally {
				history.replaying = false;
		 }
		 coordinatesChanged(polygon);
		 updatePolygonLabelMarker(polygon);
	}

	function initLayer(el, layer) {
		 let coordinates;
		 let label = null;
		 if (el && el.constructor === {}.constructor) {
				coordinates = el.coord || el.coordinates || [];
				label = el.label || null;
		 } else {
				coordinates = el;
		 }
		 const region = new maps.Polygon({
				paths: coordinates,
				strokeOpacity: 0.8,
				strokeWeight: 3,
				fillOpacity: 0.35
		 });
		 Object.defineProperty(region, 'id', { value: el.id || layer.length + 1 });
		 if (el.attended) {
				region.attended = true;
				const fillColor = normalizePolygonColor(el.pendingStyle?.fillColor);
				const strokeColor = normalizePolygonColor(el.pendingStyle?.strokeColor);
				if (fillColor || strokeColor) region.pendingStyle = { fillColor, strokeColor };
		 }
		 region.customFillColor = normalizePolygonColor(el.fillColor);
		 region.customStrokeColor = normalizePolygonColor(el.strokeColor);
		 layer.push(region);
		 region.setOptions(getPolygonColors(region));
		 region.setMap(map);

		 region.addListener('click', selectShape);

		 region.addListener('contextmenu', event => shapeContextMenu(region, event));

		 maps.event.addListener(region, "dblclick", function () {
				if (drawingOrigin) return;
				const editable = !this.getEditable();
				this.setOptions({ editable, draggable: editable });
		 });

		 region.addListener('mouseover', () => {
				region.setOptions({ ...getPolygonColors(region), strokeWeight: selectedItems.includes(region) ? 5 : 4 });
		 });

		 region.addListener('mouseout', () => {
				region.setOptions({ ...getPolygonColors(region), strokeWeight: selectedItems.includes(region) ? 5 : 3 });
		 });

		 function updateRegionCoordinates() {
				coordinatesChanged(region);
				updatePolygonLabelMarker(region);
		 }

		 const moveHistory = { undo: [], redo: [], start: null, replaying: false };
		 if (featureEnabled('drawing-shortcuts')) {
				region.addListener('dragstart', () => {
					 moveHistory.start = polygonPositions(region);
				});
		 }
		 region.addListener('dragend', () => {
				const start = moveHistory.start;
				moveHistory.start = null;
				if (start) {
					 const end = polygonPositions(region);
					 if (start.some((path, i) => path.some((point, j) => !point.equals(end[i][j])))) {
							moveHistory.undo.push(start);
							moveHistory.redo.length = 0;
							polygonMoves.set(region, moveHistory);
					 }
				}
				updateRegionCoordinates();
		 });

		 function invalidateMoveHistory() {
				if (moveHistory.start) return;
				moveHistory.undo.length = 0;
				moveHistory.redo.length = 0;
		 }

		 let path = region.getPath();
		 maps.event.addListener(path, 'set_at', function () {
				if (moveHistory.replaying) return;
				invalidateMoveHistory();
				let current_index = layer.findIndex(el => el === region);
				let current_coordinates = getCoordinates(region);
				let preceding_shape = layer[current_index - 1];
				if (preceding_shape) {
					 let preceding_coordinates = getCoordinates(preceding_shape);
					 if (preceding_coordinates[current_coordinates.length - 1]?.lat === current_coordinates[0]?.lat && preceding_coordinates[current_coordinates.length - 1]?.lng === current_coordinates[0]?.lng) {
							preceding_coordinates[current_coordinates.length - 2] = current_coordinates[1];
							preceding_shape.setPath(preceding_coordinates);
					 }
					 if (preceding_coordinates[current_coordinates.length - 2]?.lat === current_coordinates[1]?.lat && preceding_coordinates[current_coordinates.length - 2]?.lng === current_coordinates[1]?.lng) {
							preceding_coordinates[current_coordinates.length - 1] = current_coordinates[0];
							preceding_shape.setPath(preceding_coordinates);
					 }
				}
				let following_shape = layer[current_index + 1];
				if (following_shape) {
					 let following_coordinates = getCoordinates(following_shape);
					 if (following_coordinates[0]?.lat === current_coordinates[current_coordinates.length - 1]?.lat && following_coordinates[0]?.lng === current_coordinates[current_coordinates.length - 1]?.lng) {
							following_coordinates[1] = current_coordinates[current_coordinates.length - 2];
							following_shape.setPath(following_coordinates);
					 }
					 if (following_coordinates[1]?.lat === current_coordinates[current_coordinates.length - 2]?.lat && following_coordinates[1].lng === current_coordinates[current_coordinates.length - 2].lng) {
							following_coordinates[0] = current_coordinates[current_coordinates.length - 1];
							following_shape.setPath(following_coordinates);
					 }
				}
				updateRegionCoordinates();
		 });

		 path.addListener('insert_at', () => {
				invalidateMoveHistory();
				updateRegionCoordinates();
		 });
		 path.addListener('remove_at', () => {
				invalidateMoveHistory();
				updateRegionCoordinates();
		 });

		 if (label) {
				region.label = label;
				updatePolygonLabelMarker(region);
		 }

		 return region;
	}

	function initMarker(el, layer) {
		 let position;
		 let label = null;
		 if (el && el.constructor === {}.constructor) {
				position = el.point || el.position || el.coord || { lat: el.lat, lng: el.lng };
				label = el.label || null;
		 } else {
				position = el;
		 }
		 const marker = new maps.Marker({
				position: position,
				map: map,
				draggable: true
		 });
		 setMarkerStyle(marker, el.markerStyle ?? (el.attended ? 'green' : 'default'), el.markerColors);
		 if (el.deviceDetails && typeof el.deviceDetails === 'object') marker.deviceDetails = el.deviceDetails;
		 if (el.attended) marker.attended = true;
		 if (el.address) marker.address = el.address;
		 if (label) {
				marker.labelText = label;
				marker.setLabel(buildMarkerLabel(label));
		 }

		 marker.addListener('click', selectShape);
		 marker.addListener('contextmenu', event => shapeContextMenu(marker, event));
		 marker.addListener('dragend', function () {
				coordinatesChanged(this);
				reverseGeocodeMarker(this);
		 });

		 reverseGeocodeMarker(marker);

		 layer.push(marker);
		 registerNetworkMarker(marker, el);
		 marker.addListener('position_changed', () => {
				if (marker.networkId) refreshNetworkLinks(marker.networkId);
		 });
		 return marker;
	}

	function coordinatesChanged(shape) {
		 if (shape === last_selection) updateSelectionCoordinates();
	}

	function reverseGeocodeMarker(marker) {
		 if (!geocoder || !(marker instanceof maps.Marker)) return;
		 const pos = marker.getPosition();
		 if (!pos) return;
		 geocoder.geocode({ location: pos }, (results, status) => {
				if (status === 'OK' && results && results[0]) {
					 marker.address = results[0].formatted_address;
					 console.log('Dirección geocodificada:', marker.address);
					 if (marker === last_selection) {
							const addr = document.getElementById('marker-address');
							if (addr) addr.innerText = marker.address;
							updateSelectionPanelListing();
					 }
				} else {
					 console.warn('Geocoder falló:', status);
				}
		 });
	}

	function updatePolygonLabelMarker(poly, readOnly = false) {
		 if (!map || !poly) return;
		 if (!(poly instanceof maps.Polygon)) return;

		 // Limpiar label anterior
		 if (poly.labelMarker) {
				poly.labelMarker.setMap(null);
				poly.labelMarker = null;
		 }
		 if (!poly.label) return;

		 const storeName = getShapeStoreName(poly);
		 const store = storeName ? stores[storeName] : null;
		 if (!readOnly && (!store || !store.visible)) {
				// No crear marker si la capa no está visible
				return;
		 }

		 const interactive = !readOnly && featureEnabled('polygon-label-zoom');
		 const label = document.createElement(interactive ? 'button' : 'span');
		 label.className = 'lot-label';
		 label.textContent = poly.label;
		 if (interactive) {
				label.type = 'button';
				label.title = 'Acercar a ' + poly.label;
				label.setAttribute('aria-label', label.title);
				label.addEventListener('click', () => {
					 if (networkLinkDraft) return;
					 if (drawingWithButton && !drawingOrigin) {
						 beginDrawing(getCenter(poly));
						 return;
					 }
					 if (drawingOrigin) {
							addPolygonVertex(getCenter(poly));
							return;
					 }
					 selectShape.call(poly, undefined, true);
					 zoomToPolygon(poly);
				});
				label.addEventListener('contextmenu', event => {
					 event.preventDefault();
					 event.stopPropagation();
					 if (performance.now() < ignoreContextUntil || networkLinkDraft) return;
					 if (drawingOrigin) finishDrawingDraft();
					 else if (selectionDrag) selectionDrag.click = () => toggleShapeSelection(poly, event);
					 else toggleShapeSelection(poly, event);
				});
				maps.OverlayView.preventMapHitsFrom(label);
		 }

		 const overlay = new maps.OverlayView();
		 overlay.onAdd = () => {
				const panes = overlay.getPanes();
				(interactive ? panes.overlayMouseTarget : panes.overlayLayer).append(label);
		 };
		 overlay.draw = () => {
				const point = overlay.getProjection().fromLatLngToDivPixel(getCenter(poly));
				if (!point) return;
				label.style.left = point.x + 'px';
				label.style.top = point.y + 'px';
		 };
		 overlay.onRemove = () => label.remove();
		 poly.labelMarker = overlay;
		 overlay.setMap(map);
	}

	function buildMarkerLabel(text) {
		 if (!text) return null;
		 return {
				text: String(text),
				color: "#ffffff",
				fontSize: "12px",
				fontWeight: "bold"
		 };
	}

	function normalizePolygonColor(value) {
		 return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : undefined;
	}

	function getPolygonColors(shape) {
		 if (shape.customFillColor || shape.customStrokeColor) {
				const fillColor = shape.customFillColor || '#36688f';
				return { fillColor, strokeColor: shape.customStrokeColor || fillColor };
		 }
		 if (shape.attended) return { fillColor: '#00aa00', strokeColor: '#008800' };
		 const color = stores.demarcaciones?.layer.includes(shape) ? '#ffff00' : '#36688f';
		 return { fillColor: color, strokeColor: color };
	}

	function getMarkerImage(style, colors = defaultMarkerColors) {
		 const option = markerStyles[style];
		 if (option.image) return option.image;
		 if (option.file) return 'https://maps.google.com/mapfiles/ms/icons/' + option.file;

		 const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="40" viewBox="0 0 32 40">
				<path d="M16 38C13 32 2 24 2 16a14 14 0 0 1 28 0c0 8-11 16-14 22Z" fill="${colors.fillColor}" stroke="${colors.strokeColor}" stroke-width="2"/>
				<path d="${option.glyph}" fill="none" stroke="${colors.strokeColor}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
		 </svg>`;
		 return 'data:image/svg+xml,' + encodeURIComponent(svg);
	}

	function setMarkerStyle(marker, style, colors) {
		 marker.markerStyle = Object.hasOwn(markerStyles, style) ? style : 'default';
		 marker.markerColors = colors ? {
				fillColor: normalizePolygonColor(colors.fillColor) || defaultMarkerColors.fillColor,
				strokeColor: normalizePolygonColor(colors.strokeColor) || defaultMarkerColors.strokeColor
		 } : undefined;
		 marker.setIcon(marker.markerStyle === 'default' ? null : getMarkerImage(marker.markerStyle, marker.markerColors));
	}

	function loadMarkerPreference() {
		 try {
				const saved = JSON.parse(localStorage.getItem(markerPreferenceKey));
				if (saved && Object.hasOwn(markerStyles, saved.markerStyle)) markerPreference = saved;
		 } catch (error) {
				console.warn('No se pudo leer el tipo de marcador anterior.', error);
		 }
	}

	function rememberMarkerStyle(marker) {
		 markerPreference = { markerStyle: marker.markerStyle, markerColors: marker.markerColors };
		 try {
				localStorage.setItem(markerPreferenceKey, JSON.stringify(markerPreference));
		 } catch (error) {
				console.warn('No se pudo guardar la preferencia de marcador.', error);
		 }
	}

	function renderMarkerStyleChoices() {
		 const list = document.getElementById('marker-style-options');
		 for (const [style, option] of Object.entries(markerStyles)) {
				const button = document.createElement('button');
				button.type = 'button';
				button.className = 'list-group-item list-group-item-action d-flex align-items-center gap-2 py-1 px-2';
				button.dataset.markerStyle = style;
				const image = document.createElement('img');
				image.className = 'marker-style-preview';
				image.alt = '';
				image.src = getMarkerImage(style);
				button.append(image, option.name);
				button.addEventListener('click', () => {
					 applySelectionStyle(style);
					 const picker = document.getElementById('marker-style');
					 picker.open = false;
					 picker.querySelector('summary').focus();
				});
				list.appendChild(button);
		 }
	}

	function applySelectionStyle(requestedStyle) {
		 const shape = last_selection;
		 const fillColor = document.getElementById('polygon-fill-color').value;
		 const strokeColor = document.getElementById('polygon-stroke-color').value;
		 if (shape instanceof maps.Polygon) {
				const current = getPolygonColors(shape);
				if (fillColor === current.fillColor && strokeColor === current.strokeColor) return;

				selectionStyleBeforeChange ??= {
					 shape,
					 fillColor: shape.customFillColor,
					 strokeColor: shape.customStrokeColor
				};
				shape.customFillColor = fillColor;
				shape.customStrokeColor = strokeColor;
				shape.setOptions(getPolygonColors(shape));
		 } else if (shape instanceof maps.Marker) {
				const previousStyle = shape.markerStyle || 'default';
				const style = requestedStyle || previousStyle;
				if (requestedStyle ? style === previousStyle : !markerStyles[style].glyph) return;
				const colors = requestedStyle ? shape.markerColors : { fillColor, strokeColor };

				selectionStyleBeforeChange ??= { shape, markerStyle: previousStyle, markerColors: shape.markerColors };
				setMarkerStyle(shape, style, colors);
				rememberMarkerStyle(shape);
				updateSelectionStyleControls(shape);
		 }
		 document.getElementById('cancel-selection-style').disabled = !selectionStyleBeforeChange;
	}

	function cancelSelectionStyle() {
		 if (!selectionStyleBeforeChange || selectionStyleBeforeChange.shape !== last_selection) return;
		 const { shape, fillColor, strokeColor, markerStyle, markerColors } = selectionStyleBeforeChange;
		 if (shape instanceof maps.Polygon) {
				shape.customFillColor = fillColor;
				shape.customStrokeColor = strokeColor;
				shape.setOptions(getPolygonColors(shape));
		 } else {
				setMarkerStyle(shape, markerStyle, markerColors);
				rememberMarkerStyle(shape);
		 }
		 resetSelectionStyleChanges();
		 updateSelectionStyleControls(shape);
	}

	function resetSelectionStyleChanges() {
		 selectionStyleBeforeChange = null;
		 document.getElementById('cancel-selection-style').disabled = true;
	}

	function updateSelectionStyleControls(shape) {
		 const fillInput = document.getElementById('polygon-fill-color');
		 const strokeInput = document.getElementById('polygon-stroke-color');
		 const polygon = shape instanceof maps.Polygon;
		 const style = shape.markerStyle || 'default';
		 const option = markerStyles[style];
		 const markerColors = shape.markerColors || defaultMarkerColors;
		 const colors = polygon ? getPolygonColors(shape) : markerColors;
		 fillInput.disabled = strokeInput.disabled = !polygon && !option.glyph;
		 fillInput.value = colors.fillColor;
		 strokeInput.value = colors.strokeColor;
		 document.getElementById('marker-style-group').hidden = polygon;
		 document.getElementById('marker-device-fields').hidden = polygon || !option.device;
		 updateNetworkLinkControls();
		 if (polygon) return;

		 document.getElementById('marker-style-image').src = getMarkerImage(style, markerColors);
		 document.getElementById('marker-style-name').textContent = option.name;
		 for (const button of document.querySelectorAll('#marker-style-options [data-marker-style]')) {
				const value = button.dataset.markerStyle;
				button.classList.toggle('active', value === style);
				button.setAttribute('aria-pressed', String(value === style));
				if (markerStyles[value].glyph) button.querySelector('img').src = getMarkerImage(value, markerColors);
		 }
		 const fields = document.querySelectorAll('#marker-device-fields [data-device-field]');
		 for (const field of fields) field.value = shape.deviceDetails?.[field.dataset.deviceField] ?? '';
	}

	function updateMarkerDeviceDetails() {
		 const shape = last_selection;
		 if (!(shape instanceof maps.Marker) || !markerStyles[shape.markerStyle]?.device) return;

		 const details = {};
		 for (const field of document.querySelectorAll('#marker-device-fields [data-device-field]')) {
				const value = field.value.trim();
				if (value) details[field.dataset.deviceField] = value;
		 }
		 shape.deviceDetails = Object.keys(details).length ? details : undefined;
	}

	function registerNetworkMarker(marker, data) {
		 if (typeof data.networkId !== 'string' || !data.networkId) return;
		 marker.networkId = data.networkId;
		 networkMarkers.set(marker.networkId, marker);
		 if (Array.isArray(data.networkLinks)) {
				for (const link of data.networkLinks) {
					 if (!link || typeof link.to !== 'string' || !link.to || link.to === marker.networkId) continue;
					 networkLinks.push({
							from: marker.networkId,
							to: link.to,
							fromPort: typeof link.fromPort === 'string' ? link.fromPort : '',
							toPort: typeof link.toPort === 'string' ? link.toPort : ''
					 });
				}
		 }
		 refreshNetworkLinks(marker.networkId);
	}

	function ensureNetworkId(marker) {
		 if (!marker.networkId) {
				const bytes = crypto.getRandomValues(new Uint8Array(16));
				marker.networkId = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
				networkMarkers.set(marker.networkId, marker);
		 }
		 return marker.networkId;
	}

	function refreshNetworkLinks(markerId) {
		 for (const link of networkLinks) {
				if (markerId && link.from !== markerId && link.to !== markerId) continue;
				const from = networkMarkers.get(link.from);
				const to = networkMarkers.get(link.to);
				if (from?.getMap() !== map || to?.getMap() !== map) {
					 link.line?.setMap(null);
					 continue;
				}
				if (!link.line) {
					 link.line = new maps.Polyline({
							strokeColor: '#50d5ff',
							strokeOpacity: 1,
							strokeWeight: 4,
							zIndex: 100
					 });
					 link.line.addListener('click', event => {
							event.stop();
							if (drawingOrigin) addPolygonVertex(event.latLng);
							else if (!networkLinkDraft) editNetworkLink(link);
					 });
					 link.line.addListener('contextmenu', toggleDrawing);
				}
				link.line.setPath([from.getPosition(), to.getPosition()]);
				link.line.setMap(map);
		 }
	}

	function removeMarkerNetworkLinks(marker) {
		 if (!marker.networkId) return;
		 if (networkLinkDraft?.from === marker || networkLinkDraft?.to === marker) cancelNetworkLink();
		 for (let index = networkLinks.length - 1; index >= 0; index--) {
				const link = networkLinks[index];
				if (link.from === marker.networkId || link.to === marker.networkId) {
					 link.line?.setMap(null);
					 networkLinks.splice(index, 1);
				}
		 }
		 networkMarkers.delete(marker.networkId);
		 updateNetworkLinkControls();
	}

	function canConnectDevice(shape) {
		 return shape instanceof maps.Marker && shape !== drawingOrigin
				&& (markerStyles[shape.markerStyle]?.device || !!shape.networkId);
	}

	function getDeviceName(marker) {
		 return marker.labelText || marker.deviceDetails?.host || markerStyles[marker.markerStyle]?.name || 'Dispositivo';
	}

	function updateNetworkLinkControls() {
		 const section = document.getElementById('network-links-panel');
		 const current = last_selection;
		 section.hidden = !canConnectDevice(current) || !!drawingOrigin;
		 if (section.hidden) return;

		 const draft = networkLinkDraft;
		 document.getElementById('network-link-start').hidden = !!draft;
		 document.getElementById('network-link-editor').hidden = !draft;
		 document.getElementById('network-link-ports').hidden = !draft?.to;
		 document.getElementById('network-link-remove').hidden = !draft?.link;
		 document.getElementById('network-link-hint').hidden = !draft || !!draft.to;
		 if (draft?.to) {
				document.getElementById('network-port-from-name').textContent = 'Puerto de ' + getDeviceName(draft.from);
				document.getElementById('network-port-to-name').textContent = 'Puerto de ' + getDeviceName(draft.to);
		 }

		 const list = document.getElementById('network-link-list');
		 list.replaceChildren();
		 if (draft || !current.networkId) return;
		 for (const link of networkLinks) {
				const outgoing = link.from === current.networkId;
				if (!outgoing && link.to !== current.networkId) continue;
				const other = networkMarkers.get(outgoing ? link.to : link.from);
				if (!other) continue;
				const fromPort = outgoing ? link.fromPort : link.toPort;
				const toPort = outgoing ? link.toPort : link.fromPort;
				const button = document.createElement('button');
				button.type = 'button';
				button.className = 'list-group-item list-group-item-action py-1 px-2';
				button.textContent = getDeviceName(other) + (fromPort || toPort ? ' (' + (fromPort || '\u2014') + ' \u2194 ' + (toPort || '\u2014') + ')' : '');
				button.addEventListener('click', () => editNetworkLink(link));
				list.appendChild(button);
		 }
	}

	function startNetworkLink() {
		 if (drawingOrigin || !canConnectDevice(last_selection)) return;
		 networkLinkDraft = { from: last_selection };
		 updateNetworkLinkControls();
	}

	function chooseNetworkLinkTarget(marker) {
		 if (!canConnectDevice(marker) || marker === networkLinkDraft.from) return;
		 networkLinkDraft.to = marker;
		 document.getElementById('network-port-from').value = '';
		 document.getElementById('network-port-to').value = '';
		 updateNetworkLinkControls();
		 document.getElementById('network-port-from').focus();
	}

	function editNetworkLink(link) {
		 const from = networkMarkers.get(link.from);
		 const to = networkMarkers.get(link.to);
		 if (!from || !to || drawingOrigin) return;
		 selectShape.call(from);
		 networkLinkDraft = { from, to, link };
		 document.getElementById('network-port-from').value = link.fromPort;
		 document.getElementById('network-port-to').value = link.toPort;
		 updateNetworkLinkControls();
		 document.getElementById('network-port-from').focus();
	}

	function saveNetworkLink() {
		 const draft = networkLinkDraft;
		 if (!draft?.to) return;
		 const link = draft.link || { from: ensureNetworkId(draft.from), to: ensureNetworkId(draft.to) };
		 link.fromPort = document.getElementById('network-port-from').value.trim();
		 link.toPort = document.getElementById('network-port-to').value.trim();
		 if (!draft.link) networkLinks.push(link);
		 refreshNetworkLinks(link.from);
		 cancelNetworkLink();
	}

	function cancelNetworkLink() {
		 networkLinkDraft = null;
		 updateNetworkLinkControls();
	}

	function deleteNetworkLink() {
		 const link = networkLinkDraft?.link;
		 if (!link || !confirm('\u00bfEliminar esta conexi\u00f3n?')) return;
		 link.line?.setMap(null);
		 networkLinks.splice(networkLinks.indexOf(link), 1);
		 cancelNetworkLink();
	}

	function applyPolygonLabel() {
		 if (!last_selection) return;
		 const input = document.getElementById('polygon-label-input');
		 if (!input) return;
		 const text = input.value.trim();

		 if (last_selection instanceof maps.Polygon) {
				if ((last_selection.label || '') === text) return;
				last_selection.label = text || null;
				updatePolygonLabelMarker(last_selection);
		 } else if (last_selection instanceof maps.Marker) {
				if ((last_selection.labelText || '') === text) return;
				last_selection.labelText = text || null;
				last_selection.setLabel(buildMarkerLabel(text));
		 }
		 updateSelectionPanelListing();
	}

	const lotNumber = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 });

	function updateLotMeasurements() {
		 const panel = document.getElementById('lot-measurements');
		 const path = last_selection instanceof maps.Polygon ? last_selection.getPath() : null;
		 const vertices = path ? path.getArray().filter((point, i, points) => i === 0 || !point.equals(points[i - 1])) : [];
		 if (vertices.length > 1 && vertices[0].equals(vertices.at(-1))) vertices.pop();
		 const hasPolygon = vertices.length >= 3;
		 const canActOnPolygon = hasPolygon && !drawingOrigin;
		 const centerButton = document.getElementById('center-selection');
		 const canCenterMarker = last_selection instanceof maps.Marker && !drawingOrigin;
		 centerButton.hidden = !(canActOnPolygon || canCenterMarker) || !featureEnabled('center-polygon');
		 centerButton.textContent = canCenterMarker ? 'Centrar marcador' : 'Centrar polígono';
		 document.getElementById('duplicate-selection').hidden = !canActOnPolygon || selectedItems.length !== 1 || !featureEnabled('duplicate-polygon');
		 panel.hidden = !hasPolygon || !featureEnabled('lot-dimensions');
		 if (lotDiagram.shape !== last_selection) {
				lotDiagram.shape = last_selection;
				resetLotDiagramView();
		 }
		 if (panel.hidden) return;

		 const spherical = maps.geometry.spherical;
		 const sides = vertices.map((start, i) => {
				const end = vertices[(i + 1) % vertices.length];
				return spherical.computeDistanceBetween(start, end);
		 });
		 const distanceLabel = meters => lotNumber.format(meters) + ' m';
		 document.getElementById('lot-area').textContent = lotNumber.format(spherical.computeArea(vertices)) + ' m²';
		 document.getElementById('lot-perimeter').textContent = distanceLabel(sides.reduce((total, length) => total + length, 0));
		 document.getElementById('lot-sides').replaceChildren(...sides.map((length, i) => {
				const item = document.createElement('li');
				item.textContent = `V${i + 1} → V${(i + 1) % vertices.length + 1} · ${distanceLabel(length)}`;
				return item;
		 }));

		 const origin = vertices[0];
		 const points = vertices.map(vertex => {
				const meters = spherical.computeDistanceBetween(origin, vertex);
				const bearing = spherical.computeHeading(origin, vertex) * Math.PI / 180;
				return { x: meters * Math.sin(bearing), y: -meters * Math.cos(bearing) };
		 });
		 lotDiagram.points = points;
		 lotDiagram.labels = sides.map(distanceLabel);
		 renderLotDiagram();
	}

	const lotDiagram = { shape: null, points: [], labels: [], step: 0, x: 0, y: 0 };
	const lotZoomLevels = [1, 1.5, 2, 3, 4];

	function resetLotDiagramView() {
		 lotDiagram.step = 0;
		 lotDiagram.x = 0;
		 lotDiagram.y = 0;
	}

	function renderLotDiagram() {
		 const canvas = document.getElementById('lot-diagram');
		 const controls = canvas.nextElementSibling;
		 const zoomed = lotDiagram.step > 0;
		 canvas.classList.toggle('lot-diagram-zoomed', zoomed);
		 controls.querySelector('[data-lot-zoom="-1"]').disabled = !zoomed;
		 controls.querySelector('[data-lot-zoom="0"]').disabled = !zoomed;
		 controls.querySelector('[data-lot-zoom="1"]').disabled = lotDiagram.step === lotZoomLevels.length - 1;
		 drawLotDiagram(lotDiagram.points, lotDiagram.labels);
	}

	function initLotDiagramZoom() {
		 if (!featureEnabled('lot-zoom') || !featureEnabled('lot-dimensions')) return;
		 const canvas = document.getElementById('lot-diagram');
		 const controls = canvas.nextElementSibling;
		 controls.hidden = false;
		 controls.addEventListener('click', event => {
				const button = event.target.closest('button[data-lot-zoom]');
				if (!button) return;
				const step = Number(button.dataset.lotZoom);
				if (step) {
					 lotDiagram.step += step;
					 if (lotDiagram.step === 0) resetLotDiagramView();
				} else resetLotDiagramView();
				renderLotDiagram();
		 });

		 let pointer;
		 canvas.addEventListener('pointerdown', event => {
				if (!lotDiagram.step || event.button !== 0 || pointer) return;
				canvas.setPointerCapture(event.pointerId);
				pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
		 });
		 canvas.addEventListener('pointermove', event => {
				if (pointer?.id !== event.pointerId) return;
				lotDiagram.x += (event.clientX - pointer.x) * canvas.width / (2 * canvas.clientWidth);
				lotDiagram.y += (event.clientY - pointer.y) * canvas.height / (2 * canvas.clientHeight);
				pointer.x = event.clientX;
				pointer.y = event.clientY;
				renderLotDiagram();
		 });
		 canvas.addEventListener('lostpointercapture', () => { pointer = null; });
	}

	function drawLotDiagram(points, labels) {
		 const canvas = document.getElementById('lot-diagram');
		 const context = canvas.getContext('2d');
		 const width = canvas.width / 2;
		 const height = canvas.height / 2;
		 const x = points.map(point => point.x);
		 const y = points.map(point => point.y);
		 const minX = Math.min(...x);
		 const minY = Math.min(...y);
		 const spanX = Math.max(...x) - minX;
		 const spanY = Math.max(...y) - minY;
		 const scale = Math.min((width - 144) / (spanX || 1), (height - 104) / (spanY || 1)) * lotZoomLevels[lotDiagram.step];
		 const limitX = Math.max(0, (spanX * scale - width) / 2 + 48);
		 const limitY = Math.max(0, (spanY * scale - height) / 2 + 48);
		 lotDiagram.x = Math.max(-limitX, Math.min(limitX, lotDiagram.x));
		 lotDiagram.y = Math.max(-limitY, Math.min(limitY, lotDiagram.y));
		 const nodes = points.map(point => ({
				x: width / 2 + lotDiagram.x + (point.x - minX - spanX / 2) * scale,
				y: height / 2 + lotDiagram.y + (point.y - minY - spanY / 2) * scale
		 }));

		 context.setTransform(2, 0, 0, 2, 0, 0);
		 context.clearRect(0, 0, width, height);
		 context.beginPath();
		 nodes.forEach((point, i) => {
				if (i === 0) context.moveTo(point.x, point.y);
				else context.lineTo(point.x, point.y);
		 });
		 context.closePath();
		 context.fillStyle = '#d0e6ed';
		 context.strokeStyle = '#18596c';
		 context.lineWidth = 2;
		 context.fill();
		 context.stroke();

		 const winding = nodes.reduce((area, start, i) => {
				const end = nodes[(i + 1) % nodes.length];
				return area + start.x * end.y - end.x * start.y;
		 }, 0) >= 0 ? 1 : -1;
		 context.font = '600 13px system-ui';
		 context.textAlign = 'center';
		 context.textBaseline = 'middle';
		 const occupied = nodes.map(({x, y}) => ({ x: x - 12, y: y - 12, width: 24, height: 24 }));
		 nodes.forEach((start, i) => {
				const end = nodes[(i + 1) % nodes.length];
				const dx = end.x - start.x;
				const dy = end.y - start.y;
				const length = Math.hypot(dx, dy);
				if (!length) return;
				const label = labels[i];
				const boxWidth = context.measureText(label).width + 10;
				for (const distance of [18, 31, -18]) {
					 const normalOffset = distance * winding / length;
					 const x = (start.x + end.x) / 2 + dy * normalOffset;
					 const y = (start.y + end.y) / 2 - dx * normalOffset;
					 const box = { x: x - boxWidth / 2, y: y - 9, width: boxWidth, height: 18 };
					 const overlaps = occupied.some(other => box.x < other.x + other.width && box.x + box.width > other.x &&
							box.y < other.y + other.height && box.y + box.height > other.y);
					 if (overlaps || box.x < 2 || box.x + box.width > width - 2 || box.y < 2 || box.y + box.height > height - 2) continue;
					 occupied.push(box);
					 context.fillStyle = '#fff';
					 context.fillRect(box.x, box.y, box.width, box.height);
					 context.fillStyle = '#183747';
					 context.fillText(label, x, y);
					 break;
				}
		 });

		 context.font = '600 11px system-ui';
		 nodes.forEach(({x, y}, i) => {
				const label = 'V' + (i + 1);
				const boxWidth = context.measureText(label).width + 6;
				context.fillStyle = '#18596c';
				context.fillRect(x - boxWidth / 2, y - 7, boxWidth, 14);
				context.fillStyle = '#fff';
				context.fillText(label, x, y);
		 });
	}

	function updateSelectionCoordinates() {
		 const input = document.getElementById('selection-coordinates');
		 if (!input) return;

		 let point;
		 if (last_selection instanceof maps.Polygon && last_selection.getPath().getLength()) {
				point = getCenter(last_selection);
		 } else if (last_selection instanceof maps.Marker) {
				point = last_selection.getPosition();
		 }
		 input.value = point ? `${point.lat().toFixed(6)},${point.lng().toFixed(6)}` : '';
		 updateLotMeasurements();
	}

	function showPolygonPanel(show, keepPanel = false) {
		 const panel = document.getElementById('polygon-panel');
		 const input = document.getElementById('polygon-label-input');
		 const addrLabel = document.getElementById('marker-address');
		 if (!panel || !input) return;

		 if (selectionStyleBeforeChange && selectionStyleBeforeChange.shape !== last_selection) {
				resetSelectionStyleChanges();
		 }
		 updateSelectionCoordinates();
		 if (show && selectedItems.length) {
				const main = last_selection || selectedItems[0];
				let value = '';
				let address = '';

				if (main instanceof maps.Polygon) {
					 value = main.label || '';
				} else if (main instanceof maps.Marker) {
					 value = main.labelText || '';
					 const lbl = main.getLabel && main.getLabel();
					 if (!value && lbl && lbl.text) value = lbl.text;
					 address = main.address || '';

				}

				if (!keepPanel) document.getElementById('marker-style').open = false;
				updateSelectionStyleControls(main);
				panel.style.display = 'block';
				document.getElementById('map-workspace').classList.add('selection-open');
				input.value = value;
				if (addrLabel) addrLabel.innerText = address;
				document.getElementById('selection-committed-controls').disabled = !!drawingOrigin;
				if (!drawingOrigin && !keepPanel) input.focus({ preventScroll: true });
				updateSelectionPanelListing();
		 } else {
				panel.style.display = 'none';
				document.getElementById('map-workspace').classList.remove('selection-open');
				input.value = '';
				if (addrLabel) addrLabel.innerText = '';
		 }
	}


	function removeShape(shape) {
		 if (!shape) return;
		 removeMarkerNetworkLinks(shape);
		 shape.setMap(null);
		 if (shape instanceof maps.Polygon && shape.labelMarker) {
				shape.labelMarker.setMap(null);
				shape.labelMarker = null;
		 }
		 for (const name in stores) {
				const layer = stores[name].layer;
				const index = layer.indexOf(shape);
				if (index !== -1) {
					 layer.splice(index, 1);
					 break;
				}
		 }
		 removeFromSelection(shape);
	}

	function getAllCoordinates(layer = stores.trazado.layer) {
		 let coordinates = [];
		 for (const shape of layer) {
				if (shape instanceof maps.Marker) {
					 const pos = shape.getPosition();
					 let payload = { lat: pos.lat(), lng: pos.lng() };
					 if (shape.labelText) payload.label = shape.labelText;
					 if (shape.address) payload.address = shape.address;
					 if (shape.attended) payload.attended = true;
					 const style = shape.markerStyle || 'default';
					 if (style !== 'default' || shape.attended) payload.markerStyle = style;
					 if (shape.markerColors) payload.markerColors = shape.markerColors;
					 if (shape.deviceDetails) payload.deviceDetails = shape.deviceDetails;
					 if (shape.networkId) {
							payload.networkId = shape.networkId;
							const links = networkLinks.filter(link => link.from === shape.networkId);
							if (links.length) payload.networkLinks = links.map(({ to, fromPort, toPort }) => ({ to, fromPort, toPort }));
					 }
					 coordinates.push(payload);
				} else if (shape instanceof maps.Polygon) {
					 const coord = getCoordinates(shape);
					 const payload = { coord };
					 if (shape.label) payload.label = shape.label;
					 if (shape.attended) {
							payload.attended = true;
							if (shape.pendingStyle) payload.pendingStyle = shape.pendingStyle;
					 }
					 if (shape.customFillColor) payload.fillColor = shape.customFillColor;
					 if (shape.customStrokeColor) payload.strokeColor = shape.customStrokeColor;
					 coordinates.push(Object.keys(payload).length > 1 ? payload : coord);
				}
		 }
		 return coordinates;
	}

	function getShapeStoreName(shape) {
		 for (const name in stores) {
				if (stores[name].layer.includes(shape)) return name;
		 }
		 return null;
	}

	function getShapeType(shape) {
		 const storeName = getShapeStoreName(shape);
		 if (storeName) return storeName;
		 if (shape instanceof maps.Marker) return 'marker';
		 if (shape instanceof maps.Polygon) return 'polígono';
		 return 'desconocido';
	}

	function getShapeAddress(shape) {
		 if (shape instanceof maps.Marker) return shape.address || '';
		 if (shape instanceof maps.Polygon) return shape.label || '';
		 return '';
	}

	function updateHlsSelection() {
		 selectHls?.(!drawingOrigin && last_selection instanceof maps.Polygon ? last_selection : null);
	}

	function updateSelectionPanelListing() {
		 updateHlsSelection();
		 updateAttendanceButton();
		 const list = document.getElementById('selection-list');
		 const countEl = document.getElementById('selection-count');
		 if (!list || !countEl) return;
		 list.innerHTML = '';
		 if (drawingOrigin && last_selection) {
				countEl.textContent = polygonDraft
					 ? 'Pol\u00edgono provisional. Escape para cancelar.'
					 : 'Marcador provisional. Escape para cancelar.';
				return;
		 }
		 if (!selectedItems.length) {
				countEl.textContent = 'Sin selección';
				return;
		 }
		 countEl.textContent = selectedItems.length === 1
				? '1 elemento seleccionado'
				: selectedItems.length + ' elementos seleccionados';

		 selectedItems.forEach((shape, index) => {
				const li = document.createElement('li');
				li.className = 'list-group-item py-1 px-2';
				const type = getShapeType(shape);
				const address = getShapeAddress(shape);
				li.textContent = (index + 1) + '. ' + type + (address ? ' - ' + address : '');
				list.appendChild(li);
		 });
	}

	function clearSelection(keepPanel = false) {
		 networkLinkDraft = null;
		 for (const shape of selectedItems) {
				if (shape instanceof maps.Polygon) {
					 shape.setOptions({ ...getPolygonColors(shape), strokeWeight: 3 });

					 shape.setEditable(false);
					 shape.setDraggable(false);
				}
		 }
		 selectedItems = [];
		 last_selection = null;
		 if (!keepPanel) {
				showPolygonPanel(false);
				updateSelectionPanelListing();
		 }
	}

	function addToSelection(shape, keepPanel = false) {
		 if (!shape) return;
		 if (!selectedItems.includes(shape)) {
				selectedItems.push(shape);
				if (shape instanceof maps.Polygon) {
					 shape.setOptions({ ...getPolygonColors(shape), strokeWeight: 5 });
				}
		 }
		 last_selection = shape;
		 showPolygonPanel(true, keepPanel);
		 updateSelectionPanelListing();
	}

	function removeFromSelection(shape) {
		 if (!shape) return;
		 if (!selectedItems.includes(shape)) return;
		 if (shape instanceof maps.Polygon) {
				shape.setOptions({ ...getPolygonColors(shape), strokeWeight: 3 });

				shape.setEditable(false);
				shape.setDraggable(false);
		 }
		 selectedItems = selectedItems.filter(s => s !== shape);
		 if (last_selection === shape) {
				last_selection = selectedItems[selectedItems.length - 1] || null;
				showPolygonPanel(!!last_selection);
		 }
		 updateSelectionPanelListing();
	}

	function getAttendanceTargets() {
		 return selectedItems.length ? selectedItems : (last_selection ? [last_selection] : []);
	}

	function canMarkAsPending(targets) {
		 const polygons = targets.filter(shape => shape instanceof maps.Polygon);
		 return polygons.length > 0 && polygons.every(shape => shape.attended);
	}

	function updateAttendanceButton() {
		 const button = document.getElementById('selection-attendance');
		 const markPending = canMarkAsPending(getAttendanceTargets());
		 button.disabled = !!drawingOrigin;
		 button.textContent = markPending ? 'Marcar como pendiente' : 'Marcar como atendida';
		 button.classList.toggle('btn-success', !markPending);
		 button.classList.toggle('btn-outline-secondary', markPending);
	}

	function toggleSelectionAttendance() {
		 if (drawingOrigin) return;
		 const targets = getAttendanceTargets();
		 const markPending = canMarkAsPending(targets);
		 for (const shape of targets) {
				if (shape instanceof maps.Polygon) {
					 if (markPending) {
							shape.attended = false;
							shape.customFillColor = shape.pendingStyle?.fillColor;
							shape.customStrokeColor = shape.pendingStyle?.strokeColor;
							shape.pendingStyle = undefined;
					 } else {
							if (shape.attended) continue;
							shape.pendingStyle = getPolygonColors(shape);
							shape.attended = true;
							shape.customFillColor = undefined;
							shape.customStrokeColor = undefined;
					 }
					 shape.setOptions(getPolygonColors(shape));
				} else if (!markPending && shape instanceof maps.Marker) {
					 shape.attended = true;
					 setMarkerStyle(shape, 'green', shape.markerColors);
				}
		 }
		 if (last_selection) {
				resetSelectionStyleChanges();
				updateSelectionStyleControls(last_selection);
		 }
		 updateSelectionPanelListing();
	}

	function reclassifySelection() {
		 if (drawingOrigin) return;
		 const targetSelect = document.getElementById('reclass-target');
		 if (!targetSelect) return;
		 const targetName = targetSelect.value;
		 const targetStore = stores[targetName];
		 if (!targetStore) return;
		 const toMove = selectedItems.length ? selectedItems.slice() : (last_selection ? [last_selection] : []);
		 if (!toMove.length) return;

		 toMove.forEach(shape => {
				const fromName = getShapeStoreName(shape);
				if (!fromName) return;
				const fromStore = stores[fromName];
				if (fromStore === targetStore) return;

				if (shape instanceof maps.Marker && targetStore.type !== 'marker') return;
				if (shape instanceof maps.Polygon && targetStore.type !== 'polygon') return;

				const idx = fromStore.layer.indexOf(shape);
				if (idx !== -1) fromStore.layer.splice(idx, 1);
				targetStore.layer.push(shape);
				shape.setMap(targetStore.visible ? map : null);
				if (shape instanceof maps.Polygon) {
					 // Forzar re-cálculo de label según la visibilidad de la nueva capa
					 updatePolygonLabelMarker(shape);
				}
		 });

		 clearSelection();
		 updateSelectionPanelListing();
	}

	function openLayersPanel() {
		 const panel = document.getElementById('layers-panel');
		 if (!panel) return;
		 panel.style.display = 'flex';
		 document.getElementById('map-workspace').classList.add('layers-open');
		 renderLayersList();
	}

	function closeLayersPanel() {
		 const panel = document.getElementById('layers-panel');
		 if (!panel) return;
		 panel.style.display = 'none';
		 document.getElementById('map-workspace').classList.remove('layers-open');
	}

	function renderLayersList() {
		 const container = document.getElementById('layers-list');
		 const template = document.getElementById('layer-row-template');
		 if (!container || !template) return;

		 container.replaceChildren();
		 for (const [name, store] of Object.entries(stores)) {
				const row = template.content.firstElementChild.cloneNode(true);
				row.dataset.layerName = name;
				row.querySelector('.layer-name').textContent = name;
				const type = store.type === 'marker' ? 'Marcadores' : 'Pol\u00edgonos';
				row.querySelector('.layer-details').textContent = type + ' \u00b7 ' + store.layer.length.toLocaleString('es-MX');

				row.querySelector('[data-action="edit"]').onclick = () => setCurrentStore(name);
				row.querySelector('[data-action="visibility"]').onclick = () => toggleStoreVisibility(name);
				row.querySelector('[data-action="rename"]').onclick = () => renameLayerPrompt(name);
				row.querySelector('[data-action="delete"]').onclick = () => deleteLayerPrompt(name);
				container.appendChild(row);
		 }
		 updateLayerVisibilityControls();
	}

	function updateLayerVisibilityControls() {
		 for (const row of document.querySelectorAll('#layers-list [data-layer-name]')) {
				const store = stores[row.dataset.layerName];
				if (!store) continue;

				const button = row.querySelector('[data-action="visibility"]');
				const action = store.visible ? 'Ocultar' : 'Mostrar';
				const icon = store.visible ? '#layer-icon-hide' : '#layer-icon-show';
				button.title = action;
				button.setAttribute('aria-label', action);
				button.querySelector('use').setAttribute('href', icon);
		 }
	}

	function createLayerFromInputs() {
		 const nameInput = document.getElementById('new-layer-name');
		 const typeSelect = document.getElementById('new-layer-type');
		 if (!nameInput || !typeSelect) return;
		 const name = nameInput.value.trim();
		 const type = typeSelect.value === 'marker' ? 'marker' : 'polygon';
		 if (!name) {
				alert('Asigna un nombre a la capa');
				return;
		 }
		 if (stores[name]) {
				alert('Ya existe una capa con ese nombre');
				return;
		 }
		 stores[name] = { name: name, type: type, layer: [], visible: false, loaded: false };
		 nameInput.value = '';
		 rebuildReclassSelect();
		 renderLayersList();
	}

	function renameLayerPrompt(oldName) {
		 const store = stores[oldName];
		 if (!store) return;
		 const newName = prompt('Nuevo nombre para la capa', oldName);
		 if (!newName || newName === oldName) return;
		 if (stores[newName]) {
				alert('Ya existe una capa con ese nombre');
				return;
		 }
		 delete stores[oldName];
		 store.name = newName;
		 stores[newName] = store;
		 if (currentStore === oldName) {
				currentStore = newName;
				const label = document.getElementById('current-store-label');
				if (label) label.textContent = newName;
				refreshStoreVisibility();
		 }
		 rebuildReclassSelect();
		 renderLayersList();
	}

	function deleteLayerPrompt(name) {
		 const store = stores[name];
		 if (!store) return;
		 if (!confirm('¿Eliminar la capa "' + name + '"? Se quitarán sus elementos del mapa.')) return;
		 if (settings.layerConfirmation && prompt('C\u00f3digo para eliminar la capa:') !== settings.layerConfirmation) return;
		 if (selectedItems.some(shape => store.layer.includes(shape))) clearSelection();
		 store.layer.forEach(shape => {
				removeMarkerNetworkLinks(shape);
				try {
					 if (shape instanceof maps.Polygon && shape.labelMarker) {
							shape.labelMarker.setMap(null);
							shape.labelMarker = null;
					 }
					 shape.setMap(null);
				} catch (e) { }
		 });
		 delete stores[name];
		 if (currentStore === name) {
				clearDrawingDraft();
				currentStore = 'trazado';
				const label = document.getElementById('current-store-label');
				if (label) label.textContent = currentStore;
				if (stores[currentStore]) {
					 stores[currentStore].visible = true;
				}
				refreshStoreVisibility();
		 }
		 rebuildReclassSelect();
		 renderLayersList();
	}

	function rebuildReclassSelect() {
		 const menu = document.getElementById('active-store-options');
		 menu.replaceChildren();
		 for (const name of Object.keys(stores)) {
				const item = document.createElement('li');
				const button = document.createElement('button');
				button.type = 'button';
				button.className = 'dropdown-item';
				button.textContent = name;
				button.addEventListener('click', () => setCurrentStore(name));
				item.appendChild(button);
				menu.appendChild(item);
		 }
		 const select = document.getElementById('reclass-target');
		 if (!select) return;
		 select.innerHTML = '';
		 for (const name in stores) {
				const opt = document.createElement('option');
				opt.value = name;
				opt.textContent = name;
				select.appendChild(opt);
		 }
	}

	function unselect(shape) {
		 clearSelection();
	}

	function highlight(shape) {
		 if (shape instanceof maps.Polygon) {
				shape.setOptions({ fillColor: "#FFFF00", strokeColor: "#FFFF00" });
		 }
	}

	function highlightLargeObjects() {
		 const layer = stores.trazado.layer;
		 layer
				.filter(el => el instanceof maps.Polygon && maps.geometry.spherical.computeArea(el.getPath()) > 200)
				.forEach(el => highlight(el));
	}

	function selectShape(event, keepPanel = false) {
		 event?.stop();
		 if (event && networkLinkDraft && !networkLinkDraft.to) {
				chooseNetworkLinkTarget(this);
				return;
		 }
		 if (event && drawingWithButton && !drawingOrigin) {
			 beginDrawing(event.latLng);
			 return;
		 }
		 if (drawingOrigin && event) {
				addPolygonVertex(event.latLng);
				return;
		 }

		 if (event) drawingRedo.length = 0;
		 const multi = event && event.domEvent && (event.domEvent.ctrlKey || event.domEvent.metaKey || event.domEvent.shiftKey);

		 if (!multi) {
				if (selectedItems.length === 1 && last_selection === this) {
					 if (this instanceof maps.Polygon) this.setOptions({ editable: true, draggable: true });
					 return;
				}
				clearSelection(keepPanel);
				addToSelection(this, keepPanel);
				if (this instanceof maps.Polygon) {
					 this.setOptions({ editable: true, draggable: true });
				}
		 } else {
				if (selectedItems.includes(this)) {
					 removeFromSelection(this);
				} else {
					 addToSelection(this);
				}
		 }
	}

	function getCenter(poly) {
		 var arr = poly.getPath().getArray(),
				distX = 0, distY = 0,
				len = arr.length;

		 arr.forEach(function (element) {
				distX += element.lat();
				distY += element.lng();
		 });

		 return new maps.LatLng(distX / len, distY / len);
	}

	function duplicateSelectedPolygon() {
		 const source = last_selection;
		 if (drawingOrigin || selectedItems.length !== 1 || !(source instanceof maps.Polygon)) return;
		 const store = stores[getShapeStoreName(source)];
		 const projection = map.getProjection();
		 if (!store || !projection) return;

		 const [data] = getAllCoordinates([source]);
		 const offset = 24 / 2 ** map.getZoom();
		 const translate = point => {
				const pixel = projection.fromLatLngToPoint(point);
				return projection.fromPointToLatLng(new maps.Point(pixel.x + offset, pixel.y + offset)).toJSON();
		 };
		 const paths = source.getPaths().getArray().map(path => path.getArray().map(translate));
		 const label = data.label ? data.label + ' (copia)' : undefined;
		 const copy = initLayer({ ...data, coord: paths.length > 1 ? paths : paths[0], label }, store.layer);
		 selectShape.call(copy);
		 renderLayersList();
	}

	function download(content, fileName, contentType) {
		 var a = document.createElement("a");
		 var file = new Blob([content], { type: contentType });
		 a.href = URL.createObjectURL(file);
		 a.download = fileName;
		 a.click();
	}

	 document.getElementById('selection-list').insertAdjacentHTML('afterend', `
		 <button id="center-selection" type="button" class="btn btn-outline-primary btn-sm mb-2 me-1" hidden>Centrar polígono</button>
		 <button id="duplicate-selection" type="button" class="btn btn-outline-secondary btn-sm mb-2" hidden>Duplicar</button>
		 <section id="lot-measurements"  class="lot-measurements mb-2" aria-labelledby="lot-measurements-title" hidden>
		    <h6 id="lot-measurements-title" class="small fw-semibold mb-1">Dimensiones del lote</h6>
		    <canvas id="lot-diagram" width="672" height="456" aria-hidden="true"></canvas>
		    <div class="btn-group btn-group-sm mb-2" role="group" aria-label="Zoom del dibujo" data-lot-view-control hidden>
		       <button type="button" class="btn btn-outline-secondary" data-lot-zoom="-1" aria-label="Alejar dibujo">−</button>
		       <button type="button" class="btn btn-outline-secondary" data-lot-zoom="0" aria-label="Ajustar dibujo">Ajustar</button>
		       <button type="button" class="btn btn-outline-secondary" data-lot-zoom="1" aria-label="Acercar dibujo">+</button>
		    </div>
		    <dl class="lot-measurement-totals small mb-1">
		       <div><dt>Superficie</dt><dd id="lot-area" class="mb-0"></dd></div>
		       <div><dt>Perímetro</dt><dd id="lot-perimeter" class="mb-0"></dd></div>
		    </dl>
		    <h6 class="small fw-semibold mb-1">Medidas por lado</h6>
		    <ul id="lot-sides" class="list-unstyled small mb-1"></ul>
		    <small class="text-muted">Medidas aproximadas según el trazado.</small>
		 </section>`);
	 document.getElementById('center-selection').addEventListener('click', () => {
		 if (last_selection instanceof maps.Polygon) zoomToPolygon(last_selection);
		 else if (last_selection instanceof maps.Marker) {
			 const point = last_selection.getPosition();
			 if (!point) return;
			 if (map.getZoom() < 19) map.setZoom(19);
			 map.setCenter(point);
			 // En pantallas estrechas deja el marcador en la franja libre de la tarjeta.
			 const panel = document.getElementById('polygon-panel');
			 const freeWidth = panel.getBoundingClientRect().left - map.getDiv().getBoundingClientRect().left;
			 if (freeWidth < map.getDiv().clientWidth / 2 + 20 && freeWidth >= 40) {
				 map.panBy?.(Math.round((map.getDiv().clientWidth - freeWidth) / 2), 0);
			 }
		 }
	 });
	 document.getElementById('duplicate-selection').addEventListener('click', duplicateSelectedPolygon);
	 document.title = settings.label || 'Loteador';
	 document.getElementById('loteador-title').textContent = document.title;
	 window.loteadorUI = { applyPolygonLabel, applySelectionStyle, cancelNetworkLink,
			cancelSelectionStyle, clearDrawingDraft, closeLayersPanel, hasUnsavedChanges,
			createLayerFromInputs, deleteNetworkLink, downloadMapBackup,
			exportStores, finishDrawingDraft, openLayersPanel,
			reclassifySelection, restoreStores, saveNetworkLink,
			saveStores, setCurrentStore, showSharedMapAccess,
			startNetworkLink, toggleDemarcaciones, toggleSelection,
			toggleSelectionAttendance, toggleStreetNames, updateMarkerDeviceDetails };
	 document.getElementById('polygon-label-input').addEventListener('input', applyPolygonLabel);
	 initLotDiagramZoom();
	 initSharedMap();
	 document.getElementById('project-draw').addEventListener('click', toggleProjectDrawing);
	 if (settings.projectMode) {
		 document.querySelectorAll('[data-community-nav]').forEach(element => { element.hidden = true; });
		 window.gm_authFailure = () => showEditorError(new Error('Google Maps rechazó la clave. Verifica que esté autorizada para este dominio.'));
	 }
	 loadMarkerPreference();
	 rebuildReclassSelect();
	 renderMarkerStyleChoices();
	 bindDrawingPanelFocus();

	 if (backend) {
        const input = document.getElementById('map-search-query');
        if (input) input.placeholder = 'Latitud, longitud';
        initMap().catch(showEditorError);
        return;
    }
    const mapsScript = document.createElement('script');
	 const mapsUrl = new URL('https://maps.googleapis.com/maps/api/js');
	 mapsUrl.search = new URLSearchParams({ key: settings.mapsKey, v: 'weekly', libraries: 'geometry', callback: 'initLoteadorMap', loading: 'async' });
	 window.initLoteadorMap = () => { maps = window.google.maps; initMap().catch(showEditorError); };
	 mapsScript.src = mapsUrl;
	 mapsScript.addEventListener('error', () => showEditorError(new Error('No se pudo cargar Google Maps.')));
	 document.head.appendChild(mapsScript);
}

function showEditorError(error) {
	 const status = document.getElementById('editor-error');
	 status.textContent = error.message;
	 status.hidden = false;
	 if (window.parent !== window) {
		 window.parent.postMessage({ type: 'px-loteador:project-error', message: error.message }, location.origin);
	 }
}

// Google Drive. Tokens stay in memory and are sent only to Google's API.
function loteadorDrive(clientId, folderName, pickerKey) {
    const scope = 'https://www.googleapis.com/auth/drive.file';
    const folderType = 'application/vnd.google-apps.folder';
    const fields = 'id,name,version,modifiedTime,appProperties,parents,ownedByMe,capabilities(canEdit,canCopy),trashed,shared,mimeType,size';
    const scripts = new Map();
    let session;

    function script(url) {
        if (!scripts.has(url)) scripts.set(url, new Promise((resolve, reject) => {
            const tag = document.createElement('script');
            tag.src = url;
            tag.onload = resolve;
            tag.onerror = () => {
                scripts.delete(url);
                reject(new Error('No se pudo cargar Google. Comprueba tu conexión.'));
            };
            document.head.append(tag);
        }));
        return scripts.get(url);
    }
    function prepare() {
        if (!clientId || !clientId.endsWith('.apps.googleusercontent.com')) return Promise.reject(new Error('Falta configurar el cliente de Google Drive de este sitio.'));
        return script('https://accounts.google.com/gsi/client');
    }
    async function connect() {
        if (session?.user && session.until > Date.now()) return session.user;
        await prepare();
        const result = await new Promise((resolve, reject) => {
            const fail = () => reject(new Error('Google no autorizó el acceso. Permite ventanas emergentes y vuelve a intentarlo.'));
            google.accounts.oauth2.initTokenClient({
                client_id: clientId, scope, include_granted_scopes: false,
                callback: r => r.access_token && !r.error ? resolve(r) : fail(),
                error_callback: fail
            }).requestAccessToken({ prompt: 'select_account' });
        });
        session = { token: result.access_token, until: Date.now() + (result.expires_in - 60) * 1000 };
        const { user } = await api('about', { fields: 'user(permissionId,emailAddress)' });
        if (!user?.permissionId) throw new Error('Google no identificó la cuenta.');
        session.user = user;
        return user;
    }
    async function api(path, params = {}, method = 'GET', data, upload = false) {
        if (!session || session.until <= Date.now()) throw new Error('Vuelve a conectar Google Drive.');
        const url = new URL('https://www.googleapis.com/' + (upload ? 'upload/' : '') + 'drive/v3/' + path);
        url.search = new URLSearchParams(params);
        const headers = { Authorization: 'Bearer ' + session.token };
        const body = data instanceof Blob ? data : JSON.stringify(data);
        if (data) headers['Content-Type'] = data instanceof Blob ? data.type : 'application/json';
        const response = await fetch(url, { method, headers, body, cache: 'no-store', credentials: 'omit' });
        if (!response.ok) {
            if (response.status === 401) session = null;
            const errors = { 401: 'Vuelve a conectar tu cuenta.', 403: 'Comprueba los permisos de Drive y la configuración de la aplicación.',
                404: 'El archivo no está disponible para esta cuenta.', 429: 'Inténtalo en unos minutos.' };
            throw new Error('Google Drive (' + response.status + '). ' + (errors[response.status] || 'No se confirmó la operación.'));
        }
        return response.status === 204 ? null : response.json();
    }
    function file(id) {
        if (!/^[\w-]+$/.test(id || '')) throw new Error('Identificador de Drive inválido.');
        return 'files/' + id;
    }
    async function list(q) {
        const all = [];
        let pageToken;
        do {
            const page = await api('files', {
                q: 'trashed=false and ' + q, spaces: 'drive', orderBy: 'modifiedTime desc',
                fields: 'nextPageToken,files(' + fields + ')', pageSize: 100,
                ...(pageToken ? { pageToken } : {})
            });
            all.push(...page.files);
            pageToken = page.nextPageToken;
        } while (pageToken);
        return all;
    }
    const tagged = kind => "appProperties has { key='pxType' and value='" + kind + "' }";
    const projects = () => list(tagged('project'));
    const meta = id => api(file(id), { fields });
    async function folder(name, kind, parent) {
        return api('files', { fields }, 'POST', {
            name, mimeType: folderType, appProperties: { pxType: kind }, ...(parent ? { parents: [parent] } : {})
        });
    }
    function content(snapshot) {
        const json = JSON.stringify({ format: 'panax-loteador-v1', ...snapshot });
        if (new Blob([json]).size > 8 * 1024 * 1024) throw new Error('El mapa supera los 8 MB.');
        return json;
    }
    async function createFile(name, parent, kind, snapshot) {
        const metadata = { name: name + '.loteador', parents: [parent], mimeType: 'application/json',
            writersCanShare: false, appProperties: { pxType: kind } };
        const boundary = 'px' + crypto.randomUUID().replaceAll('-', '');
        const body = new Blob(['--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
            JSON.stringify(metadata), '\r\n--' + boundary + '\r\nContent-Type: application/json\r\n\r\n',
            content(snapshot), '\r\n--' + boundary + '--\r\n'], { type: 'multipart/related; boundary=' + boundary });
        return api('files', { uploadType: 'multipart', fields }, 'POST', body, true);
    }
    async function create(name, snapshot) {
        content(snapshot);
        const roots = await list(tagged('root') + " and 'me' in owners");
        const root = roots.find(row => row.name === folderName && !row.shared && row.mimeType === folderType)
            || await folder(folderName, 'root');
        if (root.shared) throw new Error('Selecciona una carpeta raíz privada.');
        const dir = await folder(name, 'folder', root.id);
        if (dir.shared) throw new Error('La nueva carpeta heredó permisos. No se guardó el mapa.');
        const main = await createFile(name, dir.id, 'project', snapshot);
        return { main, own: main, user: session.user.permissionId, others: [] };
    }
    function participants(main) {
        return Object.entries(main.appProperties || {}).filter(([key, id]) => key.startsWith('member_') && id)
            .map(([key, id]) => ({ user: key.slice(7), id }));
    }
    async function read(row) {
        if (row.trashed || Number(row.size) > 8 * 1024 * 1024) throw new Error('Archivo no disponible o demasiado grande.');
        const map = await api(file(row.id), { alt: 'media' });
        if (map.format !== 'panax-loteador-v1' || !map.config || !map.layers) throw new Error('El archivo no es un proyecto del loteador.');
        if ((await meta(row.id)).version !== row.version) throw new Error('El proyecto cambió. Vuelve a abrirlo.');
        return map;
    }
    async function open(id) {
        const main = await meta(id);
        if (main.appProperties?.pxType !== 'project') throw new Error('Elige el archivo principal del proyecto.');
        const user = session.user.permissionId;
        const base = await read(main);
        const ownId = main.ownedByMe ? main.id : main.appProperties['member_' + user];
        const result = { main, user, others: [], base };
        const files = [{ row: main, data: base }];
        for (const member of participants(main)) {
            const row = await meta(member.id);
            if (row.appProperties?.pxType !== 'contribution') throw new Error('Aportación inválida.');
            files.push({ row, data: await read(row) });
        }
        result.canCopy = files.every(({ row }) => row.capabilities?.canCopy);
        result.contributions = files.slice(1).map(({ data }) => data);
        for (const { row, data } of files) {
            if (row.id === ownId && row.capabilities.canEdit && !main.appProperties['inactive_' + user]) {
                result.own = row;
                result.map = data;
            } else result.others.push(data);
        }
        return result;
    }
    async function save(project, snapshot) {
        if (project.user !== session.user.permissionId || !project.own) throw new Error('Esta cuenta no puede guardar en este proyecto.');
        const main = await meta(project.main.id);
        const expected = main.ownedByMe ? main.id : main.appProperties['member_' + project.user];
        if (!expected || expected !== project.own.id || main.trashed || main.appProperties['inactive_' + project.user]) throw new Error('Tu acceso cambió. Vuelve a abrir el proyecto.');
        const row = expected === main.id ? main : await meta(expected);
        if (!row.capabilities.canEdit || row.trashed || row.version !== project.own.version)
            throw new Error('Hay otra versión en Drive. Guarda una copia con otro nombre o vuelve a abrirla.');
        const updated = await api(file(row.id), { uploadType: 'media', fields }, 'PATCH',
            new Blob([content(snapshot)], { type: 'application/json' }), true);
        project.own = updated;
        if (row.id === main.id) project.main = updated;
    }
    async function ownedFolder(project, operation = 'compartir') {
        const main = await meta(project.main.id);
        if (project.user !== session.user.permissionId || !main.ownedByMe || main.trashed || !main.parents?.length)
            throw new Error('Solo el propietario puede ' + operation + ' este proyecto.');
        const dir = await meta(main.parents[0]);
        if (!dir.ownedByMe || dir.appProperties?.pxType !== 'folder' || dir.trashed)
            throw new Error('La carpeta del proyecto cambió.');
        const entries = await list("'" + dir.id + "' in parents");
        const ids = new Set([main.id, ...participants(main).map(p => p.id)]);
        if (entries.some(entry => !ids.has(entry.id)) || entries.length !== ids.size)
            throw new Error('Revisa los archivos de la carpeta antes de ' + operation + '.');
        return { dir, main };
    }
    async function rename(fileRow, name) {
        const { dir, main } = await ownedFolder({ main: fileRow, user: session.user.permissionId }, 'renombrar');
        if (main.version !== fileRow.version || main.parents[0] !== fileRow.parents?.[0])
            throw new Error('El proyecto cambió. Vuelve a consultar la lista antes de renombrar.');
        const change = (id, value) => api(file(id), { fields }, 'PATCH', { name: value });
        await change(dir.id, name);
        try {
            return await change(main.id, name + '.loteador');
        } catch (error) {
            try { await change(dir.id, dir.name); }
            catch { throw new Error('No se pudo restaurar el nombre de la carpeta. Revisa Google Drive.'); }
            throw error;
        }
    }
    async function trash(fileRow) {
        const { dir, main } = await ownedFolder({ main: fileRow, user: session.user.permissionId }, 'borrar');
        if (main.version !== fileRow.version || main.parents[0] !== fileRow.parents?.[0])
            throw new Error('El proyecto cambió. Vuelve a consultar la lista antes de borrar.');
        const result = await api(file(dir.id), { fields: 'trashed' }, 'PATCH', { trashed: true });
        if (!result.trashed) throw new Error('Drive no confirmó el envío a la papelera.');
    }
    const grant = (id, emailAddress, role, notify) => api(file(id) + '/permissions',
        { sendNotificationEmail: notify, fields: 'id' }, 'POST', { type: 'user', emailAddress, role });
    const remove = (id, user) => api(file(id) + '/permissions/' + encodeURIComponent(user), {}, 'DELETE');
    async function members(project) {
        const { dir, main } = await ownedFolder(project);
        const result = await api(file(dir.id) + '/permissions', { fields: 'permissions(id,type,role,emailAddress)', pageSize: 100 });
        return result.permissions.filter(p => p.type === 'user' && p.role !== 'owner').map(p => ({
            ...p, editor: !!main.appProperties['member_' + p.id] && !main.appProperties['inactive_' + p.id]
        }));
    }
    async function share(project, email, editor, empty) {
        const { dir, main } = await ownedFolder(project);
        if (main.version !== project.main.version) throw new Error('Vuelve a abrir el proyecto antes de compartir.');
        if (editor && Object.keys(main.appProperties).length > 27) throw new Error('Este proyecto alcanzó el límite de colaboradores.');
        const { id } = await grant(dir.id, email, 'reader', true);
        if (!editor) return;
        // The folder permission is inherited as read-only. Grant writes on one file only.
        const key = 'member_' + id;
        const row = main.appProperties[key] ? await meta(main.appProperties[key])
            : await createFile('Aportación ' + (participants(main).length + 1), dir.id, 'contribution', empty);
        if (row.appProperties?.pxType !== 'contribution' || !row.ownedByMe || !row.parents?.includes(dir.id))
            throw new Error('Revisa la carpeta del proyecto.');
        await grant(row.id, email, 'writer', false);
        try {
            project.main = project.own = await api(file(main.id), { fields }, 'PATCH',
                { appProperties: { [key]: row.id, ['inactive_' + id]: null } });
        } catch (error) {
            await remove(row.id, id);
            throw error;
        }
    }
    async function revoke(project, id) {
        const { dir, main } = await ownedFolder(project);
        if (main.version !== project.main.version) throw new Error('Vuelve a abrir el proyecto antes de retirar accesos.');
        const ownId = main.appProperties['member_' + id];
        if (ownId && !main.appProperties['inactive_' + id]) {
            await remove(ownId, id);
            project.main = project.own = await api(file(main.id), { fields }, 'PATCH',
                { appProperties: { ['inactive_' + id]: '1' } });
        }
        await remove(dir.id, id);
    }
    async function pick() {
        await script('https://apis.google.com/js/api.js');
        await new Promise((resolve, reject) => gapi.load('picker', { callback: resolve, onerror: () => reject(new Error('No se pudo abrir el selector.')) }));
        return new Promise(resolve => {
            const builder = new google.picker.PickerBuilder().setAppId(clientId.split('-')[0])
                .setOrigin(location.origin).setOAuthToken(session.token)
                .setTitle('Selecciona los archivos .loteador de la carpeta compartida')
                .enableFeature(google.picker.Feature.MULTISELECT_ENABLED)
                .addView(new google.picker.DocsView().setIncludeFolders(true).setMimeTypes('application/json'))
                .setCallback(data => {
                    if (data.action === 'cancel') resolve([]);
                    if (data.action === 'picked') resolve(data.docs.map(doc => doc.id));
                });
            if (pickerKey) builder.setDeveloperKey(pickerKey);
            builder.build().setVisible(true);
        });
    }
    return { prepare, connect, projects, open, create, save, rename, trash, share, revoke, members, pick,
        disconnect() { session = null; } };
}

loadLoteador().catch(showEditorError);
