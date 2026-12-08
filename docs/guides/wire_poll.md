# wire:poll

Polling lets a web app send requests on a regular interval to the server for updates. It keeps a page current without needing WebSockets.

## Basic usage

Adding `wire:poll` to an element enables polling.

```edge
<div wire:poll>
  Subscribers: {{ count }}
</div>
```

This component will refresh itself every 2 seconds, keeping the displayed value up-to-date.

You can also pass a specific action to `wire:poll`:

```edge
<div wire:poll="refreshSubscribers">
  Subscribers: {{ count }}
</div>
```

This causes the `refreshSubscribers()` method to fire every 2 seconds.

## Timing control

Polling can be resource-intensive. If you have a thousand visitors on a page that uses polling, that's one thousand requests every 2 seconds. Making the interval longer is the best mitigation.

You can set a custom interval by appending a duration:

```edge
<div wire:poll.15s> {{-- In seconds... --}}

<div wire:poll.15000ms> {{-- In milliseconds... --}}
```

## Background throttling

Livewire automatically throttles polling for background tabs, reducing requests until the user returns. To opt out and keep polling continuously, use `.keep-alive`:

```edge
<div wire:poll.keep-alive>
```

## Viewport throttling

The `.visible` modifier tells Livewire to only poll the component when it is visible on the page:

```edge
<div wire:poll.visible>
```

A component with this modifier at the bottom of a long page won't poll until scrolled into view, and stops when scrolled away.

## Reference

```edge
wire:poll
wire:poll="action"
```

### Modifiers

| Modifier | Description |
|---|---|
| `.[number]s` | Poll interval in seconds (e.g., `.15s`) |
| `.[number]ms` | Poll interval in milliseconds (e.g., `.15000ms`) |
| `.keep-alive` | Continue polling even when the tab is in the background |
| `.visible` | Only poll when the element is visible in the viewport |
