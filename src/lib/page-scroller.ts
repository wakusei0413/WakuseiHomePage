// The page scrolls on the document itself, so the browser's own scroll
// restoration, keyboard scrolling and hash targets work without any help.
// Never wrap the page in an overflow container again: ClientRouter only saves
// and restores the window position.
// SSR-safe to import; call these only from mounted / event contexts.

/** The element whose `scrollTop` / `scrollTo` move the page. */
export function getPageScroller(): HTMLElement {
    return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/** Listens to page scrolling. Document scroll events fire on the document, not on `<html>`. */
export function onPageScroll(handler: () => void): () => void {
    window.addEventListener('scroll', handler, { passive: true });
    return () => window.removeEventListener('scroll', handler);
}

let scrollLocks = 0;

/** Stops the page from scrolling behind a modal. Returns an idempotent release. */
export function lockPageScroll(): () => void {
    let released = false;
    scrollLocks += 1;
    document.documentElement.style.overflow = 'hidden';
    return () => {
        if (released) return;
        released = true;
        scrollLocks -= 1;
        if (scrollLocks === 0) document.documentElement.style.removeProperty('overflow');
    };
}
