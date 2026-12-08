import { useCallback, useEffect, useState } from 'react'
import api from '../../utils/api'
import { ArrowRight, Plus, Users, X } from 'lucide-react'
import { Link } from 'react-router-dom'

import { formatGroupDate, getErrorMessage } from './expenseUtils'

function GroupNameModal({ onClose, onSubmit, isSaving }) {
  const [name, setName] = useState('')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-group-title"
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl sm:p-6"
      >
        <div className="mb-5 flex items-start justify-between">
          <div>
            <h2 id="create-group-title" className="text-lg font-semibold text-slate-900">
              Create an expense group
            </h2>
            <p className="mt-1 text-sm text-slate-500">You can invite members after creation.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close dialog" className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            onSubmit(name.trim())
          }}
          className="space-y-4"
        >
          <label className="block text-sm font-medium text-slate-700">
            Group name
            <input
              required
              autoFocus
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g., Roommates"
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={!name.trim() || isSaving} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
              {isSaving ? 'Creating…' : 'Create group'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

function JoinGroupModal({ onClose, onSubmit, isSaving }) {
  const [inviteCode, setInviteCode] = useState('')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="join-group-title"
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl sm:p-6"
      >
        <div className="mb-5 flex items-start justify-between">
          <div>
            <h2 id="join-group-title" className="text-lg font-semibold text-slate-900">
              Join an expense group
            </h2>
            <p className="mt-1 text-sm text-slate-500">Enter the invite code shared with you.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close dialog" className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            onSubmit(inviteCode.trim().toUpperCase())
          }}
          className="space-y-4"
        >
          <label className="block text-sm font-medium text-slate-700">
            Invite code
            <input
              required
              autoFocus
              minLength={7}
              maxLength={7}
              value={inviteCode}
              onChange={(event) => setInviteCode(event.target.value.toUpperCase())}
              placeholder="ABC-123"
              className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm uppercase tracking-widest outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit" disabled={inviteCode.trim().length !== 7 || isSaving} className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
              {isSaving ? 'Joining…' : 'Join group'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default function ExpenseDashboard() {
  const [groups, setGroups] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showJoinModal, setShowJoinModal] = useState(false)
  const [error, setError] = useState('')

  const loadGroups = useCallback(async () => {
    try {
      const { data } = await api.get('/expenses/groups')
      setGroups(data)
      setError('')
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not load your expense groups.'))
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    let isMounted = true
    api
      .get('/expenses/groups')
      .then(({ data }) => {
        if (isMounted) {
          setGroups(data)
          setError('')
        }
      })
      .catch((requestError) => {
        if (isMounted) {
          setError(getErrorMessage(requestError, 'Could not load your expense groups.'))
        }
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })
    return () => {
      isMounted = false
    }
  }, [])

  async function createGroup(name) {
    setIsSaving(true)
    setError('')
    try {
      const { data } = await api.post('/expenses/groups', { name })
      setShowCreateModal(false)
      window.alert(`Group Created! Invite Code: ${data.invite_code}. Share this with friends.`)
      await loadGroups()
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not create this group.'))
    } finally {
      setIsSaving(false)
    }
  }

  async function joinGroup(inviteCode) {
    setIsSaving(true)
    setError('')
    try {
      const { data } = await api.post('/expenses/groups/join', {
        invite_code: inviteCode,
      })
      setShowJoinModal(false)
      await loadGroups()
      window.alert(`You joined ${data.name}.`)
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Could not join this group.'))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <>
      <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-sm font-semibold text-indigo-600">Shared, not stressful</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Expenses
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Track shared costs with groups you belong to.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/expenses/personal"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Personal expenses
          </Link>
          <button
            type="button"
            onClick={() => setShowJoinModal(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Users size={17} /> Join Group
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus size={17} /> New Group
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </p>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {isLoading ? (
          <p className="p-6 text-sm text-slate-500">Loading expense groups…</p>
        ) : groups.length === 0 ? (
          <div className="p-8 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-indigo-50 text-indigo-600">
              <Users size={22} />
            </span>
            <p className="mt-3 font-semibold text-slate-800">No expense groups yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Create a group or join one using an invite code.
            </p>
          </div>
        ) : (
          groups.map((group, index) => (
            <Link
              key={group.id}
              to={`/expenses/groups/${group.id}`}
              className={`flex items-center gap-4 p-5 hover:bg-slate-50 ${index ? 'border-t border-slate-100' : ''}`}
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-violet-100 text-violet-700">
                <Users size={21} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-slate-800">{group.name}</span>
                <span className="mt-1 block truncate text-sm text-slate-500">
                  {group.members.length} members · Created {formatGroupDate(group.created_at)}
                </span>
              </span>
              <ArrowRight size={17} className="text-slate-400" />
            </Link>
          ))
        )}
      </section>
      {showCreateModal && (
        <GroupNameModal
          onClose={() => setShowCreateModal(false)}
          onSubmit={createGroup}
          isSaving={isSaving}
        />
      )}
      {showJoinModal && (
        <JoinGroupModal
          onClose={() => setShowJoinModal(false)}
          onSubmit={joinGroup}
          isSaving={isSaving}
        />
      )}
    </>
  )
}
