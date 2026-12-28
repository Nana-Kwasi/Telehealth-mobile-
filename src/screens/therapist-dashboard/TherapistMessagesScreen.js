import { IconBubbleMobile, IonBubble } from '../../components/EmptyStateMobile';
import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Platform,
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../../services/apiClient';
import { useThreadPreviews, previewLine } from '../../hooks/useChatPreviews';
import { TherapistColors } from '../../constants/colors';
import ChatThreadView from '../../components/chat/ChatThreadView';
import { setPresenceOnline, setPresenceOffline, formatLastSeen, findOrCreateThread, sendThreadMessage, threadHasParticipant } from '../../utils/chatUtils';
import TherapistStaffProfileModal from '../../components/therapist/TherapistStaffProfileModal';
import { resolveFileUrl } from '../../utils/mediaUrl';

export default function TherapistMessagesScreen({ profile, navigation }) {
  const [therapists, setTherapists] = useState([]);
  const [selectedTherapist, setSelectedTherapist] = useState(null);
  const [messages, setMessages] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [listTab, setListTab] = useState('clients');
  const [menuTherapistId, setMenuTherapistId] = useState(null);
  const [profileModal, setProfileModal] = useState({ visible: false, user: null, mode: 'view' });
  const [loadingList, setLoadingList] = useState(true);

  const listRef = useRef(null);
  const [myId, setMyId] = React.useState('');
  const [otherPresence, setOtherPresence] = useState({ online: false, lastSeen: null });
  const threadIdRef = useRef(null);
  const { rows, refresh } = useThreadPreviews(myId);
  useEffect(() => navigation?.addListener?.('focus', refresh), [navigation, refresh]);
  const clientChats = rows.filter((r) => r.channel === 'therapy');
  const staffChat = Object.fromEntries(rows.filter((r) => r.channel === 'staff').map((r) => [r.userId, r]));
  const shownClients = clientChats.filter((c) => (c.name || '').toLowerCase().includes(searchQuery.toLowerCase()));
  const unreadBadge = (n) => (n > 0 ? (
    <View accessibilityLabel={`${n} unread`} style={styles.unread}><Text style={styles.unreadText}>{n}</Text></View>
  ) : null);

  const isAdmin = profile?.role === 'admin' || profile?.type === 'Administrator' || profile?.isAdminTherapist === true;

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      const uid = await AsyncStorage.getItem('th.userId');
      if (!uid || cancelled) return;
      setMyId(uid);
      setLoadingList(true);
      try {
        // /admin/users is ADMIN-only — a therapist got 403 here, so the staff list
        // was always empty ("No staff found") while web, which reads /therapists,
        // showed everyone. That endpoint is readable by any signed-in user and is
        // the same source the web staff screen uses.
        const data = await api('/api/v1/therapists');
        const list = (Array.isArray(data) ? data : [])
          .filter((t) => String(t.id) !== String(uid))
          .map((t) => ({
            ...t,
            id: t.id,
            uid: t.id,
            name: t.name || t.fullName || t.displayName || 'Therapist',
          }))
          .sort((a, b) => a.name.localeCompare(b.name));
        if (!cancelled) setTherapists(list);
      } catch (e) {
        console.error('Staff list failed:', e?.message || e);
        if (!cancelled) setTherapists([]);
      }
      setLoadingList(false);
    };
    init();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!selectedTherapist || !myId) { setMessages([]); return; }
    let cancelled = false;
    let pollId;

    const initThread = async () => {
      const threads = await api(`/api/v1/care/chats/threads?userId=${myId}`).catch(() => []);
      // participantA/participantB — a participantIds array is never returned.
      const thread = (Array.isArray(threads) ? threads : []).find(t => threadHasParticipant(t, selectedTherapist.uid));
      threadIdRef.current = thread?.id;

      const poll = async () => {
        if (cancelled || !threadIdRef.current) return;
        try {
          const msgs = await api(`/api/v1/care/chats/threads/${threadIdRef.current}/messages`);
          if (!cancelled) { setMessages(Array.isArray(msgs) ? msgs : []); setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80); }
          // Mark the other party's messages read → blue ticks on their side.
          api(`/api/v1/care/chats/threads/${threadIdRef.current}/read`, { method: 'POST', body: {} }).catch(() => {});
        } catch {}
      };
      poll();
      pollId = setInterval(poll, 15_000);
    };
    initThread();
    // Presence: announce online + watch the other party's status.
    setPresenceOnline(myId);
    const fetchPresence = () => api(`/api/v1/realtime/presence/${selectedTherapist.uid}`)
      .then(p => setOtherPresence(p || { online: false, lastSeen: null })).catch(() => {});
    fetchPresence();
    const presId = setInterval(fetchPresence, 10_000);
    return () => { cancelled = true; clearInterval(pollId); clearInterval(presId); };
  }, [selectedTherapist?.uid, myId]);

  // Upload path for staff-chat attachments. This was called as `staffChatPrefix()`
  // but never defined or imported anywhere, so opening a staff conversation threw
  // "Property 'staffChatPrefix' doesn't exist" before it could render.
  //
  // The leading segment becomes the upload `domain` (a varchar(64) category), so
  // keep it short and stable — the pair id goes in the rest of the path.
  const staffChatPrefix = () => {
    const peerId = selectedTherapist?.uid || selectedTherapist?.id || 'peer';
    const pair = [myId, peerId].filter(Boolean).sort().join('_');
    return `staff-chats/${pair}`;
  };

  const handleStaffSend = async (payload) => {
    if (!selectedTherapist || !myId) return;
    if (!threadIdRef.current) {
      // Therapist-to-therapist conversation → the 'staff' channel.
      const thread = await findOrCreateThread(myId, selectedTherapist.uid, 'staff');
      if (thread?.id) threadIdRef.current = thread.id;
    }
    if (!threadIdRef.current) throw new Error('Could not open the conversation.');
    await sendThreadMessage(threadIdRef.current, myId, payload);
  };

  const filteredTherapists = therapists.filter((t) =>
    (t.name || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const openProfile = (therapist, mode) => {
    setProfileModal({ visible: true, user: therapist, mode });
    setMenuTherapistId(null);
  };

  // ── Chat view ─────────────────────────────────────────────────────────────
  if (selectedTherapist) {
    const chatHeader = (
      <View style={styles.chatHeader}>
        <TouchableOpacity onPress={() => setSelectedTherapist(null)} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color="#0f172a" />
        </TouchableOpacity>
        {selectedTherapist.photoURL ? (
          <Image source={{ uri: resolveFileUrl(selectedTherapist.photoURL)}} style={styles.chatAvatarImg} />
        ) : (
          <View style={styles.chatAvatar}>
            <Text style={styles.chatAvatarText}>{(selectedTherapist.name || '?')[0].toUpperCase()}</Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.chatName} numberOfLines={1}>{selectedTherapist.name}</Text>
          <Text style={[styles.chatRole, otherPresence.online && { color: '#2f7d5f' }]}>
            {otherPresence.online ? '● Online' : (formatLastSeen(otherPresence.lastSeen) || selectedTherapist.type || 'Staff')}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => openProfile(selectedTherapist, isAdmin ? 'manage' : 'view')}
          hitSlop={8}
        >
          <Ionicons name="ellipsis-vertical" size={20} color="#64748b" />
        </TouchableOpacity>
      </View>
    );

    return (
      <>
        <ChatThreadView
          messages={messages}
          myUid={myId}
          onSend={handleStaffSend}
          storagePrefix={staffChatPrefix()}
          accentColor={TherapistColors.primary}
          lightBg={TherapistColors.primaryLight || '#eef2ff'}
          header={chatHeader}
          emptyHint={`Send the first message to ${selectedTherapist.name}`}
          listRef={listRef}
          keyboardVerticalOffset={90}
        />
        <TherapistStaffProfileModal
          visible={profileModal.visible}
          user={profileModal.user}
          mode={profileModal.mode}
          isAdmin={isAdmin}
          onClose={() => setProfileModal({ visible: false, user: null, mode: 'view' })}
        />
      </>
    );
  }

  // ── Staff list ────────────────────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
      <View style={styles.listTop}>
        <Text style={styles.listTitle}>Messages</Text>
        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[styles.tab, listTab === 'clients' && styles.tabActive]}
            onPress={() => setListTab('clients')}
          >
            <Text style={[styles.tabText, listTab === 'clients' && styles.tabTextActive]}>Clients {clientChats.length}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, listTab === 'general' && styles.tabActive]}
            onPress={() => setListTab('general')}
          >
            <Text style={[styles.tabText, listTab === 'general' && styles.tabTextActive]}>
              Staff {therapists.length}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, listTab === 'archive' && styles.tabActive]}
            onPress={() => setListTab('archive')}
          >
            <Text style={[styles.tabText, listTab === 'archive' && styles.tabTextActive]}>Archive 0</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={18} color="#94a3b8" />
          <TextInput
            style={styles.searchInput}
            placeholder={listTab === 'clients' ? 'Search clients…' : 'Search staff members…'}
            placeholderTextColor="#94a3b8"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>
      </View>

      {loadingList ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={TherapistColors.primary} />
        </View>
      ) : listTab === 'clients' ? (
        <FlatList showsVerticalScrollIndicator={false}
          data={shownClients}
          keyExtractor={(c) => c.userId}
          contentContainerStyle={styles.staffList}
          ListEmptyComponent={(
            <View style={styles.emptyState}>
              <View style={{ marginBottom: 8 }}><IconBubbleMobile icon="People" tone="teal" size={35} /></View>
              <Text style={styles.emptyTitle}>No clients found</Text>
              <Text style={styles.emptySub}>Clients assigned to you will appear here</Text>
            </View>
          )}
          renderItem={({ item: c }) => (
            <TouchableOpacity
              style={styles.staffRow}
              onPress={() => navigation.navigate('TherapistClientChat', { clientId: c.userId, clientName: c.name })}
              activeOpacity={0.85}
            >
              {c.avatarUrl ? (
                <Image source={{ uri: resolveFileUrl(c.avatarUrl) }} style={styles.staffAvatar} />
              ) : (
                <View style={styles.staffAvatarPlaceholder}>
                  <Text style={styles.staffAvatarText}>{(c.name || '?')[0].toUpperCase()}</Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.staffName} numberOfLines={1}>{c.name}</Text>
                <Text style={[styles.staffPreview, c.unread > 0 && { color: '#0f172a', fontWeight: '700' }]} numberOfLines={1}>
                  {c.timestamp ? previewLine(c, myId) : 'Tap to start chatting'}
                </Text>
              </View>
              {unreadBadge(c.unread)}
            </TouchableOpacity>
          )}
        />
      ) : listTab === 'archive' ? (
        <View style={styles.emptyState}>
          <IonBubble name="archive-outline" tone="slate" size={35} />
          <Text style={styles.emptyTitle}>No archived chats</Text>
        </View>
      ) : filteredTherapists.length === 0 ? (
        <View style={styles.emptyState}>
          <View style={{ marginBottom: 8 }}><IconBubbleMobile icon="People" tone="teal" size={35} /></View>
          <Text style={styles.emptyTitle}>No staff found</Text>
          <Text style={styles.emptySub}>Try a different search term</Text>
        </View>
      ) : (
        <FlatList showsVerticalScrollIndicator={false}
          data={filteredTherapists}
          keyExtractor={(t) => t.id}
          contentContainerStyle={styles.staffList}
          renderItem={({ item: therapist }) => (
            <TouchableOpacity
              style={styles.staffRow}
              onPress={() => { setSelectedTherapist(therapist); setMenuTherapistId(null); }}
              activeOpacity={0.85}
            >
              {therapist.photoURL ? (
                <Image source={{ uri: resolveFileUrl(therapist.photoURL)}} style={styles.staffAvatar} />
              ) : (
                <View style={styles.staffAvatarPlaceholder}>
                  <Text style={styles.staffAvatarText}>{(therapist.name || '?')[0].toUpperCase()}</Text>
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.staffName} numberOfLines={1}>{therapist.name}</Text>
                <Text style={styles.staffPreview} numberOfLines={1}>
                  {staffChat[therapist.id]?.timestamp ? previewLine(staffChat[therapist.id], myId) : 'Tap to start chatting'}
                </Text>
              </View>
              {unreadBadge(staffChat[therapist.id]?.unread)}
              <TouchableOpacity
                style={styles.moreBtn}
                onPress={() => setMenuTherapistId(menuTherapistId === therapist.id ? null : therapist.id)}
                hitSlop={8}
              >
                <Ionicons name="ellipsis-vertical" size={18} color="#94a3b8" />
              </TouchableOpacity>
              {menuTherapistId === therapist.id ? (
                <View style={styles.dropdown}>
                  {isAdmin ? (
                    <TouchableOpacity style={styles.dropdownItem} onPress={() => openProfile(therapist, 'manage')}>
                      <Text style={styles.dropdownText}>Manage user</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity style={styles.dropdownItem} onPress={() => openProfile(therapist, 'view')}>
                      <Text style={styles.dropdownText}>View profile</Text>
                    </TouchableOpacity>
                  )}
                </View>
              ) : null}
            </TouchableOpacity>
          )}
        />
      )}

      <TherapistStaffProfileModal
        visible={profileModal.visible}
        user={profileModal.user}
        mode={profileModal.mode}
        isAdmin={isAdmin}
        onClose={() => setProfileModal({ visible: false, user: null, mode: 'view' })}
      />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: 'rgba(255,255,255,0.72)' },
  listTop: {
    backgroundColor: 'rgba(255,255,255,0.72)',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  listTitle: { fontSize: 22, fontWeight: '800', color: '#0d0d0d', marginTop: 4, marginBottom: 12 },
  tabRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  tab: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, backgroundColor: 'rgba(95,84,214,0.07)' },
  tabActive: { backgroundColor: '#eef2ff' },
  tabText: { fontSize: 13, fontWeight: '600', color: '#0d0d0d' },
  tabTextActive: { color: TherapistColors.primary, fontWeight: '700' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    // White, not transparent: over the tinted ground a clear field with a
    // hairline border read as decoration rather than something to type in.
    backgroundColor: '#ffffff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  searchInput: { flex: 1, fontSize: 15, color: '#0d0d0d', paddingVertical: 0,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: 'rgba(16,16,16,0.16)',
  },
  loadingWrap: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  staffList: { padding: 16, paddingBottom: 28 },
  staffRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    position: 'relative',
  },
  staffAvatar: { width: 48, height: 48, borderRadius: 14 },
  staffAvatarPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: TherapistColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  staffAvatarText: { fontSize: 18, fontWeight: '800', color: '#0d0d0d' },
  staffName: { fontSize: 15, fontWeight: '700', color: '#0d0d0d' },
  unread: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, marginRight: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: '#15803d' },
  unreadText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  staffPreview: { fontSize: 12, color: '#3d3d3d', marginTop: 2 },
  moreBtn: { padding: 4 },
  dropdown: {
    position: 'absolute',
    right: 12,
    top: 48,
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    zIndex: 10,
    minWidth: 140,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
      android: { elevation: 4 },
    }),
  },
  dropdownItem: { paddingHorizontal: 14, paddingVertical: 12 },
  dropdownText: { fontSize: 14, fontWeight: '600', color: '#0d0d0d' },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 32 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#0d0d0d' },
  emptySub: { fontSize: 13, color: '#3d3d3d' },

  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  backBtn: { padding: 4 },
  chatAvatar: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: TherapistColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatAvatarImg: { width: 42, height: 42, borderRadius: 12 },
  chatAvatarText: { color: '#ffffff', fontWeight: '800', fontSize: 16 },
  chatName: { fontSize: 16, fontWeight: '700', color: '#0d0d0d' },
  chatRole: { fontSize: 12, color: '#0d0d0d', marginTop: 1 },
  chatMessages: { padding: 16, paddingBottom: 8, flexGrow: 1 },
  emptyChat: { alignItems: 'center', paddingTop: 48, gap: 8 },
  emptyChatEmoji: { fontSize: 40 },
  emptyChatTitle: { fontSize: 16, fontWeight: '700', color: '#0d0d0d' },
  emptyChatSub: { fontSize: 13, color: '#3d3d3d', textAlign: 'center', paddingHorizontal: 24 },
  msgRow: { flexDirection: 'row', marginBottom: 12, alignItems: 'flex-end', gap: 8, maxWidth: '88%' },
  msgRowMine: { alignSelf: 'flex-end' },
  msgRowOther: { alignSelf: 'flex-start' },
  msgAvatar: { width: 28, height: 28, borderRadius: 14 },
  msgAvatarPlaceholder: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: TherapistColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  msgAvatarText: { color: '#0d0d0d', fontSize: 12, fontWeight: '700' },
  msgBubble: { borderRadius: 16, paddingHorizontal: 12, paddingVertical: 10, maxWidth: '100%' },
  msgBubbleMine: { backgroundColor: TherapistColors.primary },
  msgBubbleOther: { backgroundColor: 'rgba(255,255,255,0.72)', borderWidth: 1, borderColor: '#e8ecf2' },
  msgText: { fontSize: 15, lineHeight: 21, color: '#0d0d0d' },
  msgTextMine: { color: '#0d0d0d' },
  msgTime: { fontSize: 10, color: '#3d3d3d', marginTop: 4 },
  msgTimeMine: { color: '#0d0d0d' },
  msgImage: { width: 200, height: 150, borderRadius: 10 },
  emojiBar: { maxHeight: 48, backgroundColor: 'rgba(255,255,255,0.72)', borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  emojiBarContent: { paddingHorizontal: 8, paddingVertical: 8, gap: 4 },
  emojiBtn: { paddingHorizontal: 6 },
  emojiChar: { fontSize: 24 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    padding: 10,
    backgroundColor: '#ffffff',
    borderTopWidth: 1,
    borderTopColor: '#e2e8f0',
    borderWidth: 1,
    borderColor: 'rgba(16,16,16,0.16)',
  },
  inputIconBtn: { padding: 8, justifyContent: 'center',
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: 'rgba(16,16,16,0.16)',
  },
  recordingBtn: { backgroundColor: '#fef2f2', borderRadius: 8 },
  msgInput: {
    flex: 1,
    backgroundColor: 'transparent',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(16,16,16,0.16)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 15,
    color: '#0d0d0d',
    maxHeight: 96,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: TherapistColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { backgroundColor: '#cbd5e1' },
});
