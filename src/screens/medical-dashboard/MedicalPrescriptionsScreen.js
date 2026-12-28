import { IconBubbleMobile } from '../../components/EmptyStateMobile';
import { collectAt, allCollected } from '../../utils/pharmacyTransfers';
import { plainWhen, plainFrequency } from '../../utils/doseTimes';
import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, Modal, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api, getStoredUserId } from '../../services/apiClient';
import { fetchClientPrescriptions } from '../../services/doctorDataService';
import { MedicalColors } from '../../constants/colors';
import { useGreen, toGreen, greenTokens } from '../../constants/therapyGreen';
import { patientVisibleNotes } from '../../utils/pharmacyRxNotes';
import PrescriptionCodeCardMobile from '../../components/PrescriptionCodeCardMobile';
import PrescriptionRequestPanelMobile from '../../components/PrescriptionRequestPanelMobile';

const DEFAULT_TRANSFER_APPROVAL_TTL_HOURS = 6;

const MedicalPrescriptionsScreen = () => {
  const green = useGreen();
  const styles = green ? greenStyles : blueStyles;
  const C = green ? GREEN_COLORS : MedicalColors;
  const [prescriptions, setPrescriptions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Completion modal state
  const [completingRx, setCompletingRx] = useState(null); // the rx being completed
  const [showWarning, setShowWarning] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [viewingRx, setViewingRx] = useState(null);
  const [transferActionKey, setTransferActionKey] = useState('');

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const uid = await getStoredUserId();
      if (uid) {
        const rxs = await fetchClientPrescriptions(uid);
        const isTransferRequestExpired = (med) => {
          if (!med || med.drugStatus !== 'transfer_requested' || med.transferRequestStatus !== 'pending_patient') return false;
          const requestedAt = med.transferRequestedAt ? new Date(med.transferRequestedAt).getTime() : NaN;
          if (!Number.isFinite(requestedAt)) return false;
          const ttlHours = Math.max(1, Number(med.transferApprovalTtlHours) || DEFAULT_TRANSFER_APPROVAL_TTL_HOURS);
          const ttlMs = ttlHours * 60 * 60 * 1000;
          return Date.now() - requestedAt > ttlMs;
        };
        const deriveRxStatusFromMeds = (meds = []) => {
          const statuses = meds.map(m => m.drugStatus || 'pending');
          if (statuses.every(s => s === 'available' || s === 'approved_replacement')) return 'ready';
          if (statuses.some(s => ['not_available', 'alternative_suggested', 'transferred', 'transfer_requested'].includes(s))) return 'partially_fulfilled';
          return 'accepted';
        };
        const expiries = rxs
          .filter(rx => (rx.medications || []).some(isTransferRequestExpired))
          .map(async (rx) => {
            const nextMeds = (rx.medications || []).map((m) => (isTransferRequestExpired(m)
              ? {
                ...m,
                drugStatus: 'not_available',
                transferRequestStatus: 'expired',
                transferRequestExpiredAt: new Date().toISOString(),
                transferBranchId: null,
                transferBranchName: null,
                transferBranchAddress: null,
                transferRequestBranchId: null,
                transferRequestBranchName: null,
                transferRequestBranchAddress: null,
              }
              : m));
            await api(`/api/v1/medical/prescriptions/${rx.id}`, { method: 'PATCH', body: { medications: nextMeds, pharmacyStatus: deriveRxStatusFromMeds(nextMeds) } }).catch(() => {});
          });
        if (expiries.length) await Promise.all(expiries);
        setPrescriptions(rxs);
      }
    } catch (err) {
      console.error('Error loading prescriptions:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleTickPress = (rx) => {
    if (rx.status === 'completed') return; // already done
    const meds = Array.isArray(rx.medications) ? rx.medications : [];
    const hasBlockedDrug = meds.some(m => ['pending', 'alternative_suggested', 'not_available'].includes(m.drugStatus || 'pending'));
    if (hasBlockedDrug) {
      Alert.alert(
        'Cannot Mark Completed',
        'Some drugs are still pending, waiting for doctor approval, or not available. Please resolve those statuses first.'
      );
      return;
    }
    setCompletingRx(rx);
    setShowWarning(true);
  };

  const confirmComplete = async () => {
    if (!completingRx) return;
    setUpdating(true);
    try {
      await api(`/api/v1/medical/prescriptions/${completingRx.id}/patient-status`, { method: 'PATCH', body: { status: 'completed' } });
      setPrescriptions(prev =>
        prev.map(r => r.id === completingRx.id ? { ...r, status: 'completed' } : r)
      );
      setShowWarning(false);
      setCompletingRx(null);
      Alert.alert('Marked Complete', 'Your doctor has been notified. Well done for completing your prescription!');
    } catch {
      Alert.alert('Error', 'Could not update prescription. Please try again.');
    } finally {
      setUpdating(false);
    }
  };

  const deriveRxStatusFromMeds = (meds = []) => {
    const statuses = meds.map(m => m.drugStatus || 'pending');
    if (statuses.every(s => s === 'available' || s === 'approved_replacement')) return 'ready';
    if (statuses.some(s => ['not_available', 'alternative_suggested', 'transferred', 'transfer_requested'].includes(s))) return 'partially_fulfilled';
    return 'accepted';
  };

  const resolveTransferRequest = async (rx, medIndex, approve) => {
    const meds = Array.isArray(rx?.medications) ? rx.medications : [];
    const med = meds[medIndex];
    if (!med || med.drugStatus !== 'transfer_requested' || med.transferRequestStatus !== 'pending_patient') return;
    const key = `${rx.id}:${medIndex}:${approve ? 'approve' : 'reject'}`;
    setTransferActionKey(key);
    try {
      // The patient cannot PATCH the prescription itself — that endpoint is limited
      // to doctors/pharmacies, so this used to fail with 403 ("Failed to process
      // transfer decision"). The server applies the transfer state machine after
      // checking the line really is awaiting THIS patient.
      const updated = await api(`/api/v1/medical/prescriptions/${rx.id}/transfer-decision`, {
        method: 'POST',
        body: { medIndex, approve },
      });
      const nextMeds = updated?.medications || meds;
      setPrescriptions(prev => prev.map(p => (p.id === rx.id
        ? { ...p, medications: nextMeds, pharmacyStatus: updated?.pharmacyStatus || deriveRxStatusFromMeds(nextMeds) }
        : p)));
    } catch {
      Alert.alert('Error', 'Failed to process transfer decision. Please try again.');
    } finally {
      setTransferActionKey('');
    }
  };

  if (isLoading) {
    return <View style={styles.loading}><ActivityIndicator size="large" color={C.primary} /></View>;
  }

  const active = prescriptions.filter(r => r.status !== 'completed');
  const completed = prescriptions.filter(r => r.status === 'completed');

  return (
    <>
      <ScrollView
        style={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.primary} />}
      >
        <View style={styles.infoCard}>
          <Ionicons name="medkit" size={28} color={C.primary} />
          <View style={{ flex: 1, marginLeft: 14 }}>
            <Text style={styles.infoTitle}>My Prescriptions</Text>
            <Text style={styles.infoSub}>Tap the tick to mark a prescription as completed</Text>
          </View>
        </View>

        {/* My doctor, request a refill / new prescription, and my requests. */}
        <PrescriptionRequestPanelMobile />

        {prescriptions.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={{ marginBottom: 8 }}><IconBubbleMobile icon="Medicines" tone="emerald" size={44} /></View>
            <Text style={styles.emptyTitle}>No prescriptions yet</Text>
            <Text style={styles.emptySub}>Prescriptions from your doctor will appear here after your consultation.</Text>
          </View>
        ) : (
          <>
            {/* Active prescriptions */}
            {active.length > 0 && (
              <>
                <Text style={styles.sectionLabel}>ACTIVE</Text>
                {active.map(rx => <RxCard key={rx.id} rx={rx} onTick={handleTickPress} onOpen={setViewingRx} onTransferDecision={resolveTransferRequest} transferActionKey={transferActionKey} />)}
              </>
            )}

            {/* Completed prescriptions */}
            {completed.length > 0 && (
              <>
                <Text style={[styles.sectionLabel, { marginTop: 8 }]}>COMPLETED</Text>
                {completed.map(rx => <RxCard key={rx.id} rx={rx} onTick={handleTickPress} onOpen={setViewingRx} onTransferDecision={resolveTransferRequest} transferActionKey={transferActionKey} />)}
              </>
            )}
          </>
        )}

        <View style={{ height: 32 }} />
      </ScrollView>

      {/* Side effects warning / confirmation modal */}
      <Modal visible={showWarning} transparent animationType="fade" onRequestClose={() => { setShowWarning(false); setCompletingRx(null); }}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.warningIcon}>
              <Ionicons name="warning" size={30} color="#f59e0b" />
            </View>
            <Text style={styles.modalTitle}>Mark as Completed?</Text>
            <Text style={styles.modalSub}>
              Before marking <Text style={{ fontWeight: '700' }}>{completingRx?.medication || completingRx?.medications?.[0]?.name || 'this prescription'}</Text> as completed, please confirm:
            </Text>

            <View style={styles.checkList}>
              {[
                'I have taken all doses as prescribed by my doctor.',
                'I did not stop early without medical advice.',
                'I understand stopping a prescription early may reduce effectiveness.',
              ].map((item, i) => (
                <View key={i} style={styles.checkItem}>
                  <Ionicons name="checkmark-circle-outline" size={16} color="#f59e0b" />
                  <Text style={styles.checkText}>{item}</Text>
                </View>
              ))}
            </View>

            <View style={styles.sideEffectNote}>
              <Ionicons name="information-circle-outline" size={15} color="#64748b" />
              <Text style={styles.sideEffectText}>
                If you are experiencing side effects or stopped early, please inform your doctor first.
              </Text>
            </View>

            <View style={styles.modalBtns}>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnCancel]}
                onPress={() => { setShowWarning(false); setCompletingRx(null); }}
              >
                <Text style={styles.modalBtnCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalBtn, styles.modalBtnConfirm, updating && { opacity: 0.6 }]}
                onPress={confirmComplete}
                disabled={updating}
              >
                {updating
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={styles.modalBtnConfirmText}>Yes, Completed</Text>
                }
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!viewingRx} transparent animationType="slide" onRequestClose={() => setViewingRx(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '88%' }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <Text style={styles.modalTitle}>Prescription Details</Text>
              <TouchableOpacity onPress={() => setViewingRx(null)}>
                <Ionicons name="close" size={22} color="#64748b" />
              </TouchableOpacity>
            </View>
            {viewingRx && (
              <ScrollView showsVerticalScrollIndicator={false}>
                <Text style={styles.rxName}>{viewingRx.medication || viewingRx.medications?.[0]?.name || 'Prescription'}</Text>
                <Text style={styles.rxDoctor}>Dr. {viewingRx.doctorName || 'Doctor'}</Text>
                <Text style={styles.rxDiagnosis}>Diagnosis: {viewingRx.diagnosis || '—'}</Text>
                <Text style={styles.rxDiagnosis}>Date: {viewingRx.date || '—'}</Text>
                {viewingRx.prescriptionRef ? <Text style={styles.rxDiagnosis}>Ref: {viewingRx.prescriptionRef}</Text> : null}
                {(viewingRx.medications || []).map((m, i) => (
                  <View key={i} style={styles.rxDetails}>
                    <Text style={styles.rxDetailLabel}>{m.name || 'Medication'}{m.strength ? ` (${m.strength})` : ''}</Text>
                    <Text style={styles.rxDetailValue}>{[m.dosage, plainFrequency(m.frequency), plainWhen(m), m.duration].filter(Boolean).join(' · ') || '—'}</Text>
                    {m.alternativeSuggested ? (
                      <Text style={m.drugStatus === 'approved_replacement' ? styles.altApproved : styles.altSuggested}>
                        🔁 {m.alternativeSuggested} {m.drugStatus === 'approved_replacement'
                          ? `· Approved · Dr. ${m.approvedByDoctorName || viewingRx.doctorName || 'Doctor'}`
                          : '· Waiting for Approval from your Doctor'}
                        {m.alternativeRationale ? ` · Why: ${m.alternativeRationale}` : ''}
                      </Text>
                    ) : null}
                    {collectAt(m, viewingRx) ? (
                      <Text style={[styles.altApproved, { color: '#0369a1' }]}>
                        Collect {m.name || 'this medicine'} at {collectAt(m, viewingRx)}.
                      </Text>
                    ) : null}
                    {/* Pharmacy notes reach the patient only once the doctor has approved them. */}
                    {patientVisibleNotes(m).map((n, ni) => (
                      <Text key={ni} style={styles.pharmacyNote}>
                        💊 {n.label || 'Pharmacy note'}: {n.note}
                        {n.requiresDoctorApproval
                          ? ` · Approved${n.approvedByDoctorName ? ` · Dr. ${n.approvedByDoctorName}` : ''}`
                          : ''}
                      </Text>
                    ))}
                  </View>
                ))}
                {viewingRx.instructions ? (
                  <View style={styles.rxInstructions}>
                    <Text style={styles.rxDetailLabel}>Instructions</Text>
                    <Text style={styles.rxInstructionsText}>{viewingRx.instructions}</Text>
                  </View>
                ) : null}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
};

const DRUG_STATUS_META = {
  collected:             { icon: '✅', label: 'Collected', color: '#475569', bg: '#f1f5f9' },
  pending:               { icon: '⏳', label: 'Pending',        color: '#d97706', bg: '#fffbeb' },
  available:             { icon: '✅', label: 'Available',      color: '#16a34a', bg: '#f0fdf4' },
  not_available:         { icon: '❌', label: 'Not Available',  color: '#dc2626', bg: '#fff1f2' },
  alternative_suggested: { icon: '🔁', label: 'Alt. Suggested', color: '#7c3aed', bg: '#f5f3ff' },
  approved_replacement:  { icon: '✅', label: 'Approved Alt.',  color: '#16a34a', bg: '#f0fdf4' },
  transferred:           { icon: '↔️', label: 'Transferred',    color: '#0369a1', bg: '#e0f2fe' },
  transfer_requested:    { icon: '🕒', label: 'Awaiting Consent', color: '#0f766e', bg: '#f0fdfa' },
};

const PHARMACY_STATUS_META = {
  sent:                { label: 'Sent to Pharmacy',    color: '#1d4ed8', bg: '#eff6ff' },
  accepted:            { label: 'Processing',          color: '#d97706', bg: '#fffbeb' },
  partially_fulfilled: { label: 'At the pharmacy',   color: '#d97706', bg: '#fffbeb' },
  ready:               { label: 'Ready for Pickup',   color: '#16a34a', bg: '#f0fdf4' },
  delivered:           { label: 'Delivered',           color: '#475569', bg: '#f8fafc' },
};

function RxCard({ rx, onTick, onOpen, onTransferDecision, transferActionKey }) {
  const green = useGreen();
  const styles = green ? greenStyles : blueStyles;
  const C = green ? GREEN_COLORS : MedicalColors;
  const meds = Array.isArray(rx.medications) && rx.medications.length > 0
    ? rx.medications
    : [{ name: rx.medication || rx.medicationName || 'Prescription', dosage: rx.dosage, frequency: rx.frequency, duration: rx.duration }];
  const isDone = rx.status === 'completed';
  const pm = allCollected(rx) ? { label: 'Collected', color: '#475569', bg: '#f8fafc' } : rx.pharmacyStatus ? (PHARMACY_STATUS_META[rx.pharmacyStatus] || null) : null;
  const hasDrugStatuses = meds.some(m => m.drugStatus);

  return (
    <View style={[styles.rxCard, isDone && styles.rxCardDone]}>
      <TouchableOpacity activeOpacity={0.92} onPress={() => onOpen(rx)}>
      <View style={styles.rxCardHeader}>
        <View style={styles.rxIconWrap}>
          <Ionicons name="medkit" size={18} color={isDone ? '#22c55e' : C.success} />
        </View>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={[styles.rxName, isDone && styles.rxNameDone]}>{meds[0]?.name || 'Prescription'}</Text>
          {rx.diagnosis ? <Text style={styles.rxDiagnosis}>Diagnosis: {rx.diagnosis}</Text> : null}
          <Text style={styles.rxDoctor}>Dr. {rx.doctorName || 'Doctor'}</Text>
          {rx.pharmacyName && (
            <Text style={styles.rxPharmacy}>
              🏥 {rx.pharmacyName}{rx.branchName ? ` › ${rx.branchName}` : ''}
            </Text>
          )}
        </View>
        <TouchableOpacity
          style={[styles.tickBtn, isDone && styles.tickBtnDone]}
          onPress={() => onTick(rx)}
          disabled={isDone}
        >
          <Ionicons name={isDone ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={isDone ? '#22c55e' : '#cbd5e1'} />
        </TouchableOpacity>
      </View>

      {/* Pharmacy status banner */}
      {pm && (
        <View style={[styles.pharmacyBanner, { backgroundColor: pm.bg }]}>
          <Text style={[styles.pharmacyBannerText, { color: pm.color }]}>{pm.label}</Text>
          {rx.prescriptionRef && rx.pharmacyStatus === 'ready' && !allCollected(rx) && (
            <Text style={[styles.pharmacyBannerRef, { color: pm.color }]}>Code: {rx.prescriptionRef}</Text>
          )}
        </View>
      )}

      {meds.map((m, i) => {
        const ds = m.drugStatus ? (DRUG_STATUS_META[m.pickupDeliveredAt ? 'collected' : m.drugStatus] || null) : null;
        return (
          <View key={i} style={styles.rxDetails}>
            {i > 0 && <Text style={[styles.rxDetailLabel, { marginBottom: 4 }]}>{m.name}</Text>}
            {m.dosage ? <View style={styles.rxDetailRow}><Text style={styles.rxDetailLabel}>Dosage</Text><Text style={styles.rxDetailValue}>{m.dosage}</Text></View> : null}
            {m.frequency ? <View style={styles.rxDetailRow}><Text style={styles.rxDetailLabel}>Frequency</Text><Text style={styles.rxDetailValue}>{plainFrequency(m.frequency)}</Text></View> : null}
            {plainWhen(m) ? <View style={styles.rxDetailRow}><Text style={styles.rxDetailLabel}>When</Text><Text style={styles.rxDetailValue}>{plainWhen(m)}</Text></View> : null}
            {m.duration ? <View style={styles.rxDetailRow}><Text style={styles.rxDetailLabel}>Duration</Text><Text style={styles.rxDetailValue}>{m.duration}</Text></View> : null}
            {m.quantity ? <View style={styles.rxDetailRow}><Text style={styles.rxDetailLabel}>Quantity</Text><Text style={styles.rxDetailValue}>{m.quantity}{m.quantityUnit ? ` ${m.quantityUnit}` : ''}</Text></View> : null}
            {ds && (
              <View style={[styles.drugStatusPill, { backgroundColor: ds.bg }]}>
                <Text style={[styles.drugStatusPillText, { color: ds.color }]}>{ds.icon} {ds.label}</Text>
              </View>
            )}
            {m.alternativeSuggested && m.drugStatus === 'alternative_suggested' && (
              <Text style={styles.altSuggested}>🔁 Alternative: {m.alternativeSuggested} · Waiting for Approval from your Doctor{m.alternativeRationale ? ` · Why: ${m.alternativeRationale}` : ''}</Text>
            )}
            {m.alternativeSuggested && m.drugStatus === 'approved_replacement' && (
              <Text style={styles.altApproved}>✅ Approved replacement: {m.alternativeSuggested} · Approved · Dr. {m.approvedByDoctorName || rx.doctorName || 'Doctor'}{m.alternativeRationale ? ` · Why: ${m.alternativeRationale}` : ''}</Text>
            )}
            {!!collectAt(m, rx) && (
              <Text style={[styles.altApproved, { color: '#0369a1' }]}>
                Collect {m.name || 'this medicine'} at {collectAt(m, rx)}.
              </Text>
            )}
            {m.transferRequestStatus === 'superseded' && (
              <Text style={[styles.altSuggested, { color: '#b45309' }]}>
                An earlier transfer request for {m.name || 'this drug'} was withdrawn because you responded to a newer one. The pharmacy will follow up if it is still needed.
              </Text>
            )}
            {m.drugStatus === 'transfer_requested' && m.transferRequestStatus === 'pending_patient' && (
              <View style={styles.transferConsentCard}>
                <Text style={styles.transferConsentText}>
                  Transfer request for {m.name || 'this drug'} to {m.transferRequestBranchName || 'another branch'}{m.transferRequestBranchAddress ? ` (${m.transferRequestBranchAddress})` : ''}.
                </Text>
                <View style={styles.transferConsentActions}>
                  <TouchableOpacity
                    style={[styles.transferConsentBtn, styles.transferConsentAgree]}
                    disabled={transferActionKey === `${rx.id}:${i}:approve` || transferActionKey === `${rx.id}:${i}:reject`}
                    onPress={() => onTransferDecision?.(rx, i, true)}
                  >
                    <Text style={styles.transferConsentAgreeText}>I Agree</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.transferConsentBtn, styles.transferConsentReject]}
                    disabled={transferActionKey === `${rx.id}:${i}:approve` || transferActionKey === `${rx.id}:${i}:reject`}
                    onPress={() => onTransferDecision?.(rx, i, false)}
                  >
                    <Text style={styles.transferConsentRejectText}>I Reject</Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        );
      })}

      {rx.instructions ? (
        <View style={styles.rxInstructions}>
          <Text style={styles.rxDetailLabel}>Instructions</Text>
          <Text style={styles.rxInstructionsText}>{rx.instructions}</Text>
        </View>
      ) : null}
      {/* QR + collection code to show at the pharmacy, and what has been dispensed. */}
      {!isDone ? <PrescriptionCodeCardMobile prescription={rx} /> : null}
      {isDone && (
        <View style={styles.completedBanner}>
          <Ionicons name="checkmark-circle" size={14} color="#16a34a" />
          <Text style={styles.completedBannerText}>Prescription completed</Text>
        </View>
      )}
      <Text style={{ marginTop: 8, fontSize: 11, color: '#94a3b8', textAlign: 'right' }}>Tap card for full details</Text>
      </TouchableOpacity>
    </View>
  );
}

const blueStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: MedicalColors.background, padding: 16 },
  loading: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: MedicalColors.background },
  infoCard: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: MedicalColors.primaryLight, padding: 16, borderRadius: 14,
    marginBottom: 20, borderWidth: 1, borderColor: MedicalColors.primary + '30',
  },
  infoTitle: { fontSize: 15, fontWeight: '700', color: MedicalColors.text, marginBottom: 2 },
  infoSub: { fontSize: 12, color: MedicalColors.textSecondary },
  emptyState: { alignItems: 'center', paddingVertical: 60 },
  emptyTitle: { fontSize: 17, fontWeight: '600', color: MedicalColors.text, marginTop: 14 },
  emptySub: { fontSize: 13, color: MedicalColors.textSecondary, textAlign: 'center', marginTop: 6, paddingHorizontal: 24, lineHeight: 19 },
  sectionLabel: { fontSize: 11, fontWeight: '700', color: MedicalColors.textSecondary, letterSpacing: 0.8, marginBottom: 8 },
  rxCard: {
    backgroundColor: MedicalColors.surface, borderRadius: 14, padding: 16, marginBottom: 12,
    borderWidth: 1, borderColor: MedicalColors.border,
  },
  rxCardDone: { opacity: 0.8, borderColor: '#bbf7d0' },
  rxCardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  rxIconWrap: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#f0fdf4', justifyContent: 'center', alignItems: 'center' },
  rxName: { fontSize: 15, fontWeight: '700', color: MedicalColors.text, marginBottom: 2 },
  rxNameDone: { textDecorationLine: 'line-through', color: MedicalColors.textSecondary },
  rxDiagnosis: { fontSize: 11, color: MedicalColors.textSecondary, marginBottom: 1 },
  rxDoctor: { fontSize: 12, color: MedicalColors.textSecondary },
  rxPharmacy: { fontSize: 11, color: '#0891b2', marginTop: 2, fontWeight: '600' },
  pharmacyBanner: { borderRadius: 8, padding: 8, marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  pharmacyBannerText: { fontSize: 12, fontWeight: '700' },
  pharmacyBannerRef: { fontFamily: 'monospace', fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  drugStatusPill: { alignSelf: 'flex-start', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3, marginTop: 4 },
  drugStatusPillText: { fontSize: 11, fontWeight: '700' },
  altSuggested: { fontSize: 11, color: '#7c3aed', fontWeight: '600', marginTop: 3 },
  altApproved: { fontSize: 11, color: '#16a34a', fontWeight: '600', marginTop: 3 },
  pharmacyNote: { fontSize: 11, color: '#475569', fontWeight: '600', marginTop: 3 },
  transferConsentCard: { marginTop: 6, backgroundColor: '#f0fdfa', borderColor: '#99f6e4', borderWidth: 1, borderRadius: 10, padding: 8 },
  transferConsentText: { fontSize: 11, color: '#0f766e', fontWeight: '600' },
  transferConsentActions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  transferConsentBtn: { flex: 1, borderWidth: 1, borderRadius: 8, paddingVertical: 6, alignItems: 'center' },
  transferConsentAgree: { borderColor: '#14b8a6', backgroundColor: '#ccfbf1' },
  transferConsentReject: { borderColor: '#fda4af', backgroundColor: '#fff1f2' },
  transferConsentAgreeText: { color: '#0f766e', fontSize: 11, fontWeight: '700' },
  transferConsentRejectText: { color: '#be123c', fontSize: 11, fontWeight: '700' },
  tickBtn: { padding: 4 },
  tickBtnDone: { opacity: 0.7 },
  rxDetails: { gap: 5, paddingTop: 10, borderTopWidth: 1, borderTopColor: MedicalColors.border },
  rxDetailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rxDetailLabel: { fontSize: 12, fontWeight: '600', color: MedicalColors.textSecondary },
  rxDetailValue: { fontSize: 13, color: MedicalColors.text, fontWeight: '500' },
  rxInstructions: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: MedicalColors.border, gap: 4 },
  rxInstructionsText: { fontSize: 13, color: MedicalColors.textSecondary, lineHeight: 18, marginTop: 2 },
  completedBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#bbf7d0',
  },
  completedBannerText: { fontSize: 12, fontWeight: '600', color: '#16a34a' },
  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalCard: { backgroundColor: '#fff', borderRadius: 20, padding: 24, width: '100%' },
  warningIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#fef3c7', justifyContent: 'center', alignItems: 'center', alignSelf: 'center', marginBottom: 14 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#1e293b', textAlign: 'center', marginBottom: 8 },
  modalSub: { fontSize: 14, color: '#475569', textAlign: 'center', lineHeight: 20, marginBottom: 16 },
  checkList: { gap: 8, marginBottom: 14 },
  checkItem: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  checkText: { flex: 1, fontSize: 13, color: '#475569', lineHeight: 18 },
  sideEffectNote: {
    flexDirection: 'row', gap: 6, alignItems: 'flex-start',
    backgroundColor: '#f8fafc', borderRadius: 10, padding: 12, marginBottom: 20,
  },
  sideEffectText: { flex: 1, fontSize: 12, color: '#64748b', lineHeight: 17 },
  modalBtns: { flexDirection: 'row', gap: 10 },
  modalBtn: { flex: 1, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  modalBtnCancel: { backgroundColor: '#f1f5f9' },
  modalBtnCancelText: { fontSize: 14, fontWeight: '700', color: '#64748b' },
  modalBtnConfirm: { backgroundColor: '#22c55e' },
  modalBtnConfirmText: { fontSize: 14, fontWeight: '700', color: '#fff' },
});
// A therapy client sees these pages in green; medical patients keep the blue.
const greenStyles = toGreen(blueStyles);
const GREEN_COLORS = greenTokens(MedicalColors);


export default MedicalPrescriptionsScreen;
