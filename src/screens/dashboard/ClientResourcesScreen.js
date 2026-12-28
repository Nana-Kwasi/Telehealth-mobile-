import { IconBubbleMobile } from '../../components/EmptyStateMobile';
import DateField from '../../components/provider/DateField';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  ActivityIndicator,
  Alert,
  Linking,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../services/apiClient';
import { getNoteTitle, getNotePreview, getNoteSections } from '../../utils/noteDisplayUtils';
import { hydrateResource } from '../../services/therapistResourcesService';
import ResourceMedia from '../../components/common/ResourceMedia';
import { downloadNotePdf, downloadResourcePdf } from '../../utils/brandedPdf';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCachedClientData } from '../../services/clientDataService';
import { TherapyColors as Colors } from '../../constants/colors';

const ClientResourcesScreen = () => {
  const [resources, setResources] = useState([]);
  const [worksheets, setWorksheets] = useState([]);
  const [notes, setNotes] = useState([]);
  const [filteredItems, setFilteredItems] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('resources');
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [favorites, setFavorites] = useState([]);
  const [showWorksheetModal, setShowWorksheetModal] = useState(false);
  const [selectedWorksheet, setSelectedWorksheet] = useState(null);
  const [worksheetResponses, setWorksheetResponses] = useState({});
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [showResourceModal, setShowResourceModal] = useState(false);
  const [selectedResource, setSelectedResource] = useState(null);
  const [selectedNote, setSelectedNote] = useState(null);
  const [isSubmittingWorksheet, setIsSubmittingWorksheet] = useState(false);

  const categories = [
    { id: 'resources', name: 'Resources', icon: 'book-outline' },
    { id: 'notes', name: 'Notes', icon: 'document-text-outline' },
    { id: 'worksheets', name: 'Worksheets', icon: 'clipboard-outline' }
  ];

  useEffect(() => {
    loadFavorites();
    fetchAssignedResources();
  }, []);

  useEffect(() => {
    filterItems();
  }, [resources, worksheets, notes, searchTerm, selectedCategory]);

  const loadFavorites = async () => {
    try {
      const savedFavorites = await AsyncStorage.getItem('th.resourceFavorites');
      if (savedFavorites) {
        setFavorites(JSON.parse(savedFavorites));
      }
    } catch (error) {
      console.error('Error loading favorites:', error);
    }
  };

  const fetchAssignedResources = async () => {
    try {
      setIsLoading(true);
      const assignedClientId = await AsyncStorage.getItem('th.clientId') || await AsyncStorage.getItem('th.userId');
      if (!assignedClientId) return;

      try {
        // Two different stores feed this tab: the therapist's resource library
        // (/resources — documents, images, audio, video, links) and therapy books.
        // Only books were ever fetched, so nothing a therapist created on the
        // Resources screen reached the client at all. Both are scoped by clientId,
        // which returns shared-with-all plus assigned-to-me.
        const [libraryData] = await Promise.all([
          api(`/api/v1/resources?clientId=${assignedClientId}`).catch(() => []),
        ]);
        const library = (Array.isArray(libraryData) ? libraryData : []).map(hydrateResource);
        // Books are NOT added here. They are loaded below as notes
        // (type:'note', noteType:'therapyBook'), and the Resources tab matches
        // type:'resource' while Notes matches type:'note' — so adding them in both
        // places listed every therapy book twice, once under each tab. The web
        // client shelf keeps books under notes only; this now matches.
        // A resource for "Specific clients" stays with them even if it was also left
        // marked public. `mediaType` keeps what it is (image, audio, video…): `type`
        // becomes the shelf it sits on, and the viewer could no longer display it.
        setResources(library
          .filter((r) => r.targetAudience !== 'specific' || r.assignedClients.map(String).includes(String(assignedClientId)))
          .map((r) => ({ ...r, mediaType: r.type, type: 'resource' })));
      } catch { console.log('Resources query failed'); }

      try {
        const wsData = await api(`/api/v1/therapy-engagement/worksheets?clientId=${assignedClientId}`);
        // Worksheets are saved as 'assigned'; nothing ever writes 'active', so
        // this filter hid every worksheet the therapist assigned. Exclude only
        // what genuinely shouldn't reach a client.
        const ws = (Array.isArray(wsData) ? wsData : []).filter(
          w => !['template', 'archived', 'deleted'].includes(String(w.status || 'assigned').toLowerCase()),
        );
        // The builder's fields/description/instructions round-trip through
        // metadataJson (the table has no columns for them). Without unpacking it
        // `worksheet.fields` was always undefined, so the response modal rendered
        // nothing but a Submit button and the client had no way to answer.
        setWorksheets(ws.map((w) => {
          let meta = {};
          try { meta = w.metadataJson ? JSON.parse(w.metadataJson) : {}; } catch { /* ignore */ }
          return {
            ...meta,
            ...w,
            type: 'worksheet',
            goal: meta.goal || w.title || 'Worksheet',
            description: meta.description || w.prompt || '',
            instructions: meta.instructions || w.prompt || '',
            fields: Array.isArray(meta.fields) ? meta.fields : [],
            // Answers already submitted, and whether the sheet is closed.
            savedResponses: (() => {
              try { return w.latestResponse ? JSON.parse(w.latestResponse) : {}; } catch { return {}; }
            })(),
            // `submitted` and `completed` both mean the client has answered.
            isCompleted: ['completed', 'submitted'].includes(String(w.status || '').toLowerCase()),
          };
        }));
      } catch { console.log('Worksheets query failed'); }

      try {
        const notesData = await api(`/api/v1/clinical-notes?clientId=${assignedClientId}&visibleOnly=true`);
        const booksData = await api(`/api/v1/therapy-books?clientId=${assignedClientId}`);
        // Keep the note's own template type ('soap' / 'progress' / 'risk' / …).
        // Overwriting it with the literal 'clinical' meant NOTE_TYPE_LABELS never
        // matched, so every note — whatever template the therapist chose — was
        // titled "Clinical note" in the list, the viewer and the PDF.
        const notes = (Array.isArray(notesData) ? notesData : []).map(n => ({
          ...n,
          type: 'note',
          noteType: n.noteType || 'note',
        }));
        const books = (Array.isArray(booksData) ? booksData : []).map(b => ({ ...b, type: 'note', noteType: 'therapyBook' }));
        setNotes([...notes, ...books]);
      } catch { console.log('Notes query failed'); }

    } catch (error) {
      console.error('Error fetching resources:', error);
      Alert.alert('Error', 'Failed to load resources. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const filterItems = () => {
    let filtered = [...resources, ...worksheets, ...notes];

    // Filter by search term
    if (searchTerm) {
      filtered = filtered.filter(item =>
        item.title?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.content?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.goal?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.noteContent?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    // Filter by category
    if (selectedCategory === 'resources') {
      filtered = filtered.filter(item => item.type === 'resource' || item.type === 'assigned' || item.type === 'public');
    } else if (selectedCategory === 'notes') {
      filtered = filtered.filter(item => item.type === 'note');
    } else if (selectedCategory === 'worksheets') {
      filtered = filtered.filter(item => item.type === 'worksheet');
    }

    setFilteredItems(filtered);
  };

  const toggleFavorite = async (resourceId) => {
    const newFavorites = favorites.includes(resourceId)
      ? favorites.filter(id => id !== resourceId)
      : [...favorites, resourceId];
    
    setFavorites(newFavorites);
    await AsyncStorage.setItem('th.resourceFavorites', JSON.stringify(newFavorites));
  };

  const handleWorksheetView = (worksheet) => {
    const clientId = getCachedClientData()?.id || '';
    const clientResponse = worksheet.clientResponses?.[clientId];
    
    if (clientResponse && clientResponse.responses) {
      setWorksheetResponses(clientResponse.responses || {});
    } else {
      setWorksheetResponses({});
    }
    
    setSelectedWorksheet(worksheet);
    setShowWorksheetModal(true);
  };

  const [downloadingId, setDownloadingId] = useState(null);

  // Export to a branded PDF and hand it to the system share sheet — that is what
  // "download" means on iOS/Android.
  const handleDownload = async (item) => {
    setDownloadingId(item.id);
    try {
      if (item.type === 'note') await downloadNotePdf(item);
      else await downloadResourcePdf(item);
    } catch (e) {
      Alert.alert('Download failed', e?.message || 'Could not create the PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleNoteView = (note) => {
    setSelectedNote(note);
    setShowNoteModal(true);
  };

  const isWorksheetCompleted = (worksheet) => {
    const clientId = getCachedClientData()?.id || '';
    const clientResponse = worksheet.clientResponses?.[clientId];
    return clientResponse?.status === 'completed' && !clientResponse?.needsToCompleteNewFields;
  };

  const hasNewFields = (worksheet) => {
    const clientId = getCachedClientData()?.id || '';
    const clientResponse = worksheet.clientResponses?.[clientId];
    return clientResponse?.needsToCompleteNewFields === true;
  };

  const handleSubmitWorksheet = async () => {
    try {
      setIsSubmittingWorksheet(true);
      const clientId = await AsyncStorage.getItem('th.clientId') || await AsyncStorage.getItem('th.userId');
      const clientResponse = selectedWorksheet.clientResponses?.[clientId];
      const hasNewFieldsFlag = clientResponse?.needsToCompleteNewFields === true;
      
      const existingResponses = clientResponse?.responses || {};
      const mergedResponses = { ...existingResponses, ...worksheetResponses };
      
      const allFieldsAnswered = selectedWorksheet.fields.every((_, index) => 
        mergedResponses[index] !== undefined && mergedResponses[index] !== ''
      );
      
      await api(`/api/v1/therapy-engagement/worksheets/${selectedWorksheet.id}/submissions`, {
        method: 'POST',
        body: { clientId, response: JSON.stringify(mergedResponses) },
      });
      
      Alert.alert(
        'Success',
        hasNewFieldsFlag ? 'New fields submitted successfully!' : 'Worksheet submitted successfully!'
      );
      setShowWorksheetModal(false);
      setSelectedWorksheet(null);
      setWorksheetResponses({});
      
      fetchAssignedResources();
    } catch (error) {
      console.error('Error submitting worksheet:', error);
      Alert.alert('Error', 'Failed to submit worksheet. Please try again.');
    } finally {
      setIsSubmittingWorksheet(false);
    }
  };

  const formatDate = (date) => {
    if (!date) return '';
    const d = date.toDate ? date.toDate() : new Date(date);
    return d.toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'short', 
      day: 'numeric' 
    });
  };

  const getResourceIcon = (item) => {
    if (item.type === 'worksheet') return 'clipboard-outline';
    if (item.type === 'note') {
      if (item.noteType === 'therapyBook') return 'book-outline';
      return 'document-text-outline';
    }
    return 'book-outline';
  };

  const getResourceTypeColor = (item) => {
    if (item.type === 'note') {
      if (item.noteType === 'therapyBook') return '#0f766e';
      return '#b45309';
    }
    switch (item.type) {
      case 'assigned': return '#3B82F6';
      case 'public': return '#10B981';
      case 'worksheet': return '#0f766e';
      case 'resource': return Colors.primary;
      default: return Colors.textSecondary;
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchAssignedResources();
    setRefreshing(false);
  };

  const renderItem = (item) => {
    const isFavorite = favorites.includes(item.id);
    const iconName = getResourceIcon(item);
    const color = getResourceTypeColor(item);
    const isCompleted = item.type === 'worksheet' && isWorksheetCompleted(item);
    const hasNew = item.type === 'worksheet' && hasNewFields(item);

    return (
      <TouchableOpacity
        key={item.id}
        style={styles.itemCard}
        activeOpacity={0.8}
        onPress={() => {
          if (item.type === 'worksheet') {
            handleWorksheetView(item);
          } else if (item.type === 'note') {
            handleNoteView(item);
          } else {
            // An Alert can't show an image, play audio or open a file — the whole
            // point of a typed resource. Open the detail sheet instead.
            setSelectedResource(item);
            setShowResourceModal(true);
          }
        }}
      >
        <View style={[styles.itemIconContainer, { backgroundColor: `${color}18` }]}>
          <Ionicons name={iconName} size={24} color={color} />
        </View>
        <View style={styles.itemContent}>
          <View style={styles.itemHeader}>
            <Text style={styles.itemTitle} numberOfLines={2}>
              {/* A clinical note has no `title` column — every one of them showed
                  as "Untitled" until you opened it. Fall back to the note's own
                  label (e.g. "SOAP note"). */}
              {item.bookTitle || item.title || item.goal
                || (item.type === 'note' ? getNoteTitle(item) : 'Untitled')}
            </Text>
            <TouchableOpacity
              onPress={(e) => {
                e.stopPropagation();
                toggleFavorite(item.id);
              }}
            >
              <Ionicons
                name={isFavorite ? 'heart' : 'heart-outline'}
                size={20}
                color={isFavorite ? '#EF4444' : Colors.textSecondary}
              />
            </TouchableOpacity>
          </View>
          {/* Same for the preview: notes keep their text in structuredData, so
              `description` alone left the card blank. */}
          {(item.description || (item.type === 'note' ? getNotePreview(item, 90) : '')) ? (
            <Text style={styles.itemDescription} numberOfLines={2}>
              {item.description || getNotePreview(item, 90)}
            </Text>
          ) : null}
          <View style={styles.itemFooter}>
            <View style={[styles.typeBadge, { backgroundColor: `${color}18` }]}>
              <Text style={[styles.typeBadgeText, { color }]}>
                {item.type === 'worksheet' ? 'Worksheet' : 
                 item.type === 'note' ? (item.noteType === 'therapyBook' ? 'Book' : 'Note') : 
                 'Resource'}
              </Text>
            </View>
            {item.createdAt && (
              <Text style={styles.itemDate}>{formatDate(item.createdAt)}</Text>
            )}
            {/* Worksheets are filled in inside the app, so only notes, books and
                resources are downloadable. */}
            {item.type !== 'worksheet' && (
              <TouchableOpacity
                style={styles.downloadBtn}
                disabled={downloadingId === item.id}
                onPress={(e) => {
                  e.stopPropagation();
                  handleDownload(item);
                }}
              >
                {downloadingId === item.id ? (
                  <ActivityIndicator size="small" color={Colors.primary} />
                ) : (
                  <Ionicons name="download-outline" size={18} color={Colors.primary} />
                )}
              </TouchableOpacity>
            )}
          </View>
          {isCompleted && (
            <View style={styles.completedBadge}>
              <Ionicons name="checkmark-circle" size={16} color="#10B981" />
              <Text style={styles.completedText}>Completed</Text>
            </View>
          )}
          {hasNew && (
            <View style={styles.newBadge}>
              <Ionicons name="alert-circle" size={16} color="#F59E0B" />
              <Text style={styles.newText}>New Fields</Text>
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  if (isLoading) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <ActivityIndicator size="large" color={Colors.primary} />
        <Text style={styles.loadingText}>Loading resources...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Search and Categories */}
      <View style={styles.searchContainer}>
        <View style={styles.searchInputContainer}>
          <Ionicons name="search-outline" size={20} color={Colors.textSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder={`Search ${selectedCategory}`}
            placeholderTextColor={Colors.textSecondary}
            value={searchTerm}
            onChangeText={setSearchTerm}
          />
          {searchTerm.length > 0 && (
            <TouchableOpacity onPress={() => setSearchTerm('')}>
              <Ionicons name="close-circle" size={20} color={Colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={styles.tabs} accessibilityRole="tablist">
        {categories.map((category) => {
          const on = selectedCategory === category.id;
          const count = { resources, notes, worksheets }[category.id].length;
          return (
            <TouchableOpacity
              key={category.id}
              style={[styles.tab, on && styles.tabOn]}
              onPress={() => setSelectedCategory(category.id)}
              activeOpacity={0.8}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${category.name}, ${count}`}
            >
              <Text style={[styles.tabText, on && styles.tabTextOn]} numberOfLines={1}>{category.name}</Text>
              {count > 0 ? (
                <View style={[styles.tabCount, on && styles.tabCountOn]}>
                  <Text style={[styles.tabCountText, on && styles.tabTextOn]}>{count}</Text>
                </View>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Resources List */}
      <ScrollView showsVerticalScrollIndicator={false}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {filteredItems.length === 0 ? (
          <View style={styles.emptyState}>
            <IconBubbleMobile icon="Book" tone="emerald" size={36} />
            <Text style={styles.emptyText}>
              {searchTerm ? 'Nothing found' : `No ${selectedCategory} yet`}
            </Text>
            <Text style={styles.emptySubtext}>
              {searchTerm ? 'Try another word, or look in the other tabs.' : 'What your therapist shares with you will appear here.'}
            </Text>
          </View>
        ) : (
          filteredItems.map(renderItem)
        )}
      </ScrollView>

      {/* Worksheet Modal */}
      <Modal
        visible={showWorksheetModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowWorksheetModal(false)}
      >
        <KeyboardAvoidingView
        style={styles.modalOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
          <View style={styles.modal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {selectedWorksheet?.goal || 'Worksheet'}
              </Text>
              <TouchableOpacity onPress={() => setShowWorksheetModal(false)}>
                <Ionicons name="close" size={24} color={Colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} style={styles.modalContent}>
              {selectedWorksheet?.description && (
                <Text style={styles.worksheetDescription}>
                  {selectedWorksheet.description}
                </Text>
              )}
              {selectedWorksheet?.fields?.map((field, index) => (
                <View key={index} style={styles.fieldContainer}>
                  <Text style={styles.fieldLabel}>
                    {/* The builder stores the label as `name`. */}
                    {field.name || field.label || field.question || `Question ${index + 1}`}
                    {field.required ? ' *' : ''}
                  </Text>
                  {/* Choice fields get tappable options; everything else a text box.
                      Rendering a text box for a dropdown asked the client to guess
                      the therapist's options. */}
                  {/* Every builder type gets its matching control. `date`,
                      `checkbox` and `rating` used to fall through to a plain text
                      box, so a client had to type "yes" for a checkbox and guess a
                      number for a rating. */}
                  {/* A checkbox field carries the therapist's own list of boxes;
                      worksheets authored before that have none and stay the single
                      Yes/No tick they were written as. */}
                  {field.type === 'checkbox'
                    && Array.isArray(field.options)
                    && field.options.filter(Boolean).length > 0 ? (
                    <View style={styles.checkboxGroup}>
                      {field.options.filter(Boolean).map((opt) => {
                        const set = String(worksheetResponses[index] || '').split('|').filter(Boolean);
                        const picked = set.includes(opt);
                        return (
                          <TouchableOpacity
                            key={opt}
                            style={styles.checkboxRow}
                            activeOpacity={0.7}
                            onPress={() => setWorksheetResponses((prev) => {
                              const cur = String(prev[index] || '').split('|').filter(Boolean);
                              const next = cur.includes(opt)
                                ? cur.filter((v) => v !== opt)
                                : [...cur, opt];
                              return { ...prev, [index]: next.join('|') };
                            })}
                          >
                            <Ionicons
                              name={picked ? 'checkbox' : 'square-outline'}
                              size={22}
                              color={picked ? Colors.primary : '#94a3b8'}
                            />
                            <Text style={styles.checkboxLabel}>{opt}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : field.type === 'checkbox' ? (
                    <TouchableOpacity
                      style={styles.checkboxRow}
                      activeOpacity={0.7}
                      onPress={() => setWorksheetResponses((prev) => ({
                        ...prev,
                        [index]: String(prev[index]) === 'true' ? 'false' : 'true',
                      }))}
                    >
                      <Ionicons
                        name={String(worksheetResponses[index]) === 'true' ? 'checkbox' : 'square-outline'}
                        size={22}
                        color={String(worksheetResponses[index]) === 'true' ? Colors.primary : '#94a3b8'}
                      />
                      <Text style={styles.checkboxLabel}>
                        {String(worksheetResponses[index]) === 'true' ? 'Yes' : 'No'}
                      </Text>
                    </TouchableOpacity>
                  ) : field.type === 'rating' ? (
                    <View style={styles.ratingWrap}>
                      {Array.from({ length: Number(field.max) || 10 }, (_, i) => String(i + 1)).map((n) => {
                        const picked = String(worksheetResponses[index]) === n;
                        return (
                          <TouchableOpacity
                            key={n}
                            style={[styles.ratingDot, picked && styles.ratingDotActive]}
                            onPress={() => setWorksheetResponses((prev) => ({ ...prev, [index]: n }))}
                          >
                            <Text style={[styles.ratingDotText, picked && styles.ratingDotTextActive]}>{n}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : ['select', 'radio', 'multiple-choice'].includes(field.type)
                    && Array.isArray(field.options) && field.options.length > 0 ? (
                    <View style={styles.optionWrap}>
                      {field.options.filter(Boolean).map((opt) => {
                        const multi = field.type === 'multiple-choice';
                        const current = worksheetResponses[index];
                        const picked = multi
                          ? String(current || '').split('|').filter(Boolean).includes(opt)
                          : current === opt;
                        return (
                          <TouchableOpacity
                            key={opt}
                            style={[styles.optionChip, picked && styles.optionChipActive]}
                            onPress={() => setWorksheetResponses((prev) => {
                              if (!multi) return { ...prev, [index]: opt };
                              const set = String(prev[index] || '').split('|').filter(Boolean);
                              const next = set.includes(opt)
                                ? set.filter((v) => v !== opt)
                                : [...set, opt];
                              return { ...prev, [index]: next.join('|') };
                            })}
                          >
                            <Text style={[styles.optionChipText, picked && styles.optionChipTextActive]}>
                              {opt}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  ) : field.type === 'date' ? (
                    <DateField style={{}} optional value={worksheetResponses[index] || ''} onChange={(v) => setWorksheetResponses((prev) => ({ ...prev, [index]: v }))} />
                  ) : (
                    <TextInput
                      style={styles.fieldInput}
                      placeholder={
                        field.type === 'number' ? 'Enter a number…'
                          : 'Your answer...'
                      }
                      placeholderTextColor={Colors.textSecondary}
                      value={worksheetResponses[index] || ''}
                      keyboardType={field.type === 'number' ? 'numeric' : 'default'}
                      onChangeText={(text) => {
                        setWorksheetResponses(prev => ({ ...prev, [index]: text }));
                      }}
                      multiline={field.type === 'textarea'}
                      numberOfLines={field.type === 'textarea' ? 4 : 1}
                    />
                  )}
                </View>
              ))}
              {/* Once answered, the worksheet is read-only until the therapist
                  updates it (which reopens it server-side). Without this the
                  client could keep re-submitting the same sheet. */}
              {selectedWorksheet?.isCompleted ? (
                <View style={styles.completedNote}>
                  <Ionicons name="checkmark-circle" size={18} color="#15803d" />
                  <Text style={styles.completedNoteText}>
                    You&apos;ve completed this worksheet. Your therapist will let you know
                    if anything needs updating.
                  </Text>
                </View>
              ) : (
                <TouchableOpacity
                  style={[styles.submitButton, isSubmittingWorksheet && styles.submitButtonDisabled]}
                  onPress={handleSubmitWorksheet}
                  disabled={isSubmittingWorksheet}
                >
                  {isSubmittingWorksheet ? (
                    <ActivityIndicator color={Colors.surface} />
                  ) : (
                    <Text style={styles.submitButtonText}>Submit Worksheet</Text>
                  )}
                </TouchableOpacity>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Resource Modal — shows the attachment itself: image, audio player,
          video, downloadable file or link, depending on the type the therapist
          chose. */}
      <Modal
        visible={showResourceModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowResourceModal(false)}
      >
        <KeyboardAvoidingView
        style={styles.modalOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
          <View style={styles.modal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} numberOfLines={2}>
                {selectedResource?.title || 'Resource'}
              </Text>
              <TouchableOpacity onPress={() => setShowResourceModal(false)}>
                <Ionicons name="close" size={24} color={Colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} style={styles.modalContent}>
              {selectedResource?.description ? (
                <Text style={styles.noteDescription}>{selectedResource.description}</Text>
              ) : null}

              <ResourceMedia resource={selectedResource && { ...selectedResource, type: selectedResource.mediaType }} />

              {selectedResource?.content ? (
                <Text style={styles.noteContent}>{selectedResource.content}</Text>
              ) : null}

              {selectedResource ? (
                <TouchableOpacity
                  style={styles.resourceDownloadBtn}
                  disabled={downloadingId === selectedResource.id}
                  onPress={() => handleDownload(selectedResource)}
                >
                  {downloadingId === selectedResource.id ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <>
                      <Ionicons name="download-outline" size={18} color="#fff" />
                      <Text style={styles.resourceDownloadText}>Download as PDF</Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : null}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Note Modal */}
      <Modal
        visible={showNoteModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowNoteModal(false)}
      >
        <KeyboardAvoidingView
        style={styles.modalOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
          <View style={styles.modal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {/* Name the note by the template the therapist chose ("Progress
                    note", "SOAP note", …) rather than a bare "Note". Books keep
                    their own title. */}
                {selectedNote?.noteType === 'therapyBook'
                  ? (selectedNote?.bookTitle || selectedNote?.title || 'Therapy book')
                  : getNoteTitle(selectedNote || {})}
              </Text>
              <TouchableOpacity onPress={() => setShowNoteModal(false)}>
                <Ionicons name="close" size={24} color={Colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} style={styles.modalContent}>
              {/* Render exactly what the PDF renders. This modal used to show a
                  few hand-picked keys (description / noteContent / content), so a
                  note whose fields live in structuredData displayed a single line
                  while the downloaded copy listed every field properly. */}
              {(() => {
                const secs = getNoteSections(selectedNote || {});
                if (!secs.length) return null;
                return (
                  <View style={{ gap: 14 }}>
                    {secs.map((sec) => (
                      <View key={sec.key}>
                        <Text style={styles.noteFieldLabel}>{sec.label}</Text>
                        <Text style={styles.noteFieldValue}>{sec.value}</Text>
                      </View>
                    ))}
                  </View>
                );
              })()}
              {false && selectedNote?.description && (
                <Text style={styles.noteDescription}>
                  {selectedNote.description}
                </Text>
              )}
              {selectedNote?.noteContent && (
                <Text style={styles.noteContent}>
                  {selectedNote.noteContent}
                </Text>
              )}
              {selectedNote?.chapters && (
                <Text style={styles.noteContent}>
                  {selectedNote.chapters}
                </Text>
              )}
              {/* `content` is the readable body. A book's author / audience /
                  chapters etc. live in metadataJson and are rendered as labelled
                  fields below — dumping the JSON here showed readers a wall of
                  braces and quotes instead of a book. Any legacy row whose content
                  is still a JSON object is routed the same way rather than printed
                  raw. */}
              {(() => {
                const raw = selectedNote?.content;
                const looksJson = typeof raw === 'string' && raw.trim().startsWith('{') && raw.trim().endsWith('}');
                if (raw && !looksJson) {
                  return <Text style={styles.noteContent}>{raw}</Text>;
                }
                return null;
              })()}
              {(() => {
                const source = selectedNote?.metadataJson
                  || (typeof selectedNote?.content === 'string'
                      && selectedNote.content.trim().startsWith('{') ? selectedNote.content : null);
                if (!source) return null;
                let meta = null;
                try { meta = JSON.parse(source); } catch { return null; }
                if (!meta || typeof meta !== 'object') return null;
                const LABELS = {
                  author: 'Author', targetAudience: 'Audience', difficultyLevel: 'Level',
                  estimatedReadingTime: 'Reading time', tableOfContents: 'Contents',
                  chapters: 'Chapters', keyTopics: 'Key topics', exercises: 'Exercises',
                  resources: 'Resources', bibliography: 'Bibliography',
                };
                const rows = Object.entries(LABELS)
                  .filter(([k]) => meta[k] !== undefined && meta[k] !== null && String(meta[k]).trim() !== '')
                  .map(([k, label]) => (
                    <View key={k} style={styles.bookMetaRow}>
                      <Text style={styles.bookMetaLabel}>{label}</Text>
                      <Text style={styles.bookMetaValue}>{String(meta[k])}</Text>
                    </View>
                  ));
                return rows.length ? <View style={styles.bookMetaWrap}>{rows}</View> : null;
              })()}
              {/* Some older notes were saved with the whole note document in
                  `content`, leaving nothing readable once the raw JSON is filtered
                  out. Say so instead of showing an empty sheet. */}
              {(() => {
                const hasDescription = !!selectedNote?.description;
                const hasNoteContent = !!selectedNote?.noteContent;
                const raw = selectedNote?.content;
                const readable = typeof raw === 'string'
                  && raw.trim() !== ''
                  && !(raw.trim().startsWith('{') && raw.trim().endsWith('}'));
                const hasMeta = (() => {
                  const src = selectedNote?.metadataJson;
                  if (!src) return false;
                  try {
                    const m = JSON.parse(src);
                    return m && typeof m === 'object' && Object.keys(m).length > 0;
                  } catch { return false; }
                })();
                if (hasDescription || hasNoteContent || readable || hasMeta) return null;
                return (
                  <Text style={styles.noteEmptyHint}>
                    This note has no readable content. Ask your therapist to re-save it.
                  </Text>
                );
              })()}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  centerContent: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    color: Colors.textSecondary,
    fontSize: 14,
  },
  searchContainer: { paddingHorizontal: 16, paddingTop: 16 },
  searchInputContainer: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 16, borderRadius: 24, backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#dde8e0' },
  searchInput: { flex: 1, fontSize: 15.5, color: Colors.text, paddingVertical: 10 },
  // One white track holding three equal tabs; the chosen one is filled green.
  tabs: { flexDirection: 'row', marginHorizontal: 16, marginTop: 12, padding: 4, borderRadius: 24, backgroundColor: '#ffffff', boxShadow: '0 2px 10px rgba(23,64,42,0.07)' },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 40, borderRadius: 20 },
  tabOn: { backgroundColor: Colors.primary },
  tabText: { fontSize: 14, fontWeight: '600', color: '#4d5f56' },
  tabTextOn: { color: '#ffffff' },
  tabCount: { minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#e9f5ec' },
  tabCountOn: { backgroundColor: 'rgba(255,255,255,0.24)' },
  tabCountText: { fontSize: 11.5, fontWeight: '700', color: Colors.primary },
  scrollView: {
    flex: 1,
  },
  scrollContent: { padding: 16, paddingBottom: 110 },
  emptyState: { marginTop: 8, paddingVertical: 44, paddingHorizontal: 24, alignItems: 'center', borderRadius: 20, backgroundColor: '#ffffff' },
  emptyText: { fontSize: 18, fontWeight: '700', letterSpacing: -0.2, color: '#17302a', marginTop: 16 },
  emptySubtext: { fontSize: 14.5, lineHeight: 21, color: '#5a6b63', marginTop: 6, textAlign: 'center' },
  itemCard: { flexDirection: 'row', backgroundColor: '#ffffff', borderRadius: 20, padding: 16, marginBottom: 12, boxShadow: '0 4px 14px rgba(23,64,42,0.07)' },
  itemIconContainer: { width: 46, height: 46, borderRadius: 23, justifyContent: 'center', alignItems: 'center', marginRight: 14 },
  itemContent: {
    flex: 1,
  },
  itemHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 },
  itemTitle: { fontSize: 16.5, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2, color: '#17302a', flex: 1, marginRight: 10 },
  itemDescription: { fontSize: 14.5, lineHeight: 21, color: '#5a6b63' },
  itemFooter: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  typeBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  typeBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  resourceDownloadBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    marginTop: 20, paddingVertical: 13, borderRadius: 999, backgroundColor: Colors.primary,
  },
  resourceDownloadText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  downloadBtn: { marginLeft: 'auto', width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#e9f5ec' },
  itemDate: { fontSize: 13, color: '#5a6b63' },
  completedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 4,
  },
  completedText: {
    fontSize: 12,
    color: '#2f7d5f',
    fontWeight: '600',
  },
  newBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 4,
  },
  newText: {
    fontSize: 12,
    color: '#734e12',
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modal: {
    backgroundColor: Colors.surface,
    borderRadius: 24,
    width: '90%',
    maxHeight: '90%',
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: Colors.text,
    flex: 1,
  },
  modalContent: {
    padding: 20,
  },
  worksheetDescription: {
    fontSize: 16,
    color: Colors.text,
    marginBottom: 20,
    lineHeight: 24,
  },
  completedNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 14,
    borderRadius: 10,
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
  },
  completedNoteText: { flex: 1, fontSize: 13, color: '#2f7d5f', fontWeight: '600', lineHeight: 18 },
  checkboxGroup: { gap: 2 },
  checkboxRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 },
  checkboxLabel: { fontSize: 15, color: '#0d0d0d', fontWeight: '600' },
  ratingWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  ratingDot: {
    width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: '#e2e8f0',
    alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.72)',
  },
  ratingDotActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  ratingDotText: { fontSize: 14, fontWeight: '700', color: '#0d0d0d' },
  ratingDotTextActive: { color: '#fff' },
  optionWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionChip: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: 'rgba(255,255,255,0.72)',
  },
  optionChipActive: { borderColor: Colors.primary, backgroundColor: '#eef7f1' },
  optionChipText: { fontSize: 14, color: '#0d0d0d', fontWeight: '600' },
  optionChipTextActive: { color: Colors.primary },
  fieldContainer: {
    marginBottom: 20,
  },
  fieldLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: Colors.text,
    marginBottom: 8,
  },
  fieldInput: {
    borderWidth: 2,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: Colors.text,
    minHeight: 100,
    textAlignVertical: 'top',
    backgroundColor: '#ffffff',
  },
  submitButton: {
    backgroundColor: Colors.primary,
    padding: 16,
    borderRadius: 999,
    alignItems: 'center',
    marginTop: 8,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    color: Colors.surface,
    fontSize: 16,
    fontWeight: '700',
  },
  noteDescription: {
    fontSize: 16,
    color: Colors.textSecondary,
    marginBottom: 20,
    lineHeight: 24,
  },
  noteFieldLabel: { fontSize: 11, fontWeight: '700', color: '#3d3d3d', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 4 },
  noteFieldValue: { fontSize: 15, color: '#0d0d0d', lineHeight: 22 },
  noteEmptyHint: { fontSize: 13, color: '#3d3d3d', lineHeight: 19, fontStyle: 'italic' },
  bookMetaWrap: { marginTop: 12, borderTopWidth: 1, borderTopColor: '#f1f5f9', paddingTop: 12, gap: 10 },
  bookMetaRow: { gap: 2 },
  bookMetaLabel: { fontSize: 11, fontWeight: '700', color: '#3d3d3d', textTransform: 'uppercase', letterSpacing: 0.4 },
  bookMetaValue: { fontSize: 14, color: '#0d0d0d', lineHeight: 20 },
  noteContent: {
    fontSize: 16,
    color: Colors.text,
    lineHeight: 24,
  },
});

export default ClientResourcesScreen;
