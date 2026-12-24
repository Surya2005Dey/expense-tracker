import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Expense } from '../types'
import { addMonths, dayOfMonth, daysInMonth, monthKey, monthName } from '../lib/dates'
import { formatAxis, niceTicks } from '../lib/money'

interface Props {
  expenses: Expense[]
  today: string
  money: (minor: number) => string
}

/** Running total per day: this month in colour, last month in grey for context. */
export function TrendChart({ expenses, today, money }: Props) {
  const current = monthKey(today)
  const previous = addMonths(current, -1)
  const days = Math.max(daysInMonth(current), daysInMonth(previous))

  const perDay = new Map<string, number>()
  for (const e of expenses) perDay.set(e.date, (perDay.get(e.date) ?? 0) + e.amount)
  const amountOn = (month: string, day: number) => perDay.get(`${month}-${String(day).padStart(2, '0')}`) ?? 0

  const hasPrevious = expenses.some((e) => monthKey(e.date) === previous)
  let thisSum = 0
  let lastSum = 0
  const points = Array.from({ length: days }, (_, index) => {
    const day = index + 1
    thisSum += amountOn(current, day)
    lastSum += amountOn(previous, day)
    return {
      day,
      current: day <= dayOfMonth(today) ? thisSum / 100 : null,
      previous: hasPrevious && day <= daysInMonth(previous) ? lastSum / 100 : null,
    }
  })

  const ticks = niceTicks(Math.max(...points.map((p) => Math.max(p.current ?? 0, p.previous ?? 0))))
  const top = ticks[ticks.length - 1]

  const currentName = monthName(current)
  const previousName = monthName(previous)
  const show = (value: number | null) => (value === null ? '–' : money(Math.round(value * 100)))
  const tick = { fill: 'var(--text-secondary)', fontSize: 12 }

  return (
    <div>
      {hasPrevious && (
        <ul className="legend">
          <li>
            <span className="line-key current" />
            {currentName}
          </li>
          <li>
            <span className="line-key previous" />
            {previousName}
          </li>
        </ul>
      )}
      <ResponsiveContainer width="100%" height={240}>
        <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--grid)" />
          <XAxis
            dataKey="day"
            ticks={[1, 5, 10, 15, 20, 25, 30].filter((day) => day <= days)}
            tick={tick}
            tickLine={false}
            axisLine={{ stroke: 'var(--axis)' }}
          />
          <YAxis
            ticks={ticks}
            domain={[0, top]}
            tick={tick}
            tickLine={false}
            axisLine={false}
            width={52}
            tickFormatter={(value: number) => formatAxis(value, top)}
          />
          <Tooltip
            cursor={{ stroke: 'var(--axis)' }}
            content={({ active, label }) => {
              const point = points[Number(label) - 1]
              if (!active || !point) return null
              return (
                <div className="tooltip">
                  <p className="muted">Total by day {point.day}</p>
                  <p>
                    <span className="line-key current" />
                    <strong>{show(point.current)}</strong> <span className="muted">{currentName}</span>
                  </p>
                  {hasPrevious && (
                    <p>
                      <span className="line-key previous" />
                      <strong>{show(point.previous)}</strong> <span className="muted">{previousName}</span>
                    </p>
                  )}
                </div>
              )
            }}
          />
          <Line
            dataKey="previous"
            stroke="var(--context)"
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, fill: 'var(--context)', stroke: 'var(--surface)', strokeWidth: 2 }}
            isAnimationActive={false}
          />
          <Line
            dataKey="current"
            stroke="var(--series-1)"
            strokeWidth={2}
            // Mark only where this month has got to.
            dot={({ cx, cy, index }: { cx?: number; cy?: number; index?: number }) =>
              index === dayOfMonth(today) - 1 ? (
                <circle key={index} cx={cx} cy={cy} r={4} fill="var(--series-1)" stroke="var(--surface)" strokeWidth={2} />
              ) : (
                <g key={index} />
              )
            }
            activeDot={{ r: 4, fill: 'var(--series-1)', stroke: 'var(--surface)', strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>

      <details className="table-view">
        <summary>View as table</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">{currentName}</th>
                {hasPrevious && <th scope="col">{previousName}</th>}
              </tr>
            </thead>
            <tbody>
              {points
                .filter((point) => point.current !== null || point.previous !== null)
                .map((point) => (
                  <tr key={point.day}>
                    <th scope="row">{point.day}</th>
                    <td>{show(point.current)}</td>
                    {hasPrevious && <td>{show(point.previous)}</td>}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}
