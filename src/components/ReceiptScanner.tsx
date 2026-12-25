'use client'

// Takes a photo of a receipt and fills in the form. By default the photo is read
// on this device; reading it with Claude is offered when the server has AI set up.

import { useEffect, useState } from 'react'
import { requestReceipt, aiStatus } from '../lib/ai/client'
import { guessCategory } from '../lib/categorize'
import { prepareImage, readText } from '../lib/ocr'
import { parseReceipt } from '../lib/receipt'
import { useApp } from './AppContext'
import type { ExpenseDraft } from './ExpenseForm'
import { useAccount } from './AccountProvider'

async function toBase64(blob: Blob): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  return url.slice(url.indexOf(',') + 1)
}

export function ReceiptScanner({
  filled,
  onRead,
}: {
  /** Whether the form below still holds values read from a receipt. */
  filled: boolean
  onRead: (draft: Partial<ExpenseDraft>) => void
}) {
  const { data } = useApp()
  const { account } = useAccount()
  const [progress, setProgress] = useState('')
  const [problem, setProblem] = useState('')
  const [hint, setHint] = useState('')
  const [aiAvailable, setAiAvailable] = useState(false)
  const [useAi, setUseAi] = useState(false)

  useEffect(() => {
    let current = true
    aiStatus()
      .then((status) => current && setAiAvailable(status.available))
      .catch(() => current && setAiAvailable(false))
    return () => {
      current = false
    }
  }, [account?.id])

  async function read(file: File): Promise<Partial<ExpenseDraft>> {
    const { categories, today, currency } = data
    if (useAi && aiAvailable) {
      const image = await toBase64(await prepareImage(file, 1600, false))
      const reading = await requestReceipt({ image, today, currency, categories: categories.map((c) => c.name) })
      return {
        amount: reading.amount === null ? undefined : Math.round(reading.amount * 100),
        date: reading.date ?? undefined,
        note: reading.merchant ?? undefined,
        categoryId: categories.find((c) => c.name === reading.category)?.id,
      }
    }

    const text = await readText(file, (fraction) => setProgress(`Reading the receipt… ${Math.round(fraction * 100)}%`))
    const found = parseReceipt(text, today, currency === 'USD' ? 'mdy' : 'dmy')
    return {
      amount: found.amount ?? undefined,
      date: found.date ?? undefined,
      note: found.merchant || undefined,
      categoryId: guessCategory(found.merchant, categories) ?? guessCategory(text, categories),
    }
  }

  async function handle(file: File) {
    setProblem('')
    setHint('')
    setProgress('Reading the receipt…')
    try {
      const draft = await read(file)
      if (!draft.amount && !draft.date && !draft.note) {
        setProblem('Nothing readable was found. Try a sharper, well-lit photo.')
        return
      }
      onRead(draft)
      setHint(
        draft.amount
          ? 'Check the details below before saving.'
          : 'The total could not be read. Type the amount, then save.',
      )
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'That photo could not be read.')
    } finally {
      setProgress('')
    }
  }

  // The hint about checking the details goes once the expense is saved.
  const message = problem || (filled ? hint : '')

  return (
    <div className="scanner">
      <label className="file-button">
        <span>{progress || '📷 Scan a receipt'}</span>
        <input
          type="file"
          accept="image/*"
          disabled={progress !== ''}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void handle(file)
          }}
        />
      </label>
      {aiAvailable && (
        <label className="check">
          <input type="checkbox" checked={useAi} onChange={(event) => setUseAi(event.target.checked)} />
          Read with Claude (sends the photo to Anthropic)
        </label>
      )}
      <p className="muted" role="status">
        {message || (useAi ? '' : 'The photo is read on this device and is not uploaded.')}
      </p>
    </div>
  )
}
