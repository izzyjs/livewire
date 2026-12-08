/**
 * Standalone client runtime for adonisjs-livewire's Transmit (SSE) integration.
 * Complies with assets/VENDOR.md — never hand-edits assets/livewire.js.
 */
;(function () {
  if (typeof window === 'undefined' || !window.Livewire) {
    console.warn('[adonisjs-livewire] livewire-transmit.js loaded before livewire.js — skipping.')
    return
  }

  var activeSubscriptions = new Map()

  window.Livewire.hook('effect', function (payload) {
    var component = payload.component
    var effects = payload.effects
    var listeners = effects && effects.listeners
    if (!listeners || !Array.isArray(listeners)) return

    listeners.forEach(function (eventKey) {
      if (!eventKey.startsWith('transmit:')) return
      if (typeof window.transmit === 'undefined') {
        console.warn('[adonisjs-livewire] AdonisJS Transmit (window.transmit) cannot be found.')
        return
      }

      var parts = eventKey.replace('transmit:', '').split(',')
      var channel = parts[0]
      var eventName = parts[1]
      var subKey = component.id + ':' + eventKey

      if (activeSubscriptions.has(subKey)) return

      var subscription = window.transmit.subscription(channel)
      subscription
        .create()
        .then(function () {
          var unsubscribe = subscription.onMessage(function (data) {
            if (!eventName || !data || !data.event || data.event === eventName) {
              var eventPayload = data && data.payload ? data.payload : data
              if (component && component.$wire && typeof component.$wire.$dispatch === 'function') {
                component.$wire.$dispatch(eventKey, eventPayload)
              }
            }
          })

          activeSubscriptions.set(subKey, subscription)

          component.addCleanup(function () {
            try {
              if (typeof unsubscribe === 'function') unsubscribe()
              if (typeof subscription.delete === 'function') subscription.delete()
            } catch (e) {}
            activeSubscriptions.delete(subKey)
          })
        })
        .catch(function (err) {
          console.error('[adonisjs-livewire] Error subscribing to Transmit channel:', err)
        })
    })
  })
})()
