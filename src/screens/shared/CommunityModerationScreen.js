import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import EmptyStateMobile, { IconBubbleMobile } from '../../components/EmptyStateMobile';
import { api } from '../../services/apiClient';
import { s } from '../../components/PsychRecordMobile';
import { groupIcon, CATEGORY, AUDIENCE } from './communityIcons';

/*
 * Community moderation on mobile, for the doctors and therapists NessaHub
 * appoints. Same endpoints as the web screen:
 *   My groups → a group: Posts · Members · Announce · History
 *   Review queue (held posts and reports) · Activity
 */

const REASON = { safety: 'Safety concern', health_advice: 'Medicine advice', contact_details: 'Link or phone number' };
const STATUS = { visible: ['Visible', 'ok'], held: ['Waiting', 'wait'], hidden: ['Hidden', 'warn'], removed: ['Removed', 'muted'] };
const MEMBER = { active: ['Active', 'ok'], muted: ['Paused', 'wait'], banned: ['Removed', 'warn'] };
const ACTION = {
  approve: 'published', hide: 'hid', remove: 'removed', pin: 'pinned', unpin: 'unpinned', mute: 'paused a member', unmute: 'un-paused a member',
  ban: 'removed a member', reinstate: 'reinstated a member', announce: 'posted an announcement', announce_pin: 'posted and pinned an announcement',
};
const TONE = { ok: ['#dcfce7', '#166534'], wait: ['#fef3c7', '#92400e'], warn: ['#fee2e2', '#991b1b'], muted: ['#e2e8f0', '#475569'], '': ['#f1f5f9', '#475569'] };
const n = (v) => Number(v || 0);
const when = (d) => (d ? new Date(d).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

function Pill({ tone = '', children }) {
  const [bg, fg] = TONE[tone] || TONE[''];
  return <View style={[st.pill, { backgroundColor: bg }]}><Text style={[st.pillText, { color: fg }]}>{children}</Text></View>;
}

function Tabs({ tabs, value, onChange, accent }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.tabs}>
      {tabs.map(([k, l]) => (
        <TouchableOpacity key={k} onPress={() => onChange(k)} style={[st.tab, value === k && { backgroundColor: '#fff', borderColor: accent }]}
          accessibilityRole="tab" accessibilityState={{ selected: value === k }}>
          <Text style={[st.tabText, value === k && { color: '#0f172a' }]}>{l}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

function Stats({ g }) {
  return (
    <View style={st.stats}>
      {[[g.members, 'members'], [g.posts_week, 'posts / week'], [g.held, 'waiting'], [g.open_reports, 'reports']].map(([v, l]) => (
        <View key={l} style={st.stat}><Text style={st.statNum}>{n(v)}</Text><Text style={st.statLabel}>{l}</Text></View>
      ))}
    </View>
  );
}

export default function CommunityModerationScreen({ accent = '#4f46e5' }) {
  const [tab, setTab] = useState('groups');
  const [groups, setGroups] = useState(null);
  const [queue, setQueue] = useState(null);
  const [open, setOpen] = useState(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => {
    api('/api/v1/community/moderation/groups').then((g) => setGroups(Array.isArray(g) ? g : [])).catch((e) => { setGroups([]); setError(e?.message || 'Could not load.'); });
    api('/api/v1/community/moderation/queue').then(setQueue).catch(() => setQueue({ held: [], reports: [], groups: [] }));
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const flash = (t) => { setMsg(t); setError(''); };
  const waiting = queue ? queue.held.length + queue.reports.length : 0;

  return (
    <ScrollView automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      {msg ? <Text style={[s.ok, { marginBottom: 8 }]}>{msg}</Text> : null}
      {error ? <Text style={[s.err, { marginBottom: 8 }]}>{error}</Text> : null}
      {open ? (
        <GroupWorkspace group={open} accent={accent} onFlash={flash} onBack={() => { setOpen(null); setMsg(''); load(); }} />
      ) : (
        <>
          <View style={s.card}>
            <Text style={s.title}>Community moderation</Text>
            <Text style={s.muted}>The groups you look after for NessaHub. Safety concerns come first: if a member may be in danger, also reach out through their care team.</Text>
          </View>
          <Tabs accent={accent} value={tab} onChange={setTab}
            tabs={[['groups', 'My groups'], ['queue', `Review queue${waiting ? ` (${waiting})` : ''}`], ['activity', 'Activity']]} />
          {tab === 'groups' && (groups === null ? <Text style={s.muted}>Loading…</Text> : groups.length === 0 ? (
            <View style={s.card}><EmptyStateMobile icon="CommunityMeeting" tone="teal" title="You do not moderate any groups yet">An administrator can add you to a group from the admin dashboard.</EmptyStateMobile></View>
          ) : groups.map((g) => {
            const [icon, tone] = groupIcon(g);
            const attention = n(g.held) + n(g.open_reports);
            return (
              <TouchableOpacity key={g.id} style={s.card} onPress={() => { setMsg(''); setOpen(g); }} accessibilityRole="button">
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <IconBubbleMobile icon={icon} tone={tone} size={24} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.strong}>{g.name}</Text>
                    <Text style={s.muted}>{CATEGORY[g.category] || g.category} · {AUDIENCE[g.audience] || g.audience}</Text>
                  </View>
                  {g.safety_waiting ? <Pill tone="warn">Safety</Pill> : attention ? <Pill tone="wait">{attention} to review</Pill> : null}
                </View>
                <Stats g={g} />
                <Text style={[s.muted, { color: accent, fontWeight: '700', marginTop: 8 }]}>Open group ›</Text>
              </TouchableOpacity>
            );
          }))}
          {tab === 'queue' && <ReviewQueue queue={queue} accent={accent} onDone={(t) => { flash(t); load(); }} onError={setError} />}
          {tab === 'activity' && <ActivityLog />}
        </>
      )}
    </ScrollView>
  );
}

function GroupWorkspace({ group, accent, onBack, onFlash }) {
  const [tab, setTab] = useState('posts');
  const [icon, tone] = groupIcon(group);
  return (
    <>
      <TouchableOpacity onPress={onBack}><Text style={[s.link, { color: accent }]}>‹ Back to groups</Text></TouchableOpacity>
      <View style={s.card}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <IconBubbleMobile icon={icon} tone={tone} size={28} />
          <View style={{ flex: 1 }}>
            <Text style={[s.title, { marginBottom: 0 }]}>{group.name}</Text>
            <Text style={s.muted}>{AUDIENCE[group.audience] || group.audience}</Text>
          </View>
        </View>
        <Text style={s.detail}>{group.description}</Text>
        <Stats g={group} />
      </View>
      <Tabs accent={accent} value={tab} onChange={setTab} tabs={[['posts', 'Posts'], ['members', 'Members'], ['announce', 'Announce'], ['history', 'History']]} />
      {tab === 'posts' && <GroupPosts group={group} accent={accent} onFlash={onFlash} />}
      {tab === 'members' && <GroupMembers group={group} accent={accent} onFlash={onFlash} />}
      {tab === 'announce' && <Announce group={group} accent={accent} onDone={(t) => { onFlash(t); setTab('posts'); }} />}
      {tab === 'history' && <ActivityLog groupId={group.id} />}
    </>
  );
}

function GroupPosts({ group, accent, onFlash }) {
  const [status, setStatus] = useState('');
  const [posts, setPosts] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    api(`/api/v1/community/moderation/groups/${group.id}/posts${status ? `?status=${status}` : ''}`)
      .then((l) => setPosts(Array.isArray(l) ? l : [])).catch((e) => { setPosts([]); setError(e?.message || 'Could not load.'); });
  }, [group.id, status]);
  useEffect(() => { load(); }, [load]);
  const act = async (type, id, action, done) => {
    setError('');
    try { await api(`/api/v1/community/moderation/${type}/${id}`, { method: 'POST', body: { action } }); onFlash(done); load(); }
    catch (e) { setError(e?.message || 'Could not do that.'); }
  };
  return (
    <>
      <View style={[s.chips, { marginTop: 0, marginBottom: 10 }]}>
        {[['', 'All'], ['held', 'Waiting'], ['visible', 'Visible'], ['hidden', 'Hidden'], ['removed', 'Removed']].map(([k, l]) => (
          <TouchableOpacity key={k || 'all'} onPress={() => setStatus(k)} style={[s.chip, status === k && { backgroundColor: '#0f172a', borderColor: '#0f172a' }]}>
            <Text style={[s.chipText, status === k && { color: '#fff' }]}>{l}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {error ? <Text style={s.err}>{error}</Text> : null}
      {posts === null ? <Text style={s.muted}>Loading…</Text> : posts.length === 0 ? (
        <View style={s.card}><EmptyStateMobile compact icon="GroupDiscussionMeetingx3" tone="indigo" title="No posts here" /></View>
      ) : posts.map((p) => {
        const [label, tone] = STATUS[p.status] || [p.status, ''];
        return (
          <View key={p.id} style={[s.card, p.hold_reason === 'safety' && { backgroundColor: '#fff7f7', borderColor: '#fecaca' }]}>
            <Text style={s.strong}>{p.nickname}{p.by_moderator ? ' · Moderator' : ''}<Text style={s.muted}> · {p.author_name || '—'} · {when(p.created_at)}</Text></Text>
            <View style={s.chips}>
              {p.pinned ? <Pill tone="ok">Pinned</Pill> : null}
              <Pill tone={tone}>{label}{p.status === 'held' && p.hold_reason ? ` · ${REASON[p.hold_reason] || p.hold_reason}` : ''}</Pill>
              {n(p.open_reports) ? <Pill tone="warn">{p.open_reports} report{n(p.open_reports) === 1 ? '' : 's'}</Pill> : null}
              <Text style={s.muted}>{n(p.comment_count)} replies · {n(p.reactions)} reactions</Text>
            </View>
            <Text style={[s.detail, { fontSize: 15 }]}>{p.body}</Text>
            <View style={s.chips}>
              {p.status !== 'visible' ? <TouchableOpacity onPress={() => act('post', p.id, 'approve', 'Post published.')}><Text style={[s.link, { color: accent }]}>{p.status === 'held' ? 'Publish' : 'Restore'}</Text></TouchableOpacity> : null}
              {p.status === 'visible' ? <TouchableOpacity onPress={() => act('post', p.id, p.pinned ? 'unpin' : 'pin', p.pinned ? 'Unpinned.' : 'Pinned to the top.')}><Text style={[s.link, { color: accent }]}>{p.pinned ? 'Unpin' : 'Pin'}</Text></TouchableOpacity> : null}
              {p.status === 'visible' ? <TouchableOpacity onPress={() => act('post', p.id, 'hide', 'Post hidden.')}><Text style={[s.link, { color: '#b45309' }]}>Hide</Text></TouchableOpacity> : null}
              {p.status !== 'removed' ? <TouchableOpacity onPress={() => act('post', p.id, 'remove', 'Post removed.')}><Text style={[s.link, { color: '#b91c1c' }]}>Remove</Text></TouchableOpacity> : null}
            </View>
          </View>
        );
      })}
    </>
  );
}

function GroupMembers({ group, accent, onFlash }) {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    api(`/api/v1/community/moderation/groups/${group.id}/members${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`)
      .then((l) => setRows(Array.isArray(l) ? l : [])).catch((e) => { setRows([]); setError(e?.message || 'Could not load.'); });
  }, [group.id, q]);
  useEffect(() => { const t = setTimeout(load, 300); return () => clearTimeout(t); }, [load]);
  const act = async (userId, action, done) => {
    setError('');
    try { await api(`/api/v1/community/moderation/groups/${group.id}/members/${userId}`, { method: 'POST', body: { action, days: 7 } }); onFlash(done); load(); }
    catch (e) { setError(e?.message || 'Could not do that.'); }
  };
  return (
    <View style={s.card}>
      <TextInput style={[s.input, { marginTop: 0 }]} value={q} onChangeText={setQ} placeholder="Search by nickname or name" autoCapitalize="none" />
      {error ? <Text style={s.err}>{error}</Text> : null}
      {rows === null ? <Text style={[s.muted, { marginTop: 8 }]}>Loading…</Text> : rows.length === 0 ? (
        <EmptyStateMobile compact icon="People" tone="teal" title="No members found" />
      ) : rows.map((m) => {
        const [label, tone] = MEMBER[m.status] || [m.status, ''];
        return (
          <View key={m.user_id} style={[s.row, { flexDirection: 'column', gap: 2 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[s.strong, { flex: 1 }]}>{m.nickname}<Text style={s.muted}> · {m.full_name}</Text></Text>
              <Pill tone={tone}>{label}</Pill>
            </View>
            <Text style={s.muted}>
              {String(m.role || '').toLowerCase() === 'patient' ? 'Medical patient' : 'Therapy client'} · joined {when(m.joined_at)} · {n(m.posts)} posts
              {n(m.taken_down) ? ` · ${m.taken_down} taken down` : ''}{n(m.open_reports) ? ` · ${m.open_reports} open reports` : ''}
              {m.status === 'muted' && m.muted_until ? ` · paused until ${when(m.muted_until)}` : ''}
            </Text>
            <View style={[s.chips, { marginTop: 2 }]}>
              {m.status === 'active' ? <TouchableOpacity onPress={() => act(m.user_id, 'mute', `${m.nickname} paused for 7 days.`)}><Text style={[s.link, { color: accent }]}>Pause 7 days</Text></TouchableOpacity> : null}
              {m.status === 'muted' ? <TouchableOpacity onPress={() => act(m.user_id, 'unmute', `${m.nickname} can post again.`)}><Text style={[s.link, { color: accent }]}>Un-pause</Text></TouchableOpacity> : null}
              {m.status !== 'banned'
                ? <TouchableOpacity onPress={() => act(m.user_id, 'ban', `${m.nickname} removed from the group.`)}><Text style={[s.link, { color: '#b91c1c' }]}>Remove</Text></TouchableOpacity>
                : <TouchableOpacity onPress={() => act(m.user_id, 'reinstate', `${m.nickname} reinstated.`)}><Text style={[s.link, { color: accent }]}>Reinstate</Text></TouchableOpacity>}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Announce({ group, accent, onDone }) {
  const [body, setBody] = useState('');
  const [pin, setPin] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async () => {
    setBusy(true); setError('');
    try {
      const r = await api(`/api/v1/community/moderation/groups/${group.id}/announcements`, { method: 'POST', body: { body, pin } });
      setBody('');
      onDone(`Announcement posted${pin ? ' and pinned' : ''}. ${r.told} member${r.told === 1 ? '' : 's'} notified.`);
    } catch (e) { setError(e?.message || 'Could not post.'); }
    finally { setBusy(false); }
  };
  const ok = !busy && body.trim().length >= 5;
  return (
    <View style={s.card}>
      <Text style={s.title}>Post an announcement</Text>
      <Text style={s.muted}>A welcome, a reminder of the rules, or news. It appears from “Moderator” and every member is notified.</Text>
      <TextInput style={[s.input, { minHeight: 110, textAlignVertical: 'top' }]} multiline maxLength={4000} value={body} onChangeText={setBody}
        placeholder="Welcome to the group! Please read the rules before your first post…" />
      <TouchableOpacity onPress={() => setPin(!pin)} style={[s.chips, { marginTop: 10 }]} accessibilityRole="checkbox" accessibilityState={{ checked: pin }}>
        <Text style={{ fontSize: 18 }}>{pin ? '☑' : '☐'}</Text>
        <Text style={[s.detail, { marginTop: 0 }]}>Pin it to the top of the group</Text>
      </TouchableOpacity>
      {error ? <Text style={s.err}>{error}</Text> : null}
      <TouchableOpacity style={[s.btn, { backgroundColor: accent }, !ok && { opacity: 0.5 }]} disabled={!ok} onPress={send}>
        <Text style={s.btnText}>{busy ? 'Posting…' : 'Post announcement'}</Text>
      </TouchableOpacity>
    </View>
  );
}

function ReviewQueue({ queue, accent, onDone, onError }) {
  if (!queue) return <Text style={s.muted}>Loading…</Text>;
  const act = async (fn, done) => { onError(''); try { await fn(); onDone(done); } catch (e) { onError(e?.message || 'Could not do that.'); } };
  const moderate = (type, id, action) => act(() => api(`/api/v1/community/moderation/${type}/${id}`, { method: 'POST', body: { action } }), action === 'approve' ? 'Published.' : 'Done.');
  const member = (group, user, action) => act(() => api(`/api/v1/community/moderation/groups/${group}/members/${user}`, { method: 'POST', body: { action, days: 7 } }),
    action === 'ban' ? 'Member removed from the group.' : 'Member paused for 7 days.');
  return (
    <>
      <View style={s.card}>
        <Text style={s.title}>Waiting for review ({queue.held.length})</Text>
        {queue.held.length === 0 ? <EmptyStateMobile compact icon="HealthDataSecurity" tone="emerald" title="Nothing waiting" /> : queue.held.map((h) => (
          <View key={`${h.type}-${h.id}`} style={[s.row, { flexDirection: 'column' }, h.hold_reason === 'safety' && { backgroundColor: '#fef2f2', borderRadius: 8, padding: 8 }]}>
            <Text style={s.strong}>{h.group_name}<Text style={s.muted}> · {h.type} by {h.nickname} · {when(h.created_at)}</Text></Text>
            <View style={s.chips}><Pill tone={h.hold_reason === 'safety' ? 'warn' : 'wait'}>{h.status === 'hidden' ? 'Hidden after reports' : REASON[h.hold_reason] || 'Held'}</Pill></View>
            <Text style={s.detail}>{h.body}</Text>
            <View style={s.chips}>
              <TouchableOpacity onPress={() => moderate(h.type, h.id, 'approve')}><Text style={[s.link, { color: accent }]}>Publish</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => moderate(h.type, h.id, 'remove')}><Text style={[s.link, { color: '#b91c1c' }]}>Remove</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => member(h.group_id, h.author_id, 'mute')}><Text style={[s.link, { color: accent }]}>Pause writer</Text></TouchableOpacity>
            </View>
          </View>
        ))}
      </View>
      <View style={s.card}>
        <Text style={s.title}>Reports ({queue.reports.length})</Text>
        {queue.reports.length === 0 ? <EmptyStateMobile compact icon="CommunityMeeting" tone="teal" title="No open reports" /> : queue.reports.map((r) => (
          <View key={r.id} style={[s.row, { flexDirection: 'column' }, r.reason === 'worrying' && { backgroundColor: '#fef2f2', borderRadius: 8, padding: 8 }]}>
            <Text style={s.strong}>{r.group_name}<Text style={s.muted}> · {r.target_type} · {when(r.created_at)}</Text></Text>
            <View style={s.chips}><Pill tone={r.reason === 'worrying' ? 'warn' : 'wait'}>{r.reason.replace('_', ' ')}</Pill>{r.target_status !== 'visible' ? <Pill tone="muted">now {r.target_status}</Pill> : null}</View>
            <Text style={s.detail}>{r.body}</Text>
            {r.details ? <Text style={s.muted}>“{r.details}”</Text> : null}
            <View style={s.chips}>
              <TouchableOpacity onPress={() => act(() => api(`/api/v1/community/moderation/reports/${r.id}/dismiss`, { method: 'POST', body: {} }), 'Report dismissed.')}><Text style={[s.link, { color: accent }]}>Nothing wrong</Text></TouchableOpacity>
              {r.target_status !== 'visible' ? <TouchableOpacity onPress={() => moderate(r.target_type, r.target_id, 'approve')}><Text style={[s.link, { color: accent }]}>Restore</Text></TouchableOpacity> : null}
              <TouchableOpacity onPress={() => moderate(r.target_type, r.target_id, 'remove')}><Text style={[s.link, { color: '#b91c1c' }]}>Remove</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => member(r.group_id, r.author_id, 'mute')}><Text style={[s.link, { color: accent }]}>Pause writer</Text></TouchableOpacity>
              <TouchableOpacity onPress={() => member(r.group_id, r.author_id, 'ban')}><Text style={[s.link, { color: '#b91c1c' }]}>Remove writer</Text></TouchableOpacity>
            </View>
          </View>
        ))}
      </View>
    </>
  );
}

function ActivityLog({ groupId = null }) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    api(`/api/v1/community/moderation/log${groupId ? `?groupId=${groupId}` : ''}`).then((l) => setRows(Array.isArray(l) ? l : [])).catch(() => setRows([]));
  }, [groupId]);
  return (
    <View style={s.card}>
      {rows === null ? <Text style={s.muted}>Loading…</Text> : rows.length === 0 ? (
        <EmptyStateMobile compact icon="Heartbeat" tone="rose" title="Nothing yet">Moderation actions appear here as they happen.</EmptyStateMobile>
      ) : rows.map((r) => (
        <View key={r.id} style={s.row}>
          <View style={st.dot} />
          <View style={{ flex: 1 }}>
            <Text style={s.detail}>
              <Text style={s.strong}>{r.moderator_name || 'A moderator'}</Text> {ACTION[r.action] || r.action}
              {!groupId ? <> in <Text style={s.strong}>{r.group_name}</Text></> : null}
            </Text>
            {r.target_preview ? <Text style={s.muted} numberOfLines={2}>“{r.target_preview}”</Text> : null}
            {r.note ? <Text style={s.muted}>Note: {r.note}</Text> : null}
            <Text style={[s.muted, { fontSize: 12 }]}>{when(r.created_at)}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const st = StyleSheet.create({
  tabs: { gap: 6, paddingBottom: 12 },
  tab: { borderWidth: 1, borderColor: '#e2e8f0', backgroundColor: '#f1f5f9', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  tabText: { fontWeight: '700', color: '#475569', fontSize: 13.5 },
  pill: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 },
  pillText: { fontSize: 11.5, fontWeight: '700' },
  stats: { flexDirection: 'row', gap: 6, marginTop: 10 },
  stat: { flex: 1, backgroundColor: '#f8fafc', borderRadius: 10, paddingVertical: 7, paddingHorizontal: 8 },
  statNum: { fontSize: 17, fontWeight: '800', color: '#0f172a' },
  statLabel: { fontSize: 11, color: '#64748b' },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#a5b4fc', marginTop: 8 },
});
