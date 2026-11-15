/**
 * On /get/, sends a phone straight to its own store once that store's listing is set. Anyone else,
 * and any phone whose store isn't live yet, stays on the page with the links.
 */
export function storeFor(
    userAgent: string,
    listings: { iphone: string | null; android: string | null },
): string | null {
    if (/iPhone|iPod/.test(userAgent)) return listings.iphone;
    if (/Android/.test(userAgent)) return listings.android;
    return null;
}

export function redirectToStore(listings: { iphone: string | null; android: string | null }): void {
    const target = storeFor(navigator.userAgent, listings);
    if (target !== null) window.location.replace(target);
}
