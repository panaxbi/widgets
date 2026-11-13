xo.listener.on('shell:sitemap', function ({ target, open }) {
    const shell = target.closest('#shell');
    const sidebar = shell?.querySelector(':scope > #sitemap');
    if (!sidebar) return;

    const toggle = shell.querySelector('[aria-controls="sitemap"]');
    const nextOpen = open ?? !Number.parseInt(sidebar.style.width);
    if (nextOpen && (!toggle || toggle.disabled || shell.ownerDocument.querySelector('.report-loader'))) return;

    shell.classList.toggle('sitemap_collapsed', !nextOpen);
    shell.classList.toggle('sitemap-collapsed', !nextOpen);
    shell.classList.toggle('sitemap-expanded', nextOpen);
    toggle?.setAttribute('aria-expanded', String(nextOpen));
    sidebar.style.width = nextOpen ? '100%' : '0px';
});
