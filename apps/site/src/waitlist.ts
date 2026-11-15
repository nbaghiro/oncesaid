/**
 * The list on /get/: posts `{ email, source, platform }` as JSON to PUBLIC_WAITLIST_URL. Without that
 * address the form can't add anyone, so it shows the error, which offers the support email.
 */

export type WaitlistResult = "joined" | "failed";
export type Platform = "iphone" | "android";
export type WaitlistEntry = { email: string; source: string; platform: Platform | null };

export function platformOf(value: string | null | undefined): Platform | null {
    return value === "iphone" || value === "android" ? value : null;
}

export async function joinWaitlist(
    url: string | null,
    entry: WaitlistEntry,
): Promise<WaitlistResult> {
    if (url === null) return "failed";
    try {
        const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(entry),
        });
        return response.ok ? "joined" : "failed";
    } catch {
        return "failed";
    }
}

/** Wires the form: one request at a time, then the success or the error message. */
export function startWaitlistForm(form: HTMLFormElement, url: string | null): void {
    const input = form.querySelector<HTMLInputElement>("input[type=email]");
    const button = form.querySelector<HTMLButtonElement>("button");
    const joined = document.getElementById("joined");
    const failed = document.getElementById("failed");
    if (!input || !button || !joined || !failed) return;
    const label = button.textContent ?? "";

    form.addEventListener("submit", (event) => {
        event.preventDefault();
        const email = input.value.trim();
        if (!input.checkValidity() || email === "") {
            input.reportValidity();
            return;
        }
        button.disabled = true;
        button.textContent = "Adding you";
        failed.hidden = true;
        const source = form.dataset.source ?? "get";
        // A page with one store live asks only about the other, so the platform is fixed there.
        const picked = form.querySelector<HTMLInputElement>("input[name=platform]:checked");
        const platform = platformOf(form.dataset.platform ?? picked?.value);
        joinWaitlist(url, { email, source, platform })
            .then((result) => {
                if (result === "joined") {
                    form.hidden = true;
                    joined.hidden = false;
                    joined.focus();
                } else {
                    failed.hidden = false;
                }
            })
            .finally(() => {
                button.disabled = false;
                button.textContent = label;
            });
    });
}
