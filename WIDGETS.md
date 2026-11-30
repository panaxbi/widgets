# Shared date range and shell widgets

## Date range

Register `daterange.xhtml` in the XOver manifest and bind its `value`
to the consuming view. The value uses `YYYYMMDD-YYYYMMDD` or an empty
string. A user change emits `change` when the resulting value differs
from the previous value.

Use `picker="flatpickr"` to opt in when the host page provides the
Flatpickr script and stylesheet. The component uses native inputs by
default and also falls back to them when Flatpickr is unavailable.
`min` and `max` constrain the dates in either mode. Set `date-format`
to control the Flatpickr display format. Set `label`, `from-label`,
`to-label`, `clear-label` and `cancel-label` to supply accessible text
and button labels in the host application's language.

## Shell navigation

`shell:navigation` controls the menu button and sitemap. `shell:controls`
controls the page footer and settings. Both are enabled by default.
Importers can override the `shell:root` attribute set and the
`shell:menu`, `shell:page-menu`, `shell:content` and `shell:sitemap`
templates to compose their own shell.

The navigation button becomes available when the sitemap contains a
menu entry. Keep the default `aside#sitemap` if overriding the sitemap
template so the shared script can find it. Set `shell:navigation-label`
and `shell:navigation-unavailable-label` to localize the button.

## Scrollable dialogs

Load the shared shell stylesheet and add `shell-dialog` to a native
dialog. Use `shell-dialog__body` for the scrollable region. To render
the body and footer together from a view, wrap them in
`shell-dialog__layout`.

```html
<dialog class="shell-dialog" aria-labelledby="detail-title">
    <header>
        <h2 id="detail-title">Details</h2>
        <form method="dialog"><button>Close</button></form>
    </header>
    <div class="shell-dialog__layout">
        <div class="shell-dialog__body">Content</div>
        <footer>Summary</footer>
    </div>
</dialog>
```

The header and footer stay visible while the content scrolls. Set
`--shell-dialog-section-bg` to match the host theme.

## Navbar synchronization

The navbar synchronizes fields bound to the request's document. It
skips detached field bindings and requests without a document or
request context, which can occur while changing views or signing out.

## Loading indicators

Register `loader.xhtml` as `px-loader` in the XOver manifest when a view
needs the shared request overlay. Attach the widget to the matching
request's `trackers` set. The view owns any status text and the widget's
placement. A continuation can carry more than one tracker, such as an
inline indicator and a toast.

For document-level loading, configure `site.seedLoading` in the XOver
manifest and provide a stylesheet for the seed loader. Projects can
choose their own branding in that stylesheet. A widget tracker is
appropriate for individual requests that the seed loader does not cover.
