export type LivewireType = { text: string; kind: 'known' | 'unknown' }

/** A local passed to `this.view.render(view, locals)`; `line`/`column` (1-based, 0 when unknown) locate its key */
export type RenderLocal = LivewireType & { line: number; column: number }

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
  /**
   * `@computed()` methods by template name: the template reads the awaited value (the Edge plugin adds the await).
   * `line`/`column` (1-based) locate the method in `source`, for editor go-to.
   */
  computed?: Record<string, { method: string; line: number; column: number }>
  /**
   * The locals of each `this.view.render(view, locals)` call in `render()`, one record per call, without the names
   * the component already has: the template sees the component and, besides, one of these records.
   */
  renderLocals?: Record<string, RenderLocal>[]
  /**
   * Locals named like a component member but of another type. The template keeps the member's type; the local
   * (`line`/`column`) wins at runtime, so the codegen and the editor warn.
   */
  localConflicts?: Record<
    string,
    {
      line: number
      column: number
      localType: string
      memberType: string
      member?: { line: number; column: number }
    }
  >
}

export type LivewireManifest = {
  schemaVersion: 1
  components: Record<string, ComponentContract>
  routes: Record<string, string>
}
