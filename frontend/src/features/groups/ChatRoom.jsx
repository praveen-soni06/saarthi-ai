import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Send, Users } from 'lucide-react'
import { get, onChildAdded, push, ref, serverTimestamp } from 'firebase/database'
import { Link, useParams } from 'react-router-dom'
import useAuth from '../../context/useAuth'
import { database, ensureAnonymousSession } from '../../config/firebase'

function formatTime(timestamp) {
  if (typeof timestamp !== 'number') return ''
  return new Intl.DateTimeFormat('en', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(timestamp)
}

export default function ChatRoom() {
  const { groupId } = useParams()
  const { user } = useAuth()
  const currentUserName = user?.name?.trim() || 'Praveen'
  const [groupName, setGroupName] = useState('')
  const [messages, setMessages] = useState([])
  const [messageText, setMessageText] = useState('')
  const [currentUserId, setCurrentUserId] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [sending, setSending] = useState(false)
  const [loadedGroupId, setLoadedGroupId] = useState('')
  const messagesEndRef = useRef(null)

  useEffect(() => {
    let active = true
    let unsubscribe = () => {}

    ensureAnonymousSession()
      .then(async (firebaseUser) => {
        if (!active) return
        const groupSnapshot = await get(ref(database, `groups/${groupId}`))
        if (!groupSnapshot.exists()) {
          throw new Error('This group does not exist.')
        }

        const group = groupSnapshot.val()
        if (group.members?.[firebaseUser.uid] !== true) {
          throw new Error('You are not a member of this group. Join with its group code first.')
        }

        if (!active) return
        setMessages([])
        setError('')
        setCurrentUserId(firebaseUser.uid)
        setGroupName(group.name || 'Group chat')
        setLoading(false)
        setLoadedGroupId(groupId)
        unsubscribe = onChildAdded(
          ref(database, `messages/${groupId}`),
          (snapshot) => {
            const value = snapshot.val()
            if (
              !snapshot.key ||
              !value ||
              typeof value.senderName !== 'string' ||
              typeof value.text !== 'string'
            ) {
              return
            }

            setMessages((currentMessages) => {
              if (currentMessages.some((message) => message.id === snapshot.key)) {
                return currentMessages
              }
              return [
                ...currentMessages,
                {
                  id: snapshot.key,
                  senderName: value.senderName,
                  senderId: value.senderId,
                  text: value.text,
                  timestamp: value.timestamp,
                },
              ].sort((first, second) => (first.timestamp || 0) - (second.timestamp || 0))
            })
          },
          (listenerError) => {
            if (active) setError(`Could not load messages: ${listenerError.message}`)
          },
        )
      })
      .catch((loadError) => {
        if (!active) return
        setMessages([])
        setGroupName('')
        setError(`Could not open this chat: ${loadError.message}`)
        setLoading(false)
        setLoadedGroupId(groupId)
      })

    return () => {
      active = false
      unsubscribe()
    }
  }, [groupId])

  const isCurrentRoomLoaded = loadedGroupId === groupId
  const currentGroupName = isCurrentRoomLoaded ? groupName : ''
  const currentMessages = isCurrentRoomLoaded ? messages : []
  const currentError = isCurrentRoomLoaded ? error : ''
  const isLoading = loading || !isCurrentRoomLoaded

  useEffect(() => {
    if (loadedGroupId === groupId) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, loadedGroupId, groupId])

  async function handleSend(event) {
    event.preventDefault()
    const text = messageText.trim()
    if (!text || sending || !groupId) return

    setSending(true)
    setError('')
    try {
      const firebaseUser = await ensureAnonymousSession()
      if (firebaseUser.uid !== currentUserId) {
        throw new Error('Your Firebase session changed. Reload the chat and try again.')
      }
      await push(ref(database, `messages/${groupId}`), {
        senderName: currentUserName,
        senderId: firebaseUser.uid,
        text,
        timestamp: serverTimestamp(),
      })
      setMessageText('')
    } catch (sendError) {
      setError(`Could not send message: ${sendError.message}`)
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="mx-auto flex h-[calc(100dvh-180px)] min-h-[440px] max-h-[850px] max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 sm:px-6">
        <Link
          to="/groups"
          aria-label="Back to groups"
          className="grid size-10 shrink-0 place-items-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
        >
          <ArrowLeft size={20} />
        </Link>
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-600">
          <Users size={19} />
        </span>
        <div className="min-w-0">
          <h1 className="truncate font-semibold text-slate-900">
            {currentGroupName || 'Group chat'}
          </h1>
          <p className="text-xs text-slate-500">Group conversation</p>
        </div>
      </header>

      <div
        aria-live="polite"
        className="flex-1 space-y-4 overflow-y-auto bg-slate-50 px-4 py-5 sm:px-6"
      >
        {isLoading ? (
          <p className="py-8 text-center text-sm text-slate-500">Loading chat...</p>
        ) : currentError && !currentGroupName ? (
          <div className="mx-auto max-w-lg rounded-xl border border-rose-200 bg-white p-4 text-center">
            <p role="alert" className="text-sm text-rose-700">{currentError}</p>
            <Link to="/groups" className="mt-3 inline-block text-sm font-semibold text-indigo-600">
              Back to groups
            </Link>
          </div>
        ) : currentMessages.length === 0 ? (
          <div className="grid h-full min-h-48 place-items-center text-center">
            <div>
              <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-white text-sky-600 shadow-sm">
                <Users size={21} />
              </span>
              <p className="mt-3 text-sm font-medium text-slate-700">Start the conversation</p>
              <p className="mt-1 text-xs text-slate-500">Send the first message to this group.</p>
            </div>
          </div>
        ) : (
          currentMessages.map((message) => {
            const isCurrentUser = message.senderId
              ? message.senderId === currentUserId
              : message.senderName === currentUserName

            return (
              <div
                key={message.id}
                className={`flex ${isCurrentUser ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 shadow-sm sm:max-w-[75%] ${
                    isCurrentUser
                      ? 'rounded-br-md bg-indigo-600 text-white'
                      : 'rounded-bl-md border border-slate-200 bg-white text-slate-800'
                  }`}
                >
                  {!isCurrentUser && (
                    <p className="mb-1 text-xs font-bold text-indigo-600">
                      {message.senderName}
                    </p>
                  )}
                  <p className="whitespace-pre-wrap break-words text-sm">{message.text}</p>
                  <p
                    className={`mt-1 text-right text-[10px] ${
                      isCurrentUser ? 'text-indigo-100' : 'text-slate-400'
                    }`}
                  >
                    {formatTime(message.timestamp)}
                  </p>
                </div>
              </div>
            )
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {currentError && currentGroupName && (
        <p role="alert" className="border-t border-rose-100 bg-rose-50 px-4 py-2 text-sm text-rose-700 sm:px-6">
          {currentError}
        </p>
      )}

      <form
        onSubmit={handleSend}
        className="flex items-center gap-2 border-t border-slate-200 bg-white p-3 sm:gap-3 sm:px-5 sm:py-4"
      >
        <label htmlFor="group-message" className="sr-only">
          Message
        </label>
        <input
          id="group-message"
          type="text"
          value={messageText}
          onChange={(event) => setMessageText(event.target.value)}
          maxLength={2000}
          placeholder="Write a message..."
          disabled={!currentGroupName || isLoading}
          className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-50 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!messageText.trim() || sending || !currentGroupName || isLoading}
          aria-label="Send message"
          className="grid size-11 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send size={17} />
        </button>
      </form>
    </section>
  )
}
