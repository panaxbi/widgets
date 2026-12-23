// Keep the report scrollbar outside the area replaced by XOver.
(() => {
    if (window.shellScrollReady) return;
    window.shellScrollReady = true;
    let main, slider, frame;
    const schedule = () => {
        if (!frame) frame = requestAnimationFrame(sync);
    };
    const sizes = new ResizeObserver(schedule);
    const contents = new MutationObserver(schedule);
    function sync() {
        frame = 0;
        const current = document.querySelector('#shell > main');
        if (main !== current || !slider?.isConnected) {
            sizes.disconnect();
            contents.disconnect();
            main?.removeEventListener('scroll', schedule);
            main = current;
            slider = main?.parentElement.querySelector(':scope > input.shell-scroll');
            if (!slider) return;
            sizes.observe(main);
            contents.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'hidden'] });
            main.addEventListener('scroll', schedule, { passive: true });
            slider.oninput = () => { main.scrollTop = slider.valueAsNumber; };
        }
        if (!main || !slider) return;
        const height = main.clientHeight;
        const limit = main.scrollHeight - height;
        slider.hidden = !height || limit <= 0 || !main.querySelector(':scope > table') || main.scrollWidth > main.clientWidth;
        if (slider.hidden) return;
        slider.style.top = (main.getBoundingClientRect().top - main.parentElement.getBoundingClientRect().top) + 'px';
        slider.style.height = height + 'px';
        slider.style.setProperty('--thumb-size', Math.max(28, height * height / main.scrollHeight) + 'px');
        slider.max = limit;
        slider.value = main.scrollTop;
    }
    new MutationObserver(schedule).observe(document.body, { childList: true });
    window.addEventListener('resize', schedule);
    document.addEventListener('load', schedule, true);
    window.addEventListener('success', schedule);
    schedule();
})();
