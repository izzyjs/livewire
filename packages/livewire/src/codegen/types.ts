export type LivewireType = { text: string; kind: 'known' | 'unknown' }

export type ComponentContract = {
  name: string
  source: string
  /**
   * The Edge template the component renders, relative to the app root. Absent when no template exists yet.
   * Single-file components render their own source.
   */
  view?: string
  props: Record<string, LivewireType>
  methods: Record<string, LivewireType[]>
  events: Record<string, LivewireType>
  /** Extra template variables passed in `this.view.render(..., data)` inside `render()`. */
  renderData?: Record<string, LivewireType>
}

export type LivewireManifest = {
  schemaVersion: 1
  components: Record<string, ComponentContract>
  routes: Record<string, string>
}
