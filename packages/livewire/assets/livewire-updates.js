/**
 * Keeps what is typed or changed while a request is away.
 *
 * When the client sends an object or array as a whole, `message.updates`
 * points into the component's live state. A value changed after the request
 * left then passes for something that was sent, and the answer undoes it.
 * Copying the updates when the request leaves fixes that.
 *
 * Our own script, not part of the vendored livewire.js: it only touches
 * Livewire's PUBLIC API (`Livewire.interceptMessage`).
 */
;(function () {
  if (typeof window === 'undefined' || !window.Livewire) {
    console.warn('[adonisjs-livewire] livewire-updates.js loaded before livewire.js — skipping.')
    return
  }

  window.Livewire.interceptMessage(function (payload) {
    var message = payload.message

    payload.onSend(function () {
      message.updates = JSON.parse(JSON.stringify(message.updates))
    })
  })
})()
