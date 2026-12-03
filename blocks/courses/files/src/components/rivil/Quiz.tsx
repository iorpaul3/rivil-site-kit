import { useQuiz, type QuizQuestion } from '@rivil-solutions/site-kit/react'
import type { QuizState } from '@rivil-solutions/site-kit'

import { Button, Message, T } from './ui'
import '@/styles/rivil-courses.css'

/** Quiz-ul unei lecții: întrebările vin fără răspunsuri, corectarea e pe server, iar trecerea lui termină lecția. */
export default function Quiz({ lang, lessonId, state, enrolled }: { lang: string; lessonId: string; state: QuizState; enrolled: boolean }) {
  const t = T(lang)
  const q = useQuiz({ lessonId, state, enrolled })
  const used = state.attempts_used

  const field = (x: QuizQuestion) => {
    const v = q.answers[x.id]
    if (x.kind === 'single' || x.kind === 'boolean') {
      return (x.choices ?? []).map((c) => (
        <label className="rv-check" key={c.id}>
          <input checked={v === c.id} name={x.id} onChange={() => q.set(x.id, c.id)} type="radio" />
          <span>{c.text}</span>
        </label>
      ))
    }
    if (x.kind === 'multiple') {
      const list = (v as string[] | undefined) ?? []
      return (x.choices ?? []).map((c) => (
        <label className="rv-check" key={c.id}>
          <input checked={list.includes(c.id)} onChange={(e) => q.set(x.id, e.target.checked ? [...list, c.id] : list.filter((y) => y !== c.id))} type="checkbox" />
          <span>{c.text}</span>
        </label>
      ))
    }
    if (x.kind === 'order') {
      const order = (v as string[] | undefined) ?? (x.choices ?? []).map((c) => c.id)
      return (
        <ol className="quiz-order">
          {order.map((id, i) => (
            <li key={id}>
              <span>{x.choices?.find((c) => c.id === id)?.text}</span>
              <button aria-label={t('Mută mai sus', 'Move up')} disabled={i === 0} onClick={() => q.move(x.id, id, -1)} type="button">{t('Sus', 'Up')}</button>
              <button aria-label={t('Mută mai jos', 'Move down')} disabled={i === order.length - 1} onClick={() => q.move(x.id, id, 1)} type="button">{t('Jos', 'Down')}</button>
            </li>
          ))}
        </ol>
      )
    }
    if (x.kind === 'match') {
      const pairs = (v as Record<string, string> | undefined) ?? {}
      return (x.lefts ?? []).map((l) => (
        <div className="opt" key={l.id}>
          <span>{l.text}</span>
          <div aria-label={l.text} className="rv-pills" role="group">
            {(x.rights ?? []).map((r) => (
              <button aria-pressed={pairs[l.id] === r} key={r} onClick={() => q.set(x.id, { ...pairs, [l.id]: r })} type="button">{r}</button>
            ))}
          </div>
        </div>
      ))
    }
    return <input aria-label={x.prompt} maxLength={500} onChange={(e) => q.set(x.id, e.target.value)} value={String(v ?? '')} />
  }

  return (
    <section className="rv rv-card quiz">
      <h3>{t('Verifică ce ai învățat', 'Check what you learned')}</h3>
      <p className="rv-muted" style={{ margin: 0 }}>
        {t(`${state.questions} întrebări, trecere de la ${state.pass_percent}%`, `${state.questions} questions, pass from ${state.pass_percent}%`)}
        {state.time_limit_minutes ? `, ${state.time_limit_minutes} min` : ''}
        {enrolled && state.max_attempts ? t(`, încercări ${used} din ${state.max_attempts}`, `, attempts ${used} of ${state.max_attempts}`) : ''}
      </p>

      {q.run ? (
        <form className="rv" onSubmit={(e) => { e.preventDefault(); void q.submit() }}>
          {q.run.questions.map((x, i) => (
            <fieldset className="quiz-q" key={x.id}>
              <legend>{i + 1}. {x.prompt}</legend>
              {field(x)}
            </fieldset>
          ))}
          <Button busy={q.busy} disabled={!q.run.questions.every(q.answered)} type="submit">{t('Trimite răspunsurile', 'Submit answers')}</Button>
        </form>
      ) : (
        <>
          {q.result && (
            <Message kind={q.result.passed ? 'ok' : 'error'}>
              {q.result.passed === null
                ? t('Răspunsurile tale așteaptă corectarea.', 'Your answers are waiting to be graded.')
                : q.result.passed
                  ? t(`Ai trecut, cu ${q.result.percent}%.`, `You passed with ${q.result.percent}%.`)
                  : t(`Ai ${q.result.percent}%. Trecerea e de la ${q.result.pass_percent}%.`, `You got ${q.result.percent}%. The pass mark is ${q.result.pass_percent}%.`)}
            </Message>
          )}
          {q.result?.questions.filter((r) => r.explanation).map((r) => <p className="rv-muted" key={r.id} style={{ margin: 0 }}><b>{r.prompt}</b> {r.explanation}</p>)}
          {!q.result && state.passed && <Message kind="ok">{t(`Quiz trecut${state.best_percent !== null ? `, cu ${state.best_percent}%` : ''}.`, `Quiz passed${state.best_percent !== null ? ` with ${state.best_percent}%` : ''}.`)}</Message>}
          {state.waiting_review && !q.result && <p className="rv-muted">{t('Răspunsul tău așteaptă corectarea.', 'Your answer is waiting to be graded.')}</p>}
          {q.noMore && !state.passed ? (
            <p className="rv-muted">{t('Ai folosit toate încercările.', 'You used all attempts.')}</p>
          ) : (
            !state.waiting_review && <Button busy={q.busy} onClick={() => void q.start()} type="button">{state.passed || used || q.result ? t('Încearcă din nou', 'Try again') : t('Începe quiz-ul', 'Start the quiz')}</Button>
          )}
        </>
      )}
      {q.error && <Message>{q.error}</Message>}
    </section>
  )
}
