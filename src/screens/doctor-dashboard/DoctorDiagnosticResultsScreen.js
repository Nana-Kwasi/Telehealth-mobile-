import useTherapistGround from '../../hooks/useTherapistGround';
import { IconBubbleMobile } from '../../components/EmptyStateMobile';
import React, { useState, useCallback, useLayoutEffect, useMemo,useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  ScrollView,
  TextInput,
  Alert,
  RefreshControl,
  Linking,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import LabValuesMobile from '../../components/LabValuesMobile';
import DiagnosticCodeCardMobile from '../../components/DiagnosticCodeCardMobile';
import { api, getStoredUserId } from '../../services/apiClient';
import { DoctorColors as C } from '../../constants/colors';
import { formatDate, formatDateTime, dateMillis } from '../../utils/dateDisplay';

const TYPE_ICONS = { lab: 'flask-outline', scan: 'scan-outline' };
const TYPE_COLORS = { lab: '#065f46', scan: '#4c1d95' };

const ORDER_STATUS_LABEL = {
  pending: 'Ordered — awaiting center',
  in_progress: 'In progress at center',
  completed: 'Completed',
};

function normStatus(s) {
  return String(s || 'pending').toLowerCase();
}

// The REST entity spells these differently from the Firestore documents these
// screens were written against. Reading the old names gave blank Refs, missing
// download links, "Unknown" upload times and a literal "Center" for the centre.
const rowDate   = (r) => r.uploadedAt || r.createdAt || r.updatedAt;
const rowRef    = (r) => r.resultRef || r.orderCode || r.orderId || '';
const rowFile   = (r) => r.fileUrl || r.resultFileUrl || r.reportUrl || '';
const rowCenter = (r) => r.centerName || r.branchName || r.uploaderName || '';

export default function DoctorDiagnosticResultsScreen() {
  const ground = useTherapistGround();
  const navigation = useNavigation();
  const route = useRoute();
  // The therapist drawer reuses this screen; its order screen has its own name.
  const isTherapist = route?.name === 'TherapistDiagnosticResults';
  const [orders, setOrders] = useState([]);
  const [results, setResults] = useState([]);
  const [drafts, setDrafts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selected, setSelected] = useState(null);
  const [doctorNote, setDoctorNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [filter, setFilter] = useState('All');

  const [doctorId, setDoctorId] = useState(null);
  useEffect(() => { getStoredUserId().then(setDoctorId); }, []);

  const goOrderLabScan = useCallback(() => {
    navigation.getParent()?.navigate(isTherapist ? 'TherapistDiagnosticOrder' : 'DoctorDiagnosticOrder');
  }, [navigation, isTherapist]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <TouchableOpacity onPress={goOrderLabScan} style={{ marginRight: 14 }} accessibilityRole="button" accessibilityLabel="Order lab or scan">
          <Ionicons name="add-circle-outline" size={28} color="#fff" />
        </TouchableOpacity>
      ),
    });
  }, [navigation, goOrderLabScan]);

  const loadAll = async () => {
    if (!doctorId) return;
    try {
      const [ordList, resList, draftList] = await Promise.all([
        api(`/api/v1/diagnostics/operations/orders?doctorId=${doctorId}`).catch(() => []),
        api(`/api/v1/diagnostics/operations/results-query?doctorId=${doctorId}`).catch(() => []),
        api(`/api/v1/doctors/${doctorId}/diagnostic-drafts`).catch(() => []),
      ]);
      setOrders((ordList || []).sort((a, b) => dateMillis(rowDate(b)) - dateMillis(rowDate(a))));
      setResults((resList || []).sort((a, b) => dateMillis(rowDate(b)) - dateMillis(rowDate(a))));
      setDrafts((draftList || []).sort((a, b) => dateMillis(b.updatedAt || b.createdAt) - dateMillis(a.updatedAt || a.createdAt)));
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => {
    loadAll();
  }, [doctorId]));

  const mergedRows = useMemo(() => {
    if (filter === 'Draft') return [];
    const resultOrderIds = new Set(results.map(r => r.orderId).filter(Boolean));
    const orderRows = orders
      .filter(o => !resultOrderIds.has(o.id))
      .map(o => ({
        kind: 'order',
        sortAt: dateMillis(rowDate(o)),
        rowKey: `o-${o.id}`,
        ...o,
      }));
    const resultRows = results.map(r => ({
      kind: 'result',
      sortAt: dateMillis(rowDate(r)),
      rowKey: `r-${r.id}`,
      ...r,
    }));
    let merged = [...orderRows, ...resultRows].sort((a, b) => b.sortAt - a.sortAt);
    const rowKind = (r) => String(r.type || r.centerType || r.diagnosticType || '').toLowerCase();
    if (filter === 'Ready') {
      // Only diagnostics whose centre has uploaded findings.
      merged = merged.filter(r => r.kind === 'result');
    } else if (filter === 'Lab') {
      merged = merged.filter(r => rowKind(r) === 'lab');
    } else if (filter === 'Scan') {
      merged = merged.filter(r => rowKind(r) === 'scan');
    }
    return merged;
  }, [orders, results, filter]);

  const listData =
    filter === 'Draft'
      ? drafts.map((d) => ({ kind: 'draft', rowKey: `d-${d.id}`, ...d }))
      : mergedRows;

  const handleSaveNote = async () => {
    if (!doctorNote.trim() || selected?.kind !== 'result') return;
    setSavingNote(true);
    try {
      await api(`/api/v1/diagnostics/operations/results/${selected.id}`, {
        method: 'PATCH',
        body: { doctorNote: doctorNote.trim() },
      });
      setSelected(prev => (prev ? { ...prev, doctorNote: doctorNote.trim() } : null));
      Alert.alert('Saved', 'Your note has been added to the result.');
    } catch (e) {
      Alert.alert('Error', 'Failed to save note.');
    } finally {
      setSavingNote(false);
    }
  };

  // Patients never see a result until the ordering doctor shares it. The note in
  // the box (if any) is saved and shared with it; the patient is notified.
  const doShare = async () => {
    setSharing(true);
    try {
      const saved = await api(`/api/v1/diagnostics/operations/results/${selected.id}/share`, {
        method: 'POST', body: { doctorNote: doctorNote.trim() || null },
      });
      const patch = { releasedToPatient: true, doctorNote: saved?.doctorNote ?? selected.doctorNote };
      setSelected(prev => (prev ? { ...prev, ...patch } : null));
      setResults(prev => prev.map(r => (r.id === selected.id ? { ...r, ...patch } : r)));
      Alert.alert('Shared', 'The patient has been notified and can now see this result.');
    } catch (e) {
      Alert.alert('Error', e?.message || 'Could not share the result.');
    } finally {
      setSharing(false);
    }
  };

  const handleShare = () => {
    if (selected?.kind !== 'result' || selected?.releasedToPatient) return;
    Alert.alert('Share with patient?', `${selected.patientName || 'The patient'} will be notified and can then see this result and your note.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Share', onPress: doShare },
    ]);
  };

  const openRow = (row) => {
    if (row.kind === 'draft') {
      navigation.getParent()?.navigate('DoctorDiagnosticDraftDetail', { draftId: row.id });
      return;
    }
    setSelected(row);
    setDoctorNote(row.kind === 'result' ? (row.doctorNote || '') : '');
  };

  const renderItem = ({ item }) => {
    if (item.kind === 'draft') {
      const color = TYPE_COLORS[item.orderType] || C.primary;
      const icon = TYPE_ICONS[item.orderType] || 'document-outline';
      return (
        <TouchableOpacity style={styles.card} onPress={() => openRow(item)}>
          <View style={styles.cardHeader}>
            <View style={[styles.typeChip, { backgroundColor: '#f1f5f9' }]}>
              <Ionicons name={icon} size={14} color={color} />
              <Text style={[styles.typeText, { color }]}>{item.orderType?.toUpperCase()} · Draft</Text>
            </View>
          </View>
          <Text style={styles.testType}>{item.testType}</Text>
          <Text style={styles.ref}>{item.patientName}</Text>
          <Text style={styles.date}>Tap to review, submit, or delete</Text>
        </TouchableOpacity>
      );
    }

    if (item.kind === 'order') {
      const t = item.type || item.centerType || 'lab';
      const color = TYPE_COLORS[t] || C.primary;
      const icon = TYPE_ICONS[t] || 'document-outline';
      const st = normStatus(item.status);
      const statusLabel = ORDER_STATUS_LABEL[st] || item.status || 'Ordered';
      return (
        <TouchableOpacity style={styles.card} onPress={() => openRow(item)}>
          <View style={styles.cardHeader}>
            <View style={[styles.typeChip, { backgroundColor: t === 'lab' ? '#d1fae5' : '#ede9fe' }]}>
              <Ionicons name={icon} size={14} color={color} />
              <Text style={[styles.typeText, { color }]}>{t.toUpperCase()} · Order</Text>
            </View>
            <View style={styles.pendingBadge}>
              <Text style={styles.pendingText}>{statusLabel}</Text>
            </View>
          </View>
          <Text style={styles.testType}>{item.testType}</Text>
          <Text style={styles.ref}>{item.patientName} · {item.branchName || item.centerName}</Text>
          <Text style={styles.date}>{formatDate(rowDate(item), '')}</Text>
        </TouchableOpacity>
      );
    }

    const color = TYPE_COLORS[item.type] || C.primary;
    const icon = TYPE_ICONS[item.type] || 'document-outline';
    return (
      <TouchableOpacity style={styles.card} onPress={() => openRow(item)}>
        <View style={styles.cardHeader}>
          <View style={[styles.typeChip, { backgroundColor: item.type === 'lab' ? '#d1fae5' : '#ede9fe' }]}>
            <Ionicons name={icon} size={14} color={color} />
            <Text style={[styles.typeText, { color }]}>{item.type?.toUpperCase()}</Text>
          </View>
          <View style={[styles.newBadge, item.critical && { backgroundColor: '#dc2626' }]}>
            <Text style={[styles.newText, item.critical && { color: '#fff' }]}>{item.critical ? 'Critical' : 'Result Ready'}</Text>
          </View>
        </View>
        <Text style={styles.testType}>{item.testType}</Text>
        <Text style={styles.ref}>{[item.patientName, rowCenter(item)].filter(Boolean).join(' · ')}</Text>
        {rowFile(item) ? (
          <TouchableOpacity
            style={styles.downloadRow}
            onPress={() => Linking.openURL(rowFile(item))}
          >
            <Ionicons name="download-outline" size={16} color="#1d4ed8" />
            <Text style={styles.downloadText}>{item.fileName || 'Download attachment'}</Text>
          </TouchableOpacity>
        ) : item.fileName ? (
          <View style={styles.fileRow}>
            <Ionicons name="document-outline" size={14} color={C.textSecondary} />
            <Text style={styles.fileName}>{item.fileName}</Text>
          </View>
        ) : null}
        <Text style={styles.date}>{formatDate(rowDate(item), 'Recently')}</Text>
      </TouchableOpacity>
    );
  };

  const emptyCopy =
    filter === 'Draft'
      ? { title: 'No drafts', sub: 'Save an order as draft from Order Lab / Scan when reviewing the summary.' }
      : filter === 'Ready'
        ? { title: 'No results ready yet', sub: 'A diagnostic moves here as soon as the lab or scan centre uploads its findings.' }
        : { title: 'No orders or results yet', sub: 'Submitted orders appear here immediately. Result files appear after the center uploads findings.' };

  return (
    <View style={[styles.container, ground]}>
      <View style={styles.orderBanner}>
        <Text style={styles.orderBannerText}>Need a new test or imaging order?</Text>
        <TouchableOpacity style={styles.orderBannerBtn} onPress={goOrderLabScan} activeOpacity={0.85}>
          <Ionicons name="add-circle" size={18} color="#fff" />
          <Text style={styles.orderBannerBtnText}>Order lab / scan</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.filterRow}>
        {['All', 'Ready', 'Lab', 'Scan', 'Draft'].map(f => (
          <TouchableOpacity key={f} style={[styles.filterBtn, filter === f && styles.filterBtnActive]} onPress={() => setFilter(f)}>
            <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>{f}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator color={C.primary} style={{ margin: 32 }} />
      ) : (
        <FlatList showsVerticalScrollIndicator={false}
          data={listData}
          keyExtractor={i => i.rowKey || i.id}
          renderItem={renderItem}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadAll(); }} tintColor={C.primary} />}
          ListEmptyComponent={
            <View style={styles.empty}>
              <View style={{ marginBottom: 8 }}><IconBubbleMobile icon="MicroscopeWithSpecimen" tone="violet" size={40} /></View>
              <Text style={styles.emptyText}>{emptyCopy.title}</Text>
              <Text style={styles.emptySub}>{emptyCopy.sub}</Text>
              {filter !== 'Draft' && (
                <TouchableOpacity style={styles.emptyCta} onPress={goOrderLabScan} activeOpacity={0.85}>
                  <Ionicons name="flask-outline" size={18} color="#065f46" />
                  <Text style={styles.emptyCtaText}>Order lab / scan</Text>
                </TouchableOpacity>
              )}
            </View>
          }
          contentContainerStyle={{ padding: 16, flexGrow: 1 }}
        />
      )}

      <Modal visible={!!selected && selected.kind !== 'draft'} transparent animationType="slide">
        <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {selected?.kind === 'order' ? 'Order detail' : 'Result detail'}
              </Text>
              <TouchableOpacity onPress={() => setSelected(null)}>
                <Ionicons name="close" size={24} color={C.text} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {selected?.kind === 'order' && (
                <>
                  <View style={styles.detailRow}><Text style={styles.detailLabel}>Type</Text><Text style={styles.detailValue}>{(selected.type || selected.centerType || '').toUpperCase()}</Text></View>
                  <View style={styles.detailRow}><Text style={styles.detailLabel}>Test</Text><Text style={styles.detailValue}>{selected.testType}</Text></View>
                  <View style={styles.detailRow}><Text style={styles.detailLabel}>Patient</Text><Text style={styles.detailValue}>{selected.patientName}</Text></View>
                  <View style={styles.detailRow}><Text style={styles.detailLabel}>Branch</Text><Text style={styles.detailValue}>{selected.branchName || '—'}</Text></View>
                  <View style={styles.detailRow}><Text style={styles.detailLabel}>Order ID</Text><Text style={styles.detailValue}>{selected.orderId || selected.id?.slice(0, 8)}</Text></View>
                  <View style={styles.detailRow}><Text style={styles.detailLabel}>Status</Text><Text style={styles.detailValue}>{normStatus(selected.status)}</Text></View>
                  <View style={[styles.detailRow, { alignItems: 'flex-start' }]}>
                    <Text style={styles.detailLabel}>Notes</Text>
                    <Text style={[styles.detailValue, { flex: 1, lineHeight: 20, textAlign: 'left' }]}>{selected.notes || '—'}</Text>
                  </View>
                  <View style={{ marginTop: 12 }}><DiagnosticCodeCardMobile order={selected} canManage /></View>
                </>
              )}
              {selected?.kind === 'result' && (
                <>
                  <LabValuesMobile result={selected} />
                  <View style={styles.detailRow}><Text style={styles.detailLabel}>Type</Text><Text style={styles.detailValue}>{selected?.type?.toUpperCase()}</Text></View>
                  <View style={styles.detailRow}><Text style={styles.detailLabel}>Test</Text><Text style={styles.detailValue}>{selected?.testType}</Text></View>
                  <View style={styles.detailRow}><Text style={styles.detailLabel}>Ref</Text><Text style={styles.detailValue}>{rowRef(selected || {}) || '—'}</Text></View>
                  {selected?.fileName && (
                    <View style={styles.detailRow}><Text style={styles.detailLabel}>File</Text><Text style={styles.detailValue}>{selected?.fileName}</Text></View>
                  )}
                  {!!rowFile(selected || {}) && (
                    <TouchableOpacity
                      style={styles.modalDownloadBtn}
                      onPress={() => Linking.openURL(rowFile(selected))}
                    >
                      <Ionicons name="download-outline" size={18} color="#fff" />
                      <Text style={styles.modalDownloadBtnText}>Download attachment</Text>
                    </TouchableOpacity>
                  )}
                  <View style={[styles.detailRow, { alignItems: 'flex-start' }]}>
                    <Text style={styles.detailLabel}>Findings</Text>
                    <Text style={[styles.detailValue, { flex: 1, lineHeight: 20, textAlign: 'left' }]}>
                      {selected?.findings || selected?.notes || '—'}
                    </Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Uploaded</Text>
                    <Text style={styles.detailValue}>
                      {formatDateTime(rowDate(selected || {}), 'Unknown')}
                    </Text>
                  </View>
                  <View style={styles.detailRow}><Text style={styles.detailLabel}>Center</Text><Text style={styles.detailValue}>{rowCenter(selected || {}) || '—'}</Text></View>

                  <View style={styles.doctorNoteSection}>
                    <Text style={styles.doctorNoteLabel}>Your Notes</Text>
                    {selected?.doctorNote && (
                      <View style={styles.existingNote}>
                        <Text style={styles.existingNoteText}>{selected.doctorNote}</Text>
                      </View>
                    )}
                    <TextInput
                      style={styles.noteInput}
                      placeholder="Add your clinical notes, treatment decisions…"
                      value={doctorNote}
                      onChangeText={setDoctorNote}
                      multiline
                      numberOfLines={3}
                      textAlignVertical="top"
                    />
                    <TouchableOpacity
                      style={[styles.saveNoteBtn, savingNote && { opacity: 0.6 }]}
                      onPress={handleSaveNote}
                      disabled={savingNote}
                    >
                      <Text style={styles.saveNoteBtnText}>{savingNote ? 'Saving…' : 'Save Note'}</Text>
                    </TouchableOpacity>
                    {selected?.releasedToPatient ? (
                      <Text style={{ marginTop: 10, color: '#15803d', fontWeight: '700', fontSize: 13 }}>✓ Shared with the patient</Text>
                    ) : (
                      <>
                        <TouchableOpacity
                          style={[styles.saveNoteBtn, { marginTop: 10, backgroundColor: '#15803d' }, sharing && { opacity: 0.6 }]}
                          onPress={handleShare}
                          disabled={sharing}
                        >
                          <Text style={styles.saveNoteBtnText}>{sharing ? 'Sharing…' : 'Share with patient'}</Text>
                        </TouchableOpacity>
                        <Text style={{ marginTop: 6, color: '#92400e', fontSize: 12 }}>The patient cannot see this result until you share it.</Text>
                      </>
                    )}
                  </View>
                </>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.background },
  orderBanner: {
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
  },
  orderBannerText: { flex: 1, fontSize: 13, fontWeight: '600', color: '#065f46', minWidth: 160 },
  orderBannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#059669',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  orderBannerBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  filterRow: { flexDirection: 'row', padding: 16, paddingBottom: 8, gap: 8, flexWrap: 'wrap' },
  filterBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0' },
  filterBtnActive: { backgroundColor: C.primary, borderColor: C.primary },
  filterText: { fontSize: 13, color: C.textSecondary, fontWeight: '600' },
  filterTextActive: { color: '#fff' },
  card: { backgroundColor: '#fff', borderRadius: 14, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: '#e2e8f0' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  typeChip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  typeText: { fontSize: 12, fontWeight: '700' },
  newBadge: { backgroundColor: '#fef3c7', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 },
  pendingBadge: { backgroundColor: '#e0f2fe', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 },
  newText: { fontSize: 11, color: '#92400e', fontWeight: '700' },
  pendingText: { fontSize: 11, color: '#0369a1', fontWeight: '700' },
  testType: { fontSize: 16, fontWeight: '700', color: C.text, marginBottom: 2 },
  ref: { fontSize: 12, color: C.textSecondary, marginBottom: 4 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  fileName: { fontSize: 13, color: C.textSecondary },
  downloadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#eff6ff',
    borderRadius: 10,
    alignSelf: 'flex-start',
  },
  downloadText: { fontSize: 13, fontWeight: '700', color: '#1d4ed8' },
  modalDownloadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1d4ed8',
    paddingVertical: 12,
    borderRadius: 10,
    marginBottom: 12,
  },
  modalDownloadBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  date: { fontSize: 11, color: '#94a3b8' },
  empty: { alignItems: 'center', padding: 48 },
  emptyText: { fontSize: 16, fontWeight: '700', color: C.text, marginTop: 12 },
  emptySub: { fontSize: 13, color: C.textSecondary, marginTop: 6, textAlign: 'center', paddingHorizontal: 12 },
  emptyCta: {
    marginTop: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#d1fae5',
    borderWidth: 1,
    borderColor: '#6ee7b7',
  },
  emptyCtaText: { fontSize: 15, fontWeight: '800', color: '#065f46' },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24, paddingBottom: 40, maxHeight: '85%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: C.text },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f1f5f9' },
  detailLabel: { fontSize: 13, color: C.textSecondary, fontWeight: '600', width: 80 },
  detailValue: { fontSize: 14, color: C.text, fontWeight: '600', textAlign: 'right' },
  doctorNoteSection: { marginTop: 20 },
  doctorNoteLabel: { fontSize: 14, fontWeight: '800', color: C.text, marginBottom: 10 },
  existingNote: { backgroundColor: '#f0f9ff', borderRadius: 10, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: '#bae6fd' },
  existingNoteText: { fontSize: 13, color: '#0369a1', lineHeight: 18 },
  noteInput: { borderWidth: 1.5, borderColor: '#e2e8f0', borderRadius: 10, padding: 12, fontSize: 14, color: C.text, height: 80, marginBottom: 10 },
  saveNoteBtn: { backgroundColor: C.primary, borderRadius: 10, padding: 12, alignItems: 'center' },
  saveNoteBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
});
