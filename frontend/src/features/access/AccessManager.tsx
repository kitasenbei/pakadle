import { MessageBar, MessageBarBody, Tab, TabList } from '@fluentui/react-components'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { errorMessage } from '../../api/client'
import { queries } from '../../api/queries'
import { vocabulary } from '../../vocabulary'
import { PeopleManager } from './PeopleManager'
import { PolicyManager } from './PolicyManager'
import { useAccessStyles } from './styles'
import { TrashPanel } from './TrashPanel'

export type AccessSection = 'access' | 'accounts' | 'policies' | 'trash'

const SECTION_LABELS: Record<AccessSection, string> = {
  access: 'Access',
  accounts: 'Accounts',
  policies: vocabulary.policy.Many,
  trash: 'Trash',
}

export function AccessManager({ sections }: { sections: AccessSection[] }) {
  const styles = useAccessStyles()
  const [selected, setSelected] = useState<AccessSection>(sections[0] ?? 'access')
  const policies = useQuery(queries.policies())
  const list = policies.data?.policies ?? []

  return (
    <div className={styles.content}>
      {sections.length > 1 && (
        <TabList selectedValue={selected} onTabSelect={(_, data) => setSelected(data.value as AccessSection)}>
          {sections.map((section) => (
            <Tab key={section} value={section}>
              {SECTION_LABELS[section]}
            </Tab>
          ))}
        </TabList>
      )}
      {policies.isError && !policies.data && (
        <MessageBar intent="error">
          <MessageBarBody>{errorMessage(policies.error)}</MessageBarBody>
        </MessageBar>
      )}
      {policies.data &&
        (selected === 'trash' ? (
          <TrashPanel />
        ) : selected === 'policies' ? (
          <PolicyManager policies={list} />
        ) : (
          <PeopleManager key={selected} policies={list} accounts={selected === 'accounts'} />
        ))}
    </div>
  )
}
