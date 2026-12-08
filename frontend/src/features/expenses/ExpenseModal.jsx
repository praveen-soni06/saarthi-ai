import { useMemo, useState } from 'react'
import { X } from 'lucide-react'

import { formatMoney } from './expenseUtils'

const EMPTY_MEMBERS = []

function getDefaultShares(members, expense) {
  if (expense?.splits) {
    return Object.fromEntries(
      expense.splits.map((split) => [split.user_id, split.amount_owed]),
    )
  }
  return Object.fromEntries(members.map((member) => [member.id, '']))
}

function ExpenseDialog({
  onClose,
  onSubmit,
  members = EMPTY_MEMBERS,
  expense = null,
  currentUserId = '',
  isPersonal = false,
  isSaving = false,
}) {
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '')
  const [description, setDescription] = useState(expense?.description || '')
  const [paidBy, setPaidBy] = useState(
    expense?.paid_by || currentUserId || members[0]?.id || '',
  )
  const [splitType, setSplitType] = useState(expense?.split_type || 'EQUAL')
  const [shares, setShares] = useState(() => getDefaultShares(members, expense))
  const [splitMemberIds, setSplitMemberIds] = useState(() =>
    expense
      ? expense.splits.map((split) => split.user_id)
      : members.map((member) => member.id),
  )
  const [formError, setFormError] = useState('')
  const isEditing = Boolean(expense)

  const splitTotal = useMemo(
    () =>
      Object.values(shares).reduce(
        (total, value) => total + (Number.parseFloat(value) || 0),
        0,
      ),
    [shares],
  )

  async function handleSubmit(event) {
    event.preventDefault()
    const parsedAmount = Number.parseFloat(amount)
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Enter an amount greater than zero.')
      return
    }
    if (!description.trim()) {
      setFormError('Enter a description for this expense.')
      return
    }

    const payload = {
      amount: parsedAmount,
      description: description.trim(),
    }
    if (!isEditing && !isPersonal) {
      payload.paid_by = paidBy
      payload.split_type = splitType
      if (splitMemberIds.length === 0) {
        setFormError('Choose at least one member to split this expense.')
        return
      }
      payload.split_member_ids = splitMemberIds
      if (splitType === 'EXACT') {
        const exactSplits = Object.entries(shares)
          .filter(([userId, value]) => splitMemberIds.includes(userId) && value !== '')
          .map(([user_id, value]) => ({
            user_id,
            amount_owed: Number.parseFloat(value),
          }))
        const cents = (value) => Math.round(value * 100)
        if (
          exactSplits.some((split) => !Number.isFinite(split.amount_owed) || split.amount_owed < 0) ||
          exactSplits.length !== splitMemberIds.length ||
          exactSplits.reduce((sum, split) => sum + cents(split.amount_owed), 0) !== cents(parsedAmount)
        ) {
          setFormError(`Exact shares must total ${formatMoney(parsedAmount)}.`)
          return
        }
        payload.splits = exactSplits
      }
    }

    setFormError('')
    await onSubmit(payload)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSaving) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="expense-modal-title"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6"
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 id="expense-modal-title" className="text-lg font-semibold text-slate-900">
              {isEditing ? 'Edit expense' : 'Add expense'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {isEditing ? 'Update the amount or description.' : 'Keep track of what was spent.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close dialog"
            className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block text-sm font-medium text-slate-700">
            Amount
            <input
              required
              min="0.01"
              step="0.01"
              type="number"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="0.00"
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Description
            <input
              required
              maxLength={255}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What was this for? e.g., Dinner, Cab"
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
            />
          </label>
          {!isEditing && !isPersonal && (
            <>
              <label className="block text-sm font-medium text-slate-700">
                Paid by
                <select
                  value={paidBy}
                  onChange={(event) => setPaidBy(event.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                >
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Split type
                <select
                  value={splitType}
                  onChange={(event) => setSplitType(event.target.value)}
                  className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
                >
                  <option value="EQUAL">Split equally</option>
                  <option value="EXACT">Set exact shares</option>
                </select>
              </label>
              <fieldset className="space-y-2 rounded-xl border border-slate-200 p-3">
                <legend className="px-1 text-sm font-medium text-slate-700">
                  Split among
                </legend>
                {members.map((member) => (
                  <label key={member.id} className="flex items-center gap-2 text-sm text-slate-600">
                    <input
                      type="checkbox"
                      checked={splitMemberIds.includes(member.id)}
                      onChange={(event) =>
                        setSplitMemberIds((current) =>
                          event.target.checked
                            ? [...current, member.id]
                            : current.filter((id) => id !== member.id),
                        )
                      }
                      className="size-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    {member.name}
                  </label>
                ))}
              </fieldset>
              {splitType === 'EXACT' && (
                <fieldset className="space-y-2 rounded-xl border border-slate-200 p-3">
                  <legend className="px-1 text-sm font-medium text-slate-700">
                    Exact shares
                  </legend>
                  {members
                    .filter((member) => splitMemberIds.includes(member.id))
                    .map((member) => (
                    <label key={member.id} className="flex items-center justify-between gap-3 text-sm text-slate-600">
                      <span>{member.name}</span>
                      <input
                        min="0"
                        step="0.01"
                        type="number"
                        value={shares[member.id] ?? ''}
                        onChange={(event) =>
                          setShares((current) => ({
                            ...current,
                            [member.id]: event.target.value,
                          }))
                        }
                        aria-label={`Amount owed by ${member.name}`}
                        placeholder="0.00"
                        className="h-9 w-28 rounded-lg border border-slate-200 px-2.5 text-right text-sm outline-none focus:border-indigo-400"
                      />
                    </label>
                    ))}
                  <p className="text-xs text-slate-500">
                    Current total: {formatMoney(splitTotal)}
                  </p>
                </fieldset>
              )}
            </>
          )}
          {formError && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {formError}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {isSaving ? 'Saving…' : isEditing ? 'Save changes' : 'Add expense'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default function ExpenseModal({ isOpen, expense, isPersonal, ...props }) {
  if (!isOpen) return null
  const key = `${expense?.id || 'new'}-${isPersonal ? 'personal' : 'group'}`
  return (
    <ExpenseDialog
      key={key}
      {...props}
      expense={expense}
      isPersonal={isPersonal}
    />
  )
}
