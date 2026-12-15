# Shared widgets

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
The Flatpickr dialog applies the clear and cancel labels when it opens.
Its close handler checks that the dialog is still closed before cleaning
it up and returning focus to the trigger.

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

## Refresh and apply

`refresh_button.xhtml` follows changes to the request URL in its document
scope. Use `dirty-mode="manual"` when the consuming view owns pending
filter edits. Call `button.update(true)` when there are pending edits,
`button.update(true, true)` to restart the countdown, and
`button.update(false)` after applying them.

Set `auto-apply` to a positive number of seconds to enable the idle
countdown. Moving the pointer restarts it and hovering over the button
pauses it. Clicking the button, pressing Enter or Space, or reaching the
end of the countdown invokes the configured `action` event. The default
action dispatches `refresh`. Use `refresh-label` and `apply-label` for
the accessible labels in each state.

## Login view

Import `login.xslt` and set `login:script-src` to the login script
for the application. Use the `login:attributes` mode to add attributes
to the outer section, or override the named `login:form` template to
supply the form. Override `login:authorizing-content` to customize the
status shown while authorization is in progress.

## Collection cards

Use `card:widget` on an item, `card:content` to supply its body, and
`card:add` on the collection. The add and remove buttons dispatch the
events configured by the application in the scope of the collection and
item respectively. The component guide includes an import example, the
available CSS properties and the browser test. [Collection card](collection-card/collection-card.md)

## Loading indicators

Register `loader.xhtml` as `px-loader` in the XOver manifest when a view
needs the shared request overlay. Attach the widget to the matching
request's `trackers` set. The view owns any status text and the widget's
placement. A continuation can carry more than one tracker, such as an
inline indicator and a toast.

For a document-level indicator, track the seed request and remove the
overlay when it finishes. Autofactura uses its own `loading.js` to select
the stylesheet and delay the overlay for short requests.

## Login card

Set the XSLT parameter `login:card` to `true()` to use the card layout.
Set `login:card-logo` and `login:card-logo-alt` for the application brand.
Override `login:card-form` to keep an application-specific submit handler.
The default layout remains available when the parameter is omitted.

Configure account links with `login-signup-url`, `login-reset-url`,
`login-switch-account-url` and `login-help-url` in the site metadata.
Leave unused routes empty. The provider section depends on the configured
sign-in options.

## Shell and navigation

The shell loads `shell/layout.css` for the shared layout. Keep module
content inside `main` so it remains visible in fullscreen mode. Use the
fullscreen button to enter the view and Escape or browser Back to leave it.

## Interactive components

The manifest registers [px-loteador](loteador/README.md) and
[px-place-guide](place-guide/README.md). Each guide describes its local
demo. The place guide demo serves its template as HTML.
