import { Button, Caption1, SearchBox, makeStyles, tokens } from '@fluentui/react-components'
import { ChevronLeftRegular, ChevronRightRegular } from '@fluentui/react-icons'

const useStyles = makeStyles({
  search: {
    width: '100%',
    maxWidth: 'none',
  },
  pager: {
    alignSelf: 'flex-end',
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    color: tokens.colorNeutralForeground2,
  },
})

export function ListSearch({
  value,
  placeholder,
  onChange,
  onSubmit,
}: {
  value: string
  placeholder: string
  onChange: (value: string) => void
  // When given, the search runs on Enter instead of with every key.
  onSubmit?: () => void
}) {
  const styles = useStyles()
  return (
    <SearchBox
      className={styles.search}
      value={value}
      placeholder={placeholder}
      aria-label={placeholder}
      onChange={(_, data) => onChange(data.value)}
      onKeyDown={(event) => {
        if (onSubmit && event.key === 'Enter') {
          event.preventDefault()
          onSubmit()
        }
      }}
    />
  )
}

export interface ListPagerProps {
  first: number
  shown: number
  total: number
  page: number
  pageCount: number
  onPage: (page: number) => void
}

// "1–20 of 57" with arrows; hidden while everything fits on one page.
export function ListPager({ first, shown, total, page, pageCount, onPage }: ListPagerProps) {
  const styles = useStyles()
  if (pageCount <= 1) return null
  return (
    <div className={styles.pager}>
      <Caption1>
        {first + 1}–{first + shown} of {total}
      </Caption1>
      <Button
        appearance="subtle"
        icon={<ChevronLeftRegular />}
        aria-label="Previous page"
        disabled={page === 0}
        onClick={() => onPage(page - 1)}
      />
      <Button
        appearance="subtle"
        icon={<ChevronRightRegular />}
        aria-label="Next page"
        disabled={page >= pageCount - 1}
        onClick={() => onPage(page + 1)}
      />
    </div>
  )
}
