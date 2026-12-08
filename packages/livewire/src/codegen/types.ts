export type LivewireType = { text: string; kind: 'known' | 'unknown' }

export type ComponentContract = {
  name: string
  source: string
  props: Record<string, LivewireType>
  methods: Record<string, LivewireType[]>
  events: Record<string, LivewireType>
}

export type LivewireManifest = {
  schemaVersion: 1
  components: Record<string, ComponentContract>
  routes: Record<string, string>
}
