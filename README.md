# HtmlPreview

HtmlPreview is a Vencord plugin that renders HTML attachments, code blocks, and links directly in Discord. Open a preview from a message to see the page's layout and CSS without leaving the conversation.

## Installation

Follow [Vencord's custom plugin guide](https://docs.vencord.dev/installing/custom-plugins/) to set up a source build.

1. Copy this plugin folder to `src/userplugins/htmlPreview/` in your Vencord checkout. The entry point should be `src/userplugins/htmlPreview/index.tsx`.
2. Rebuild Vencord and restart Discord.
3. Open **Vencord → Plugins** and enable **HtmlPreview**.

## Try it

Paste the following message into Discord, including the backticks.

````text
```html
<style>
  body { font: 18px system-ui; background: #232428; color: white; }
  h1 { color: #a5b4fc; }
</style>
<h1>Hello, Discord!</h1>
<p>This preview uses inline CSS.</p>
```
````

Click the **Preview HTML** button beneath the message. If the message contains several HTML sources, choose one from the list. The plugin interface currently uses Traditional Chinese.

## Supported sources

| Source | What the plugin recognizes |
| --- | --- |
| Attachments | Discord CDN files with an `.html`, `.htm`, or `.xhtml` extension or an HTML or XHTML content type |
| Code blocks | Fenced blocks labeled `html`, `htm`, or `xhtml`, plus unlabeled blocks that start with an HTML tag or doctype |
| Links | HTTPS URLs whose path ends in `.html`, `.htm`, or `.xhtml`. Only Discord CDN links are enabled by default. |

## Settings

| Setting | Default | What it controls |
| --- | --- | --- |
| `previewAttachments` | On | Detect HTML attachments. |
| `previewCodeBlocks` | On | Detect HTML snippets in messages. |
| `previewHtmlLinks` | On | Detect links to HTML files. |
| `htmlSourcePolicy` | Discord CDN | Allow HTML links from Discord's CDN or any HTTPS host. |
| `resourcePolicy` | Discord/CDN | Choose which images, stylesheets, fonts, and media a preview can load. |

The two policies work independently. If a page opens but its images or styles are missing, use the preview toolbar to change the resource policy for that preview only.

- **Offline** allows inline content and `data:` or `blob:` resources. Opening an attachment or link still downloads the HTML file.
- **Discord/CDN** also allows resources from Discord's CDN, Discord media hosts, and `cdnjs.cloudflare.com`.
- **All HTTPS** allows resources from any HTTPS host. Opening a preview can send requests to third-party servers.

## Preview limits

- The plugin renders HTML in a sandboxed iframe. It blocks JavaScript, embedded frames, and form submissions in every mode. Pages that rely on JavaScript may appear incomplete.
- Each downloaded HTML file has a **5 MiB** limit. The plugin rejects redirects and omits credentials when fetching the file.
- Relative resource URLs in attachments and linked pages resolve against the HTML file's URL. For code blocks, use inline styles and absolute resource URLs.
