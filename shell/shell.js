xo.listener.on('hashchange', function () {
   typeof (toggleSidebar) === 'function' && toggleSidebar(false)
})

xo.listener.on(['beforeRender::#shell.xslt', 'beforeAppendTo::main', 'beforeAppendTo::body'], function ({ target, args = [] }) {
   if (!args.filter(el => !(el instanceof Comment || el instanceof HTMLStyleElement || el instanceof HTMLScriptElement || el.matches("a[download],dialog,[role=alertdialog],[role=alert],[role=dialog],[role=status],[role=progressbar],.modal-backdrop"))).length) return;
   [...target.childNodes].filter(el => el.matches && !el.matches(`script,a[download],dialog,[role=alertdialog],[role=alert],[role=dialog],[role=status],[role=progressbar],.modal-backdrop`)).removeAll()
})

function toggleSidebar(show) {
   let sidebar = document.querySelector('#shell > #sitemap');
   if (!sidebar) return
   if (!updateSidebarAvailability()) return;
   let width = Number.parseInt(sidebar.style.width);
   let shown = !!width || show === false;
   sidebar.closest('.wrapper').classList.toggle('sitemap_collapsed', shown)
   sidebar.closest('.wrapper').classList.toggle('sitemap-collapsed', shown)
   sidebar.closest('.wrapper').classList.toggle('sitemap-expanded', !shown)
   sidebar.style.width = width || show === false ? 0 : '100%';
   sidebar.closest('.wrapper').querySelector('.menu_toggle')?.setAttribute('aria-expanded', String(!shown));
}

xover.listener.on('mouseout', function (event) {
   const pointerEvent = event.srcEvent || event;
   const sidebar = (pointerEvent.target || this).closest?.('#shell > aside#sitemap');
   if (!sidebar || sidebar.contains(pointerEvent.relatedTarget)) return;
   toggleSidebar(false)
})

xover.listener.on('keyup', async function (event) {
   if (event.keyCode == 27) {
      toggleSidebar(false);
      event.stopPropagation();
   }
})

xover.listener.on('progress', function ({ request, percent }) {
   for (let tracker of request.trackers || []) {
      progress = tracker.querySelector("progress");
      if (!progress) continue;
      progress.value = percent;
   }
})
