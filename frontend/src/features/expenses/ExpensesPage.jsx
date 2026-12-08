import { useCallback, useEffect, useState } from 'react'
import api from '../../utils/api'
import { Pencil, Plus } from 'lucide-react'

import ExpenseModal from './ExpenseModal'
import {
  formatDateTime,
  formatMoney,
  getErrorMessage,
} from './expenseUtils'

function wasEdited(expense) {
  return new Date(expense.updated_at).getTime() > new Date(expense.created_at).getTime()
}

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState([])
  const [editingExpense, setEditingExpense] = useState(null)
  const [showModal, setShowModal] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')

  const loadExpenses = useCallback(async () => {
    try {
      const { data } = await api.get('/expenses/')
      setExpenses(data)
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not load your expenses.'))
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    let isMounted = true
    api
      .get('/expenses/')
      .then(({ data }) => {
        if (isMounted) {
          setExpenses(data)
          setError('')
        }
      })
      .catch((requestError) => {
        if (isMounted) {
          setError(getErrorMessage(requestError, 'Could not load your expenses.'))
        }
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [])

  async function saveExpense(payload) {
    setIsSaving(true)
    setError('')
    try {
      if (editingExpense) {
        await api.put(`/expenses/${editingExpense.id}`, payload)
      } else {
        await api.post('/expenses/', payload)
      }
      setShowModal(false)
      setEditingExpense(null)
      await loadExpenses()
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not save this expense.'))
    } finally {
      setIsSaving(false)
    }
  }

  function closeModal() {
    setShowModal(false)
    setEditingExpense(null)
  }

  return (
    <>
      <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-sm font-semibold text-indigo-600">Personal spending</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">Expenses</h1>
          <p className="mt-2 text-sm text-slate-500">Keep a record of your personal expenses.</p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Plus size={17} /> Add expense
        </button>
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </p>
      )}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        {isLoading ? (
          <p className="py-3 text-sm text-slate-500">Loading expenses…</p>
        ) : expenses.length === 0 ? (
          <div className="py-8 text-center">
            <p className="font-semibold text-slate-800">No personal expenses yet</p>
            <p className="mt-1 text-sm text-slate-500">Add one to start tracking your spending.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {expenses.map((expense) => (
              <article key={expense.id} className="flex items-start gap-3 py-4">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900">{expense.description}</p>
                  <p className="mt-1 text-sm font-semibold text-slate-700">{formatMoney(expense.amount)}</p>
                  <p className="mt-1 text-xs text-slate-500">Added on {formatDateTime(expense.created_at)}</p>
                  {wasEdited(expense) && (
                    <p className="mt-1 text-xs font-medium text-indigo-600">
                      Edited on {formatDateTime(expense.updated_at)}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingExpense(expense)
                    setShowModal(true)
                  }}
                  aria-label={`Edit ${expense.description}`}
                  className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                >
                  <Pencil size={16} />
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
      <ExpenseModal
        isOpen={showModal}
        onClose={closeModal}
        onSubmit={saveExpense}
        expense={editingExpense}
        isPersonal
        isSaving={isSaving}
      />
    </>
  )
}
