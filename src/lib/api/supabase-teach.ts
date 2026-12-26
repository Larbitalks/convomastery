// Live versions of the teaching, booking and messaging functions (Supabase).
import type { Award, AwardCategory, Booking, BookingSlot, ClassGroup, Homework, HomeworkStatus, Message, Student, StudentNote, StudentProgress, TeachApi, ClassSession, SessionPatch, Exam, StudentMessage, ClassMove, MonthStar } from '../types'
import { byLevel, currentBehaviours, DEFAULT_EXAM_TOTALS } from '../types'
import { supabase } from './supabase'
import { cleanAvatar } from '../avatar'

type Row = Record<string, any>
function check<T = any>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}
/**
 * Every row of a query, in pages. The database sends at most 1,000 rows per request, so a plain query quietly
 * drops the rest once a teacher has more awards, classes or homework than that.
 */
const PAGE = 1000
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function allRows(build: () => any, keys: string[] = ['id']): Promise<Row[]> {
  const out: Row[] = []
  for (let from = 0; ; from += PAGE) {
    // A fixed order (ending with the row's key) so pages never skip or repeat a row
    const q = keys.reduce((b, k) => b.order(k), build())
    const page = check(await q.range(from, from + PAGE - 1)) as Row[]
    out.push(...page)
    if (page.length < PAGE) return out
  }
}
const notify = (fn: string, body: object) => { supabase.functions.invoke(fn, { body }).catch(() => {}) }

const toClass = (r: Row): ClassGroup => ({ id: r.id, name: r.name, level: r.level, color: r.color, image: r.image ?? null, createdAt: r.created_at })
const toStudent = (r: Row): Student => ({ id: r.id, classId: r.class_id, name: r.name, notes: r.notes ?? '', level: r.level ?? '', contact: r.contact ?? '', goals: r.goals ?? '', shareCode: r.share_code ?? null, showOnMap: r.show_on_map ?? true, avatar: cleanAvatar(r.avatar), showBehaviour: Boolean(r.show_behaviour), lastViewedAt: r.last_viewed_at ?? null, viewCount: r.view_count ?? 0, createdAt: r.created_at })
const toNote = (r: Row): StudentNote => ({ id: r.id, studentId: r.student_id, date: r.date, body: r.body, shared: Boolean(r.shared), createdAt: r.created_at })
const toCategory = (r: Row): AwardCategory => ({ id: r.id, classId: r.class_id, name: r.name, points: r.points, color: r.color, position: r.position })
const toStar = (r: Row): MonthStar => ({ id: r.id, classId: r.class_id, studentId: r.student_id, month: String(r.month).slice(0, 7), reason: r.reason ?? '', bonus: r.bonus ?? 0, createdAt: r.created_at })
const toAward = (r: Row): Award => ({ id: r.id, classId: r.class_id, studentId: r.student_id, categoryId: r.category_id, points: r.points, lessonId: r.lesson_id, createdAt: r.created_at })
const toHomework = (r: Row): Homework => ({ id: r.id, classId: r.class_id, studentId: r.student_id ?? null, title: r.title, instructions: r.instructions ?? '', dueDate: r.due_date, lessonId: r.lesson_id, createdAt: r.created_at })
const toStatus = (r: Row): HomeworkStatus => ({ homeworkId: r.homework_id, studentId: r.student_id, status: r.status, feedback: r.feedback ?? '' })
const toSlot = (r: Row): BookingSlot => ({ id: r.id, startsAt: r.starts_at, durationMinutes: r.duration_minutes, kind: r.kind, capacity: r.capacity, notes: r.notes ?? '', bookedCount: r.booked_count ?? 0 })
const toMessage = (r: Row): Message => ({ id: r.id, threadUserId: r.thread_user_id, fromAdmin: r.from_admin, body: r.body, createdAt: r.created_at, read: r.read })
const toBooking = (r: Row, slots: Map<string, BookingSlot>): Booking => ({
  id: r.id, slotId: r.slot_id, userId: r.user_id, status: r.status, message: r.message ?? '', createdAt: r.created_at,
  slot: slots.get(r.slot_id) ?? (r.booking_slots ? toSlot(r.booking_slots) : undefined), userEmail: r.profiles?.email, userName: r.profiles?.full_name,
})

