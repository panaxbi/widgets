xo.listener.on('hashchange', function () {
    document.querySelector('#shell')?.dispatch('shell:sitemap', { open: false });
})

xo.listener.on(['beforeRender::#shell.xslt', 'beforeAppendTo::main', 'beforeAppendTo::body'], function ({ target }) {
    if (!(event.detail.args || []).filter(el => !(el instanceof Comment || el instanceof HTMLStyleElement || el instanceof HTMLScriptElement || el.matches("dialog,[role=alertdialog],[role=alert],[role=dialog],[role=status],[role=progressbar]"))).length) return;
    [...target.childNodes].filter(el => el.matches && !el.matches(`script,dialog,[role=alertdialog],[role=alert],[role=dialog],[role=status],[role=progressbar]`)).removeAll()
})

xover.listener.on('mouseout::aside', function () {
    document.querySelector('#shell')?.dispatch('shell:sitemap', { open: false })
})

xover.listener.on('keyup', async function (event) {
    if (event.keyCode == 27) {
        document.querySelector('#shell')?.dispatch('shell:sitemap', { open: false });
        event.stopPropagation();
    }
})