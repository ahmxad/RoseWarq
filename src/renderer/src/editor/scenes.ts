import { Node } from '@tiptap/core'

// The start of a scene: a divider with its title, never typed into (docs/adr/0003). An empty title
// shows the default name, numbered by CSS.
export const Scene = Node.create({
  name: 'scene',
  group: 'block',
  atom: true,
  selectable: false,
  draggable: false,
  addAttributes: () => ({
    id: { default: '', rendered: false },
    title: { default: '', rendered: false }
  }),
  parseHTML: () => [{ tag: 'div[data-scene]' }],
  renderHTML: ({ node }) => [
    'div',
    { 'data-scene': node.attrs.id, class: 'scene-divider', contenteditable: 'false' },
    node.attrs.title
  ]
})