const toSession = (r: Row): ClassSession => ({
  id: r.id, studentId: r.student_id, classId: r.class_id, date: r.date, startedAt: r.started_at, endedAt: r.ended_at,
  attendance: r.attendance, review: r.review ?? null, lessonId: r.lesson_id, lessonTitle: r.lesson_title ?? '', behaviour: r.behaviour ?? [], attention: r.attention ?? null, covered: r.covered ?? '', newWords: r.new_words ?? '',
  corrections: r.corrections ?? '', notes: r.notes ?? '', noteId: r.note_id, createdAt: r.created_at,
})
const toStudentMessage = (r: Row): StudentMessage => ({ id: r.id, studentId: r.student_id, fromTeacher: r.from_teacher, body: r.body, read: r.read, createdAt: r.created_at })
const toExam = (r: Row): Exam => ({ id: r.id, studentId: r.student_id, type: r.type, title: r.title ?? '', date: r.date, score: Number(r.score), outOf: Number(r.out_of), feedback: r.feedback ?? '', createdAt: r.created_at })
function fromSessionPatch(p: SessionPatch): Row {
  const map: Record<string, string> = { date: 'date', endedAt: 'ended_at', attendance: 'attendance', review: 'review', lessonTitle: 'lesson_title', lessonId: 'lesson_id', behaviour: 'behaviour', attention: 'attention', covered: 'covered', newWords: 'new_words', corrections: 'corrections', notes: 'notes', noteId: 'note_id' }
  const row: Row = {}
  for (const [k, v] of Object.entries(p)) if (v !== undefined) row[map[k]] = v
  return row
}

async function uid() {
  const { data } = await supabase.auth.getUser()
  if (!data.user) throw new Error('Sign in to continue.')
  return data.user.id
}
async function upsert(table: string, input: Row, id?: string) {
  const res = id
    ? await supabase.from(table).update(input).eq('id', id).select().single()
    : await supabase.from(table).insert(input).select().single()
  return check(res) as Row
}
const safeName = (n: string) => n.replace(/[^\w.\-]+/g, '_')

