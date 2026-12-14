import "./style.css";

import { addMessageAccessory, removeMessageAccessory } from "@api/MessageAccessories";
import definePlugin from "@utils/types";
import type { Message, RenderModalProps } from "@vencord/discord-types";
import { Modal, openModal, React, useEffect, useMemo, useState } from "@webpack/common";

import { buildPreviewHtml } from "./preview";
import { ResourcePolicy, settings } from "./settings";
import { collectHtmlTargets, fetchTextWithLimit, type HtmlTarget } from "./sources";

function HtmlIcon() {
    return (
        <svg
            aria-hidden="true"
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <rect x="2" y="4" width="20" height="16" rx="3" />
            <path d="M2 8h20M9 12l-2 2 2 2m6-4 2 2-2 2m-2-5-2 6" />
        </svg>
    );
}

type LoadState =
    | { status: "loading" }
    | { status: "ready"; html: string }
    | { status: "error"; message: string };

function errorMessage(error: unknown) {
    return error instanceof Error ? error.message : String(error);
}

function useHtmlSource(target: HtmlTarget, attempt: number): LoadState {
    const [state, setState] = useState<LoadState>({ status: "loading" });

    useEffect(() => {
        if (!target.url) return;

        const controller = new AbortController();
        const { signal } = controller;
        setState({ status: "loading" });

        fetchTextWithLimit(target.url, signal).then(
            html => {
                if (!signal.aborted) setState({ status: "ready", html });
            },
            error => {
                if (!signal.aborted) setState({ status: "error", message: errorMessage(error) });
            }
        );

        return () => controller.abort();
    }, [target.url, attempt]);

    return target.content == null ? state : { status: "ready", html: target.content };
}

function Preview({ target }: { target: HtmlTarget }) {
    const { resourcePolicy } = settings.use(["resourcePolicy"]);
    const [policy, setPolicy] = useState<ResourcePolicy>();
    const [attempt, setAttempt] = useState(0);
    const source = useHtmlSource(target, attempt);
    const activePolicy = policy ?? resourcePolicy;
    const html = source.status === "ready" ? source.html : undefined;

    const preview = useMemo(() => {
        if (html == null) return null;
        try {
            return {
                srcDoc: buildPreviewHtml(html, {
                    baseUrl: target.url,
                    resourcePolicy: activePolicy
                })
            };
        } catch (error) {
            return { error: errorMessage(error) };
        }
    }, [html, target.url, activePolicy]);

    if (source.status === "loading") {
        return <div className="vc-html-status" role="status">正在載入 HTML…</div>;
    }

    if (source.status === "error" || !preview?.srcDoc) {
        return (
            <div className="vc-html-status" role="alert">
                <strong>無法預覽 HTML</strong>
                <span>{source.status === "error" ? source.message : preview?.error}</span>
                {target.url && (
                    <button type="button" className="vc-html-action" onClick={() => setAttempt(n => n + 1)}>
                        重新載入
                    </button>
                )}
            </div>
        );
    }

    return (
        <>
            <div className="vc-html-toolbar">
                <label>
                    本次預覽的資源
                    <select
                        value={activePolicy}
                        onChange={event => setPolicy(event.currentTarget.value as ResourcePolicy)}
                    >
                        <option value={ResourcePolicy.Offline}>僅內嵌資源</option>
                        <option value={ResourcePolicy.Trusted}>Discord / CDN</option>
                        <option value={ResourcePolicy.Https}>所有 HTTPS 來源</option>
                    </select>
                </label>
                <span>已封鎖指令碼</span>
            </div>
            <iframe
                className="vc-html-frame"
                title={`HTML 預覽 · ${target.name}`}
                srcDoc={preview.srcDoc}
                sandbox=""
                referrerPolicy="no-referrer"
            />
        </>
    );
}

function PreviewModal({ targets, ...props }: RenderModalProps & { targets: HtmlTarget[] }) {
    const [selected, setSelected] = useState<HtmlTarget | null>(targets.length === 1 ? targets[0] : null);

    if (!selected) {
        return (
            <Modal {...props} size="md" title="選擇要預覽的 HTML">
                <div className="vc-html-list">
                    {targets.map(target => (
                        <button
                            key={target.url ?? target.name}
                            className="vc-html-item"
                            type="button"
                            onClick={() => setSelected(target)}
                        >
                            <HtmlIcon />
                            <span className="vc-html-details">
                                <bdi className="vc-html-title" title={target.name}>{target.name}</bdi>
                                {target.url && <small>{new URL(target.url).hostname}</small>}
                            </span>
                            <span className="vc-html-badge">{target.sourceLabel}</span>
                            <span aria-hidden="true">›</span>
                        </button>
                    ))}
                </div>
            </Modal>
        );
    }

    return (
        <Modal
            {...props}
            size="xl"
            title={<bdi className="vc-html-title" title={selected.name}>{selected.name}</bdi>}
        >
            <div className="vc-html-source">
                {targets.length > 1 && (
                    <button className="vc-html-link" type="button" onClick={() => setSelected(null)}>
                        ‹ 返回清單
                    </button>
                )}
                <span className="vc-html-badge">{selected.sourceLabel}</span>
                {selected.url && (
                    <a className="vc-html-link" href={selected.url} target="_blank" rel="noopener noreferrer">
                        查看原始檔案 ↗
                    </a>
                )}
            </div>
            <Preview target={selected} />
        </Modal>
    );
}

function PreviewAccessory({ message }: { message: Message }) {
    const { htmlSourcePolicy, previewAttachments, previewCodeBlocks, previewHtmlLinks } = settings.use([
        "htmlSourcePolicy", "previewAttachments", "previewCodeBlocks", "previewHtmlLinks"
    ]);
    const targets = useMemo(() => collectHtmlTargets(message, {
        htmlSourcePolicy, previewAttachments, previewCodeBlocks, previewHtmlLinks
    }), [message, htmlSourcePolicy, previewAttachments, previewCodeBlocks, previewHtmlLinks]);

    if (!targets.length) return null;

    return (
        <button
            type="button"
            className="vc-html-action"
            onClick={() => openModal(props => <PreviewModal {...props} targets={targets} />)}
        >
            <HtmlIcon />
            預覽 HTML
            {targets.length > 1 && <span className="vc-html-count">{targets.length}</span>}
        </button>
    );
}

export default definePlugin({
    name: "HtmlPreview",
    description: "在 Discord 中直接預覽 HTML 附件、連結與程式碼區塊。",
    authors: [{ name: "kusanagi-akane", id: 0n }],
    dependencies: ["MessageAccessoriesAPI"],
    settings,

    start() {
        addMessageAccessory(this.name, ({ message }: { message?: Message }) => {
            if (!message) return null;
            const content = message.content ?? "";
            if (!message.attachments?.length && !content.includes("```") && !content.includes("://")) return null;

            return <PreviewAccessory message={message} />;
        }, 1);
    },

    stop() {
        removeMessageAccessory(this.name);
    }
});
