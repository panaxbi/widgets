function updateSidebarAvailability() {
    const shell = document.querySelector('#shell');
    const sidebar = shell?.querySelector(':scope > #sitemap');
    const available = !!sidebar?.querySelector('a[href], summary, [role="menuitem"], button:not(:disabled):not([data-sitemap-close])');

    for (const button of shell?.querySelectorAll('.menu_toggle[aria-controls="sitemap"]') || []) {
        button.disabled = !available;
        button.setAttribute('aria-disabled', String(!available));
        if (available) {
            button.removeAttribute('title');
        } else {
            button.setAttribute('aria-expanded', 'false');
            const label = button.dataset.unavailableLabel;
            if (label) button.title = label;
        }
    }
    if (sidebar && !available) {
        sidebar.style.width = '0px';
        shell.classList.add('sitemap_collapsed', 'sitemap-collapsed');
        shell.classList.remove('sitemap-expanded');
    }
    return available;
}

xo.listener.on(['render', 'append::.menu_toggle', 'appendTo::aside.sidebar,aside.sidebar *', 'removeFrom::aside.sidebar,aside.sidebar *'], updateSidebarAvailability);
