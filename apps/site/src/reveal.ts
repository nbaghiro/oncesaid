/**
 * Blocks marked `.rise` fade up once as they enter the screen. The hidden state only applies once
 * the head script has put `js` on the root, so the page reads in full without scripts.
 */
export function startReveal(): void {
    const root = document.documentElement;
    const blocks = document.querySelectorAll(".rise");
    if (!("IntersectionObserver" in window)) {
        root.classList.remove("js");
        return;
    }
    const io = new IntersectionObserver(
        (entries) => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                entry.target.classList.add("in");
                io.unobserve(entry.target);
            }
        },
        { rootMargin: "0px 0px -8% 0px" },
    );
    blocks.forEach((el) => io.observe(el));
}
