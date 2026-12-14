import { ResourcePolicy } from "./settings";

interface PreviewBuildOptions {
    resourcePolicy: ResourcePolicy;
    baseUrl?: string;
}

const UNSAFE_PREVIEW_ELEMENT_SELECTOR = [
    "script",
    "iframe",
    "frame",
    "frameset",
    "object",
    "embed",
    "applet",
    "portal",
    "base",
    "meta[http-equiv]",
    "meta[name='referrer' i]",
    "template"
].join(",");
const RESOURCE_ATTRIBUTE_NAMES = new Set([
    "src",
    "poster",
    "background"
]);
const BLOCKED_ATTRIBUTE_NAMES = new Set([
    "autofocus",
    "action",
    "formaction",
    "manifest",
    "ping",
    "srcdoc"
]);

function getPreviewResourceSources(resourcePolicy: ResourcePolicy) {
    switch (resourcePolicy) {
        case ResourcePolicy.Https:
            return ["data:", "blob:", "https:"];
        case ResourcePolicy.Offline:
            return ["data:", "blob:"];
        default:
            return [
                "data:",
                "blob:",
                "https://cdn.discordapp.com",
                "https://media.discordapp.net",
                "https://*.discordapp.net",
                "https://cdnjs.cloudflare.com"
            ];
    }
}

function buildPreviewCsp(resourcePolicy: ResourcePolicy) {
    const resourceSources = getPreviewResourceSources(resourcePolicy).join(" ");

    return [
        "default-src 'none'",
        "script-src 'none'",
        `style-src 'unsafe-inline' ${resourceSources}`,
        `img-src ${resourceSources}`,
        `media-src ${resourceSources}`,
        `font-src ${resourceSources}`,
        "connect-src 'none'",
        "object-src 'none'",
        "frame-src 'none'",
        "child-src 'none'",
        "worker-src 'none'",
        "manifest-src 'none'",
        "form-action 'none'"
    ].join("; ");
}

function getCompactedScheme(value: string) {
    return value.trim().replace(/[\u0000-\u001f\u007f\s]+/g, "").match(/^([a-z][a-z\d+.-]*):/i)?.[1].toLowerCase();
}

function isSafeDataResourceUrl(value: string) {
    const lower = value.toLowerCase();
    return /^data:(?:image|audio|video|font)\//.test(lower)
        || /^data:text\/css(?:[;,]|$)/.test(lower)
        || /^data:application\/(?:font|x-font|vnd\.ms-fontobject|octet-stream)/.test(lower);
}

function isSafeResourceUrl(value: string) {
    const trimmed = value.trim().replace(/[\u0000-\u001f\u007f]+/g, "");
    if (!trimmed || trimmed.startsWith("#")) return true;

    const scheme = getCompactedScheme(value);
    if (!scheme) return true;

    if (scheme === "data") return isSafeDataResourceUrl(trimmed);
    return scheme === "https" || scheme === "blob";
}

function isSafeNavigationUrl(value: string) {
    const trimmed = value.trim().replace(/[\u0000-\u001f\u007f]+/g, "");
    if (!trimmed || trimmed.startsWith("#")) return true;

    const scheme = getCompactedScheme(value);
    if (!scheme) return true;

    return scheme === "http" || scheme === "https" || scheme === "mailto" || scheme === "tel";
}

function sanitizeSrcSet(value: string) {
    const trimmed = value.trim();
    if (!trimmed) return "";
    if (trimmed.toLowerCase().startsWith("data:")) return isSafeResourceUrl(trimmed) ? trimmed : "";

    return trimmed
        .split(",")
        .map(candidate => {
            const parts = candidate.trim().split(/\s+/);
            const url = parts.shift();
            if (!url || !isSafeResourceUrl(url)) return "";
            return [url, ...parts].join(" ");
        })
        .filter(Boolean)
        .join(", ");
}

function isSafeCss(cssText: string) {
    const normalized = cssText
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/[\u0000-\u001f\u007f]+/g, "")
        .toLowerCase();

    return !/(?:expression\s*\(|javascript\s*:|vbscript\s*:|-moz-binding\s*:|behavior\s*:)/.test(normalized);
}

function sanitizeLinkElement(element: Element) {
    const relTokens = new Set((element.getAttribute("rel") ?? "").toLowerCase().split(/\s+/).filter(Boolean));
    const asValue = (element.getAttribute("as") ?? "").toLowerCase();
    const isAllowedLink =
        relTokens.has("stylesheet")
        || relTokens.has("icon")
        || relTokens.has("apple-touch-icon")
        || (relTokens.has("preload") && ["font", "image", "style"].includes(asValue));

    if (!isAllowedLink || !isSafeResourceUrl(element.getAttribute("href") ?? "")) {
        element.remove();
        return false;
    }
    for (const token of ["dns-prefetch", "preconnect", "prefetch", "prerender"]) relTokens.delete(token);
    element.setAttribute("rel", [...relTokens].join(" "));
    return true;
}

function sanitizeDocument(doc: Document) {
    doc.querySelectorAll(UNSAFE_PREVIEW_ELEMENT_SELECTOR).forEach(element => element.remove());

    for (const element of doc.querySelectorAll("*")) {
        const tagName = element.localName;
        if (tagName === "link" && !sanitizeLinkElement(element)) continue;
        if (tagName === "style" && !isSafeCss(element.textContent ?? "")) {
            element.remove();
            continue;
        }

        for (const attr of Array.from(element.attributes)) {
            const attrName = attr.name.toLowerCase();

            if (attrName.startsWith("on") || BLOCKED_ATTRIBUTE_NAMES.has(attrName)) {
                element.removeAttribute(attr.name);
                continue;
            }

            if (attrName === "style") {
                if (!isSafeCss(attr.value)) element.removeAttribute(attr.name);
                continue;
            }

            if (attrName === "srcset") {
                const safeSrcSet = sanitizeSrcSet(attr.value);
                if (safeSrcSet) element.setAttribute(attr.name, safeSrcSet);
                else element.removeAttribute(attr.name);
                continue;
            }

            if (attrName === "href" || attrName === "xlink:href") {
                const safeUrl = tagName === "a" || tagName === "area"
                    ? isSafeNavigationUrl(attr.value)
                    : isSafeResourceUrl(attr.value);

                if (!safeUrl) element.removeAttribute(attr.name);
                continue;
            }

            if (RESOURCE_ATTRIBUTE_NAMES.has(attrName) && !isSafeResourceUrl(attr.value)) {
                element.removeAttribute(attr.name);
            }
        }

        if (tagName === "a" || tagName === "area") {
            element.setAttribute("rel", "noreferrer noopener");
            element.setAttribute("target", "_blank");
        }
    }
}

export function buildPreviewHtml(rawHtml: string, options: PreviewBuildOptions) {
    const doc = new DOMParser().parseFromString(rawHtml, "text/html");
    sanitizeDocument(doc);

    if (options.baseUrl && new URL(options.baseUrl).protocol === "https:") {
        const base = doc.createElement("base");
        base.href = options.baseUrl;
        doc.head.prepend(base);
    }

    const csp = doc.createElement("meta");
    csp.httpEquiv = "Content-Security-Policy";
    csp.content = buildPreviewCsp(options.resourcePolicy);
    const referrer = doc.createElement("meta");
    referrer.name = "referrer";
    referrer.content = "no-referrer";
    doc.head.prepend(csp, referrer);

    return (doc.doctype ? "<!DOCTYPE html>\n" : "") + doc.documentElement.outerHTML;
}