export const supabaseTeach: TeachApi = {
  async listClasses() {
    return check(await supabase.from('classes').select('*').eq('owner_id', await uid()).order('name')).map(toClass).sort(byLevel)
  },
  async saveClass({ id, name, level, color, image }) {
    return toClass(await upsert('classes', { name, level, color, ...(image !== undefined ? { image } : {}) }, id))
  },
  async deleteClass(id) { check(await supabase.from('classes').delete().eq('id', id)) },
  async listStudents(classId) {
    const me = await uid()
    return (await allRows(() => { const q = supabase.from('students').select('*').eq('owner_id', me).order('name'); return classId ? q.eq('class_id', classId) : q })).map(toStudent)
  },
  async saveStudent({ id, classId, name, notes, level, contact, goals, avatar }) {
    const row: Row = { class_id: classId, name }
    if (notes !== undefined) row.notes = notes
    if (level !== undefined) row.level = level
    if (contact !== undefined) row.contact = contact
    if (goals !== undefined) row.goals = goals
    if (avatar !== undefined) row.avatar = avatar
    return toStudent(await upsert('students', row, id))
  },
  async deleteStudent(id) { check(await supabase.from('students').delete().eq('id', id)) },
  async listAllAwards() {
    const me = await uid()
    return (await allRows(() => supabase.from('awards').select('*').eq('owner_id', me).order('created_at'))).map(toAward)
  },
  async listAllHomeworkStatus() {
    const me = await uid()
    return (await allRows(() => supabase.from('homework_status').select('*').eq('owner_id', me), ['homework_id', 'student_id'])).map(toStatus)
  },
  async listStudentNotes(studentId) {
    const me = await uid()
    return (await allRows(() => { const q = supabase.from('student_notes').select('*').eq('owner_id', me).order('date', { ascending: false }).order('created_at', { ascending: false }); return studentId ? q.eq('student_id', studentId) : q })).map(toNote)
  },
  async addStudentNote({ studentId, date, body, shared = false }) {
    return toNote(await upsert('student_notes', { student_id: studentId, date, body, shared }))
  },
  async setNoteShared(id, shared) {
    check(await supabase.from('student_notes').update({ shared }).eq('id', id))
  },
  async setStudentShowOnMap(studentId, show) {
    check(await supabase.from('students').update({ show_on_map: show }).eq('id', studentId))
  },
  async getStudentMap(code) {
    const data = check(await supabase.rpc('student_map', { p_code: code }))
    return (data as Awaited<ReturnType<TeachApi['getStudentMap']>>) ?? null
  },
  async setStudentShowBehaviour(studentId, show) {
    check(await supabase.from('students').update({ show_behaviour: show }).eq('id', studentId))
  },
  async getBehaviourOptions() {
    const r = check(await supabase.from('profiles').select('behaviour_options').eq('id', await uid()).maybeSingle()) as Row | null
    const opts = r?.behaviour_options
    return currentBehaviours(Array.isArray(opts) ? opts : null)
  },
  async saveBehaviourOptions(options) {
    check(await supabase.from('profiles').update({ behaviour_options: options }).eq('id', await uid()))
  },
  async startClassSession(student) {
    const now = new Date()
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
    return toSession(await upsert('class_sessions', { student_id: student.id, class_id: student.classId, date: local, started_at: now.toISOString() }))
  },
  async getClassSession(id) {
    const r = check(await supabase.from('class_sessions').select('*').eq('id', id).maybeSingle()) as Row | null
    return r ? toSession(r) : null
  },
  async listClassSessions(studentId) {
    return (await allRows(() => supabase.from('class_sessions').select('*').eq('student_id', studentId).order('date', { ascending: false }).order('started_at', { ascending: false }))).map(toSession)
  },
  async listExams(studentId) {
    const me = await uid()
    return (await allRows(() => { const q = supabase.from('exams').select('*').eq('owner_id', me).order('date', { ascending: false }).order('created_at', { ascending: false }); return studentId ? q.eq('student_id', studentId) : q })).map(toExam)
  },
  async saveExam({ id, studentId, type, title, date, score, outOf, feedback }) {
    return toExam(await upsert('exams', { student_id: studentId, type, title, date, score, out_of: outOf, feedback }, id))
  },
  async deleteExam(id) { check(await supabase.from('exams').delete().eq('id', id)) },
  async listMonthStars(filter) {
    let q = supabase.from('student_of_month').select('*').eq('owner_id', await uid()).order('month', { ascending: false })
    if (filter?.classId) q = q.eq('class_id', filter.classId)
    if (filter?.studentId) q = q.eq('student_id', filter.studentId)
    const res = await q
    // Before the database update is run, the table does not exist yet: nobody has won
    if (res.error) return []
    return (res.data as Row[]).map(toStar)
  },
  async setMonthStar({ classId, studentId, month, reason, bonus }) {
    const row = check(await supabase.from('student_of_month').upsert({ class_id: classId, student_id: studentId, month: `${month}-01`, reason: reason.trim(), bonus, created_at: new Date().toISOString() }, { onConflict: 'class_id,month' }).select().single())
    return toStar(row as unknown as Row)
  },
  async removeMonthStar(id) { check(await supabase.from('student_of_month').delete().eq('id', id)) },
  async listClassMoves(studentId) {
    const me = await uid()
    let rows: Row[]
    // Before the database update is run, there is no history yet: the current class is used
    try { rows = await allRows(() => { const q = supabase.from('student_class_moves').select('*').eq('owner_id', me).order('moved_at'); return studentId ? q.eq('student_id', studentId) : q }) } catch { return [] }
    return rows.map((r): ClassMove => ({ studentId: r.student_id, className: r.class_name, classLevel: r.class_level, at: r.moved_at }))
  },
  async getExamTotals() {
    const r = check(await supabase.from('profiles').select('exam_totals').eq('id', await uid()).maybeSingle()) as Row | null
    return { ...DEFAULT_EXAM_TOTALS, ...(r?.exam_totals ?? {}) }
  },
  async saveExamTotals(totals) {
    check(await supabase.from('profiles').update({ exam_totals: totals }).eq('id', await uid()))
  },
  async listStudentMessages(studentId) {
    return check(await supabase.from('student_messages').select('*').eq('student_id', studentId).order('created_at')).map(toStudentMessage)
  },
  async replyToStudent(studentId, body) {
    const text = body.trim()
    if (!text) throw new Error('Write a reply first.')
    return toStudentMessage(await upsert('student_messages', { owner_id: await uid(), student_id: studentId, from_teacher: true, body: text }))
  },
  async markStudentMessagesRead(studentId) {
    check(await supabase.from('student_messages').update({ read: true }).eq('student_id', studentId).eq('from_teacher', false).eq('read', false))
    window.dispatchEvent(new Event('cm:messages-read'))
  },
  async deleteStudentMessage(id) { check(await supabase.from('student_messages').delete().eq('id', id)) },
  async unreadStudentMessages() {
    const rows = check(await supabase.from('student_messages').select('student_id').eq('owner_id', await uid()).eq('from_teacher', false).eq('read', false)) as Row[]
    const out: Record<string, number> = {}
    rows.forEach((r) => { out[r.student_id] = (out[r.student_id] ?? 0) + 1 })
    return out
  },
  async sendStudentMessage(code, body) {
    const id = check(await supabase.rpc('send_student_message', { p_code: code, p_body: body })) as string
    notify('notify-student-message', { id })
  },
  async listAllClassSessions() {
    const me = await uid()
    return (await allRows(() => supabase.from('class_sessions').select('*').eq('owner_id', me))).map(toSession)
  },
  async updateClassSession(id, patch) {
    check(await supabase.from('class_sessions').update(fromSessionPatch(patch)).eq('id', id))
  },
  async deleteClassSession(id) { check(await supabase.from('class_sessions').delete().eq('id', id)) },
  async setStudentShareCode(studentId, code) {
    check(await supabase.from('students').update({ share_code: code }).eq('id', studentId))
  },
  async markProgressViewed(code) {
    // Best effort: a missing function (update not run yet) must not break the page
    try { await supabase.rpc('mark_progress_viewed', { p_code: code }) } catch { /* ignore */ }
  },
  async getStudentProgress(code) {
    const data = check(await supabase.rpc('student_progress', { p_code: code }))
    return (data as StudentProgress | null) ?? null
  },
  async deleteStudentNote(id) { check(await supabase.from('student_notes').delete().eq('id', id)) },

  async listAwardCategories(classId) {
    return check(await supabase.from('award_categories').select('*').eq('class_id', classId).order('position')).map(toCategory)
  },
  async saveAwardCategory({ id, classId, name, points, color, position }) {
    return toCategory(await upsert('award_categories', { class_id: classId, name, points, color, position }, id))
  },
  async deleteAwardCategory(id) { check(await supabase.from('award_categories').delete().eq('id', id)) },
  async listAwards(classId) {
    return (await allRows(() => supabase.from('awards').select('*').eq('class_id', classId).order('created_at'))).map(toAward)
  },
  async giveAward({ classId, studentId, categoryId, lessonId }) {
    return toAward(check(await supabase.rpc('give_award', { p_class_id: classId, p_student_id: studentId, p_category_id: categoryId, p_lesson_id: lessonId ?? null })))
  },
  async undoAward(id) { check(await supabase.from('awards').delete().eq('id', id)) },

  async listHomework(classId) {
    const me = await uid()
    return (await allRows(() => { const q = supabase.from('homework').select('*').eq('owner_id', me).order('due_date', { ascending: false }); return classId ? q.eq('class_id', classId) : q })).map(toHomework)
  },
  async saveHomework({ id, classId, studentId, title, instructions, dueDate, lessonId }) {
    return toHomework(await upsert('homework', { class_id: classId, student_id: studentId, title, instructions, due_date: dueDate, lesson_id: lessonId }, id))
  },
  async deleteHomework(id) { check(await supabase.from('homework').delete().eq('id', id)) },
  async listHomeworkStatus(classId) {
    return (await allRows(() => supabase.from('homework_status').select('*, homework!inner(class_id)').eq('homework.class_id', classId), ['homework_id', 'student_id'])).map(toStatus)
  },
  async setHomeworkStatus({ homeworkId, studentId, status, feedback }) {
    check(await supabase.from('homework_status').upsert({ homework_id: homeworkId, student_id: studentId, status, feedback }, { onConflict: 'homework_id,student_id' }))
  },

  async getSlideUrls(lesson) {
    if (!lesson.slideImages.length) return []
    const { data, error } = await supabase.storage.from('lesson-slides').createSignedUrls(lesson.slideImages, 60 * 60 * 3)
    if (error) throw new Error('Get this lesson first to teach it from the website.')
    if (data.some((d) => d.error)) throw new Error('Get this lesson first to teach it from the website.')
    return data.map((d) => d.signedUrl)
  },
  async uploadSlideImages(slug, files) {
    const stamp = Date.now()
    const paths: string[] = []
    for (const [i, f] of files.entries()) {
      const path = `${slug}/${stamp}-${String(i + 1).padStart(3, '0')}-${safeName(f.name)}`
      check(await supabase.storage.from('lesson-slides').upload(path, f))
      paths.push(path)
    }
    return paths
  },

  async listSlots(opts) {
    return check(await supabase.rpc('list_slots', { p_include_past: Boolean(opts?.includePast) })).map(toSlot)
  },
  async saveSlot({ id, startsAt, durationMinutes, kind, capacity, notes }) {
    const r = await upsert('booking_slots', { starts_at: startsAt, duration_minutes: durationMinutes, kind, capacity, notes }, id)
    return toSlot({ ...r, booked_count: 0 })
  },
  async deleteSlot(id) {
    const { error } = await supabase.from('booking_slots').delete().eq('id', id)
    if (error) throw new Error(error.code === '23503' ? 'Someone has booked this time. Cancel their booking first.' : error.message)
  },
  async bookSlot(slotId, message) {
    const bookingId = check(await supabase.rpc('book_slot', { p_slot_id: slotId, p_message: message }))
    notify('notify-booking', { id: bookingId })
  },
  async cancelBooking(id) {
    check(await supabase.rpc('cancel_booking', { p_booking_id: id }))
    notify('notify-booking', { id, cancelled: true })
  },
  async listMyBookings() {
    const [rows, slots] = await Promise.all([
      supabase.from('bookings').select('*, booking_slots(*)').eq('user_id', await uid()),
      this.listSlots({ includePast: true }),
    ])
    const map = new Map(slots.map((s) => [s.id, s]))
    return check(rows).map((r: Row) => toBooking(r, map)).sort((a: Booking, b: Booking) => (a.slot?.startsAt ?? '').localeCompare(b.slot?.startsAt ?? ''))
  },
  async listAllBookings() {
    const [rows, slots] = await Promise.all([
      supabase.from('bookings').select('*, booking_slots(*), profiles(email, full_name)'),
      this.listSlots({ includePast: true }),
    ])
    const map = new Map(slots.map((s) => [s.id, s]))
    return check(rows).map((r: Row) => toBooking(r, map)).sort((a: Booking, b: Booking) => (a.slot?.startsAt ?? '').localeCompare(b.slot?.startsAt ?? ''))
  },

  async listMyMessages() {
    return check(await supabase.from('messages').select('*').eq('thread_user_id', await uid()).order('created_at')).map(toMessage)
  },
  async sendMessage(body) {
    const r = check(await supabase.from('messages').insert({ thread_user_id: await uid(), from_admin: false, body }).select().single()) as Row
    notify('notify-message', { id: r.id })
  },
  async listThreads() {
    const rows = check(await supabase.from('messages').select('*, profiles!messages_thread_user_id_fkey(email, full_name)').order('created_at')) as Row[]
    const threads = new Map<string, { userEmail: string; userName: string; msgs: Message[] }>()
    for (const r of rows) {
      const t = threads.get(r.thread_user_id) ?? { userEmail: r.profiles?.email ?? '', userName: r.profiles?.full_name ?? '', msgs: [] as Message[] }
      t.msgs.push(toMessage(r))
      threads.set(r.thread_user_id, t)
    }
    return [...threads.entries()].map(([userId, t]) => ({
      userId, userEmail: t.userEmail, userName: t.userName, lastMessage: t.msgs[t.msgs.length - 1],
      unread: t.msgs.filter((m) => !m.fromAdmin && !m.read).length,
    })).sort((a, b) => b.lastMessage.createdAt.localeCompare(a.lastMessage.createdAt))
  },
  async listThreadMessages(userId) {
    return check(await supabase.from('messages').select('*').eq('thread_user_id', userId).order('created_at')).map(toMessage)
  },
  async sendAdminMessage(userId, body) {
    const r = check(await supabase.from('messages').insert({ thread_user_id: userId, from_admin: true, body }).select().single()) as Row
    notify('notify-message', { id: r.id })
  },
  async markThreadRead(userId) {
    check(await supabase.rpc('mark_thread_read', { p_thread_user_id: userId }))
  },
  async unreadCount() {
    return check(await supabase.rpc('unread_message_count')) as number
  },
}
