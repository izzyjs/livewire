# wire:stream

Livewire lets you stream content to a web page before a request is complete using the `wire:stream` directive. This is useful for scenarios like AI chat-bots that stream responses token-by-token as they are generated, or real-time log output.

> **Note:** `wire:stream` is not compatible with AdonisJS static assets or server-side rendering frameworks that buffer the full response before sending.

> **Progressive by design:** `this.stream()` writes straight to the raw HTTP response the instant it's called, mid-action — the same way PHP Livewire's `ob_flush()`-per-call works. A slow action calling `this.stream()` three times, one second apart, delivers each chunk to the browser as it happens, not all at once when the action finally finishes. See `stream_writer.ts` for the implementation.

## How it works

A component action calls `this.stream(name, content, mode?)` to push content the browser will apply to the element matching `wire:stream="name"`. `mode` is `'append'` (default) or `'replace'`.

**Important:** the `wire:stream` target's rendered content must ALSO come from real component state that `render()` outputs — not just from `this.stream()` calls. `this.stream()` is a side-channel effect; it does not change what the server thinks the component's HTML looks like. Once the action finishes, Livewire's normal morph step re-renders the component from its actual state, and morph does not special-case `wire:stream` elements (it only skips `wire:ignore` ones). If nothing in real state reflects what was streamed, morph silently wipes it back out the moment the action completes.

## CountDown example

When a button is pressed, a count-down from 3 to 0 displays, all within a single request:

```edge
<div>
  <button wire:click="begin">Start count-down</button>

  <h1>Count: <span wire:stream.replace="count">{{ start }}</span></h1>
</div>
```

```ts
import { Component } from 'adonisjs-livewire'

export default class CountDown extends Component {
  start = 3

  async begin() {
    while (this.start >= 0) {
      this.stream('count', String(this.start), 'replace')

      await new Promise((resolve) => setTimeout(resolve, 1000))
      this.start--
    }
  }

  async render() {
    return this.view.render('livewire/count_down')
  }
}
```

`this.start` is mutated in the same loop that streams it, so by the time the action finishes and Livewire morphs the DOM, the server-rendered `{{ start }}` already matches whatever was last streamed — nothing to wipe out.

From the system's perspective, `begin()`'s while loop calls `this.stream()`, which writes the chunk to the response immediately. After a 1-second delay, the loop repeats until the condition is false, then Livewire finishes the request lifecycle and sends the final response as the last line of the same stream.

## Streaming chat-bot responses

A common use-case is streaming chat-bot responses from APIs that support streamed responses, like OpenAI's ChatGPT.

```edge
<div>
  <section>
    <div>ChatBot</div>
    @if(question)
      <article>
        <hgroup>
          <h3>User</h3>
          <p>{{ question }}</p>
        </hgroup>
        <hgroup>
          <h3>ChatBot</h3>
          <p wire:stream="answer">{{ answer }}</p>
        </hgroup>
      </article>
    @endif
  </section>
  <form wire:submit="submitPrompt">
    <input wire:model="prompt" type="text" placeholder="Send a message" autofocus>
  </form>
</div>
```

```ts
import { Component } from 'adonisjs-livewire'

export default class ChatBot extends Component {
  prompt = ''
  question = ''
  answer = ''

  submitPrompt() {
    this.question = this.prompt
    this.prompt = ''
    this.js('$wire.ask()')
  }

  async ask() {
    await OpenAI.ask(this.question, (partial: string) => {
      this.answer += partial
      this.stream('answer', partial)
    })
  }

  async render() {
    return this.view.render('livewire/chat_bot')
  }
}
```

The flow: the user types a message and presses Enter. A request sets `question` and clears `prompt`. The response returns and `this.js('...')` triggers a new request calling `ask()`. The chat API streams partial responses via callback; each partial is both appended to `this.answer` (so the final morph matches) and streamed into the `wire:stream="answer"` element as it arrives — genuinely token-by-token in the browser, in step with the callback firing server-side. When complete, the Livewire request finishes.

## Replace vs. append

When streaming content via `this.stream()`, Livewire can either replace or append contents to the target element. Appending is the default — useful for chatbot-style responses where tokens accumulate. Replacing suits scenarios like a count-down where the latest value should overwrite the previous one.

```ts
// Append contents (default)...
this.stream('target', '...')

// Replace contents...
this.stream('target', '...', 'replace')
```

This can also be configured at the element level in the template:

```edge
{{-- Append contents (default) --}}
<div wire:stream="target">

{{-- Replace contents --}}
<div wire:stream.replace="target">
```

## Reference

```ts
this.stream(name: string, content: string, mode?: 'append' | 'replace')
```

```edge
wire:stream="name"
```

### Modifiers

| Modifier | Description |
| :--- | :--- |
| `.replace` | Replace the element's contents instead of appending (default behavior is append) |
