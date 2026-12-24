import type { Insight, Severity } from '../lib/insights'

// Every severity has its own symbol and words, so colour is never the only clue.
const STYLE: Record<Severity, { icon: string; label: string }> = {
  critical: { icon: '✕', label: 'Over budget' },
  warning: { icon: '!', label: 'Heads up' },
  info: { icon: 'i', label: 'Pattern' },
  good: { icon: '✓', label: 'Good news' },
}

export function InsightList({ insights }: { insights: Insight[] }) {
  return (
    <ul className="insights">
      {insights.map((insight) => (
        <li key={insight.id} className={`insight insight-${insight.severity}`}>
          <span className="status-icon" aria-hidden="true">
            {STYLE[insight.severity].icon}
          </span>
          <div>
            <p className="insight-tag">{STYLE[insight.severity].label}</p>
            <h3>{insight.title}</h3>
            <p className="muted">{insight.detail}</p>
          </div>
        </li>
      ))}
    </ul>
  )
}
