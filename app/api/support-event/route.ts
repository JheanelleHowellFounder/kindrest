/**
 * POST /api/support-event
 *
 * Records what happened to a support card: seen, taken, or turned down.
 *
 *   { supportId: string, signal: string, action: 'shown' | 'opened' | 'dismissed' }
 *
 * This is the only writer of `support_suggestions`, and the table has no
 * insert policy — the service role key bypasses RLS, so a row can only appear
 * through here. That is what makes the once-a-day and dismissed rules
 * trustworthy: they cannot be defeated by replaying a request from a phone.
 *
 * `shown` is written when the card is actually on screen, never when the
 * decision runs. A row therefore means she saw it.
 *
 * Nothing here may break a check-in. Every failure path returns ok and logs.
 */

import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase'
import { requireUser } from '@/lib/auth-server'
import { isMissingTable } from '@/lib/pg-errors'

const ACTIONS = new Set(['shown', 'opened', 'dismissed'])

export async function POST(req: NextRequest) {
  try {
    const { supportId, signal, action } = await req.json() as {
      supportId?: string
      signal?: string
      action?: string
    }

    if (!supportId || !signal || !action || !ACTIONS.has(action)) {
      return NextResponse.json({ error: 'supportId, signal and a valid action are required' }, { status: 400 })
    }

    // Whose row this is comes from the session, never from the request. A
    // caller cannot write history for someone else.
    const requester = await requireUser(req)
    if (!requester) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    if (!supabaseAdmin) {
      return NextResponse.json({ ok: false, persisted: false })
    }

    const { error } = await supabaseAdmin.from('support_suggestions').insert({
      user_id: requester.id,
      support_id: supportId,
      signal,
      action,
    })

    if (error) {
      if (isMissingTable(error)) {
        // supabase/support-suggestions.sql hasn't been run. The decision
        // already returns null in that case, so this should be unreachable —
        // but it must never surface to her as a broken check-in.
        console.warn('[support-event] support_suggestions missing')
        return NextResponse.json({ ok: false, persisted: false })
      }
      console.error('[support-event] insert failed:', error.message)
      return NextResponse.json({ ok: false, persisted: false })
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[support-event] Error:', err instanceof Error ? err.message : err)
    // Deliberately not a 500: a failed record is not worth a broken check-in.
    return NextResponse.json({ ok: false, persisted: false })
  }
}
