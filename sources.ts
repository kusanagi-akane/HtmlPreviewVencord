import type { Message } from "@vencord/discord-types";

import { HtmlSourcePolicy } from "./settings";

export type HtmlTarget = { name: string } & (
    | { sourceLabel: "附件" | "連結"; url: string; content?: never }
    | { sourceLabel: "程式碼"; content: string; url?: never }
);

interface SourceOptions {
    htmlSourcePolicy: HtmlSourcePolicy;
    previewAttachments: boolean;
    previewCodeBlocks: boolean;
    previewHtmlLinks: boolean;
}

const HTML_EXTENSIONS = [".html", ".htm", ".xhtml"];
const HTML_CODE_BLOCK_LANGS = new Set(["html", "htm", "xhtml"]);
const FENCED_CODE_BLOCK_RE = /```([a-z0-9_-]*)[^\S\r\n]*\r?\n([\s\S]*?)```/gi;
const MESSAGE_URL_RE = /\bhttps?:\/\/[^\s<>"'`]+/gi;
const MAX_HTML_BYTES = 5 * 1024 * 1024;
const SIZE_ERROR = `檔案超過 ${MAX_HTML_BYTES / 1024 / 1024} MiB 上限`;
const ALLOWED_HTML_SOURCE_HOSTS = new Set([
    "cdn.discordapp.com",
    "media.discordapp.net"
]);

function isHtmlFilename(name: string): boolean {
    const lower = name.toLowerCase();
    return HTML_EXTENSIONS.some(ext => lower.endsWith(ext));
}

function isHtmlContentType(contentType: string | undefined): boolean {
    return Boolean(contentType && /^(?:text\/html|application\/xhtml\+xml)(?:;|$)/i.test(contentType));
}

function looksLikeHtml(content: string): boolean {
    const trimmed = content.trimStart();
    return /^(?:<!doctype\s+html\b|<[a-z][\w:-]*(?:\s|>|\/>))/i.test(trimmed);
}

function getUrlDisplayName(url: URL) {
    const fallbackName = url.pathname.split("/").pop() || "linked.html";

    try {
        return decodeURIComponent(fallbackName);
    } catch {
        return fallbackName;
    }
}

function parseHttpsUrl(value: string) {
    try {
        const url = new URL(value);
        if (url.protocol === "https:" && !url.username && !url.password) return url;
    } catch {
    }
}

export function collectHtmlTargets(message: Message, options: SourceOptions): HtmlTarget[] {
    const targets: HtmlTarget[] = [];
    const seen = new Set<string>();
    const content = message.content ?? "";

    function addUrl(url: URL, sourceLabel: "附件" | "連結", name = getUrlDisplayName(url)) {
        if (seen.has(url.href)) return;

        seen.add(url.href);
        targets.push({ name, sourceLabel, url: url.href });
    }

    if (options.previewAttachments) {
        for (const attachment of message.attachments ?? []) {
            const { filename, content_type } = attachment;
            if (!isHtmlFilename(filename ?? "") && !isHtmlContentType(content_type)) continue;

            const url = parseHttpsUrl(attachment.url || attachment.proxy_url);
            if (url && ALLOWED_HTML_SOURCE_HOSTS.has(url.hostname)) {
                addUrl(url, "附件", filename || undefined);
            }
        }
    }

    if (options.previewCodeBlocks && content.includes("```")) {
        let index = 0;
        for (const [, language, code] of content.matchAll(FENCED_CODE_BLOCK_RE)) {
            if (!code.trim()) continue;
            if (language ? !HTML_CODE_BLOCK_LANGS.has(language.toLowerCase()) : !looksLikeHtml(code)) continue;

            targets.push({ name: `HTML 片段 #${++index}`, sourceLabel: "程式碼", content: code });
        }
    }

    if (options.previewHtmlLinks && content.includes("://")) {
        const allowExternal = options.htmlSourcePolicy === HtmlSourcePolicy.Https;
        for (const [match] of content.matchAll(MESSAGE_URL_RE)) {
            const url = parseHttpsUrl(match.replace(/[\]),.;:!?}，。！？、）】]+$/, ""));
            if (!url || !isHtmlFilename(url.pathname)) continue;
            if (!allowExternal && !ALLOWED_HTML_SOURCE_HOSTS.has(url.hostname)) continue;

            addUrl(url, "連結");
        }
    }

    return targets;
}

export async function fetchTextWithLimit(url: string, signal: AbortSignal): Promise<string> {
    const response = await fetch(url, {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        signal
    });

    if (!response.ok || Number(response.headers.get("content-length")) > MAX_HTML_BYTES) {
        await response.body?.cancel();
        throw new Error(response.ok ? SIZE_ERROR : `HTTP ${response.status}`);
    }

    if (!response.body) return "";

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let received = 0;
    let html = "";

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) return html + decoder.decode();

            received += value.byteLength;
            if (received > MAX_HTML_BYTES) {
                await reader.cancel();
                throw new Error(SIZE_ERROR);
            }

            html += decoder.decode(value, { stream: true });
        }
    } finally {
        reader.releaseLock();
    }
}
