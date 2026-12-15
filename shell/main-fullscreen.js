(() => {
    // XOver can render a shell more than once in the same document.
    const listeners = Symbol.for('panax.shell.main-fullscreen');
    if (document[listeners]) return;
    document[listeners] = true;

    let session;
    const fullscreenElement = () => document.fullscreenElement || document.webkitFullscreenElement;

    function restore() {
        if (!session) return;
        const { main, button, ancestors } = session;
        session = undefined;
        main.removeAttribute('data-shell-main-expanded');
        ancestors.forEach(element => element.removeAttribute('data-shell-main-path'));
        document.documentElement.removeAttribute('data-shell-main-only');
        if (button.isConnected) button.focus({ preventScroll: true });
    }

    function enterBrowserView() {
        // A phone without the Fullscreen API can exit using the browser's Back gesture.
        const token = Math.random().toString(36).slice(2);
        try {
            history.pushState({ ...history.state, shellMainView: token }, '', location.href);
        } catch {
            restore();
            return;
        }
        session.historyToken = token;
        document.documentElement.setAttribute('data-shell-main-only', '');
        for (let element = session.main.parentElement; element; element = element.parentElement) {
            element.setAttribute('data-shell-main-path', '');
            session.ancestors.push(element);
        }
    }

    document.addEventListener('click', async event => {
        const button = event.target.closest?.('[data-shell-fullscreen]');
        if (!button || session) return;
        const main = button.closest('#shell')?.querySelector(':scope > main');
        if (!main) return;
        const current = { main, button, ancestors: [] };
        session = current;
        main.setAttribute('data-shell-main-expanded', '');
        const request = main.requestFullscreen || main.webkitRequestFullscreen;
        if (request) {
            try {
                await request.call(main);
                return;
            } catch {
                if (session !== current) return;
            }
        }
        enterBrowserView();
    });

    function fullscreenChanged() {
        if (session && !session.historyToken && fullscreenElement() !== session.main) restore();
    }
    document.addEventListener('fullscreenchange', fullscreenChanged);
    document.addEventListener('webkitfullscreenchange', fullscreenChanged);

    window.addEventListener('popstate', () => {
        if (session?.historyToken) restore();
    });
    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || !session?.historyToken) return;
        const ownsHistoryEntry = history.state?.shellMainView === session.historyToken;
        restore();
        if (ownsHistoryEntry) history.back();
    });
})();
