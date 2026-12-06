import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Badge,
  Button,
  Checkbox,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
} from '@fluentui/react-components'
import { AddRegular, DeleteRegular } from '@fluentui/react-icons'
import type { Permission, Policy } from '@pakadle/shared'
import { useState } from 'react'
import { api, errorMessage } from '../../api/client'
import { keys, useAction } from '../../api/queries'
import { vocabulary } from '../../vocabulary'
import { useCan, useSession } from '../auth/session'
import { useAccessStyles } from './styles'

interface PolicyEditorProps {
  policy: Policy | null
  editable: boolean
}

function PolicyEditor({ policy, editable }: PolicyEditorProps) {
  const builtin = policy?.is_builtin ?? false
  const styles = useAccessStyles()
  const { meta } = useSession()
  const [name, setName] = useState(policy?.name ?? '')
  const [permissions, setPermissions] = useState<Permission[]>(policy?.permissions ?? ['events.view'])
  const action = useAction((task: () => Promise<unknown>) => task(), [keys.policies, keys.people], {
    onSuccess: () => {
      if (!policy) {
        setName('')
        setPermissions(['events.view'])
      }
    },
  })
  const busy = action.isPending
  const error = action.error ? errorMessage(action.error) : null
  const run = (task: () => Promise<unknown>) => action.mutate(task)
  const toggle = (id: Permission, checked: boolean) =>
    setPermissions((current) => (checked ? [...current, id] : current.filter((permission) => permission !== id)))

  return (
    <div>
      {error !== null && (
        <MessageBar intent="error">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      {editable && !builtin && (
        <Field label="Name" required>
          <Input
            value={name}
            maxLength={meta.limits.round_name_length}
            disabled={busy}
            onChange={(_, data) => setName(data.value)}
          />
        </Field>
      )}
      <div className={styles.permissions}>
        {meta.permissions.map((permission) => (
          <Checkbox
            key={permission.id}
            label={permission.label}
            checked={permissions.includes(permission.id)}
            disabled={busy || !editable}
            onChange={(_, data) => toggle(permission.id, data.checked === true)}
          />
        ))}
      </div>
      {editable && (
        <div className={styles.policyActions}>
          <Button
            appearance="primary"
            disabled={busy || name.trim() === ''}
            onClick={() =>
              run(() =>
                policy
                  ? api.updatePolicy(policy.id, { name: name.trim(), permissions })
                  : api.createPolicy({ name: name.trim(), permissions }),
              )
            }
          >
            {policy ? 'Save' : 'Create'}
          </Button>
          {policy && !builtin && (
            <Button icon={<DeleteRegular />} disabled={busy} onClick={() => run(() => api.deletePolicy(policy.id))}>
              Delete
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

export function PolicyManager({ policies }: { policies: Policy[] }) {
  const styles = useAccessStyles()
  const canEdit = useCan()('policies.manage')

  return (
    <Accordion collapsible>
      {policies.map((policy) => (
        <AccordionItem key={policy.id} value={String(policy.id)}>
          <AccordionHeader>
            <span className={styles.policyHeader}>
              {policy.name}
              {policy.is_builtin && (
                <Badge appearance="tint" size="small" color="brand">
                  Built in
                </Badge>
              )}
            </span>
          </AccordionHeader>
          <AccordionPanel>
            <PolicyEditor
              key={`${policy.id}-${policy.name}-${policy.permissions.join()}`}
              policy={policy}
              editable={canEdit && !policy.is_locked}
            />
          </AccordionPanel>
        </AccordionItem>
      ))}
      {canEdit && (
        <AccordionItem value="new">
          <AccordionHeader icon={<AddRegular />}>New {vocabulary.policy.one}</AccordionHeader>
          <AccordionPanel>
            <PolicyEditor policy={null} editable />
          </AccordionPanel>
        </AccordionItem>
      )}
    </Accordion>
  )
}
