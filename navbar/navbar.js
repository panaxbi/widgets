xover.listener.on('changeFilter', function (position, value) {
	xover.state['filterBy_' + position] = value;
})

navbar = {};

//navbar.requests = function (document, request) {
//	let source = document?.source || request?.source;
//	return [
//		request,
//		document?.request,
//		...(source?.requests || [])
//	].filter(Boolean).distinct();
//}

//navbar.findRequest = function (document, request) {
//	return navbar.requests(document, request).find(candidate => candidate.contract?.exists);
//}

navbar.parameter = function (contract, name) {
	name = '' + (name || '');
	let bare = name.replace(/^@/, '');
	return contract?.parameters?.find(parameter => !parameter.output && parameter.name.replace(/^@/, '') === bare) || null;
}

navbar.setParameter = function (request, parameter, value) {
	if (!parameter) return;
	request.searchParams.set(parameter.name, value);
}

navbar.sync = async function (document, request) {
	let source = document?.source || request?.source;
	if (source && source.contract == null && xover.manifest.getSettings(source, 'contract').pop()) await source.getContract();
	request = navbar.findRequest(document, request) || request;
	if (!request) return null;
	if (request && !request.contract) request.contract = source?.contract || null;
	let contract = request?.contract;
	if (!contract?.exists) return null;
	source = document?.source || request.source;
	for (let field of [...top.document.querySelectorAll('form fieldset > [name]')]) {
		let scope = await field.scope;
		let parameter = navbar.parameter(contract, field.getAttribute('name') || scope.closest('*')?.localName);
		if (!parameter) continue;
		let value = field.value;
		if (!value && source?.url?.searchParams.has(parameter.name)) value = source.url.searchParams.get(parameter.name);
		if (!value && source?.url?.searchParams.has(parameter.name.replace(/^@/, ''))) value = source.url.searchParams.get(parameter.name.replace(/^@/, ''));
		if (field.closest('.mutually-exclusive') && field.matches('[type=hidden]')) value = null;
		navbar.setParameter(source, request, parameter, value);
	}
	return request;
}

navbar.sync = async function (document, request) {
	if (!document || !request) return request;
	let contract = request.contract || {};
	for (let field of [...top.document.querySelectorAll('form fieldset > [name]')]) {
		let scope = await field.scope;
		if (!scope?.parentNode || !document.contains(scope.parentNode)) continue;
		let parameter = navbar.parameter(contract, field.getAttribute('name') || scope.closest('*')?.localName);
		if (!parameter) continue;
		let value = field.value;
		//if (!value && source?.url?.searchParams.has(parameter.name)) value = source.url.searchParams.get(parameter.name);
		//if (!value && source?.url?.searchParams.has(parameter.name.replace(/^@/, ''))) value = source.url.searchParams.get(parameter.name.replace(/^@/, ''));
		if (!value || field.closest('.mutually-exclusive') && field.matches('[type=hidden]')) value = null;
		request.searchParams.set(parameter.name, value)
	}
	return request;
}

xover.listener.on('beforeFetch', async function ({ document, request }) {
	await navbar.sync(document, request);
})

xover.listener.on('change::@state:selected', async function ({ document, value }) {
	this.inert = true;
	let request = document.request;
	let contract = document.source?.contract;
	let parameter = navbar.parameter(contract, this.parentNode.localName);
	if (!(parameter && request)) return;
	request = await navbar.sync(document, request);
	//await request.fetch();
})

function beforeTransform({ document }) {
	for (let catalog of document.select('//*[@navbar:*][not(*) and @navbar:control="combobox" and not(@xsi:nil) or * and @xsi:nil]')) {
		if (catalog.childElementCount) continue;
		catalog.setAttribute("xsi:nil", true)
	}
	document.select('/*[.//@navbar:*]/*[not(@navbar:*)]').remove();
	document.documentElement.sortChildrenByAttr("navbar:position");
}

xover.listener.on('beforeTransform?stylesheet.href*=page_navbar.xslt', beforeTransform)
