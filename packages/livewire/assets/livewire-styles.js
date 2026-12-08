/**
 * Client-side support for adonisjs-livewire's `<style>` scoping feature
 * (see src/features/support_styles). This is NOT part of the official
 * Livewire.js bundle — upstream Livewire scopes `<style>` blocks at
 * compile time via its Blade single-file-component compiler, which has no
 * equivalent in this Edge.js port. Instead, the server extracts/scopes
 * `<style>` blocks at render time and ships the scoped CSS as a `styles`
 * effect; this file is the runtime that turns that effect into an actual
 * injected `<style>` tag.
 *
 * Deliberately authored as a small standalone script — served from its own
 * route and loaded after livewire.js — rather than spliced into the vendored
 * bundle by hand. It only touches Livewire's PUBLIC API (`Livewire.hook`,
 * `component.addCleanup`), so re-vendoring livewire.js from upstream never
 * requires touching this file.
 */
;(function () {
  if (typeof window === 'undefined' || !window.Livewire) {
    console.warn('[adonisjs-livewire] livewire-styles.js loaded before livewire.js — skipping.')
    return
  }

  var injectedStyles = new Map()

  function getNonce() {
    if (window.livewireScriptConfig && window.livewireScriptConfig.nonce) {
      return window.livewireScriptConfig.nonce
    }
    var elWithNonce = document.querySelector('style[data-livewire-style][nonce]')
    if (elWithNonce) return elWithNonce.nonce
    return null
  }

  window.Livewire.hook('effect', function (payload) {
    var component = payload.component
    var effects = payload.effects
    var styles = effects && effects.styles
    if (!styles) return

    var nonce = getNonce()

    Object.entries(styles).forEach(function (entry) {
      var componentId = entry[0]
      var css = entry[1]
      var existing = injectedStyles.get(componentId)

      if (existing) {
        if (existing.textContent !== css) existing.textContent = css
        return
      }

      var style = document.createElement('style')
      style.setAttribute('data-livewire-style', '')
      style.setAttribute('data-livewire-component-id', componentId)
      if (nonce) style.nonce = nonce
      style.textContent = css
      document.head.appendChild(style)
      injectedStyles.set(componentId, style)

      component.addCleanup(function () {
        style.remove()
        injectedStyles.delete(componentId)
      })
    })
  })
})()
