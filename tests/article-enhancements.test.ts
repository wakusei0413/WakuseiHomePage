import { afterEach, describe, expect, it, vi } from 'vitest';
import { enhanceCodeBlocks, teardownCodeBlocks } from '../src/scripts/copy-code';
import { enhanceHeadingLinks, teardownHeadingLinks } from '../src/scripts/copy-heading-link';
import { enhanceImageLightbox, teardownImageLightbox } from '../src/scripts/image-lightbox';

// jsdom has <dialog> but not the modal methods.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
};

function mockClipboard() {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    return writeText;
}

afterEach(() => {
    teardownCodeBlocks();
    teardownHeadingLinks();
    teardownImageLightbox();
    document.body.innerHTML = '';
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('deferred article enhancements', () => {
    it('decorates code blocks once and restores delegated copying after teardown', async () => {
        const writeText = mockClipboard();
        document.body.innerHTML =
            '<article class="post-body"><pre class="astro-code"><code>hello</code></pre></article>';
        const root = document.querySelector<HTMLElement>('.post-body')!;

        enhanceCodeBlocks(root);
        enhanceCodeBlocks(root);

        expect(root.querySelectorAll('.code-block')).toHaveLength(1);
        expect(root.querySelectorAll('.code-copy')).toHaveLength(1);
        root.querySelector<HTMLButtonElement>('.code-copy')!.click();
        await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));

        teardownCodeBlocks();
        enhanceCodeBlocks(root);
        root.querySelector<HTMLButtonElement>('.code-copy')!.click();
        await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    });

    it('decorates headings once and restores delegated deep-link copying after teardown', async () => {
        const writeText = mockClipboard();
        document.body.innerHTML = '<article class="post-body"><h2 id="intro">Intro</h2></article>';
        const root = document.querySelector<HTMLElement>('.post-body')!;

        enhanceHeadingLinks(root);
        enhanceHeadingLinks(root);

        expect(root.querySelectorAll('.heading-copy')).toHaveLength(1);
        root.querySelector<HTMLButtonElement>('.heading-copy')!.click();
        await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/#intro$/)));

        teardownHeadingLinks();
        enhanceHeadingLinks(root);
        root.querySelector<HTMLButtonElement>('.heading-copy')!.click();
        await vi.waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    });

    it('reuses one lightbox across body swaps and restores Escape handling after teardown', () => {
        vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
            callback(0);
            return 1;
        });
        vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
        document.body.innerHTML =
            '<article class="post-body"><img src="/one.jpg" alt="One"><a href="/"><img src="/linked.jpg"></a></article>';
        const firstRoot = document.querySelector<HTMLElement>('.post-body')!;

        enhanceImageLightbox(firstRoot);
        enhanceImageLightbox(firstRoot);
        const firstImage = firstRoot.querySelector<HTMLImageElement>('img')!;
        expect(firstImage.classList.contains('lightbox-eligible')).toBe(true);
        expect(firstRoot.querySelector<HTMLImageElement>('a img')!.classList.contains('lightbox-eligible')).toBe(false);

        firstImage.click();
        expect(document.querySelectorAll('.article-lightbox')).toHaveLength(1);
        expect(document.querySelector<HTMLDialogElement>('.article-lightbox')!.open).toBe(true);
        expect(document.documentElement.style.overflow).toBe('hidden');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        expect(document.querySelector('.article-lightbox--visible')).toBeNull();

        teardownImageLightbox();
        expect(document.querySelector<HTMLDialogElement>('.article-lightbox')!.open).toBe(false);
        expect(document.documentElement.style.overflow).toBe('');
        document.body.innerHTML = '<article class="post-body"><img src="/two.jpg" alt="Two"></article>';
        const nextRoot = document.querySelector<HTMLElement>('.post-body')!;
        enhanceImageLightbox(nextRoot);
        nextRoot.querySelector<HTMLImageElement>('img')!.click();

        expect(document.querySelectorAll('.article-lightbox')).toHaveLength(1);
        expect(document.querySelector<HTMLImageElement>('.article-lightbox__img')!.alt).toBe('Two');
    });

    it('opens from the keyboard and labels the dialog in the route locale', () => {
        document.documentElement.dataset.uiLang = 'en';
        document.body.innerHTML = '<article class="post-body"><img src="/one.jpg" alt="One"></article>';
        const root = document.querySelector<HTMLElement>('.post-body')!;
        enhanceImageLightbox(root);

        const image = root.querySelector('img')!;
        expect(image.tabIndex).toBe(0);
        expect(image.getAttribute('role')).toBe('button');
        expect(image.getAttribute('aria-label')).toBe('View larger image: One');
        image.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

        const dialog = document.querySelector<HTMLDialogElement>('dialog.article-lightbox')!;
        expect(dialog.open).toBe(true);
        expect(dialog.getAttribute('aria-label')).toBe('Image preview');
        delete document.documentElement.dataset.uiLang;
    });

    it('crossfades to the next image instead of hard cutting', async () => {
        vi.useFakeTimers();
        document.body.innerHTML =
            '<article class="post-body"><img src="/one.jpg" alt="One"><img src="/two.jpg" alt="Two"></article>';
        const root = document.querySelector<HTMLElement>('.post-body')!;
        const bodyImages = root.querySelectorAll<HTMLImageElement>('img');

        enhanceImageLightbox(root);
        bodyImages[0].click();

        const overlayImage = document.querySelector<HTMLImageElement>('.article-lightbox__img')!;
        expect(overlayImage.alt).toBe('One');

        // The warm-up gates the first paint: the src only lands once the image
        // would actually have fetched (jsdom never fires load, so the warm-up
        // timeout is what settles it).
        await vi.advanceTimersByTimeAsync(2000);
        expect(overlayImage.getAttribute('src')).toBe(bodyImages[0].src);

        // Clicking the overlay image advances to the next one.
        overlayImage.click();
        expect(overlayImage.alt).toBe('Two');

        // The neighbour was warmed on open, so the fade-out starts immediately.
        await vi.advanceTimersByTimeAsync(0);
        expect(overlayImage.classList.contains('article-lightbox__img--swapping')).toBe(true);

        await vi.advanceTimersByTimeAsync(500);
        expect(overlayImage.getAttribute('src')).toBe(bodyImages[1].src);
        expect(overlayImage.classList.contains('article-lightbox__img--swapping')).toBe(false);
    });

    it('warms both neighbours of the opened image', () => {
        const requested: string[] = [];
        const RealImage = window.Image;
        class RecordingImage extends RealImage {
            constructor() {
                super();
                Object.defineProperty(this, 'src', {
                    get: () => '',
                    set: (value: string) => {
                        requested.push(value);
                    },
                    configurable: true
                });
            }
        }
        vi.stubGlobal('Image', RecordingImage);

        document.body.innerHTML =
            '<article class="post-body">' +
            '<img src="/a.jpg" alt="A"><img src="/b.jpg" alt="B"><img src="/c.jpg" alt="C">' +
            '</article>';
        const root = document.querySelector<HTMLElement>('.post-body')!;
        const bodyImages = root.querySelectorAll<HTMLImageElement>('img');

        enhanceImageLightbox(root);
        bodyImages[1].click();

        expect(requested).toContain(bodyImages[0].src);
        expect(requested).toContain(bodyImages[2].src);
    });
});
