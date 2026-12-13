import { useState } from 'react'
import { type Reference, type ReferenceKind, referenceKinds } from '../../../shared/references'
import { useStrings } from '../strings'
import type { IconName } from '../ui/Icon'
import Tree, { type TreeItem } from '../ui/Tree'
import type { RefPage } from './References'

const icons: Record<ReferenceKind, IconName> = {
  character: 'user',
  location: 'mapPin',
  note: 'notebook'
}

interface Props {
  references: Reference[]
  // The reference page shown, if any.
  page: RefPage | null
  renaming: string | null
  onPage: (page: RefPage) => void
  onAdd: (kind: ReferenceKind) => void
  onStartRename: (id: string) => void
  onRenamed: (id: string, name: string | null) => void
  onMenu: (id: string, at: DOMRect, keyboard: boolean) => void
}

// The navigator's References: each kind, opened to list its references by name.
function ReferenceTree(props: Props): React.JSX.Element {
  const { page, renaming } = props
  const t = useStrings()
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [seen, setSeen] = useState<string>()
  if (page && page.kind !== seen) {
    setSeen(page.kind)
    setExpanded((old) => new Set(old).add(page.kind))
  }

  const items: TreeItem[] = referenceKinds.flatMap((kind) => {
    const list = props.references.filter((each) => each.kind === kind)
    const open = list.length ? expanded.has(kind) : undefined
    const head: TreeItem = {
      key: kind,
      level: 1,
      label: t.refKinds[kind].many,
      icon: icons[kind],
      expanded: open,
      selected: page?.kind === kind && !page.id,
      current: page?.kind === kind,
      add: t.refKinds[kind].add,
      more: false
    }
    if (!open) return [head]
    return [
      head,
      ...list.map((each): TreeItem => ({
        key: each.id,
        level: 2,
        label: each.name,
        icon: icons[kind],
        selected: page?.id === each.id,
        rename:
          renaming === each.id
            ? {
                label: t.refName,
                value: each.name,
                placeholder: t.refKinds[kind].unnamed,
                done: (name) => props.onRenamed(each.id, name)
              }
            : undefined
      }))
    ]
  })
  const kindOf = (key: string): ReferenceKind | undefined =>
    referenceKinds.find((kind) => kind === key)
  const refOf = (key: string): Reference | undefined =>
    props.references.find((each) => each.id === key)

  return (
    <>
      <h2 className="label flex h-9 items-center ps-4 pt-2">{t.references}</h2>
      <Tree
        label={t.references}
        items={items}
        moreLabel={t.moreActions}
        onOpen={(key) => {
          const kind = kindOf(key) ?? refOf(key)?.kind
          if (kind) props.onPage({ kind, id: kindOf(key) ? undefined : key })
        }}
        onToggle={(key) =>
          setExpanded((old) => {
            const next = new Set(old)
            if (!next.delete(key)) next.add(key)
            return next
          })
        }
        onAdd={(key) => {
          const kind = kindOf(key)
          if (kind) props.onAdd(kind)
        }}
        onRename={(key) => refOf(key) && props.onStartRename(key)}
        onMenu={(key, at, keyboard) => refOf(key) && props.onMenu(key, at, keyboard)}
      />
    </>
  )
}

export default ReferenceTree
