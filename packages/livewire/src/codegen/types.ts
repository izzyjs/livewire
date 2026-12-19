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
  /**
   * `@computed()` methods by template name: the template reads the awaited value (the Edge plugin adds the await).
   * `line`/`column` (1-based) locate the method in `source`, for editor go-to.
   */
  computed?: Record<string, { method: string; line: number; column: number }>
}

export type LivewireManifest = {
  schemaVersion: 1
  components: Record<string, ComponentContract>
  routes: Record<string, string>
}
