import { useEffect, useState } from 'react'
import { Check, Copy, Plus, UserRoundPlus, Users, X } from 'lucide-react'
import {
  equalTo,
  get,
  onValue,
  orderByChild,
  push,
  query,
  ref,
  serverTimestamp,
  set,
} from 'firebase/database'
import { Link } from 'react-router-dom'
import useAuth from '../../context/useAuth'
import { database, ensureAnonymousSession } from '../../config/firebase'

const MAX_GROUP_NAME_LENGTH = 60

function Modal({ title, description, onClose, closeDisabled = false, children }) {
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !closeDisabled) onClose()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [closeDisabled, onClose])

  return (
    <div
      className="fixed inset-0 z-40 grid place-items-center bg-slate-900/30 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !closeDisabled) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="group-modal-title"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="group-modal-title" className="text-lg font-bold text-slate-900">
              {title}
            </h2>
            <p className="mt-1 text-sm text-slate-500">{description}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={closeDisabled}
            aria-label="Close dialog"
            className="grid size-9 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </section>
    </div>
  )
}

function CreateGroupModal({ onClose, onCreate, creating, error, createdCode }) {
  const [name, setName] = useState('')
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState('')

  async function copyGroupCode() {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard access is unavailable in this browser.')
      }
      await navigator.clipboard.writeText(createdCode)
      setCopied(true)
      setCopyError('')
    } catch (clipboardError) {
      setCopied(false)
      setCopyError(clipboardError.message)
    }
  }

  if (createdCode) {
    return (
      <Modal
        title="Group created"
        description="Share this group code with friends so they can join."
        onClose={onClose}
      >
        <div className="mt-5 rounded-xl border border-indigo-100 bg-indigo-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
            Group code
          </p>
          <code className="mt-2 block break-all text-sm font-semibold text-slate-900">
            {createdCode}
          </code>
          <button
            type="button"
            onClick={copyGroupCode}
            className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-indigo-700 hover:text-indigo-900"
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? 'Copied' : 'Copy code'}
          </button>
          {copyError && <p role="alert" className="mt-2 text-xs text-rose-600">{copyError}</p>}
        </div>
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700"
          >
            Done
          </button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      title="Create a group"
      description="Give your conversation a name."
      onClose={onClose}
      closeDisabled={creating}
    >
      <form
        className="mt-5"
        onSubmit={(event) => {
          event.preventDefault()
          onCreate(name.trim())
        }}
      >
        <label htmlFor="group-name" className="mb-1.5 block text-sm font-medium text-slate-700">
          Group name
        </label>
        <input
          autoFocus
          id="group-name"
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={MAX_GROUP_NAME_LENGTH}
          placeholder="e.g. Design classmates"
          required
          className="h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50"
        />
        {error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={creating}
            className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!name.trim() || creating}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {creating ? 'Creating...' : 'Create group'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function JoinGroupModal({ onClose, onJoin, joining, error }) {
  const [code, setCode] = useState('')

  return (
    <Modal
      title="Join a group"
      description="Enter the group code shared by a member."
      onClose={onClose}
      closeDisabled={joining}
    >
      <form
        className="mt-5"
        onSubmit={(event) => {
          event.preventDefault()
          onJoin(code.trim())
        }}
      >
        <label htmlFor="group-code" className="mb-1.5 block text-sm font-medium text-slate-700">
          Group code
        </label>
        <input
          autoFocus
          id="group-code"
          type="text"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="Paste the group code"
          required
          className="h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-300 focus:ring-4 focus:ring-indigo-50"
        />
        {error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={joining}
            className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!code.trim() || joining}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {joining ? 'Joining...' : 'Join group'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export default function GroupsPage() {
  const { user } = useAuth()
  const currentUserName = user?.name?.trim() || 'Praveen'
  const [groups, setGroups] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [createError, setCreateError] = useState('')
  const [joinError, setJoinError] = useState('')
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [joinModalOpen, setJoinModalOpen] = useState(false)
  const [createdGroupCode, setCreatedGroupCode] = useState('')
  const [creating, setCreating] = useState(false)
  const [joining, setJoining] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    let unsubscribe = () => {}

    ensureAnonymousSession()
      .then((firebaseUser) => {
        if (!active) return
        const groupsQuery = query(
          ref(database, 'groups'),
          orderByChild(`members/${firebaseUser.uid}`),
          equalTo(true),
        )
        unsubscribe = onValue(
          groupsQuery,
          (snapshot) => {
            const groupValues = snapshot.val() || {}
            const nextGroups = Object.entries(groupValues)
              .filter(
                ([, value]) =>
                  value?.members?.[firebaseUser.uid] === true &&
                  typeof value.name === 'string',
              )
              .map(([id, value]) => ({
                id,
                name: value.name,
                createdBy: value.createdBy || 'Unknown',
                createdAt: typeof value.createdAt === 'number' ? value.createdAt : 0,
              }))
              .sort((first, second) => second.createdAt - first.createdAt)

            setGroups(nextGroups)
            setLoading(false)
            setLoadError('')
          },
          (listenerError) => {
            if (!active) return
            setLoadError(`Could not load groups: ${listenerError.message}`)
            setLoading(false)
          },
        )
      })
      .catch((sessionError) => {
        if (!active) return
        setLoadError(`Could not connect to Firebase: ${sessionError.message}`)
        setLoading(false)
      })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  async function handleCreateGroup(name) {
    if (!name || creating) return

    setCreating(true)
    setCreateError('')
    setNotice('')
    try {
      const firebaseUser = await ensureAnonymousSession()
      const groupReference = push(ref(database, 'groups'))
      if (!groupReference.key) throw new Error('Firebase did not create a group ID.')

      await set(groupReference, {
        name,
        adminId: firebaseUser.uid,
        members: { [firebaseUser.uid]: true },
        createdAt: serverTimestamp(),
        createdBy: currentUserName,
      })
      setCreatedGroupCode(groupReference.key)
    } catch (createGroupError) {
      setCreateError(`Could not create group: ${createGroupError.message}`)
    } finally {
      setCreating(false)
    }
  }

  async function handleJoinGroup(code) {
    if (!code || joining) return

    setJoining(true)
    setJoinError('')
    setNotice('')
    try {
      const firebaseUser = await ensureAnonymousSession()
      const groupReference = ref(database, `groups/${code}`)
      const snapshot = await get(groupReference)
      if (!snapshot.exists()) throw new Error('No group was found with that code.')

      const group = snapshot.val()
      if (group.members?.[firebaseUser.uid] === true) {
        throw new Error('You are already a member of this group.')
      }

      await set(
        ref(database, `groups/${code}/members/${firebaseUser.uid}`),
        true,
      )
      setNotice(`You joined ${group.name}.`)
      setJoinModalOpen(false)
    } catch (joinGroupError) {
      setJoinError(`Could not join group: ${joinGroupError.message}`)
    } finally {
      setJoining(false)
    }
  }

  function closeCreateModal() {
    setCreateModalOpen(false)
    setCreatedGroupCode('')
    setCreateError('')
  }

  return (
    <>
      <div className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="mb-2 text-sm font-semibold text-indigo-600">Connect with classmates</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Chat groups
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Start a conversation with your campus community.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setJoinError('')
              setJoinModalOpen(true)
            }}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
          >
            <UserRoundPlus size={18} />
            Join Group
          </button>
          <button
            type="button"
            onClick={() => {
              setCreateError('')
              setCreatedGroupCode('')
              setCreateModalOpen(true)
            }}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700"
          >
            <Plus size={18} />
            Create New Group
          </button>
        </div>
      </div>

      {notice && (
        <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {notice}
        </p>
      )}
      {loadError && (
        <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {loadError}
        </p>
      )}

      {loading ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
          <p className="text-sm text-slate-500">Loading groups...</p>
        </section>
      ) : groups.length > 0 ? (
        <section aria-label="Your groups" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {groups.map((group) => (
            <Link
              key={group.id}
              to={`/groups/${encodeURIComponent(group.id)}`}
              className="group flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md"
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sky-50 text-sky-600 transition group-hover:bg-indigo-50 group-hover:text-indigo-600">
                <Users size={22} />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-semibold text-slate-900">{group.name}</span>
                <span className="mt-1 block text-xs text-slate-500">
                  Created by {group.createdBy}
                </span>
              </span>
            </Link>
          ))}
        </section>
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
          <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-sky-50 text-sky-600">
            <Users size={24} />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-slate-900">No groups yet</h2>
          <p className="mt-1 text-sm text-slate-500">
            Create a group or join one using a group code.
          </p>
        </section>
      )}

      {createModalOpen && (
        <CreateGroupModal
          onClose={closeCreateModal}
          onCreate={handleCreateGroup}
          creating={creating}
          error={createError}
          createdCode={createdGroupCode}
        />
      )}
      {joinModalOpen && (
        <JoinGroupModal
          onClose={() => setJoinModalOpen(false)}
          onJoin={handleJoinGroup}
          joining={joining}
          error={joinError}
        />
      )}
    </>
  )
}
