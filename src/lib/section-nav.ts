import { navigate } from 'astro:transitions/client';
import { getPageScroller } from './page-scroller';

// Matches internal hrefs that point at a homepage section, e.g. "/#posts".
const HASH_SECTION_RE = /^\/#(.+)$/;

export function isHashSectionHref(href: string): boolean {
    return HASH_SECTION_RE.test(href);
}

// Uses bounding-rect math instead of offsetTop, because the section's
// offsetParent is the relatively-positioned page-transition-surface.
function scrollPageToElement(id: string): boolean {
    const target = document.getElementById(id);
    if (!target) return false;
    const scroller = getPageScroller();
    scroller.scrollTo({ top: target.getBoundingClientRect().top + scroller.scrollTop, behavior: 'smooth' });
    return true;
}

// Handles internal links that target a homepage section ("/#id").
// When already on the homepage it just scrolls; otherwise it navigates
// home and scrolls to the section once the new page has loaded.
export function navigateToHashSection(href: string): void {
    const match = href.match(HASH_SECTION_RE);
    if (!match) return;
    const id = match[1];

    if (window.location.pathname === '/') {
        scrollPageToElement(id);
        return;
    }

    const onLoaded = () => {
        document.removeEventListener('astro:page-load', onLoaded);
        requestAnimationFrame(() => scrollPageToElement(id));
    };
    document.addEventListener('astro:page-load', onLoaded);
    navigate('/');
}
