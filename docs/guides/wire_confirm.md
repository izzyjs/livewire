# wire:confirm

The `wire:confirm` directive displays a client-side confirmation dialog before executing an action method. If the user cancels the prompt, the server action request is cancelled.

## Basic Usage

Add `wire:confirm` alongside `wire:click` or `wire:submit`:

```edge
<button 
  wire:click="deleteAccount"
  wire:confirm="Are you sure you want to permanently delete your account?"
>
  Delete Account
</button>
```

When clicked, the browser pops up a confirmation dialog displaying the prompt text.

## Usage in Forms

Attach `wire:confirm` to form submission handlers:

```edge
<form 
  wire:submit="resetDatabase"
  wire:confirm="Are you sure you want to reset the database? This action cannot be undone."
>
  <button type="submit">Reset Database</button>
</form>
```

## Prompting For a Specific Answer (`wire:confirm.prompt`)

Instead of a plain OK/Cancel dialog, require the user to type an exact answer before the action runs. Separate the question from the expected answer with `|`:

```edge
<button
  wire:click="deleteProject"
  wire:confirm.prompt="Type DELETE to confirm|DELETE"
>
  Delete Project
</button>
```

The browser shows a text prompt with the question ("Type DELETE to confirm"); the action only runs if the typed value matches the expected answer ("DELETE") exactly.

> If you omit the `|expected` part with `.prompt`, the browser console warns `Must provide expectation with wire:confirm.prompt` and the action never runs.

## Default Message

If `wire:confirm` is left empty, it falls back to `"Are you sure?"`:

```edge
<button wire:click="logout" wire:confirm>Log Out</button>
```

## Combining with Action Modifiers

`wire:confirm` evaluates before any event action or network request fires:

```edge
<button 
  wire:click.prevent="cancelSubscription"
  wire:confirm="Cancel your subscription at the end of the current period?"
  class="btn btn-danger"
>
  Cancel Subscription
</button>
```
