import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";

export const ResourcePolicy = {
    Offline: "offline",
    Trusted: "trusted",
    Https: "https"
} as const;

export type ResourcePolicy = typeof ResourcePolicy[keyof typeof ResourcePolicy];

export const HtmlSourcePolicy = {
    Trusted: "trusted",
    Https: "https"
} as const;

export type HtmlSourcePolicy = typeof HtmlSourcePolicy[keyof typeof HtmlSourcePolicy];

export const settings = definePluginSettings({
    resourcePolicy: {
        type: OptionType.SELECT,
        description: "選擇預覽可載入的圖片、樣式、字型與媒體來源。所有模式都會封鎖指令碼。",
        options: [
            { label: "Discord/CDN 靜態資源", value: ResourcePolicy.Trusted, default: true },
            { label: "所有 HTTPS 靜態資源", value: ResourcePolicy.Https },
            { label: "離線模式，只允許內嵌資源", value: ResourcePolicy.Offline }
        ]
    },
    htmlSourcePolicy: {
        type: OptionType.SELECT,
        description: "選擇可預覽的 HTML 連結來源。此選項不影響 Discord 附件和程式碼區塊。",
        options: [
            { label: "只接受 Discord CDN", value: HtmlSourcePolicy.Trusted, default: true },
            { label: "接受任何 HTTPS .html 連結", value: HtmlSourcePolicy.Https }
        ]
    },
    previewAttachments: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "在 HTML 附件旁顯示預覽按鈕"
    },
    previewCodeBlocks: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "在 HTML 程式碼區塊旁顯示預覽按鈕"
    },
    previewHtmlLinks: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "偵測訊息中的 HTML 連結"
    }
});
