import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../../utils/api'
import { ArrowLeft, Check, Copy, Pencil, Plus, Users } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'

import useAuth from '../../context/useAuth'
import ExpenseModal from './ExpenseModal'
import {
  formatDateTime,
  formatGroupDate,
  formatMoney,
  getErrorMessage,
} from './expenseUtils'

function wasEdited(expense) {
  return new Date(expense.updated_at).getTime() > new Date(expense.created_at).getTime()
}

export default function GroupDetailPage() {
  const { groupId } = useParams()
  const { user } = useAuth()
  const [group, setGroup] = useState(null)
  const [members, setMembers] = useState([])
  const [expenses, setExpenses] = useState([])
  const [settlements, setSettlements] = useState([])
  const [editingExpense, setEditingExpense] = useState(null)
  const [showExpenseModal, setShowExpenseModal] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isCopied, setIsCopied] = useState(false)
  const [error, setError] = useState('')

  const membersById = useMemo(
    () => new Map(members.map((member) => [member.id, member.name])),
    [members],
  )

  const loadGroup = useCallback(async () => {
    setIsLoading(true)
    try {
      const [groupResult, expensesResult, settlementsResult, membersResult] =
        await Promise.all([
        api.get(`/expenses/groups/${groupId}`),
        api.get(`/expenses/groups/${groupId}/expenses`),
        api.get(`/expenses/groups/${groupId}/settlements`),
        api.get(`/expenses/groups/${groupId}/members`),
      ])
      setGroup(groupResult.data)
      setExpenses(expensesResult.data)
      setSettlements(settlementsResult.data)
      setMembers(membersResult.data)
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not load this group.'))
    } finally {
      setIsLoading(false)
    }
  }, [groupId])

  useEffect(() => {
    let isMounted = true
    const request = Promise.all([
      api.get(`/expenses/groups/${groupId}`),
      api.get(`/expenses/groups/${groupId}/expenses`),
      api.get(`/expenses/groups/${groupId}/settlements`),
      api.get(`/expenses/groups/${groupId}/members`),
    ])
    request
      .then(([groupResult, expensesResult, settlementsResult, membersResult]) => {
        if (isMounted) {
          setGroup(groupResult.data)
          setExpenses(expensesResult.data)
          setSettlements(settlementsResult.data)
          setMembers(membersResult.data)
          setError('')
        }
      })
      .catch((requestError) => {
        if (isMounted) {
          setError(getErrorMessage(requestError, 'Could not load this group.'))
        }
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [groupId])

  async function saveExpense(payload) {
    setIsSaving(true)
    setError('')
    try {
      if (editingExpense) {
        await api.put(`/expenses/${editingExpense.id}`, payload)
      } else {
        await api.post(`/expenses/groups/${groupId}/expenses`, payload)
      }
      setShowExpenseModal(false)
      setEditingExpense(null)
      await loadGroup()
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not save this expense.'))
    } finally {
      setIsSaving(false)
    }
  }

  function editExpense(expense) {
    setEditingExpense(expense)
    setShowExpenseModal(true)
  }

  function closeExpenseModal() {
    setShowExpenseModal(false)
    setEditingExpense(null)
  }

  async function copyInviteCode() {
    try {
      await navigator.clipboard.writeText(group.invite_code)
      setIsCopied(true)
      window.setTimeout(() => setIsCopied(false), 1800)
    } catch (copyError) {
      setError(getErrorMessage(copyError, 'Could not copy the invite code.'))
    }
  }

  if (isLoading && !group) {
    return <p className="py-8 text-sm text-slate-500">Loading group…</p>
  }
  if (!group) {
    return (
      <div>
        <Link to="/expenses" className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-600">
          <ArrowLeft size={16} /> Back to groups
        </Link>
        {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>}
      </div>
    )
  }

  return (
    <>
      <Link to="/expenses" className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 hover:text-indigo-700">
        <ArrowLeft size={16} /> All groups
      </Link>
      <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-sm font-semibold text-indigo-600">Group expenses</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">{group.name}</h1>
          <p className="mt-2 text-sm text-slate-500">
            Created on: {formatGroupDate(group.created_at)}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-500">
            <Users size={15} /> {members.map((member) => member.name).join(', ')}
          </p>
          <div className="mt-3 inline-flex items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2">
            <span className="text-xs font-medium text-indigo-700">
              Invite code: <strong className="tracking-wider">{group.invite_code}</strong>
            </span>
            <button
              type="button"
              onClick={copyInviteCode}
              aria-label="Copy invite code"
              className="grid size-7 place-items-center rounded-md text-indigo-700 hover:bg-indigo-100"
            >
              {isCopied ? <Check size={15} /> : <Copy size={15} />}
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowExpenseModal(true)}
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

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4">
            <h2 className="font-semibold text-slate-900">Recent transactions</h2>
            <p className="mt-1 text-sm text-slate-500">Expense history for this group</p>
          </div>
          {expenses.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">No expenses have been added to this group.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {expenses.map((expense) => (
                <article key={expense.id} className="flex items-start gap-3 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900">{expense.description}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      Paid by {membersById.get(expense.paid_by) || expense.paid_by}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Added on {formatDateTime(expense.created_at)}
                    </p>
                    {wasEdited(expense) && (
                      <p className="mt-1 text-xs font-medium text-indigo-600">
                        Edited on {formatDateTime(expense.updated_at)}
                      </p>
                    )}
                  </div>
                  {expense.user_id === user.id && (
                    <button
                      type="button"
                      onClick={() => editExpense(expense)}
                      aria-label={`Edit ${expense.description}`}
                      className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-indigo-600"
                    >
                      <Pencil size={16} />
                    </button>
                  )}
                  <span className="shrink-0 text-sm font-semibold text-slate-800">
                    {formatMoney(expense.amount)}
                  </span>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="font-semibold text-slate-900">Settle up</h2>
          <p className="mt-1 text-sm text-slate-500">Suggested payments to balance the group.</p>
          {settlements.length === 0 ? (
            <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-700">
              Everyone is settled up.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100">
              {settlements.map((settlement, index) => (
                <div key={`${settlement.from_user_id}-${settlement.to_user_id}-${index}`} className="py-3">
                  <p className="text-sm text-slate-700">
                    <span className="font-semibold">{settlement.from_name}</span>
                    {' pays '}
                    <span className="font-semibold">{settlement.to_name}</span>
                  </p>
                  <p className="mt-1 text-sm font-semibold text-indigo-600">
                    {formatMoney(settlement.amount)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <ExpenseModal
        isOpen={showExpenseModal}
        onClose={closeExpenseModal}
        onSubmit={saveExpense}
        members={members}
        expense={editingExpense}
        currentUserId={user.id}
        isSaving={isSaving}
      />
    </>
  )
}
