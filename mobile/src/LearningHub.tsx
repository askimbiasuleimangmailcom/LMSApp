import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Network from 'expo-network';
import * as SecureStore from 'expo-secure-store';
import * as Sharing from 'expo-sharing';
import {
  ApiError,
  apiRequest,
  getApiUrl,
  uploadCourseThumbnail,
  uploadProfilePhoto,
} from './api';
import {
  cacheOfflineValue,
  clearExpiredOfflineData,
  clearOfflineContent,
  clearOfflineCourseData,
  createMutationId,
  getOfflineDraft,
  getOfflineDrafts,
  getOfflineExpiry,
  MAX_LEARNING_FILE_BYTES,
  makeOfflineDirectory,
  queueOfflineDraft,
  readOfflineFile,
  readOfflineValue,
  removeOfflineDraft,
  saveOfflineDraft,
  saveOfflineFile,
  type OfflineDraft,
  type OfflineFile,
} from './offlineStore';
import { syncPendingDrafts } from './offlineSync';
import type { AuthUser } from './types';

type Lesson = {
  _id: string;
  title: string;
  content: string;
  duration: number;
  videoUrl?: string;
  objectives?: string[];
  keyTakeaways?: string[];
  chapterTitle: string;
  subchapterTitle: string;
};

type Course = {
  _id: string;
  title: string;
  description: string;
  thumbnail: string;
  instructor?: { name: string };
  status: string;
  accessType: string;
  priceKes: number;
  subscriptionDays?: number;
  accessExpiresAt?: string | null;
  lessonCount?: number;
  lessons?: Lesson[];
};

type Enrollment = {
  _id: string;
  course: Course | null;
  progress: number;
  hasAccess: boolean;
  accessExpiresAt?: string | null;
};

type Announcement = {
  _id: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  author?: { name: string };
};

type ScheduleEvent = {
  _id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  location: string;
};

type CourseResource = {
  _id: string;
  title: string;
  description: string;
  type: 'file' | 'link';
  url: string;
  downloadUrl: string;
  file?: { originalName?: string };
  course: string;
};

type AssignmentSubmission = {
  _id: string;
  text: string;
  file?: { originalName?: string; storageKey?: string };
  submittedAt?: string;
  gradedAt?: string | null;
  points?: number | null;
  feedback?: string;
};

type Assignment = {
  _id: string;
  title: string;
  instructions: string;
  dueAt: string;
  maxPoints: number;
  submission?: AssignmentSubmission | null;
};

type AssignmentSubmissionRecord = {
  _id: string;
  student?: { name?: string; email?: string };
  textContent?: string;
  points?: number;
  feedback?: string;
  gradedAt?: string | null;
};

type DiscussionPost = {
  _id: string;
  course: string;
  parent: string | { _id: string; content: string } | null;
  content: string;
  author?: { name: string; role: string };
  deletedAt?: string | null;
  createdAt: string;
};

type AdminMetrics = {
  users: {
    total: number;
    active: number;
    suspended: number;
    byRole: Record<string, number>;
  };
  courses: {
    total: number;
    published: number;
    archived: number;
  };
  enrollments: {
    total: number;
  };
};

type AdminUser = {
  _id: string;
  name: string;
  email: string;
  role: 'student' | 'instructor' | 'admin' | 'superadmin';
  isActive: boolean;
};

type CoursePayment = {
  _id: string;
  status: string;
  method?: string;
  checkoutRequestId?: string;
  paymentInstructions?: {
    paybill?: string;
    accountReference?: string;
  };
};

type SchoolSummary = {
  students?: number;
  teachers?: number;
  classes?: number;
  presentToday?: number;
  absentToday?: number;
  collectedKes?: number;
  feesRequiredKes?: number;
  outstandingKes?: number;
  attendanceMarkedToday?: number;
};

type Screen =
  | 'home'
  | 'admin'
  | 'admin-users'
  | 'permissions'
  | 'branding'
  | 'profile'
  | 'security'
  | 'create-course'
  | 'ai'
  | 'school'
  | 'spreadsheets'
  | 'courses'
  | 'announcements'
  | 'create-announcement'
  | 'course'
  | 'resources'
  | 'assignments'
  | 'assignment'
  | 'grades'
  | 'discussions';

type Props = {
  user: AuthUser;
  token: string;
  offlineSession: boolean;
  onSignOut: () => void;
  onUserRefresh: (user: AuthUser) => void;
};

const brand = '#3157d5';
const CACHE_COURSE_LIST_KEY = 'courses:my';
const CACHE_MANAGED_COURSES_KEY = 'courses:managed:1';
const CACHE_ANNOUNCEMENTS_KEY = 'announcements';
const CACHE_ASSIGNMENTS_KEY = (courseId: string) => `assignments:${courseId}`;
const CACHE_COURSE_KEY = (courseId: string) => `course:${courseId}`;
const CACHE_DISCUSSIONS_KEY = (courseId: string) => `discussions:${courseId}`;
const CACHE_PROGRESS_KEY = (courseId: string) => `progress:${courseId}`;
const CACHE_RESOURCES_KEY = (courseId: string) => `resources:${courseId}`;
const CACHE_SCHEDULE_KEY = (courseId: string) => `schedule:${courseId}`;

const displayText = (html: string) => html
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/(p|div|h[1-6]|li|ul|ol)>/gi, '\n')
  .replace(/<[^>]*>/g, '')
  .replace(/&nbsp;/gi, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;|&#x27;/gi, "'");

const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date);
};

function ActionButton({
  title,
  onPress,
  secondary = false,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.secondaryButton,
        (disabled || pressed) && styles.buttonDisabled,
      ]}
    >
      <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{title}</Text>
    </Pressable>
  );
}

export default function LearningHub({
  user,
  token,
  offlineSession,
  onSignOut,
  onUserRefresh,
}: Props) {
  const [screen, setScreen] = useState<Screen>('home');
  const [returnScreen, setReturnScreen] = useState<Screen>('home');
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [managedCourses, setManagedCourses] = useState<Course[]>([]);
  const [catalogCourses, setCatalogCourses] = useState<Course[]>([]);
  const [catalogMode, setCatalogMode] = useState(false);
  const [catalogPage, setCatalogPage] = useState(0);
  const [catalogPages, setCatalogPages] = useState(1);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [adminMetrics, setAdminMetrics] = useState<AdminMetrics | null>(null);
  const [loadingAdminMetrics, setLoadingAdminMetrics] = useState(false);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [loadingAdminUsers, setLoadingAdminUsers] = useState(false);
  const [updatingAdminUserId, setUpdatingAdminUserId] = useState('');
  const [profileDraft, setProfileDraft] = useState<Record<string, string>>({});
  const [savingProfile, setSavingProfile] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'stk_push' | 'manual'>('stk_push');
  const [paymentPhone, setPaymentPhone] = useState('');
  const [payment, setPayment] = useState<CoursePayment | null>(null);
  const [startingPayment, setStartingPayment] = useState(false);
  const [courseDraft, setCourseDraft] = useState({
    title: '',
    description: '',
    status: 'published',
    accessType: 'free',
    priceKes: '0',
    subscriptionDays: '30',
    thumbnail: '',
  });
  const [savingCourse, setSavingCourse] = useState(false);
  const [aiMessage, setAiMessage] = useState('');
  const [aiResponse, setAiResponse] = useState('');
  const [generatingAi, setGeneratingAi] = useState(false);
  const [aiProviders, setAiProviders] = useState<Array<{
    id: string;
    name: string;
    available?: boolean;
  }>>([]);
  const [aiProvider, setAiProvider] = useState('');
  const [aiAction, setAiAction] = useState('platform_assistant');
  const [aiConversations, setAiConversations] = useState<Array<{
    _id: string;
    title?: string;
    isPinned?: boolean;
    isArchived?: boolean;
  }>>([]);
  const [activeAiConversationId, setActiveAiConversationId] = useState('');
  const [aiMessages, setAiMessages] = useState<Array<{
    _id: string;
    role?: string;
    content?: string;
  }>>([]);
  const [loadingAiMessages, setLoadingAiMessages] = useState(false);

  useEffect(() => {
    const actionByRole: Record<string, string> = {
      student: 'tutor',
      instructor: 'instructor_draft',
      admin: 'admin_assistant',
      superadmin: 'platform_assistant',
    };
    setAiAction(actionByRole[user.role] || 'platform_assistant');
  }, [user.role]);
  const [schoolOverview, setSchoolOverview] = useState<{
    summary?: SchoolSummary;
    students?: Array<{ _id: string; firstName?: string; lastName?: string; admissionNumber?: string }>;
    classes?: Array<{ _id: string; name?: string }>;
  } | null>(null);
  const [schoolLoading, setSchoolLoading] = useState(false);
  const [workbooks, setWorkbooks] = useState<Array<{ _id: string; title: string }>>([]);
  const [workbookTitle, setWorkbookTitle] = useState('');
  const [workbooksLoading, setWorkbooksLoading] = useState(false);
  const [selectedWorkbook, setSelectedWorkbook] = useState<{
    _id: string;
    title: string;
    sheets?: Array<{ sheetId: string; name: string }>;
  } | null>(null);
  const [selectedSheetId, setSelectedSheetId] = useState('');
  const [sheetPrompt, setSheetPrompt] = useState('');
  const [sheetAiResponse, setSheetAiResponse] = useState('');
  const [customTables, setCustomTables] = useState<Array<{
    _id: string;
    name: string;
  }>>([]);
  const [customTableName, setCustomTableName] = useState('');
  const [customTableRows, setCustomTableRows] = useState<Array<{
    _id: string;
    values?: Record<string, unknown>;
  }>>([]);
  const [selectedCustomTableId, setSelectedCustomTableId] = useState('');
  const [customTableRowValues, setCustomTableRowValues] = useState('');
  const [customColumnLabel, setCustomColumnLabel] = useState('');
  const [customColumnType, setCustomColumnType] = useState('text');
  const [sheetCells, setSheetCells] = useState<Record<string, { v?: unknown; f?: string }>>({});
  const [cellAddress, setCellAddress] = useState('row:0:0');
  const [cellValue, setCellValue] = useState('');
  const [schoolRecords, setSchoolRecords] = useState<Array<Record<string, unknown>>>([]);
  const [schoolRecordsType, setSchoolRecordsType] = useState<'attendance' | 'fees' | 'results'>('attendance');
  const [schoolRecordsLoading, setSchoolRecordsLoading] = useState(false);
  const [attendanceDate, setAttendanceDate] = useState('');
  const [attendanceStatus, setAttendanceStatus] = useState('Present');
  const [attendanceStudentId, setAttendanceStudentId] = useState('');
  const [attendanceClassId, setAttendanceClassId] = useState('');
  const [feeStudentId, setFeeStudentId] = useState('');
  const [feeAmount, setFeeAmount] = useState('');
  const [feeTerm, setFeeTerm] = useState('');
  const [feeReference, setFeeReference] = useState('');
  const [resultStudentId, setResultStudentId] = useState('');
  const [resultClassId, setResultClassId] = useState('');
  const [resultExam, setResultExam] = useState('');
  const [resultSubject, setResultSubject] = useState('');
  const [resultMarks, setResultMarks] = useState('');
  const [resultMaxMarks, setResultMaxMarks] = useState('100');
  const [studentFirstName, setStudentFirstName] = useState('');
  const [studentLastName, setStudentLastName] = useState('');
  const [studentClassId, setStudentClassId] = useState('');
  const [classNameDraft, setClassNameDraft] = useState('');
  const [classGrade, setClassGrade] = useState('');
  const [classCapacity, setClassCapacity] = useState('30');
  const [timetableClassId, setTimetableClassId] = useState('');
  const [timetableDay, setTimetableDay] = useState('Monday');
  const [timetableStart, setTimetableStart] = useState('08:00');
  const [timetableEnd, setTimetableEnd] = useState('09:00');
  const [timetableSubject, setTimetableSubject] = useState('');
  const [timetableLocation, setTimetableLocation] = useState('');
  const [timetableEntries, setTimetableEntries] = useState<Array<{
    _id: string;
    dayOfWeek?: string;
    startTime?: string;
    endTime?: string;
    subject?: string;
    location?: string;
    schoolClass?: { name?: string };
  }>>([]);
  const [schoolReports, setSchoolReports] = useState<Array<{
    _id: string;
    name?: string;
    type?: string;
    description?: string;
  }>>([]);
  const [schoolAuditEntries, setSchoolAuditEntries] = useState<Array<{
    _id: string;
    action?: string;
    actorName?: string;
    entityName?: string;
    details?: string;
    createdAt?: string;
  }>>([]);
  const [adminAuditEntries, setAdminAuditEntries] = useState<Array<{
    _id: string;
    action?: string;
    actorName?: string;
    entityName?: string;
    details?: string;
    createdAt?: string;
  }>>([]);
  const [adminCourses, setAdminCourses] = useState<Array<{
    _id: string;
    title: string;
    status?: string;
  }>>([]);
  const [loadingAdminCourses, setLoadingAdminCourses] = useState(false);
  const [updatingAdminCourseId, setUpdatingAdminCourseId] = useState('');
  const [adminEnrollmentStudentId, setAdminEnrollmentStudentId] = useState('');
  const [adminEnrollmentCourseId, setAdminEnrollmentCourseId] = useState('');
  const [adminEnrollmentSaving, setAdminEnrollmentSaving] = useState(false);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementBody, setAnnouncementBody] = useState('');
  const [announcementSaving, setAnnouncementSaving] = useState(false);
  const [permissionCatalog, setPermissionCatalog] = useState<Array<{
    key: string;
    label: string;
    roles: string[];
  }>>([]);
  const [rolePermissions, setRolePermissions] = useState<Record<string, Record<string, boolean>>>({});
  const [permissionRole, setPermissionRole] = useState('student');
  const [savingPermissions, setSavingPermissions] = useState(false);
  const [selectedPermissionUserId, setSelectedPermissionUserId] = useState('');
  const [accountPermissionOverrides, setAccountPermissionOverrides] = useState<Record<string, boolean | null>>({});
  const [accountPermissionEffective, setAccountPermissionEffective] = useState<Record<string, boolean>>({});
  const [accountPermissionRole, setAccountPermissionRole] = useState('');
  const [savingAccountPermissions, setSavingAccountPermissions] = useState(false);
  const [brandingSettings, setBrandingSettings] = useState({
    primaryColor: '#3157d5',
    backgroundColor: '',
    textColor: '',
    schoolName: 'LMS',
  });
  const [savingBranding, setSavingBranding] = useState(false);
  const [profilePhotoUri, setProfilePhotoUri] = useState('');
  const [lessonEditText, setLessonEditText] = useState('');
  const [lessonEditTitle, setLessonEditTitle] = useState('');
  const [courseThumbnailUri, setCourseThumbnailUri] = useState('');
  const [courseThumbnailOrientation, setCourseThumbnailOrientation] = useState('auto');
  const [courseEditTitle, setCourseEditTitle] = useState('');
  const [courseEditDescription, setCourseEditDescription] = useState('');
  const [courseEditStatus, setCourseEditStatus] = useState('published');
  const [courseEditAccessType, setCourseEditAccessType] = useState('free');
  const [courseEditPrice, setCourseEditPrice] = useState('0');
  const [courseEditSubscriptionDays, setCourseEditSubscriptionDays] = useState('30');
  const [resourceTitle, setResourceTitle] = useState('');
  const [resourceUrl, setResourceUrl] = useState('');
  const [scheduleTitle, setScheduleTitle] = useState('');
  const [scheduleStartsAt, setScheduleStartsAt] = useState('');
  const [scheduleEndsAt, setScheduleEndsAt] = useState('');
  const [assignmentTitle, setAssignmentTitle] = useState('');
  const [assignmentInstructions, setAssignmentInstructions] = useState('');
  const [assignmentDueAt, setAssignmentDueAt] = useState('');
  const [assignmentEditTitle, setAssignmentEditTitle] = useState('');
  const [assignmentEditInstructions, setAssignmentEditInstructions] = useState('');
  const [assignmentEditDueAt, setAssignmentEditDueAt] = useState('');
  const [assignmentSubmissions, setAssignmentSubmissions] = useState<AssignmentSubmissionRecord[]>([]);
  const [gradingSubmissionId, setGradingSubmissionId] = useState('');
  const [gradePoints, setGradePoints] = useState('');
  const [gradeFeedback, setGradeFeedback] = useState('');
  const [studentGrades, setStudentGrades] = useState<Array<{
    _id: string;
    points?: number;
    feedback?: string;
    assignment?: { title?: string };
  }>>([]);
  const [lessonVideoUrl, setLessonVideoUrl] = useState('');
  const [lessonDuration, setLessonDuration] = useState('1');
  const [lessonObjectives, setLessonObjectives] = useState('');
  const [lessonTakeaways, setLessonTakeaways] = useState('');
  const [lessonChapterTitle, setLessonChapterTitle] = useState('');
  const [lessonSubchapterTitle, setLessonSubchapterTitle] = useState('');
  const [twoFactorMethods, setTwoFactorMethods] = useState<string[]>([]);
  const [twoFactorRequired, setTwoFactorRequired] = useState(false);
  const [twoFactorSetupRequired, setTwoFactorSetupRequired] = useState(false);
  const [loadingTwoFactor, setLoadingTwoFactor] = useState(false);
  const [brandingPrimary, setBrandingPrimary] = useState('#3157d5');
  const [activeCourse, setActiveCourse] = useState<Course | null>(null);
  const [courseHasAccess, setCourseHasAccess] = useState(false);
  const [completedLessons, setCompletedLessons] = useState<string[]>([]);
  const [progress, setProgress] = useState(0);
  const [selectedLessonId, setSelectedLessonId] = useState('');
  const [scheduleEvents, setScheduleEvents] = useState<ScheduleEvent[]>([]);
  const [showSchedule, setShowSchedule] = useState(false);
  const [loadingHome, setLoadingHome] = useState(true);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [loadingCourse, setLoadingCourse] = useState(false);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [loadingSection, setLoadingSection] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reloadHome, setReloadHome] = useState(0);
  const [offlineStoreReady, setOfflineStoreReady] = useState(false);
  const [offlineStoreAvailable, setOfflineStoreAvailable] = useState(false);
  const [offlineStoreError, setOfflineStoreError] = useState('');
  const [offlineDrafts, setOfflineDrafts] = useState<OfflineDraft[]>([]);
  const [resources, setResources] = useState<CourseResource[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [discussionPosts, setDiscussionPosts] = useState<DiscussionPost[]>([]);
  const [activeAssignment, setActiveAssignment] = useState<Assignment | null>(null);
  const [assignmentText, setAssignmentText] = useState('');
  const [assignmentAttachment, setAssignmentAttachment] = useState<{
    uri: string;
    name: string;
    type: string;
    size: number;
  } | null>(null);
  const [discussionText, setDiscussionText] = useState('');
  const [editingDiscussionDraftId, setEditingDiscussionDraftId] = useState('');
  const [replyTarget, setReplyTarget] = useState<DiscussionPost | null>(null);
  const [isOnline, setIsOnline] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [usingCachedData, setUsingCachedData] = useState(false);
  const [syncRevision, setSyncRevision] = useState(0);
  const [appActiveRevision, setAppActiveRevision] = useState(0);
  const [downloadingResourceId, setDownloadingResourceId] = useState('');
  const [offlineFiles, setOfflineFiles] = useState<Record<string, OfflineFile>>({});
  const [uploadingAssignmentDraft, setUploadingAssignmentDraft] = useState(false);
  const activeCourseIdRef = useRef('');

  useEffect(() => {
    activeCourseIdRef.current = activeCourse?._id || '';
  }, [activeCourse?._id]);

  const getCourseCacheExpiry = (courseId: string) => {
    const enrollment = user.role === 'student'
      ? enrollments.find((item) => item.course?._id === courseId)
      : undefined;
    return getOfflineExpiry(Date.now(), enrollment?.accessExpiresAt);
  };

  const clearCourseOfflineContent = async (courseId: string) => {
    await clearOfflineCourseData(user._id, courseId);
    if (activeCourseIdRef.current !== courseId) return;
    setActiveCourse((current) => current?._id === courseId
      ? { ...current, lessons: [] }
      : current);
    setCourseHasAccess(false);
    setCompletedLessons([]);
    setProgress(0);
    setScheduleEvents([]);
    setResources([]);
    setAssignments([]);
    setDiscussionPosts([]);
    setActiveAssignment(null);
    setOfflineFiles((current) => Object.fromEntries(
      Object.entries(current).filter(([, file]) => file.courseId !== courseId),
    ));
  };

  const fetchWithCache = async <T,>(
    cacheKey: string,
    courseId: string | null,
    expiresAt: number,
    request: () => Promise<T>,
  ): Promise<{ value: T; fromCache: boolean }> => {
    let value: T;
    try {
      value = await request();
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        try {
          await clearOfflineContent(user._id);
        } finally {
          onSignOut();
        }
        throw requestError;
      }
      if (requestError instanceof ApiError && requestError.status === 403) {
        if (courseId) await clearCourseOfflineContent(courseId);
        throw requestError;
      }
      if (
        requestError instanceof ApiError &&
        requestError.status >= 400 &&
        requestError.status < 500 &&
        requestError.status !== 429
      ) {
        throw requestError;
      }
      if (offlineStoreAvailable) {
        const cached = await readOfflineValue<T>(user._id, cacheKey);
        if (cached !== null) {
          setUsingCachedData(true);
          return { value: cached, fromCache: true };
        }
      }
      throw requestError;
    }

    setUsingCachedData(false);
    if (offlineStoreAvailable) {
      try {
        await cacheOfflineValue(user._id, cacheKey, courseId, value, expiresAt);
      } catch (storeError) {
        setOfflineStoreError(storeError instanceof Error
          ? storeError.message
          : 'Unable to save data for offline access.');
      }
    }
    return { value, fromCache: false };
  };

  useEffect(() => {
    let active = true;
    const initializeOfflineStore = async () => {
      try {
        await clearExpiredOfflineData(user._id);
        const storedDrafts = await getOfflineDrafts(user._id);
        if (!active) return;
        setOfflineDrafts(storedDrafts);
        setOfflineStoreAvailable(true);
        setOfflineStoreError('');
      } catch (storeError) {
        if (!active) return;
        setOfflineStoreAvailable(false);
        setOfflineStoreError(storeError instanceof Error
          ? storeError.message
          : 'Unable to initialize encrypted offline storage.');
      } finally {
        if (active) setOfflineStoreReady(true);
      }
    };

    void initializeOfflineStore();
    return () => { active = false; };
  }, [user._id]);

  useEffect(() => {
    let active = true;
    const updateNetworkState = (state: Network.NetworkState) => {
      setIsOnline(Boolean(state.isConnected && state.isInternetReachable !== false));
    };
    const subscription = Network.addNetworkStateListener(updateNetworkState);
    void Network.getNetworkStateAsync()
      .then(updateNetworkState)
      .catch((networkError) => {
        if (active) setError(networkError instanceof Error
          ? networkError.message
          : 'Unable to determine the network state.');
      });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setAppActiveRevision((value) => value + 1);
        setSyncRevision((value) => value + 1);
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!isOnline || !offlineStoreAvailable) return;
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const synchronize = async () => {
      setIsSyncing(true);
      try {
        const { sentCount, revokedCourseIds } = await syncPendingDrafts(user._id, token);
        for (const courseId of revokedCourseIds) {
          await clearCourseOfflineContent(courseId);
        }
        const storedDrafts = await getOfflineDrafts(user._id);
        if (!active) return;
        setOfflineDrafts(storedDrafts);
        if (sentCount && activeCourse) {
          if (screen === 'discussions') {
            const result = await fetchWithCache(
              CACHE_DISCUSSIONS_KEY(activeCourse._id),
              activeCourse._id,
              getCourseCacheExpiry(activeCourse._id),
              () => apiRequest<{ posts: DiscussionPost[] }>(
                `/learning-tools/discussions?courseId=${encodeURIComponent(activeCourse._id)}`,
                { token },
              ),
            );
            if (active) setDiscussionPosts(result.value.posts);
          }
          if (screen === 'assignments' || screen === 'assignment') {
            const result = await fetchWithCache(
              CACHE_ASSIGNMENTS_KEY(activeCourse._id),
              activeCourse._id,
              getCourseCacheExpiry(activeCourse._id),
              () => apiRequest<{ assignments: Assignment[] }>(
                `/learning-tools/assignments?courseId=${encodeURIComponent(activeCourse._id)}`,
                { token },
              ),
            );
            if (active) {
              setAssignments(result.value.assignments);
              if (activeAssignment) {
                setActiveAssignment(
                  result.value.assignments.find((item) => item._id === activeAssignment._id) || activeAssignment,
                );
              }
            }
          }
        }
        const nextRetry = storedDrafts
          .filter((draft) => draft.status === 'pending')
          .reduce((next, draft) => Math.min(next, draft.nextAttemptAt || Number.POSITIVE_INFINITY), Number.POSITIVE_INFINITY);
        if (Number.isFinite(nextRetry)) {
          retryTimer = setTimeout(
            () => setSyncRevision((value) => value + 1),
            Math.max(1000, nextRetry - Date.now()),
          );
        }
      } catch (syncError) {
        if (active) setError(syncError instanceof Error
          ? syncError.message
          : 'Unable to synchronize offline changes.');
      } finally {
        if (active) setIsSyncing(false);
      }
    };
    void synchronize();
    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [activeAssignment?._id, activeCourse?._id, appActiveRevision, enrollments, isOnline, offlineStoreAvailable, screen, syncRevision, token, user._id]);

  useEffect(() => {
    if (!isOnline) return;
    let active = true;
    const verifySession = async () => {
      try {
        const response = await apiRequest<{ user: AuthUser }>('/auth/me', { token });
        await SecureStore.setItemAsync('lms_cached_user', JSON.stringify(response.user));
        await SecureStore.setItemAsync('lms_last_session_verification', String(Date.now()));
        if (active) {
          onUserRefresh(response.user);
          setOfflineStoreError('');
        }
      } catch (sessionError) {
        if (!active) return;
        if (sessionError instanceof ApiError && sessionError.status === 401) {
          await clearOfflineContent(user._id);
          await SecureStore.deleteItemAsync('lms_cached_user');
          await SecureStore.deleteItemAsync('lms_last_session_verification');
          onSignOut();
          return;
        }
        setOfflineStoreError(sessionError instanceof Error
          ? sessionError.message
          : 'Unable to revalidate the saved session.');
      }
    };
    void verifySession();
    return () => { active = false; };
  }, [appActiveRevision, isOnline, token, user._id]);

  useEffect(() => {
    if (!offlineStoreReady) return;
    let active = true;
    const loadHome = async () => {
      setLoadingHome(true);
      setError('');
      const courseRequest = user.role === 'student'
        ? fetchWithCache(
          CACHE_COURSE_LIST_KEY,
          null,
          getOfflineExpiry(),
          async () => {
            const response = await apiRequest<{ enrollments: Enrollment[] }>('/enrollments/my-courses', { token });
            return {
              enrollments: response.enrollments.map((enrollment) => {
                if (!enrollment.course) return enrollment;
                const lessonCount = enrollment.course.lessonCount ?? enrollment.course.lessons?.length;
                return {
                  ...enrollment,
                  course: { ...enrollment.course, lessonCount, lessons: [] },
                };
              }),
            };
          },
        )
        : fetchWithCache(
          CACHE_MANAGED_COURSES_KEY,
          null,
          getOfflineExpiry(),
          () => apiRequest<{
          courses: Course[];
          pagination: { page: number; pages: number };
          }>('/courses?page=1&limit=20', { token }),
        );
      const [courseResult, announcementsResult] = await Promise.allSettled([
        courseRequest,
        fetchWithCache(
          CACHE_ANNOUNCEMENTS_KEY,
          null,
          getOfflineExpiry(),
          () => apiRequest<{ announcements: Announcement[] }>('/announcements', { token }),
        ),
      ]);
      if (!active) return;

      const errors: string[] = [];
      if (courseResult.status === 'fulfilled') {
        if ('enrollments' in courseResult.value.value) {
          setEnrollments(courseResult.value.value.enrollments);
        } else {
          setManagedCourses(courseResult.value.value.courses);
          setCatalogPage(courseResult.value.value.pagination.page);
          setCatalogPages(courseResult.value.value.pagination.pages);
        }
      } else {
        errors.push(courseResult.reason instanceof Error
          ? courseResult.reason.message
          : 'Unable to load courses');
      }

      if (announcementsResult.status === 'fulfilled') {
        setAnnouncements(announcementsResult.value.value.announcements);
      } else {
        errors.push(announcementsResult.reason instanceof Error
          ? announcementsResult.reason.message
          : 'Unable to load announcements');
      }
      setUsingCachedData(
        (courseResult.status === 'fulfilled' && courseResult.value.fromCache) ||
        (announcementsResult.status === 'fulfilled' && announcementsResult.value.fromCache),
      );
      setError(errors.join('\n'));
      setLoadingHome(false);
    };
    void loadHome();
    return () => { active = false; };
  }, [offlineStoreAvailable, offlineStoreReady, reloadHome, token, user._id, user.role]);

  useEffect(() => {
    let active = true;
    apiRequest<{
      primaryColor?: string;
      accountColor?: string;
      accountBackgroundColor?: string;
      accountTextColor?: string;
    }>('/branding/me', { token })
      .then((branding) => {
        if (active) setBrandingPrimary(branding.accountColor || branding.primaryColor || '#3157d5');
      })
      .catch(() => {
        if (active) setBrandingPrimary('#3157d5');
      });
    return () => { active = false; };
  }, [token]);

  useEffect(() => {
    if (screen !== 'admin' || (user.role !== 'admin' && user.role !== 'superadmin')) return;
    let active = true;
    const loadAdminMetrics = async () => {
      setLoadingAdminMetrics(true);
      setError('');
      try {
        const metrics = await apiRequest<AdminMetrics>('/admin/metrics', { token });
        if (active) setAdminMetrics(metrics);
      } catch (requestError) {
        if (active) {
          setError(requestError instanceof Error
            ? requestError.message
            : 'Unable to load administration metrics.');
        }
      } finally {
        if (active) setLoadingAdminMetrics(false);
      }
    };
    void loadAdminMetrics();
    return () => { active = false; };
  }, [screen, token, user.role]);

  useEffect(() => {
    if (screen !== 'admin-users' || (user.role !== 'admin' && user.role !== 'superadmin')) return;
    let active = true;
    const loadAdminUsers = async () => {
      setLoadingAdminUsers(true);
      setError('');
      try {
        const response = await apiRequest<{ users: AdminUser[] }>('/admin/users?page=1&limit=100', { token });
        if (active) setAdminUsers(response.users);
      } catch (requestError) {
        if (active) {
          setError(requestError instanceof Error
            ? requestError.message
            : 'Unable to load admin users.');
        }
      } finally {
        if (active) setLoadingAdminUsers(false);
      }
    };
    void loadAdminUsers();
    return () => { active = false; };
  }, [screen, token, user.role]);

  const updateAdminUserRole = async (target: AdminUser) => {
    const nextRole = target.role === 'student'
      ? 'instructor'
      : target.role === 'instructor'
        ? 'admin'
        : target.role === 'admin'
          ? 'superadmin'
          : 'student';
    setUpdatingAdminUserId(target._id);
    setError('');
    try {
      await apiRequest(`/admin/users/${target._id}/role`, {
        token,
        method: 'PATCH',
        body: { role: nextRole },
      });
      setAdminUsers((users) => users.map((item) => item._id === target._id
        ? { ...item, role: nextRole }
        : item));
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to update the account role.');
    } finally {
      setUpdatingAdminUserId('');
    }
  };

  const updateAdminUserStatus = async (target: AdminUser) => {
    setUpdatingAdminUserId(target._id);
    setError('');
    try {
      await apiRequest(`/admin/users/${target._id}/status`, {
        token,
        method: 'PATCH',
        body: { isActive: !target.isActive },
      });
      setAdminUsers((users) => users.map((item) => item._id === target._id
        ? { ...item, isActive: !item.isActive }
        : item));
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to update the account status.');
    } finally {
      setUpdatingAdminUserId('');
    }
  };

  const resetAdminUserTwoFactor = async (target: AdminUser) => {
    setUpdatingAdminUserId(target._id);
    setError('');
    try {
      const response = await apiRequest<{ message?: string }>(
        `/admin/users/${target._id}/two-factor/reset`,
        { token, method: 'POST' },
      );
      setNotice(response.message || `Two-factor reset for ${target.name}.`);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to reset two-factor authentication.');
    } finally {
      setUpdatingAdminUserId('');
    }
  };

  const openProfile = () => {
    const profile = user.profile && typeof user.profile === 'object'
      ? user.profile
      : {};
    const nameParts = user.name.trim().split(/\s+/).filter(Boolean);
    setProfileDraft(Object.fromEntries(
      ['firstName', 'middleName', 'lastName', 'phoneNumber', 'dateOfBirth', 'gender',
        'nationality', 'address', 'city', 'country', 'timezone', 'preferredLanguage',
        'bio', 'employeeId', 'designation', 'department', 'organizationName',
        'institutionName', 'specialization', 'highestQualification', 'yearsOfExperience',
        'subjects', 'studentId', 'program', 'course', 'semester', 'guardianName',
        'guardianPhone'].map((key) => [
        key,
        String(profile[key] ?? (key === 'firstName'
          ? nameParts[0] || ''
          : key === 'lastName'
            ? nameParts.slice(1).join(' ') || ''
            : '')),
      ]),
    ));
    setScreen('profile');
  };

  const openSecurity = async () => {
    setScreen('security');
    setLoadingTwoFactor(true);
    setError('');
    try {
      const response = await apiRequest<{
        methods: string[];
        required: boolean;
        setupRequired?: boolean;
      }>('/auth/2fa/status', { token });
      setTwoFactorMethods(response.methods);
      setTwoFactorRequired(response.required);
      setTwoFactorSetupRequired(Boolean(response.setupRequired));
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load security settings.');
    } finally {
      setLoadingTwoFactor(false);
    }
  };

  const openPermissions = async () => {
    setScreen('permissions');
    setError('');
    try {
      const response = await apiRequest<{
        catalog: Array<{ key: string; label: string; roles: string[] }>;
        roles: Record<string, Record<string, boolean>>;
      }>('/admin/permissions', { token });
      setPermissionCatalog(response.catalog);
      setRolePermissions(response.roles);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load permissions.');
    }
  };

  const openAccountPermissions = async (userId: string) => {
    setSelectedPermissionUserId(userId);
    setError('');
    try {
      const response = await apiRequest<{
        user: { role: string };
        effectivePermissions: Record<string, boolean>;
        overrides: Record<string, boolean | null>;
      }>(`/admin/users/${userId}/permissions`, { token });
      setAccountPermissionRole(response.user.role);
      setAccountPermissionEffective(response.effectivePermissions);
      setAccountPermissionOverrides(response.overrides);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load account permissions.');
    }
  };

  const saveAccountPermissions = async () => {
    if (!selectedPermissionUserId) return;
    setSavingAccountPermissions(true);
    setError('');
    try {
      const response = await apiRequest<{
        overrides: Record<string, boolean | null>;
        effectivePermissions: Record<string, boolean>;
      }>(`/admin/users/${selectedPermissionUserId}/permissions`, {
        token,
        method: 'PATCH',
        body: { overrides: accountPermissionOverrides },
      });
      setAccountPermissionOverrides(response.overrides);
      setAccountPermissionEffective(response.effectivePermissions);
      setNotice('Account permission overrides saved.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to save account permission overrides.');
    } finally {
      setSavingAccountPermissions(false);
    }
  };

  const saveRolePermissions = async () => {
    setSavingPermissions(true);
    setError('');
    try {
      const response = await apiRequest<{ permissions: Record<string, boolean> }>(
        `/admin/permissions/roles/${permissionRole}`,
        {
          token,
          method: 'PATCH',
          body: { permissions: rolePermissions[permissionRole] },
        },
      );
      setRolePermissions((current) => ({
        ...current,
        [permissionRole]: response.permissions,
      }));
      setNotice(`${permissionRole} permissions saved.`);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to save permissions.');
    } finally {
      setSavingPermissions(false);
    }
  };

  const openBranding = async () => {
    setScreen('branding');
    setError('');
    try {
      const response = await apiRequest<{
        primaryColor?: string;
        backgroundColor?: string;
        textColor?: string;
        schoolName?: string;
      }>('/branding', { token });
      setBrandingSettings({
        primaryColor: response.primaryColor || '#3157d5',
        backgroundColor: response.backgroundColor || '',
        textColor: response.textColor || '',
        schoolName: response.schoolName || 'LMS',
      });
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load branding settings.');
    }
  };

  const saveBranding = async () => {
    setSavingBranding(true);
    setError('');
    try {
      await apiRequest('/branding', {
        token,
        method: 'PATCH',
        body: {
          primaryColor: brandingSettings.primaryColor,
          backgroundColor: brandingSettings.backgroundColor || null,
          textColor: brandingSettings.textColor || null,
          schoolName: brandingSettings.schoolName,
        },
      });
      setBrandingPrimary(brandingSettings.primaryColor);
      setNotice('Branding settings saved.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to save branding settings.');
    } finally {
      setSavingBranding(false);
    }
  };

  const saveProfile = async () => {
    setSavingProfile(true);
    setError('');
    try {
      const response = await apiRequest<{ user: AuthUser; message: string }>('/auth/profile', {
        token,
        method: 'PATCH',
        body: { profile: profileDraft },
      });
      onUserRefresh(response.user);
      setNotice(response.message);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const chooseProfilePhoto = async () => {
    setError('');
    const result = await DocumentPicker.getDocumentAsync({
      type: ['image/jpeg', 'image/png', 'image/webp'],
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    if (asset.size && asset.size > 5 * 1024 * 1024) {
      setError('Choose a profile photo no larger than 5 MB.');
      return;
    }
    setProfilePhotoUri(asset.uri);
  };

  const saveProfilePhoto = async () => {
    if (!profilePhotoUri) return;
    setSavingProfile(true);
    setError('');
    try {
      const response = await uploadProfilePhoto<{ user: AuthUser; message: string }>(
        profilePhotoUri,
        token,
        profileDraft,
      );
      onUserRefresh(response.user);
      setNotice(response.message);
      setProfilePhotoUri('');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to upload profile photo.');
    } finally {
      setSavingProfile(false);
    }
  };

  const removeProfilePhoto = async () => {
    setSavingProfile(true);
    setError('');
    try {
      const response = await apiRequest<{ user: AuthUser; message: string }>('/auth/profile', {
        token,
        method: 'PATCH',
        body: { profile: profileDraft, removeProfilePhoto: true },
      });
      onUserRefresh(response.user);
      setNotice(response.message);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to remove profile photo.');
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async () => {
    setChangingPassword('Changing...');
    setError('');
    try {
      const response = await apiRequest<{ message: string }>('/auth/change-password', {
        token,
        method: 'POST',
        body: {
          currentPassword,
          newPassword,
          confirmPassword: newPassword,
        },
      });
      setNotice(response.message);
      setCurrentPassword('');
      setNewPassword('');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to change password.');
    } finally {
      setChangingPassword('');
    }
  };

  const loadCatalog = async (page: number, append: boolean) => {
    setLoadingCatalog(true);
    setError('');
    try {
      const result = await fetchWithCache(
        `${user.role === 'student' ? 'courses:catalog' : 'courses:managed'}:${page}`,
        null,
        getOfflineExpiry(),
        () => apiRequest<{
        courses: Course[];
        pagination: { page: number; pages: number };
        }>(`/courses?page=${page}&limit=20`, { token }),
      );
      const response = result.value;
      const updateCourses = (current: Course[]) => append
        ? [...current, ...response.courses.filter(
          (course) => !current.some((existing) => existing._id === course._id),
        )]
        : response.courses;
      if (user.role === 'student') setCatalogCourses(updateCourses);
      else setManagedCourses(updateCourses);
      setCatalogPage(response.pagination.page);
      setCatalogPages(response.pagination.pages);
      setUsingCachedData(result.fromCache);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load the course catalog');
    } finally {
      setLoadingCatalog(false);
    }
  };

  const openCourse = async (courseId: string) => {
    activeCourseIdRef.current = courseId;
    setReturnScreen(screen);
    setScreen('course');
    setShowSchedule(false);
    setLoadingCourse(true);
    setError('');
    setActiveCourse(null);
    setCourseHasAccess(false);
    setCompletedLessons([]);
    setProgress(0);
    setScheduleEvents([]);
    setPayment(null);
    try {
      const courseResult = await fetchWithCache(
        CACHE_COURSE_KEY(courseId),
        courseId,
        getCourseCacheExpiry(courseId),
        () => apiRequest<{ course: Course; hasAccess: boolean }>(`/courses/${courseId}`, { token }),
      );
      const response = courseResult.value;
      setUsingCachedData(courseResult.fromCache);
      setActiveCourse(response.course);
      setCourseEditTitle(response.course.title);
      setCourseEditDescription(response.course.description || '');
      setCourseEditStatus(response.course.status || 'published');
      setCourseEditAccessType(response.course.accessType || 'free');
      setCourseEditPrice(String(response.course.priceKes || 0));
      setCourseEditSubscriptionDays(String(response.course.subscriptionDays || 30));
      setCourseHasAccess(response.hasAccess);
      setSelectedLessonId(response.course.lessons?.[0]?._id || '');
      if (user.role === 'student' && response.hasAccess) {
        if (courseResult.fromCache) {
          const cachedProgress = await readOfflineValue<{
            completedLessons: string[];
            progress: number;
          }>(user._id, CACHE_PROGRESS_KEY(courseId));
          setCompletedLessons(cachedProgress?.completedLessons.map(String) || []);
          setProgress(cachedProgress?.progress || 0);
        } else {
          const progressResult = await fetchWithCache(
            CACHE_PROGRESS_KEY(courseId),
            courseId,
            getCourseCacheExpiry(courseId),
            () => apiRequest<{
              completedLessons: string[];
              progress: number;
            }>(`/enrollments/course/${courseId}/progress`, { token }),
          );
          setCompletedLessons(progressResult.value.completedLessons.map(String));
          setProgress(progressResult.value.progress);
          setUsingCachedData(progressResult.fromCache);
        }
      } else {
        setCompletedLessons([]);
        setProgress(0);
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load this course');
    } finally {
      setLoadingCourse(false);
    }
  };

  const deleteManagedCourse = async (courseId: string) => {
    setError('');
    try {
      await apiRequest(`/courses/${courseId}`, {
        token,
        method: 'DELETE',
      });
      setManagedCourses((courses) => courses.filter((course) => course._id !== courseId));
      setNotice('Course deleted.');
      setScreen('courses');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to delete course.');
    }
  };

  const saveManagedCourse = async () => {
    if (!activeCourse) return;
    const priceKes = Number(courseEditPrice);
    const subscriptionDays = Number(courseEditSubscriptionDays);
    if (!courseEditTitle.trim()) {
      setError('Enter a course title.');
      return;
    }
    if (
      courseEditAccessType !== 'free'
      && (!Number.isInteger(priceKes) || priceKes < 1)
    ) {
      setError('Enter a whole-number price greater than 0 KES.');
      return;
    }
    if (
      courseEditAccessType === 'subscription'
      && (!Number.isInteger(subscriptionDays) || subscriptionDays < 1 || subscriptionDays > 3650)
    ) {
      setError('Set a subscription term between 1 and 3,650 days.');
      return;
    }
    setLoadingSection(true);
    setError('');
    try {
      const response = await apiRequest<{ course: Course }>(`/courses/${activeCourse._id}`, {
        token,
        method: 'PUT',
        body: {
          title: courseEditTitle,
          description: courseEditDescription,
          status: courseEditStatus,
          accessType: courseEditAccessType,
          priceKes,
          subscriptionDays,
        },
      });
      setActiveCourse(response.course);
      setNotice('Course details saved.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to save course details.');
    } finally {
      setLoadingSection(false);
    }
  };

  const createCourseLesson = async () => {
    if (!activeCourse) return;
    setLoadingSection(true);
    setError('');
    try {
      const response = await apiRequest<{ lesson: Lesson }>(
        `/courses/${activeCourse._id}/lessons`,
        {
          token,
          method: 'POST',
          body: {
            title: 'New lesson',
            content: '',
            duration: 1,
            chapterTitle: '',
            subchapterTitle: '',
            objectives: [],
            keyTakeaways: [],
          },
        },
      );
      setActiveCourse((course) => course ? {
        ...course,
        lessons: [...(course.lessons || []), response.lesson],
      } : course);
      setNotice('Lesson added.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to add lesson.');
    } finally {
      setLoadingSection(false);
    }
  };

  const deleteCourseLesson = async (lessonId: string) => {
    if (!activeCourse) return;
    setLoadingSection(true);
    setError('');
    try {
      await apiRequest(`/courses/${activeCourse._id}/lessons/${lessonId}`, {
        token,
        method: 'DELETE',
      });
      setActiveCourse((course) => course ? {
        ...course,
        lessons: (course.lessons || []).filter((lesson) => lesson._id !== lessonId),
      } : course);
      if (selectedLessonId === lessonId) setSelectedLessonId('');
      setNotice('Lesson deleted.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to delete lesson.');
    } finally {
      setLoadingSection(false);
    }
  };

  const moveCourseLesson = async (lessonIndex: number, direction: -1 | 1) => {
    if (!activeCourse) return;
    const targetIndex = lessonIndex + direction;
    const currentLessons = activeCourse.lessons || [];
    if (targetIndex < 0 || targetIndex >= currentLessons.length) return;
    const reordered = [...currentLessons];
    [reordered[lessonIndex], reordered[targetIndex]] = [reordered[targetIndex], reordered[lessonIndex]];
    setLoadingSection(true);
    setError('');
    try {
      const response = await apiRequest<{ lessons: Lesson[] }>(
        `/courses/${activeCourse._id}/lessons/reorder`,
        {
          token,
          method: 'PATCH',
          body: { lessonIds: reordered.map((lesson) => lesson._id) },
        },
      );
      setActiveCourse((course) => course ? { ...course, lessons: response.lessons } : course);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to reorder lessons.');
    } finally {
      setLoadingSection(false);
    }
  };

  const updateCourseLesson = async (lesson: Lesson) => {
    if (!activeCourse) return;
    setLoadingSection(true);
    setError('');
    try {
      const response = await apiRequest<{ lesson: Lesson }>(
        `/courses/${activeCourse._id}/lessons/${lesson._id}`,
        {
          token,
          method: 'PUT',
          body: lesson,
        },
      );
      setActiveCourse((course) => course ? {
        ...course,
        lessons: (course.lessons || []).map((item) => item._id === lesson._id
          ? response.lesson
          : item),
      } : course);
      setNotice('Lesson updated.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to update lesson.');
    } finally {
      setLoadingSection(false);
    }
  };

  const editCourseLesson = (lesson: Lesson) => {
    setLessonEditTitle(lesson.title);
    setLessonEditText(lesson.content || '');
    setLessonVideoUrl(lesson.videoUrl || '');
    setLessonDuration(String(lesson.duration || 1));
    setLessonObjectives((lesson.objectives || []).join('\n'));
    setLessonTakeaways((lesson.keyTakeaways || []).join('\n'));
    setLessonChapterTitle(lesson.chapterTitle || '');
    setLessonSubchapterTitle(lesson.subchapterTitle || '');
  };

  const saveCourseLessonEdit = async () => {
    if (!selectedLesson) return;
    await updateCourseLesson({
      ...selectedLesson,
      title: lessonEditTitle,
      content: lessonEditText,
      videoUrl: lessonVideoUrl,
      duration: Number(lessonDuration) || 1,
      objectives: lessonObjectives.split(/\r?\n/).map((value) => value.trim()).filter(Boolean),
      keyTakeaways: lessonTakeaways.split(/\r?\n/).map((value) => value.trim()).filter(Boolean),
      chapterTitle: lessonChapterTitle,
      subchapterTitle: lessonSubchapterTitle,
    });
  };

  const updateSelectedLessonContent = (value: string) => {
    setLessonEditText(value);
  };

  const chooseCourseThumbnail = async () => {
    setError('');
    const result = await DocumentPicker.getDocumentAsync({
      type: ['image/jpeg', 'image/png', 'image/webp'],
      copyToCacheDirectory: true,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    if (asset.size && asset.size > 5 * 1024 * 1024) {
      setError('Choose a course thumbnail no larger than 5 MB.');
      return;
    }
    setCourseThumbnailUri(asset.uri);
  };

  const saveCourseThumbnail = async () => {
    if (!activeCourse || !courseThumbnailUri) return;
    setLoadingSection(true);
    setError('');
    try {
      const response = await uploadCourseThumbnail<{ thumbnail: string }>(
        courseThumbnailUri,
        token,
      );
      await apiRequest(`/courses/${activeCourse._id}`, {
        token,
        method: 'PUT',
        body: {
          thumbnail: response.thumbnail,
          thumbnailOrientation: courseThumbnailOrientation,
        },
      });
      setActiveCourse((course) => course ? { ...course, thumbnail: response.thumbnail } : course);
      setCourseThumbnailUri('');
      setNotice('Course thumbnail updated.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to update course thumbnail.');
    } finally {
      setLoadingSection(false);
    }
  };

  const enrollInCourse = async () => {
    if (!activeCourse) return;
    setStartingPayment(true);
    setError('');
    try {
      if (activeCourse.accessType === 'free') {
        await apiRequest('/enrollments', {
          token,
          method: 'POST',
          body: { courseId: activeCourse._id },
        });
        setNotice('Successfully enrolled');
        await openCourse(activeCourse._id);
        return;
      }
      const response = await apiRequest<{ payment: CoursePayment }>('/payments', {
        token,
        method: 'POST',
        body: {
          courseId: activeCourse._id,
          method: paymentMethod,
          ...(paymentMethod === 'stk_push' ? { phoneNumber: paymentPhone } : {}),
        },
      });
      setPayment(response.payment);
      setNotice(paymentMethod === 'stk_push'
        ? 'M-PESA request sent. Enter your PIN on your phone.'
        : 'Payment is pending. Complete M-PESA manual payment using the instructions.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to start course payment.');
    } finally {
      setStartingPayment(false);
    }
  };

  const createCourse = async () => {
    setSavingCourse(true);
    setError('');
    try {
      const priceKes = Number(courseDraft.priceKes);
      const subscriptionDays = Number(courseDraft.subscriptionDays);
      if (!courseDraft.title.trim()) throw new Error('Enter a course title.');
      if (courseDraft.accessType !== 'free' && (!Number.isInteger(priceKes) || priceKes < 1)) {
        throw new Error('Enter a whole-number price greater than 0 KES.');
      }
      if (
        courseDraft.accessType === 'subscription'
        && (!Number.isInteger(subscriptionDays) || subscriptionDays < 1 || subscriptionDays > 3650)
      ) {
        throw new Error('Set a subscription term between 1 and 3,650 days.');
      }
      const response = await apiRequest<{ course: Course }>('/courses', {
        token,
        method: 'POST',
        body: {
          ...courseDraft,
          priceKes,
          subscriptionDays,
          thumbnail: courseDraft.thumbnail || undefined,
        },
      });
      setNotice(`Course created: ${response.course.title}`);
      setCourseDraft({
        title: '',
        description: '',
        status: 'published',
        accessType: 'free',
        priceKes: '0',
        subscriptionDays: '30',
        thumbnail: '',
      });
      setReloadHome((value) => value + 1);
      setScreen('courses');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to create course.');
    } finally {
      setSavingCourse(false);
    }
  };

  const generateAi = async () => {
    setGeneratingAi(true);
    setError('');
    try {
      const response = await apiRequest<{
        turn: { content?: string; assistantContent?: string; conversationId?: string };
        message?: string;
      }>('/ai/generate', {
        token,
        method: 'POST',
        body: {
          action: aiAction,
          provider: aiProvider || undefined,
          message: aiMessage,
          includeLiveData: true,
          ...(activeAiConversationId ? { conversationId: activeAiConversationId } : {}),
        },
      });
      setAiResponse(response.turn?.content || response.turn?.assistantContent || response.message || 'AI returned no text.');
      setActiveAiConversationId(response.turn?.conversationId || activeAiConversationId);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to generate an AI response.');
    } finally {
      setGeneratingAi(false);
    }
  };

  const openSchool = async () => {
    setScreen('school');
    setSchoolLoading(true);
    setError('');
    try {
      const response = await apiRequest<{
        summary?: SchoolSummary;
        students?: Array<{ _id: string; firstName?: string; lastName?: string; admissionNumber?: string }>;
        classes?: Array<{ _id: string; name?: string }>;
      }>('/school/overview', { token });
      setSchoolOverview(response);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load school overview.');
    } finally {
      setSchoolLoading(false);
    }
  };

  const openAi = async () => {
    setScreen('ai');
    setError('');
    try {
      const [providerResult, conversationResult] = await Promise.allSettled([
        apiRequest<{
          providers: Array<{ id: string; name: string; available?: boolean }>;
        }>('/ai/providers', { token }),
        apiRequest<{
          conversations: Array<{
            _id: string;
            title?: string;
            isPinned?: boolean;
            isArchived?: boolean;
          }>;
        }>('/ai/conversations?archived=false&page=1', { token }),
      ]);
      if (providerResult.status === 'fulfilled') {
        setAiProviders(providerResult.value.providers);
        setAiProvider(providerResult.value.providers.find((provider) => provider.available)?.id || '');
      }
      if (conversationResult.status === 'fulfilled') {
        setAiConversations(conversationResult.value.conversations);
      }
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load AI settings.');
    }
  };

  const openAiConversation = async (conversationId: string) => {
    setActiveAiConversationId(conversationId);
    setLoadingAiMessages(true);
    setError('');
    try {
      const response = await apiRequest<{
        messages: Array<{ _id: string; role?: string; content?: string }>;
      }>(`/ai/conversations/${conversationId}/messages?page=1`, { token });
      setAiMessages(response.messages);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load this conversation.');
    } finally {
      setLoadingAiMessages(false);
    }
  };

  const publishAnnouncement = async () => {
    setAnnouncementSaving(true);
    setError('');
    try {
      await apiRequest('/announcements', {
        token,
        method: 'POST',
        body: {
          title: announcementTitle,
          body: announcementBody,
          audiences: ['all'],
        },
      });
      setAnnouncementTitle('');
      setAnnouncementBody('');
      setNotice('Announcement published.');
      setScreen('announcements');
      setReloadHome((value) => value + 1);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to publish announcement.');
    } finally {
      setAnnouncementSaving(false);
    }
  };

  const deleteAnnouncement = async (announcementId: string) => {
    setAnnouncementSaving(true);
    setError('');
    try {
      await apiRequest(`/announcements/${announcementId}`, {
        token,
        method: 'DELETE',
      });
      setNotice('Announcement deleted.');
      setReloadHome((value) => value + 1);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to delete announcement.');
    } finally {
      setAnnouncementSaving(false);
    }
  };

  const openSpreadsheets = async () => {
    setScreen('spreadsheets');
    setWorkbooksLoading(true);
    setError('');
    try {
      const response = await apiRequest<{ workbooks: Array<{ _id: string; title: string }> }>('/workbooks', { token });
      setWorkbooks(response.workbooks);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load workbooks.');
    } finally {
      setWorkbooksLoading(false);
    }
  };

  const createWorkbook = async () => {
    setWorkbooksLoading(true);
    setError('');
    try {
      const response = await apiRequest<{ workbook: { _id: string; title: string } }>('/workbooks', {
        token,
        method: 'POST',
        body: { title: workbookTitle.trim() || 'Untitled workbook' },
      });
      setWorkbooks((current) => [response.workbook, ...current]);
      setWorkbookTitle('');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to create workbook.');
    } finally {
      setWorkbooksLoading(false);
    }
  };

  const openWorkbook = async (workbookId: string) => {
    setWorkbooksLoading(true);
    setError('');
    try {
      const response = await apiRequest<{
        workbook: { _id: string; title: string; sheets?: Array<{ sheetId: string; name: string }> };
        sheets?: Array<{ sheetId: string; cells?: Record<string, { v?: unknown; f?: string }> }>;
      }>(`/workbooks/${workbookId}`, { token });
      setSelectedWorkbook(response.workbook);
      setSelectedSheetId(response.workbook.sheets?.[0]?.sheetId || '');
      setSheetCells(Object.fromEntries(
        (response as { sheets?: Array<{ sheetId: string; cells?: Record<string, { v?: unknown; f?: string }> }> }).sheets
          ?.filter((sheet) => sheet.sheetId === response.workbook.sheets?.[0]?.sheetId)
          .flatMap((sheet) => Object.entries(sheet.cells || {})) || [],
      ));
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load workbook.');
    } finally {
      setWorkbooksLoading(false);
    }
  };

  const askWorkbookAssistant = async () => {
    if (!selectedWorkbook) return;
    setWorkbooksLoading(true);
    setError('');
    try {
      const response = await apiRequest<{ message: string }>('/ai/kimbi', {
        token,
        method: 'POST',
        body: {
          prompt: sheetPrompt,
          workbookId: selectedWorkbook._id,
          context: {
            sheetName: selectedWorkbook.sheets?.find((sheet) => sheet.sheetId === selectedSheetId)?.name || 'Sheet1',
            selectedRange: cellAddress,
            headers: [],
            rows: [],
          },
        },
      });
      setSheetAiResponse(response.message);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to ask the workbook assistant.');
    } finally {
      setWorkbooksLoading(false);
    }
  };

  const loadSchoolRecords = async (type: 'attendance' | 'fees' | 'results') => {
    setSchoolRecordsType(type);
    setSchoolRecordsLoading(true);
    setError('');
    try {
      const response = await apiRequest<Record<string, unknown>>(`/school/${type}`, { token });
      const records = response[type];
      setSchoolRecords(Array.isArray(records) ? records as Array<Record<string, unknown>> : []);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load school records.');
    } finally {
      setSchoolRecordsLoading(false);
    }
  };

  const saveAttendance = async () => {
    setSchoolRecordsLoading(true);
    setError('');
    try {
      await apiRequest('/school/attendance', {
        token,
        method: 'POST',
        body: {
          student: attendanceStudentId,
          class: attendanceClassId,
          date: attendanceDate,
          status: attendanceStatus,
        },
      });
      setNotice('Attendance saved.');
      await loadSchoolRecords('attendance');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to save attendance.');
      setSchoolRecordsLoading(false);
    }
  };

  const saveFeePayment = async () => {
    setSchoolRecordsLoading(true);
    setError('');
    try {
      await apiRequest('/school/fees', {
        token,
        method: 'POST',
        body: {
          student: feeStudentId,
          amountKes: Number(feeAmount),
          term: feeTerm,
          reference: feeReference,
          paidAt: new Date().toISOString(),
        },
      });
      setNotice('Fee payment saved.');
      await loadSchoolRecords('fees');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to save fee payment.');
      setSchoolRecordsLoading(false);
    }
  };

  const saveResult = async () => {
    setSchoolRecordsLoading(true);
    setError('');
    try {
      await apiRequest('/school/results', {
        token,
        method: 'POST',
        body: {
          student: resultStudentId,
          class: resultClassId,
          exam: resultExam,
          subject: resultSubject,
          marks: Number(resultMarks),
          maxMarks: Number(resultMaxMarks),
        },
      });
      setNotice('School result saved.');
      await loadSchoolRecords('results');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to save school result.');
      setSchoolRecordsLoading(false);
    }
  };

  const createSchoolStudent = async () => {
    setSchoolRecordsLoading(true);
    setError('');
    try {
      await apiRequest('/school/students', {
        token,
        method: 'POST',
        body: {
          firstName: studentFirstName,
          lastName: studentLastName,
          class: studentClassId,
        },
      });
      setStudentFirstName('');
      setStudentLastName('');
      setStudentClassId('');
      setNotice('School student created.');
      await openSchool();
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to create school student.');
      setSchoolRecordsLoading(false);
    }
  };

  const createSchoolClass = async () => {
    setSchoolRecordsLoading(true);
    setError('');
    try {
      await apiRequest('/school/classes', {
        token,
        method: 'POST',
        body: {
          name: classNameDraft,
          grade: classGrade,
          capacity: Number(classCapacity),
        },
      });
      setClassNameDraft('');
      setClassGrade('');
      setNotice('School class created.');
      await openSchool();
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to create school class.');
      setSchoolRecordsLoading(false);
    }
  };

  const createTimetableEntry = async () => {
    setSchoolRecordsLoading(true);
    setError('');
    try {
      await apiRequest('/school/timetable', {
        token,
        method: 'POST',
        body: {
          classId: timetableClassId,
          dayOfWeek: timetableDay,
          startTime: timetableStart,
          endTime: timetableEnd,
          subject: timetableSubject,
          location: timetableLocation,
        },
      });
      setNotice('Timetable entry created.');
      setTimetableSubject('');
      setTimetableLocation('');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to create timetable entry.');
    } finally {
      setSchoolRecordsLoading(false);
    }
  };

  const loadTimetable = async () => {
    setSchoolRecordsLoading(true);
    setError('');
    try {
      const response = await apiRequest<{
        timetable: Array<{
          _id: string;
          dayOfWeek?: string;
          startTime?: string;
          endTime?: string;
          subject?: string;
          location?: string;
          schoolClass?: { name?: string };
        }>;
      }>('/school/timetable', { token });
      setTimetableEntries(response.timetable);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load timetable.');
    } finally {
      setSchoolRecordsLoading(false);
    }
  };

  const loadSchoolReports = async () => {
    setSchoolRecordsLoading(true);
    setError('');
    try {
      const response = await apiRequest<{
        reports: Array<{ _id: string; name?: string; type?: string; description?: string }>;
      }>('/school/reports', { token });
      setSchoolReports(response.reports);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load school reports.');
    } finally {
      setSchoolRecordsLoading(false);
    }
  };

  const loadCustomTables = async () => {
    setSchoolRecordsLoading(true);
    setError('');
    try {
      const response = await apiRequest<{
        tables: Array<{ _id: string; name: string }>;
      }>('/school/custom-tables', { token });
      setCustomTables(response.tables);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load custom tables.');
    } finally {
      setSchoolRecordsLoading(false);
    }
  };

  const createCustomTable = async () => {
    setSchoolRecordsLoading(true);
    setError('');
    try {
      const response = await apiRequest<{ table: { _id: string; name: string } }>('/school/custom-tables', {
        token,
        method: 'POST',
        body: { name: customTableName },
      });
      setCustomTables((tables) => [response.table, ...tables]);
      setCustomTableName('');
      setNotice('Custom table created.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to create custom table.');
    } finally {
      setSchoolRecordsLoading(false);
    }
  };

  const loadCustomTableRows = async (tableId: string) => {
    setSelectedCustomTableId(tableId);
    setSchoolRecordsLoading(true);
    setError('');
    try {
      const response = await apiRequest<{
        rows: Array<{ _id: string; values?: Record<string, unknown> }>;
      }>(`/school/custom-tables/${tableId}/rows`, { token });
      setCustomTableRows(response.rows);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load custom table rows.');
    } finally {
      setSchoolRecordsLoading(false);
    }
  };

  const createCustomTableRow = async () => {
    if (!selectedCustomTableId) return;
    setSchoolRecordsLoading(true);
    setError('');
    try {
      let values: Record<string, unknown>;
      try {
        values = JSON.parse(customTableRowValues || '{}') as Record<string, unknown>;
      } catch {
        throw new Error('Enter custom table row values as valid JSON.');
      }
      await apiRequest(`/school/custom-tables/${selectedCustomTableId}/rows`, {
        token,
        method: 'POST',
        body: { values },
      });
      setCustomTableRowValues('');
      setNotice('Custom table row created.');
      await loadCustomTableRows(selectedCustomTableId);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to create custom table row.');
    } finally {
      setSchoolRecordsLoading(false);
    }
  };

  const deleteCustomTableRow = async (rowId: string) => {
    if (!selectedCustomTableId) return;
    setSchoolRecordsLoading(true);
    setError('');
    try {
      await apiRequest(`/school/custom-tables/${selectedCustomTableId}/rows/${rowId}`, {
        token,
        method: 'DELETE',
      });
      setCustomTableRows((rows) => rows.filter((row) => row._id !== rowId));
      setNotice('Custom table row deleted.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to delete custom table row.');
    } finally {
      setSchoolRecordsLoading(false);
    }
  };

  const addCustomTableColumn = async () => {
    if (!selectedCustomTableId) return;
    setSchoolRecordsLoading(true);
    setError('');
    try {
      await apiRequest(`/school/custom-tables/${selectedCustomTableId}/columns`, {
        token,
        method: 'POST',
        body: {
          label: customColumnLabel,
          type: customColumnType,
          required: false,
        },
      });
      setCustomColumnLabel('');
      setNotice('Custom table column added.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to add custom table column.');
    } finally {
      setSchoolRecordsLoading(false);
    }
  };

  const deleteCustomTable = async (tableId: string) => {
    setSchoolRecordsLoading(true);
    setError('');
    try {
      await apiRequest(`/school/custom-tables/${tableId}`, {
        token,
        method: 'DELETE',
      });
      setCustomTables((tables) => tables.filter((table) => table._id !== tableId));
      if (selectedCustomTableId === tableId) {
        setSelectedCustomTableId('');
        setCustomTableRows([]);
      }
      setNotice('Custom table deleted.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to delete custom table.');
    } finally {
      setSchoolRecordsLoading(false);
    }
  };

  const loadSchoolAudit = async () => {
    setSchoolRecordsLoading(true);
    setError('');
    try {
      const response = await apiRequest<{
        logs: Array<{
          _id: string;
          action?: string;
          actorName?: string;
          entityName?: string;
          details?: string;
          createdAt?: string;
        }>;
      }>('/school/audit-history?page=1&limit=100', { token });
      setSchoolAuditEntries(response.logs);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load school audit history.');
    } finally {
      setSchoolRecordsLoading(false);
    }
  };

  const loadAdminAudit = async () => {
    setLoadingAdminMetrics(true);
    setError('');
    try {
      const response = await apiRequest<{
        logs: Array<{
          _id: string;
          action?: string;
          actorName?: string;
          entityName?: string;
          details?: string;
          createdAt?: string;
        }>;
      }>('/admin/audit-logs?page=1&limit=100', { token });
      setAdminAuditEntries(response.logs);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load admin audit history.');
    } finally {
      setLoadingAdminMetrics(false);
    }
  };

  const loadAdminCourses = async () => {
    setLoadingAdminCourses(true);
    setError('');
    try {
      const response = await apiRequest<{
        courses: Array<{ _id: string; title: string; status?: string }>;
      }>('/admin/courses?page=1&limit=100', { token });
      setAdminCourses(response.courses);
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load admin courses.');
    } finally {
      setLoadingAdminCourses(false);
    }
  };

  const archiveAdminCourse = async (courseId: string) => {
    setUpdatingAdminCourseId(courseId);
    setError('');
    try {
      await apiRequest(`/admin/courses/${courseId}`, {
        token,
        method: 'PATCH',
        body: { status: 'archived' },
      });
      setAdminCourses((courses) => courses.map((course) => course._id === courseId
        ? { ...course, status: 'archived' }
        : course));
      setNotice('Course archived.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to archive course.');
    } finally {
      setUpdatingAdminCourseId('');
    }
  };

  const deleteAdminCourse = async (courseId: string) => {
    setUpdatingAdminCourseId(courseId);
    setError('');
    try {
      await apiRequest(`/admin/courses/${courseId}`, {
        token,
        method: 'DELETE',
      });
      setAdminCourses((courses) => courses.filter((course) => course._id !== courseId));
      setNotice('Course deleted.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to delete course.');
    } finally {
      setUpdatingAdminCourseId('');
    }
  };

  const createAdminEnrollment = async () => {
    setAdminEnrollmentSaving(true);
    setError('');
    try {
      await apiRequest('/admin/enrollments', {
        token,
        method: 'POST',
        body: {
          studentId: adminEnrollmentStudentId,
          courseId: adminEnrollmentCourseId,
        },
      });
      setNotice('Enrollment created.');
      setAdminEnrollmentStudentId('');
      setAdminEnrollmentCourseId('');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to create enrollment.');
    } finally {
      setAdminEnrollmentSaving(false);
    }
  };

  const saveWorkbookCell = async () => {
    if (!selectedWorkbook || !selectedSheetId) return;
    setWorkbooksLoading(true);
    setError('');
    try {
      await apiRequest(`/workbooks/${selectedWorkbook._id}/cells/batch`, {
        token,
        method: 'PATCH',
        body: {
          sheetId: selectedSheetId,
          mutations: [{
            address: cellAddress,
            v: cellValue,
          }],
        },
      });
      setNotice(`Saved ${cellAddress}`);
      setSheetCells((current) => ({
        ...current,
        [cellAddress]: { v: cellValue },
      }));
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to save workbook cell.');
    } finally {
      setWorkbooksLoading(false);
    }
  };

  const loadSchedule = async () => {
    if (!activeCourse) return;
    setLoadingSchedule(true);
    setError('');
    try {
      const result = await fetchWithCache(
        CACHE_SCHEDULE_KEY(activeCourse._id),
        activeCourse._id,
        getCourseCacheExpiry(activeCourse._id),
        () => apiRequest<{ events: ScheduleEvent[] }>(
          `/learning-tools/schedule?courseId=${encodeURIComponent(activeCourse._id)}`,
          { token },
        ),
      );
      setScheduleEvents(result.value.events);
      setUsingCachedData(result.fromCache);
      setShowSchedule(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load the course schedule');
    } finally {
      setLoadingSchedule(false);
    }
  };

  const createScheduleEvent = async () => {
    if (!activeCourse) return;
    setLoadingSchedule(true);
    setError('');
    try {
      await apiRequest('/learning-tools/schedule', {
        token,
        method: 'POST',
        body: {
          courseId: activeCourse._id,
          title: scheduleTitle,
          startsAt: new Date(scheduleStartsAt).toISOString(),
          ...(scheduleEndsAt ? { endsAt: new Date(scheduleEndsAt).toISOString() } : {}),
        },
      });
      setScheduleTitle('');
      setScheduleStartsAt('');
      setScheduleEndsAt('');
      setNotice('Schedule event created.');
      await loadSchedule();
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to create schedule event.');
    } finally {
      setLoadingSchedule(false);
    }
  };

  const deleteScheduleEvent = async (eventId: string) => {
    setLoadingSchedule(true);
    setError('');
    try {
      await apiRequest(`/learning-tools/schedule/${eventId}`, {
        token,
        method: 'DELETE',
      });
      setScheduleEvents((events) => events.filter((event) => event._id !== eventId));
      setNotice('Schedule event removed.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to remove schedule event.');
    } finally {
      setLoadingSchedule(false);
    }
  };

  const updateScheduleEvent = async (event: ScheduleEvent) => {
    setLoadingSchedule(true);
    setError('');
    try {
      await apiRequest(`/learning-tools/schedule/${event._id}`, {
        token,
        method: 'PATCH',
        body: {
          title: event.title,
          startsAt: event.startsAt,
          endsAt: event.endsAt,
          location: event.location,
          description: event.description,
        },
      });
      setNotice('Schedule event updated.');
      await loadSchedule();
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to update schedule event.');
    } finally {
      setLoadingSchedule(false);
    }
  };

  const loadResources = async () => {
    if (!activeCourse) return;
    setScreen('resources');
    setLoadingSection(true);
    setError('');
    try {
      const result = await fetchWithCache(
        CACHE_RESOURCES_KEY(activeCourse._id),
        activeCourse._id,
        getCourseCacheExpiry(activeCourse._id),
        () => apiRequest<{ resources: CourseResource[] }>(
          `/learning-tools/resources?courseId=${encodeURIComponent(activeCourse._id)}`,
          { token },
        ),
      );
      setResources(result.value.resources);
      setUsingCachedData(result.fromCache);
      if (offlineStoreAvailable) {
        const files = await Promise.all(result.value.resources.map(async (resource) => {
          if (resource.type !== 'file') return null;
          const file = await readOfflineFile(user._id, resource._id);
          return file ? [resource._id, file] as const : null;
        }));
        setOfflineFiles(Object.fromEntries(files.filter((file) => file !== null)));
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load course resources');
    } finally {
      setLoadingSection(false);
    }
  };

  const createCourseResource = async () => {
    if (!activeCourse) return;
    setLoadingSection(true);
    setError('');
    try {
      await apiRequest('/learning-tools/resources', {
        token,
        method: 'POST',
        body: {
          courseId: activeCourse._id,
          title: resourceTitle,
          url: resourceUrl,
        },
      });
      setResourceTitle('');
      setResourceUrl('');
      setNotice('Course resource added.');
      await loadResources();
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to create course resource.');
    } finally {
      setLoadingSection(false);
    }
  };

  const deleteCourseResource = async (resourceId: string) => {
    setLoadingSection(true);
    setError('');
    try {
      await apiRequest(`/learning-tools/resources/${resourceId}`, {
        token,
        method: 'DELETE',
      });
      setResources((current) => current.filter((resource) => resource._id !== resourceId));
      setNotice('Course resource removed.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to remove course resource.');
    } finally {
      setLoadingSection(false);
    }
  };

  const downloadResource = async (resource: CourseResource) => {
    if (!activeCourse || resource.type !== 'file') return;
    if (!isOnline) {
      setError('Connect to the internet before downloading this resource.');
      return;
    }
    setDownloadingResourceId(resource._id);
    setError('');
    let targetUri = '';
    try {
      const directory = await makeOfflineDirectory(user._id);
      const fileName = (resource.file?.originalName || resource.title)
        .replace(/[\\/\r\n]/g, '')
        .slice(0, 150) || `${resource._id}.download`;
      targetUri = `${directory}${resource._id}-${fileName}`;
      const response = await FileSystem.downloadAsync(getApiUrl(resource.downloadUrl), targetUri, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status < 200 || response.status >= 300) {
        await FileSystem.deleteAsync(response.uri, { idempotent: true });
        throw new ApiError(`The resource download failed (${response.status}).`, response.status);
      }
      const file: OfflineFile = {
        resourceId: resource._id,
        courseId: activeCourse._id,
        uri: response.uri,
        fileName,
        contentType: response.headers['content-type'] || 'application/octet-stream',
        expiresAt: getCourseCacheExpiry(activeCourse._id),
      };
      if (file.expiresAt <= Date.now()) {
        await FileSystem.deleteAsync(response.uri, { idempotent: true });
        throw new Error('Course access expired before the resource could be saved offline.');
      }
      try {
        await saveOfflineFile(user._id, file);
      } catch (storeError) {
        await FileSystem.deleteAsync(response.uri, { idempotent: true });
        throw storeError;
      }
      setOfflineFiles((current) => ({ ...current, [resource._id]: file }));
    } catch (downloadError) {
      let message = downloadError instanceof Error ? downloadError.message : 'Unable to download this resource';
      if (targetUri) {
        try {
          await FileSystem.deleteAsync(targetUri, { idempotent: true });
        } catch (cleanupError) {
          message += ` The partial download could not be removed: ${
            cleanupError instanceof Error ? cleanupError.message : 'unknown file-system error'
          }`;
        }
      }
      if (downloadError instanceof ApiError && downloadError.status === 401) {
        try {
          await clearOfflineContent(user._id);
        } finally {
          onSignOut();
        }
      } else if (downloadError instanceof ApiError && downloadError.status === 403 && activeCourse) {
        try {
          await clearCourseOfflineContent(activeCourse._id);
        } catch (cleanupError) {
          message += ` Course cache cleanup failed: ${
            cleanupError instanceof Error ? cleanupError.message : 'unknown storage error'
          }`;
        }
      }
      setError(message);
    } finally {
      setDownloadingResourceId('');
    }
  };

  const shareOfflineResource = async (resourceId: string) => {
    try {
      const file = offlineFiles[resourceId] || (
        offlineStoreAvailable ? await readOfflineFile(user._id, resourceId) : null
      );
      if (!file) {
        setError('This resource is not downloaded or its offline access has expired.');
        return;
      }
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        setError('This device cannot open downloaded files from the app.');
        return;
      }
      await Sharing.shareAsync(file.uri, { mimeType: file.contentType, dialogTitle: file.fileName });
    } catch (shareError) {
      setError(shareError instanceof Error ? shareError.message : 'Unable to open this downloaded resource');
    }
  };

  const loadAssignments = async () => {
    if (!activeCourse) return;
    setScreen('assignments');
    setLoadingSection(true);
    setError('');
    try {
      const result = await fetchWithCache(
        CACHE_ASSIGNMENTS_KEY(activeCourse._id),
        activeCourse._id,
        getCourseCacheExpiry(activeCourse._id),
        () => apiRequest<{ assignments: Assignment[] }>(
          `/learning-tools/assignments?courseId=${encodeURIComponent(activeCourse._id)}`,
          { token },
        ),
      );
      setAssignments(result.value.assignments);
      setUsingCachedData(result.fromCache);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load assignments');
    } finally {
      setLoadingSection(false);
    }
  };

  const createCourseAssignment = async () => {
    if (!activeCourse) return;
    setLoadingSection(true);
    setError('');
    try {
      await apiRequest('/learning-tools/assignments', {
        token,
        method: 'POST',
        body: {
          courseId: activeCourse._id,
          title: assignmentTitle,
          instructions: assignmentInstructions,
          dueAt: new Date(assignmentDueAt).toISOString(),
        },
      });
      setAssignmentTitle('');
      setAssignmentInstructions('');
      setAssignmentDueAt('');
      setNotice('Assignment created.');
      await loadAssignments();
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to create assignment.');
    } finally {
      setLoadingSection(false);
    }
  };

  const deleteCourseAssignment = async (assignmentId: string) => {
    setLoadingSection(true);
    setError('');
    try {
      await apiRequest(`/learning-tools/assignments/${assignmentId}`, {
        token,
        method: 'DELETE',
      });
      setAssignments((current) => current.filter((assignment) => assignment._id !== assignmentId));
      setNotice('Assignment deleted.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to delete assignment.');
    } finally {
      setLoadingSection(false);
    }
  };

  const gradeAssignmentSubmission = async (submissionId: string) => {
    setLoadingSection(true);
    setError('');
    try {
      await apiRequest(`/learning-tools/submissions/${submissionId}/grade`, {
        token,
        method: 'PATCH',
        body: {
          points: Number(gradePoints),
          feedback: gradeFeedback,
        },
      });
      setNotice('Submission graded.');
      setAssignmentSubmissions((submissions) => submissions.map((submission) => submission._id === submissionId
        ? {
          ...submission,
          points: Number(gradePoints),
          feedback: gradeFeedback,
          gradedAt: new Date().toISOString(),
        }
        : submission));
      setGradingSubmissionId('');
      setGradePoints('');
      setGradeFeedback('');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to grade submission.');
    } finally {
      setLoadingSection(false);
    }
  };

  const updateCourseAssignment = async (assignment: Assignment) => {
    setLoadingSection(true);
    setError('');
    try {
      await apiRequest(`/learning-tools/assignments/${assignment._id}`, {
        token,
        method: 'PATCH',
        body: {
          title: assignmentEditTitle || `${assignment.title} (edited)`,
          instructions: assignmentEditInstructions || assignment.instructions,
          dueAt: assignmentEditDueAt || assignment.dueAt,
          maxPoints: assignment.maxPoints,
        },
      });
      setNotice('Assignment updated.');
      await loadAssignments();
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to update assignment.');
    } finally {
      setLoadingSection(false);
    }
  };

  const openAssignment = async (assignment: Assignment) => {
    setActiveAssignment(assignment);
    setAssignmentText(assignment.submission?.text || '');
    setAssignmentAttachment(null);
    setError('');
    setScreen('assignment');
    if (!isStudent) {
      setLoadingSection(true);
      try {
        const response = await apiRequest<{
          assignments: Array<{
            _id: string;
            submissions?: AssignmentSubmissionRecord[];
          }>;
        }>(`/learning-tools/assignments?courseId=${encodeURIComponent(activeCourse?._id || '')}`, { token });
          setAssignmentSubmissions(
            response.assignments.find((item) => item._id === assignment._id)?.submissions || [],
          );
      } catch (requestError) {
        setError(requestError instanceof Error
          ? requestError.message
          : 'Unable to load assignment submissions.');
      } finally {
        setLoadingSection(false);
      }
    }
    if (!offlineStoreAvailable) return;
    try {
      const draft = await getOfflineDraft(user._id, `assignment:${assignment._id}`);
      if (draft) {
        setAssignmentText(draft.content);
        if (draft.fileUri) {
          const info = await FileSystem.getInfoAsync(draft.fileUri);
          if (info.exists) {
            setAssignmentAttachment({
              uri: draft.fileUri,
              name: draft.fileName,
              type: draft.fileType,
              size: 'size' in info && typeof info.size === 'number' ? info.size : 0,
            });
          }
        }
      }
    } catch (draftError) {
      setError(draftError instanceof Error ? draftError.message : 'Unable to load the saved assignment draft');
    }
  };

  const pickAssignmentAttachment = async () => {
    setError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const picked = result.assets[0];
      const info = await FileSystem.getInfoAsync(picked.uri);
      const size = picked.size ?? ('size' in info && typeof info.size === 'number' ? info.size : Number.NaN);
      if (!Number.isFinite(size)) {
        throw new Error('The selected file size could not be verified.');
      }
      if (size > MAX_LEARNING_FILE_BYTES) {
        throw new Error('Assignment attachments must be 10 MB or smaller.');
      }
      const directory = await makeOfflineDirectory(user._id);
      const name = (picked.name || 'assignment-file')
        .replace(/[\\/\r\n]/g, '')
        .slice(0, 150) || 'assignment-file';
      const uri = `${directory}draft-${Crypto.randomUUID()}-${name}`;
      await FileSystem.copyAsync({ from: picked.uri, to: uri });
      setAssignmentAttachment({
        uri,
        name,
        type: picked.mimeType || 'application/octet-stream',
        size,
      });
    } catch (pickerError) {
      setError(pickerError instanceof Error ? pickerError.message : 'Unable to select an attachment');
    }
  };

  const persistAssignmentDraft = async () => {
    if (!activeCourse || !activeAssignment || !offlineStoreAvailable) {
      throw new Error(offlineStoreError || 'Encrypted offline storage is unavailable.');
    }
    if (activeAssignment.submission?.gradedAt) {
      throw new Error('A graded assignment submission can no longer be changed.');
    }
    if (!assignmentText.trim() && !assignmentAttachment) {
      throw new Error('Enter an assignment response or attach a file before saving.');
    }
    const draftId = `assignment:${activeAssignment._id}`;
    const previous = await getOfflineDraft(user._id, draftId);
    await saveOfflineDraft(user._id, {
      id: draftId,
      kind: 'assignment',
      courseId: activeCourse._id,
      targetId: activeAssignment._id,
      parentId: null,
      content: assignmentText,
      fileUri: assignmentAttachment?.uri || '',
      fileName: assignmentAttachment?.name || '',
      fileType: assignmentAttachment?.type || '',
      dueAt: new Date(activeAssignment.dueAt).getTime(),
    });
    if (previous?.fileUri && previous.fileUri !== assignmentAttachment?.uri) {
      await FileSystem.deleteAsync(previous.fileUri, { idempotent: true });
    }
    setOfflineDrafts(await getOfflineDrafts(user._id, activeCourse._id));
  };

  const saveAssignmentDraft = async () => {
    setUploadingAssignmentDraft(true);
    setError('');
    try {
      await persistAssignmentDraft();
    } catch (draftError) {
      setError(draftError instanceof Error ? draftError.message : 'Unable to save the assignment draft');
    } finally {
      setUploadingAssignmentDraft(false);
    }
  };

  const queueAssignmentSubmission = async () => {
    if (!activeAssignment || !offlineStoreAvailable) {
      setError(offlineStoreError || 'Encrypted offline storage is unavailable.');
      return;
    }
    setUploadingAssignmentDraft(true);
    setError('');
    try {
      await persistAssignmentDraft();
      await queueOfflineDraft(user._id, `assignment:${activeAssignment._id}`, createMutationId());
      setOfflineDrafts(await getOfflineDrafts(user._id, activeCourse?._id));
      setSyncRevision((value) => value + 1);
    } catch (queueError) {
      setError(queueError instanceof Error ? queueError.message : 'Unable to queue the assignment submission');
    } finally {
      setUploadingAssignmentDraft(false);
    }
  };

  const loadDiscussions = async () => {
    if (!activeCourse) return;
    setScreen('discussions');
    setLoadingSection(true);
    setError('');
    try {
      const result = await fetchWithCache(
        CACHE_DISCUSSIONS_KEY(activeCourse._id),
        activeCourse._id,
        getCourseCacheExpiry(activeCourse._id),
        () => apiRequest<{ posts: DiscussionPost[] }>(
          `/learning-tools/discussions?courseId=${encodeURIComponent(activeCourse._id)}`,
          { token },
        ),
      );
      setDiscussionPosts(result.value.posts);
      setUsingCachedData(result.fromCache);
      if (offlineStoreAvailable) {
        setOfflineDrafts(await getOfflineDrafts(user._id, activeCourse._id));
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Unable to load discussions');
    } finally {
      setLoadingSection(false);
    }
  };

  const saveDiscussionDraft = async (queueForPosting: boolean) => {
    if (!activeCourse || !offlineStoreAvailable || !discussionText.trim()) {
      setError(offlineStoreError || 'Enter a message and make sure encrypted offline storage is available.');
      return;
    }
    const draftId = editingDiscussionDraftId || `discussion:${Crypto.randomUUID()}`;
    try {
      await saveOfflineDraft(user._id, {
        id: draftId,
        kind: 'discussion',
        courseId: activeCourse._id,
        targetId: '',
        parentId: replyTarget?._id || null,
        content: discussionText.trim(),
        fileUri: '',
        fileName: '',
        fileType: '',
        dueAt: null,
      });
      if (queueForPosting) {
        await queueOfflineDraft(user._id, draftId, createMutationId());
      }
      setDiscussionText('');
      setReplyTarget(null);
      setEditingDiscussionDraftId('');
      setOfflineDrafts(await getOfflineDrafts(user._id, activeCourse._id));
      if (queueForPosting) setSyncRevision((value) => value + 1);
    } catch (draftError) {
      setError(draftError instanceof Error ? draftError.message : 'Unable to save the discussion draft');
    }
  };

  const queueDiscussionDraft = async (draft: OfflineDraft) => {
    try {
      await queueOfflineDraft(user._id, draft.id, createMutationId());
      setOfflineDrafts(await getOfflineDrafts(user._id, activeCourse?._id));
      if (editingDiscussionDraftId === draft.id) {
        setEditingDiscussionDraftId('');
        setDiscussionText('');
        setReplyTarget(null);
      }
      setSyncRevision((value) => value + 1);
    } catch (queueError) {
      setError(queueError instanceof Error ? queueError.message : 'Unable to queue this discussion post');
    }
  };

  const homeCourses = user.role === 'student'
    ? enrollments
      .map((enrollment) => enrollment.course)
      .filter((course): course is Course => Boolean(course))
    : managedCourses;
  const lessons = activeCourse?.lessons || [];
  const selectedLesson = lessons.find((lesson) => lesson._id === selectedLessonId);
  const isStudent = user.role === 'student';
  const hasValidEnrollmentAccess = (enrollment: Enrollment) => {
    if (!enrollment.hasAccess) return false;
    if (!enrollment.accessExpiresAt) return true;
    const expiresAt = new Date(enrollment.accessExpiresAt).getTime();
    return Number.isFinite(expiresAt) && expiresAt > Date.now();
  };

  const openAnnouncements = () => {
    setScreen('announcements');
  };

  const openCourses = () => {
    setScreen('courses');
  };

  const loadStudentGrades = async () => {
    setLoadingSection(true);
    setError('');
    try {
      const enrollmentResponse = await apiRequest<{ enrollments: Enrollment[] }>('/enrollments/my-courses', { token });
      const courseIds = enrollmentResponse.enrollments
        .map((enrollment) => enrollment.course?._id)
        .filter((courseId): courseId is string => Boolean(courseId));
      const responses = await Promise.all(courseIds.map((courseId) =>
        apiRequest<{
          grades: Array<{
            _id: string;
            points?: number;
            feedback?: string;
            assignment?: { title?: string };
          }>;
        }>(`/learning-tools/grades?courseId=${encodeURIComponent(courseId)}`, { token })
      ));
      setStudentGrades(responses.flatMap((response) => response.grades));
      setScreen('grades');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to load grades.');
    } finally {
      setLoadingSection(false);
    }
  };

  const navButton = (title: string, destination: Screen) => (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        setScreen(destination);
        setShowSchedule(false);
      }}
      style={[styles.navButton, screen === destination && styles.navButtonActive]}
    >
      <Text style={[styles.navButtonText, screen === destination && styles.navButtonTextActive]}>
        {title}
      </Text>
    </Pressable>
  );

  const isMainScreen = screen === 'home' || screen === 'admin' || screen === 'admin-users'
    || screen === 'permissions' || screen === 'branding' || screen === 'profile' || screen === 'security' || screen === 'create-course'
    || screen === 'ai' || screen === 'school' || screen === 'spreadsheets'
    || screen === 'courses' || screen === 'announcements' || screen === 'create-announcement'
    || screen === 'grades';
  const assignmentDraft = activeAssignment
    ? offlineDrafts.find((draft) => draft.id === `assignment:${activeAssignment._id}`)
    : undefined;
  const courseDrafts = activeCourse
    ? offlineDrafts.filter((draft) => draft.courseId === activeCourse._id)
    : [];

  const openResourceLink = async (url: string) => {
    try {
      const parsedUrl = new URL(url);
      if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
        throw new Error('Only secure web links can be opened from the app.');
      }
      await Linking.openURL(parsedUrl.toString());
    } catch (linkError) {
      setError(linkError instanceof Error ? linkError.message : 'Unable to open this resource link');
    }
  };

  const removeDraft = async (draft: OfflineDraft): Promise<boolean> => {
    try {
      await removeOfflineDraft(user._id, draft.id);
      setOfflineDrafts(await getOfflineDrafts(user._id, activeCourse?._id));
      if (editingDiscussionDraftId === draft.id) {
        setEditingDiscussionDraftId('');
        setDiscussionText('');
        setReplyTarget(null);
      }
      return true;
    } catch (draftError) {
      setError(draftError instanceof Error ? draftError.message : 'Unable to delete this offline draft');
      return false;
    }
  };

  const editDiscussionDraft = (draft: OfflineDraft) => {
    setEditingDiscussionDraftId(draft.id);
    setDiscussionText(draft.content);
    setReplyTarget(draft.parentId
      ? discussionPosts.find((post) => post._id === draft.parentId) || null
      : null);
  };

  const deleteDiscussionPost = async (postId: string) => {
    setLoadingSection(true);
    setError('');
    try {
      await apiRequest(`/learning-tools/discussions/${postId}`, {
        token,
        method: 'DELETE',
      });
      setDiscussionPosts((posts) => posts.filter((post) => post._id !== postId));
      setNotice('Discussion post deleted.');
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to delete discussion post.');
    } finally {
      setLoadingSection(false);
    }
  };

  const updateDiscussionPost = async (post: DiscussionPost) => {
    setLoadingSection(true);
    setError('');
    try {
      await apiRequest(`/learning-tools/discussions/${post._id}`, {
        token,
        method: 'PATCH',
        body: { content: `${post.content} (edited)` },
      });
      setNotice('Discussion post updated.');
      await loadDiscussions();
    } catch (requestError) {
      setError(requestError instanceof Error
        ? requestError.message
        : 'Unable to update discussion post.');
    } finally {
      setLoadingSection(false);
    }
  };

  return (
    <View style={styles.page}>
      <View style={[styles.header, { borderTopColor: brandingPrimary, borderTopWidth: 3 }]}>
        <View>
          <Text style={[styles.headerTitle, { color: brandingPrimary }]}>LMSApp</Text>
          <Text style={styles.headerSubtitle}>{user.name} · {user.role}</Text>
          <Text style={styles.connectionStatus}>
            {!isOnline ? 'OFFLINE' : offlineSession ? 'REVALIDATING' : 'ONLINE'}
            {usingCachedData ? ' · SAVED DATA' : ''}
            {isSyncing ? ' · SYNCING' : ''}
          </Text>
        </View>
        <Pressable accessibilityRole="button" onPress={onSignOut} style={styles.signOutButton}>
          <Text style={[styles.signOutText, { color: brandingPrimary }]}>Sign out</Text>
        </Pressable>
      </View>
      {isMainScreen ? (
        <View style={styles.nav}>
          {navButton('Home', 'home')}
          <Pressable accessibilityRole="button" onPress={openProfile} style={styles.navButton}>
            <Text style={styles.navButtonText}>Profile</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => { void openSecurity(); }} style={styles.navButton}>
            <Text style={styles.navButtonText}>Security</Text>
          </Pressable>
          {user.role === 'admin' || user.role === 'superadmin'
            ? navButton('Admin', 'admin')
            : null}
          {user.role === 'admin' || user.role === 'superadmin'
            ? navButton('Users', 'admin-users')
            : null}
          {user.role === 'superadmin'
            ? <Pressable accessibilityRole="button" onPress={() => { void openPermissions(); }} style={styles.navButton}>
                <Text style={styles.navButtonText}>Permissions</Text>
              </Pressable>
            : null}
          {user.role === 'superadmin'
            ? <Pressable accessibilityRole="button" onPress={() => { void openBranding(); }} style={styles.navButton}>
                <Text style={styles.navButtonText}>Branding</Text>
              </Pressable>
            : null}
          {user.role === 'instructor' || user.role === 'admin' || user.role === 'superadmin'
            ? navButton('Create', 'create-course')
            : null}
          <Pressable accessibilityRole="button" onPress={() => { void openAi(); }} style={styles.navButton}>
            <Text style={styles.navButtonText}>AI</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => { void openSchool(); }} style={styles.navButton}>
            <Text style={styles.navButtonText}>School</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => { void openSpreadsheets(); }} style={styles.navButton}>
            <Text style={styles.navButtonText}>Sheets</Text>
          </Pressable>
          {navButton('Courses', 'courses')}
          {navButton('Announcements', 'announcements')}
          {isStudent ? (
            <Pressable accessibilityRole="button" onPress={() => { void loadStudentGrades(); }} style={styles.navButton}>
              <Text style={styles.navButtonText}>Grades</Text>
            </Pressable>
          ) : null}
          {user.role === 'admin' || user.role === 'superadmin'
            ? navButton('Publish', 'create-announcement')
            : null}
        </View>
      ) : null}
      <ScrollView contentContainerStyle={styles.content}>
        {offlineStoreError ? (
          <Text accessibilityRole="alert" style={styles.storageWarning}>{offlineStoreError}</Text>
        ) : null}
        {error ? (
          <View style={styles.error}>
            <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
            {(screen === 'home' || screen === 'announcements') ? (
              <Pressable accessibilityRole="button" onPress={() => setReloadHome((value) => value + 1)}>
                <Text style={styles.retryText}>Retry loading</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
        {screen === 'home' ? (
          <>
            <Text style={styles.eyebrow}>{isStudent ? 'STUDENT WORKSPACE' : 'STAFF WORKSPACE'}</Text>
            <Text style={styles.heading}>{isStudent ? 'My learning' : 'Your courses'}</Text>
            {loadingHome ? <ActivityIndicator color={brand} /> : (
              <>
                <View style={styles.sectionHeading}>
                  <Text style={styles.sectionTitle}>{isStudent ? 'Enrolled courses' : 'Managed courses'}</Text>
                  <Pressable accessibilityRole="button" onPress={openCourses}>
                    <Text style={styles.linkText}>View all</Text>
                  </Pressable>
                </View>
                {homeCourses.length ? homeCourses.slice(0, 5).map((course) => {
                  const enrollment = enrollments.find((item) => item.course?._id === course._id);
                  const lessonCount = course.lessonCount ?? course.lessons?.length;
                  const showLessonCount = !isStudent || Boolean(enrollment && hasValidEnrollmentAccess(enrollment));
                  return (
                    <Pressable key={course._id} onPress={() => { void openCourse(course._id); }} style={styles.card}>
                      <Text style={styles.cardTitle}>{course.title}</Text>
                      <Text style={styles.muted}>{course.instructor?.name || 'Instructor'}
                        {showLessonCount && lessonCount !== undefined ? ` · ${lessonCount} lessons` : ''}
                      </Text>
                      {enrollment ? (
                        <Text style={styles.progressText}>
                          {enrollment.progress}% complete · {hasValidEnrollmentAccess(enrollment) ? 'Access available' : 'Access unavailable'}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                }) : !error ? <Text style={styles.emptyText}>No courses are available here yet.</Text> : null}
              </>
            )}
            <View style={styles.sectionHeading}>
              <Text style={styles.sectionTitle}>Latest announcements</Text>
              <Pressable accessibilityRole="button" onPress={openAnnouncements}>
                <Text style={styles.linkText}>View all</Text>
              </Pressable>
            </View>
            {announcements.slice(0, 3).map((announcement) => (
              <View key={announcement._id} style={styles.card}>
                <Text style={styles.cardTitle}>{announcement.title}</Text>
                <Text style={styles.muted}>{formatDate(announcement.createdAt)}</Text>
                <Text style={styles.bodyText}>{displayText(announcement.body)}</Text>
              </View>
            ))}
            {!announcements.length && !loadingHome && !error ? (
              <Text style={styles.emptyText}>No announcements to show.</Text>
            ) : null}
          </>
        ) : null}

        {screen === 'admin' ? (
          <>
            <Text style={styles.eyebrow}>ADMINISTRATION</Text>
            <Text style={styles.heading}>Platform dashboard</Text>
            {loadingAdminMetrics ? <ActivityIndicator color={brand} /> : null}
            {adminMetrics ? (
              <>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Users</Text>
                  <Text style={styles.bodyText}>
                    {adminMetrics.users.total} total · {adminMetrics.users.active} active · {adminMetrics.users.suspended} suspended
                  </Text>
                  {Object.entries(adminMetrics.users.byRole).map(([role, count]) => (
                    <Text key={role} style={styles.muted}>{role}: {count}</Text>
                  ))}
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Courses</Text>
                  <Text style={styles.bodyText}>
                    {adminMetrics.courses.total} total · {adminMetrics.courses.published} published · {adminMetrics.courses.archived} archived
                  </Text>
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Enrollments</Text>
                  <Text style={styles.bodyText}>{adminMetrics.enrollments.total} total</Text>
                </View>
                {user.role === 'superadmin' ? (
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>Create enrollment</Text>
                    <Text style={styles.label}>Student ID</Text>
                    <TextInput
                      autoCapitalize="none"
                      onChangeText={setAdminEnrollmentStudentId}
                      style={styles.input}
                      value={adminEnrollmentStudentId}
                    />
                    <Text style={styles.label}>Course ID</Text>
                    <TextInput
                      autoCapitalize="none"
                      onChangeText={setAdminEnrollmentCourseId}
                      style={styles.input}
                      value={adminEnrollmentCourseId}
                    />
                    <ActionButton
                      title={adminEnrollmentSaving ? 'Creating...' : 'Create enrollment'}
                      onPress={() => { void createAdminEnrollment(); }}
                      disabled={adminEnrollmentSaving || !adminEnrollmentStudentId || !adminEnrollmentCourseId}
                    />
                  </View>
                ) : null}
                <View style={styles.card}>
                  <View style={styles.sectionHeading}>
                    <Text style={styles.cardTitle}>Course administration</Text>
                    <Pressable accessibilityRole="button" onPress={() => { void loadAdminCourses(); }}>
                      <Text style={styles.linkText}>Load</Text>
                    </Pressable>
                  </View>
                  {loadingAdminCourses ? <ActivityIndicator color={brand} /> : null}
                  {adminCourses.map((course) => (
                    <View key={course._id} style={styles.card}>
                      <Text style={styles.cardTitle}>{course.title}</Text>
                      <Text style={styles.muted}>{course.status || 'status unavailable'}</Text>
                      {course.status !== 'archived' ? (
                        <ActionButton
                          title={updatingAdminCourseId === course._id ? 'Archiving...' : 'Archive'}
                          onPress={() => { void archiveAdminCourse(course._id); }}
                          disabled={updatingAdminCourseId === course._id}
                          secondary
                        />
                      ) : null}
                      <ActionButton
                        title={updatingAdminCourseId === course._id ? 'Removing...' : 'Delete'}
                        onPress={() => { void deleteAdminCourse(course._id); }}
                        disabled={updatingAdminCourseId === course._id}
                        secondary
                      />
                    </View>
                  ))}
                </View>
                <View style={styles.card}>
                  <View style={styles.sectionHeading}>
                    <Text style={styles.cardTitle}>Admin audit history</Text>
                    <Pressable accessibilityRole="button" onPress={() => { void loadAdminAudit(); }}>
                      <Text style={styles.linkText}>Load</Text>
                    </Pressable>
                  </View>
                  {adminAuditEntries.map((entry) => (
                    <View key={entry._id} style={styles.card}>
                      <Text style={styles.cardTitle}>{entry.action || 'Audit event'}</Text>
                      <Text style={styles.muted}>
                        {[entry.actorName, entry.entityName].filter(Boolean).join(' · ')}
                      </Text>
                      {entry.details ? <Text style={styles.bodyText}>{entry.details}</Text> : null}
                      {entry.createdAt ? <Text style={styles.muted}>{formatDate(entry.createdAt)}</Text> : null}
                    </View>
                  ))}
                  {!adminAuditEntries.length ? <Text style={styles.muted}>Load recent admin audit events.</Text> : null}
                </View>
              </>
            ) : null}
            {!loadingAdminMetrics && !adminMetrics && !error ? (
              <Text style={styles.emptyText}>No administration metrics are available.</Text>
            ) : null}
          </>
        ) : null}

        {screen === 'admin-users' ? (
          <>
            <Text style={styles.eyebrow}>ADMINISTRATION</Text>
            <Text style={styles.heading}>Account management</Text>
            {loadingAdminUsers ? <ActivityIndicator color={brand} /> : null}
            {adminUsers.map((target) => {
              const updating = updatingAdminUserId === target._id;
              return (
                <View key={target._id} style={styles.card}>
                  <Text style={styles.cardTitle}>{target.name}</Text>
                  <Text style={styles.muted}>{target.email}</Text>
                  <Text style={styles.bodyText}>{target.role} · {target.isActive ? 'Active' : 'Suspended'}</Text>
                  <View style={styles.switcher}>
                    <ActionButton
                      title={updating ? 'Updating...' : `Role: ${target.role}`}
                      onPress={() => { void updateAdminUserRole(target); }}
                      disabled={updating}
                      secondary
                    />
                    <ActionButton
                      title={target.isActive ? 'Suspend' : 'Activate'}
                      onPress={() => { void updateAdminUserStatus(target); }}
                      disabled={updating}
                    />
                    {user.role === 'superadmin' ? (
                      <ActionButton
                        title="Reset 2FA"
                        onPress={() => { void resetAdminUserTwoFactor(target); }}
                        disabled={updating}
                        secondary
                      />
                    ) : null}
                  </View>
                </View>
              );
            })}
            {!loadingAdminUsers && !adminUsers.length && !error ? (
              <Text style={styles.emptyText}>No accounts are available.</Text>
            ) : null}
          </>
        ) : null}

        {screen === 'permissions' ? (
          <>
            <Text style={styles.eyebrow}>ACCESS CONTROL</Text>
            <Text style={styles.heading}>Role permissions</Text>
            <View style={styles.switcher}>
              {['student', 'instructor', 'admin', 'superadmin'].map((role) => (
                <ActionButton
                  key={role}
                  title={role}
                  onPress={() => setPermissionRole(role)}
                  secondary={permissionRole !== role}
                />
              ))}
            </View>
            {permissionCatalog
              .filter((permission) => permission.roles.includes(permissionRole))
              .map((permission) => {
                const enabled = rolePermissions[permissionRole]?.[permission.key] === true;
                return (
                  <View key={permission.key} style={styles.card}>
                    <View style={styles.sectionHeading}>
                      <Text style={styles.cardTitle}>{permission.label}</Text>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setRolePermissions((current) => ({
                          ...current,
                          [permissionRole]: {
                            ...(current[permissionRole] || {}),
                            [permission.key]: !enabled,
                          },
                        }))}
                      >
                        <Text style={enabled ? styles.progressText : styles.linkText}>
                          {enabled ? 'Enabled' : 'Disabled'}
                        </Text>
                      </Pressable>
                    </View>
                    <Text style={styles.muted}>{permission.key}</Text>
                  </View>
                );
              })}
            {adminUsers.filter((account) => account.role !== 'superadmin').length ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Account overrides</Text>
                {adminUsers
                  .filter((account) => account.role !== 'superadmin')
                  .map((account) => (
                    <Pressable
                      key={account._id}
                      onPress={() => { void openAccountPermissions(account._id); }}
                      style={[styles.lessonRow, selectedPermissionUserId === account._id && styles.lessonRowActive]}
                    >
                      <Text style={styles.cardTitle}>{account.name}</Text>
                    </Pressable>
                  ))}
              </View>
            ) : null}
            {selectedPermissionUserId && accountPermissionRole ? (
              <>
                {permissionCatalog
                  .filter((permission) => permission.roles.includes(accountPermissionRole))
                  .map((permission) => {
                    const override = accountPermissionOverrides[permission.key];
                    const effective = accountPermissionEffective[permission.key] === true;
                    return (
                      <View key={permission.key} style={styles.card}>
                        <Text style={styles.cardTitle}>{permission.label}</Text>
                        <Text style={styles.muted}>
                          Effective: {effective ? 'Enabled' : 'Disabled'} · Override: {override === undefined
                            ? 'Role default'
                            : override ? 'Enabled' : 'Disabled'}
                        </Text>
                        <View style={styles.switcher}>
                          <ActionButton
                            title="Role default"
                            onPress={() => setAccountPermissionOverrides((current) => {
                              const next = { ...current };
                              delete next[permission.key];
                              return next;
                            })}
                            secondary={override !== undefined}
                          />
                          <ActionButton
                            title="Allow"
                            onPress={() => setAccountPermissionOverrides((current) => ({ ...current, [permission.key]: true }))}
                            secondary={override !== true}
                          />
                          <ActionButton
                            title="Deny"
                            onPress={() => setAccountPermissionOverrides((current) => ({ ...current, [permission.key]: false }))}
                            secondary={override !== false}
                          />
                        </View>
                      </View>
                    );
                  })}
                <ActionButton
                  title={savingAccountPermissions ? 'Saving...' : 'Save account overrides'}
                  onPress={() => { void saveAccountPermissions(); }}
                  disabled={savingAccountPermissions}
                />
              </>
            ) : null}
            <ActionButton
              title={savingPermissions ? 'Saving...' : 'Save role permissions'}
              onPress={() => { void saveRolePermissions(); }}
              disabled={savingPermissions}
            />
          </>
        ) : null}

        {screen === 'branding' ? (
          <>
            <Text style={styles.eyebrow}>APPEARANCE</Text>
            <Text style={styles.heading}>Branding</Text>
            <Text style={styles.label}>School name</Text>
            <TextInput
              onChangeText={(value) => setBrandingSettings((current) => ({ ...current, schoolName: value }))}
              style={styles.input}
              value={brandingSettings.schoolName}
            />
            <Text style={styles.label}>Primary color</Text>
            <TextInput
              autoCapitalize="none"
              onChangeText={(value) => setBrandingSettings((current) => ({ ...current, primaryColor: value }))}
              placeholder="#3157d5"
              style={styles.input}
              value={brandingSettings.primaryColor}
            />
            <Text style={styles.label}>Background color</Text>
            <TextInput
              autoCapitalize="none"
              onChangeText={(value) => setBrandingSettings((current) => ({ ...current, backgroundColor: value }))}
              placeholder="#f4f6fb"
              style={styles.input}
              value={brandingSettings.backgroundColor}
            />
            <Text style={styles.label}>Text color</Text>
            <TextInput
              autoCapitalize="none"
              onChangeText={(value) => setBrandingSettings((current) => ({ ...current, textColor: value }))}
              placeholder="#101828"
              style={styles.input}
              value={brandingSettings.textColor}
            />
            <ActionButton
              title={savingBranding ? 'Saving...' : 'Save branding'}
              onPress={() => { void saveBranding(); }}
              disabled={savingBranding}
            />
          </>
        ) : null}

        {screen === 'profile' ? (
          <>
            <Text style={styles.eyebrow}>ACCOUNT</Text>
            <Text style={styles.heading}>Edit profile</Text>
            <ActionButton
              title={profilePhotoUri ? 'Photo selected' : 'Choose profile photo'}
              onPress={() => { void chooseProfilePhoto(); }}
              secondary
            />
            {profilePhotoUri ? (
              <ActionButton
                title={savingProfile ? 'Uploading...' : 'Upload profile photo'}
                onPress={() => { void saveProfilePhoto(); }}
                disabled={savingProfile}
              />
            ) : null}
            <ActionButton
              title={savingProfile ? 'Updating...' : 'Remove profile photo'}
              onPress={() => { void removeProfilePhoto(); }}
              disabled={savingProfile}
              secondary
            />
            {[
              ['firstName', 'First name'],
              ['middleName', 'Middle name'],
              ['lastName', 'Last name'],
              ['phoneNumber', 'Phone number'],
              ['dateOfBirth', 'Date of birth'],
              ['gender', 'Gender'],
              ['nationality', 'Nationality'],
              ['address', 'Address'],
              ['city', 'City'],
              ['country', 'Country'],
              ['timezone', 'Timezone'],
              ['preferredLanguage', 'Preferred language'],
              ['employeeId', 'Employee ID'],
              ['designation', 'Designation'],
              ['department', 'Department'],
              ['organizationName', 'Organization name'],
              ['institutionName', 'Institution name'],
              ['specialization', 'Specialization'],
              ['highestQualification', 'Highest qualification'],
              ['yearsOfExperience', 'Years of experience'],
              ['subjects', 'Subjects'],
              ['studentId', 'Student ID'],
              ['program', 'Program'],
              ['course', 'Course of study'],
              ['semester', 'Semester'],
              ['guardianName', 'Guardian name'],
              ['guardianPhone', 'Guardian phone'],
            ].map(([key, label]) => (
              <View key={key} style={styles.formField}>
                <Text style={styles.label}>{label}</Text>
                <TextInput
                  autoCapitalize="none"
                  onChangeText={(value) => setProfileDraft((current) => ({ ...current, [key]: value }))}
                  style={styles.input}
                  value={profileDraft[key] || ''}
                />
              </View>
            ))}
            <Text style={styles.label}>Bio</Text>
            <TextInput
              multiline
              numberOfLines={4}
              onChangeText={(value) => setProfileDraft((current) => ({ ...current, bio: value }))}
              style={[styles.input, styles.textArea]}
              value={profileDraft.bio || ''}
            />
            <ActionButton
              title={savingProfile ? 'Saving...' : 'Save profile'}
              onPress={() => { void saveProfile(); }}
              disabled={savingProfile}
            />
          </>
        ) : null}

        {screen === 'security' ? (
          <>
            <Text style={styles.eyebrow}>ACCOUNT SECURITY</Text>
            <Text style={styles.heading}>Password</Text>
            <Text style={styles.label}>Current password</Text>
            <TextInput
              autoCapitalize="none"
              secureTextEntry
              onChangeText={setCurrentPassword}
              style={styles.input}
              value={currentPassword}
            />
            <Text style={styles.label}>New password</Text>
            <TextInput
              autoCapitalize="none"
              secureTextEntry
              onChangeText={setNewPassword}
              style={styles.input}
              value={newPassword}
            />
            <ActionButton
              title={changingPassword || 'Change password'}
              onPress={() => { void changePassword(); }}
              disabled={Boolean(changingPassword) || !currentPassword || newPassword.length < 8}
            />
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Two-factor authentication</Text>
              {loadingTwoFactor ? <ActivityIndicator color={brand} /> : (
                <>
                  <Text style={styles.bodyText}>
                    Status: {twoFactorMethods.length ? twoFactorMethods.join(', ') : 'Not configured'}
                  </Text>
                  <Text style={styles.muted}>
                    {twoFactorRequired ? 'Required for this account role.' : 'Optional for this account role.'}
                  </Text>
                  {twoFactorSetupRequired ? (
                    <Text style={styles.notice}>Authenticator setup is required before this account can finish security setup.</Text>
                  ) : null}
                  <Text style={styles.muted}>
                    Add or remove 2FA methods through account security in the web app. Sign-in verification is available here.
                  </Text>
                </>
              )}
            </View>
          </>
        ) : null}

        {screen === 'create-course' ? (
          <>
            <Text style={styles.eyebrow}>INSTRUCTOR TOOL</Text>
            <Text style={styles.heading}>Create course</Text>
            <Text style={styles.label}>Title</Text>
            <TextInput
              onChangeText={(value) => setCourseDraft((current) => ({ ...current, title: value }))}
              style={styles.input}
              value={courseDraft.title}
            />
            <Text style={styles.label}>Description</Text>
            <TextInput
              multiline
              numberOfLines={6}
              onChangeText={(value) => setCourseDraft((current) => ({ ...current, description: value }))}
              style={[styles.input, styles.textArea]}
              value={courseDraft.description}
            />
            <Text style={styles.label}>Thumbnail URL</Text>
            <TextInput
              autoCapitalize="none"
              onChangeText={(value) => setCourseDraft((current) => ({ ...current, thumbnail: value }))}
              placeholder="Optional thumbnail URL"
              style={styles.input}
              value={courseDraft.thumbnail}
            />
            <Text style={styles.label}>Access type</Text>
            <View style={styles.switcher}>
              {(['free', 'paid', 'subscription'] as const).map((accessType) => (
                <ActionButton
                  key={accessType}
                  title={accessType}
                  onPress={() => setCourseDraft((current) => ({ ...current, accessType }))}
                  secondary={courseDraft.accessType !== accessType}
                />
              ))}
            </View>
            {courseDraft.accessType !== 'free' ? (
              <>
                <Text style={styles.label}>Price (KES)</Text>
                <TextInput
                  keyboardType="number-pad"
                  onChangeText={(value) => setCourseDraft((current) => ({ ...current, priceKes: value }))}
                  style={styles.input}
                  value={courseDraft.priceKes}
                />
              </>
            ) : null}
            {courseDraft.accessType === 'subscription' ? (
              <>
                <Text style={styles.label}>Subscription days</Text>
                <TextInput
                  keyboardType="number-pad"
                  onChangeText={(value) => setCourseDraft((current) => ({ ...current, subscriptionDays: value }))}
                  style={styles.input}
                  value={courseDraft.subscriptionDays}
                />
              </>
            ) : null}
            <ActionButton
              title={savingCourse ? 'Creating...' : 'Create course'}
              onPress={() => { void createCourse(); }}
              disabled={savingCourse || !courseDraft.title.trim()}
            />
          </>
        ) : null}

        {screen === 'ai' ? (
          <>
            <Text style={styles.eyebrow}>AI ASSISTANT</Text>
            <Text style={styles.heading}>Ask LMS AI</Text>
            {aiProviders.length ? (
              <View style={styles.switcher}>
                {aiProviders.map((provider) => (
                  <ActionButton
                    key={provider.id}
                    title={provider.name}
                    onPress={() => setAiProvider(provider.id)}
                    secondary={aiProvider !== provider.id}
                    disabled={provider.available === false}
                  />
                ))}
              </View>
            ) : null}
            {aiConversations.length ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Recent conversations</Text>
                {aiConversations.slice(0, 10).map((conversation) => (
                  <Pressable
                    key={conversation._id}
                    onPress={() => { void openAiConversation(conversation._id); }}
                    style={[styles.lessonRow, activeAiConversationId === conversation._id && styles.lessonRowActive]}
                  >
                    <Text style={styles.cardTitle}>{conversation.title || 'Conversation'}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {loadingAiMessages ? <ActivityIndicator color={brand} /> : null}
            {aiMessages.map((message) => (
              <View key={message._id} style={styles.card}>
                <Text style={styles.cardTitle}>
                  {message.role === 'assistant' ? 'LMS AI' : 'You'}
                </Text>
                <Text style={styles.bodyText}>{message.content || ''}</Text>
              </View>
            ))}
            <TextInput
              multiline
              numberOfLines={5}
              onChangeText={setAiMessage}
              placeholder="Ask a question or describe what you need..."
              style={[styles.input, styles.textArea]}
              value={aiMessage}
            />
            <ActionButton
              title={generatingAi ? 'Generating...' : 'Generate'}
              onPress={() => { void generateAi(); }}
              disabled={generatingAi || !aiMessage.trim()}
            />
            {aiResponse ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Response</Text>
                <Text style={styles.bodyText}>{aiResponse}</Text>
              </View>
            ) : null}
          </>
        ) : null}

        {screen === 'school' ? (
          <>
            <Text style={styles.eyebrow}>SCHOOL WORKSPACE</Text>
            <Text style={styles.heading}>School overview</Text>
            {schoolLoading ? <ActivityIndicator color={brand} /> : null}
            {schoolOverview ? (
              <>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Summary</Text>
                  <Text style={styles.bodyText}>
                    {(schoolOverview.summary?.students ?? 0)} students · {(schoolOverview.summary?.classes ?? 0)} classes
                  </Text>
                  <Text style={styles.muted}>
                    {(schoolOverview.summary?.presentToday ?? 0)} present · {(schoolOverview.summary?.absentToday ?? 0)} absent today
                  </Text>
                  <Text style={styles.muted}>
                    Collected KES {(schoolOverview.summary?.collectedKes ?? 0).toLocaleString()} ·
                    {' '}Outstanding KES {(schoolOverview.summary?.outstandingKes ?? 0).toLocaleString()}
                  </Text>
                </View>
                {schoolOverview.classes?.length ? (
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>Classes</Text>
                    {schoolOverview.classes.slice(0, 10).map((schoolClass) => (
                      <Text key={schoolClass._id} style={styles.bodyText}>{schoolClass.name || 'Unassigned'}</Text>
                    ))}
                  </View>
                ) : null}
                {schoolOverview.students?.length ? (
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>Recent students</Text>
                    {schoolOverview.students.slice(0, 10).map((student) => (
                      <Text key={student._id} style={styles.bodyText}>
                        {[student.firstName, student.lastName].filter(Boolean).join(' ') || 'Unknown student'}
                        {student.admissionNumber ? ` · ${student.admissionNumber}` : ''}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </>
            ) : null}
            {user.role === 'admin' || user.role === 'superadmin' ? (
              <>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Create student</Text>
                  <Text style={styles.label}>First name</Text>
                  <TextInput onChangeText={setStudentFirstName} style={styles.input} value={studentFirstName} />
                  <Text style={styles.label}>Last name</Text>
                  <TextInput onChangeText={setStudentLastName} style={styles.input} value={studentLastName} />
                  <Text style={styles.label}>Class ID</Text>
                  <TextInput autoCapitalize="none" onChangeText={setStudentClassId} style={styles.input} value={studentClassId} />
                  <ActionButton
                    title="Create student"
                    onPress={() => { void createSchoolStudent(); }}
                    disabled={!studentFirstName || !studentLastName || !studentClassId}
                  />
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Create class</Text>
                  <Text style={styles.label}>Class name</Text>
                  <TextInput onChangeText={setClassNameDraft} style={styles.input} value={classNameDraft} />
                  <Text style={styles.label}>Grade</Text>
                  <TextInput onChangeText={setClassGrade} style={styles.input} value={classGrade} />
                  <Text style={styles.label}>Capacity</Text>
                  <TextInput keyboardType="number-pad" onChangeText={setClassCapacity} style={styles.input} value={classCapacity} />
                  <ActionButton
                    title="Create class"
                    onPress={() => { void createSchoolClass(); }}
                    disabled={!classNameDraft || !classGrade}
                  />
                </View>
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Create timetable entry</Text>
                  <Text style={styles.label}>Class ID</Text>
                  <TextInput autoCapitalize="none" onChangeText={setTimetableClassId} style={styles.input} value={timetableClassId} />
                  <Text style={styles.label}>Day</Text>
                  <TextInput onChangeText={setTimetableDay} style={styles.input} value={timetableDay} />
                  <Text style={styles.label}>Start time (HH:MM)</Text>
                  <TextInput onChangeText={setTimetableStart} style={styles.input} value={timetableStart} />
                  <Text style={styles.label}>End time (HH:MM)</Text>
                  <TextInput onChangeText={setTimetableEnd} style={styles.input} value={timetableEnd} />
                  <Text style={styles.label}>Subject</Text>
                  <TextInput onChangeText={setTimetableSubject} style={styles.input} value={timetableSubject} />
                  <Text style={styles.label}>Location</Text>
                  <TextInput onChangeText={setTimetableLocation} style={styles.input} value={timetableLocation} />
                  <ActionButton
                    title="Create timetable entry"
                    onPress={() => { void createTimetableEntry(); }}
                    disabled={!timetableClassId || !timetableSubject || !timetableStart || !timetableEnd}
                  />
                </View>
              </>
            ) : null}
            <View style={styles.card}>
              <View style={styles.sectionHeading}>
                <Text style={styles.cardTitle}>School timetable</Text>
                <Pressable accessibilityRole="button" onPress={() => { void loadTimetable(); }}>
                  <Text style={styles.linkText}>Refresh</Text>
                </Pressable>
              </View>
              {timetableEntries.map((entry) => (
                <View key={entry._id} style={styles.card}>
                  <Text style={styles.cardTitle}>{entry.subject || 'Timetable entry'}</Text>
                  <Text style={styles.muted}>
                    {entry.schoolClass?.name || 'Class'} · {entry.dayOfWeek || ''} · {entry.startTime || ''}-{entry.endTime || ''}
                  </Text>
                  {entry.location ? <Text style={styles.bodyText}>{entry.location}</Text> : null}
                </View>
              ))}
              {!schoolRecordsLoading && !timetableEntries.length ? (
                <Text style={styles.muted}>Tap Refresh to load timetable entries.</Text>
              ) : null}
            </View>
            {(user.role === 'admin' || user.role === 'superadmin') ? (
              <>
                <View style={styles.card}>
                  <View style={styles.sectionHeading}>
                    <Text style={styles.cardTitle}>Custom tables</Text>
                    <Pressable accessibilityRole="button" onPress={() => { void loadCustomTables(); }}>
                      <Text style={styles.linkText}>Load</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.label}>New table name</Text>
                  <TextInput
                    onChangeText={setCustomTableName}
                    style={styles.input}
                    value={customTableName}
                  />
                  <ActionButton
                    title="Create table"
                    onPress={() => { void createCustomTable(); }}
                    disabled={!customTableName.trim()}
                  />
                  {customTables.map((table) => (
                    <Pressable
                      key={table._id}
                      onPress={() => { void loadCustomTableRows(table._id); }}
                      style={[styles.card, selectedCustomTableId === table._id && styles.lessonRowActive]}
                    >
                      <Text style={styles.cardTitle}>{table.name}</Text>
                      <Pressable
                        onPress={() => { void deleteCustomTable(table._id); }}
                        disabled={schoolRecordsLoading}
                      >
                        <Text style={styles.errorText}>Delete table</Text>
                      </Pressable>
                    </Pressable>
                  ))}
                  {customTableRows.map((row) => (
                    <View key={row._id} style={styles.card}>
                      <Text style={styles.bodyText}>
                        {Object.entries(row.values || {})
                          .map(([key, value]) => `${key}: ${String(value ?? '—')}`)
                          .join('\n') || 'Empty row'}
                      </Text>
                      <ActionButton
                        title="Delete row"
                        onPress={() => { void deleteCustomTableRow(row._id); }}
                        secondary
                      />
                    </View>
                  ))}
                  {selectedCustomTableId ? (
                    <View style={styles.card}>
                      <Text style={styles.cardTitle}>Add row</Text>
                      <Text style={styles.label}>Values JSON</Text>
                      <TextInput
                        autoCapitalize="none"
                        multiline
                        numberOfLines={5}
                        onChangeText={setCustomTableRowValues}
                        placeholder='{"column_1":"Value"}'
                        style={[styles.input, styles.textArea]}
                        value={customTableRowValues}
                      />
                      <ActionButton
                        title="Create row"
                        onPress={() => { void createCustomTableRow(); }}
                        disabled={!customTableRowValues.trim()}
                      />
                    </View>
                  ) : null}
                  {selectedCustomTableId ? (
                    <View style={styles.card}>
                      <Text style={styles.cardTitle}>Add column</Text>
                      <Text style={styles.label}>Column label</Text>
                      <TextInput
                        onChangeText={setCustomColumnLabel}
                        style={styles.input}
                        value={customColumnLabel}
                      />
                      <View style={styles.switcher}>
                        {['text', 'number', 'date', 'boolean'].map((type) => (
                          <ActionButton
                            key={type}
                            title={type}
                            onPress={() => setCustomColumnType(type)}
                            secondary={customColumnType !== type}
                          />
                        ))}
                      </View>
                      <ActionButton
                        title="Add column"
                        onPress={() => { void addCustomTableColumn(); }}
                        disabled={!customColumnLabel.trim()}
                      />
                    </View>
                  ) : null}
                </View>
                <View style={styles.card}>
                  <View style={styles.sectionHeading}>
                    <Text style={styles.cardTitle}>Saved reports</Text>
                    <Pressable accessibilityRole="button" onPress={() => { void loadSchoolReports(); }}>
                      <Text style={styles.linkText}>Load</Text>
                    </Pressable>
                  </View>
                  {schoolReports.map((report) => (
                    <View key={report._id} style={styles.card}>
                      <Text style={styles.cardTitle}>{report.name || 'Saved report'}</Text>
                      {report.type ? <Text style={styles.muted}>{report.type}</Text> : null}
                      {report.description ? <Text style={styles.bodyText}>{report.description}</Text> : null}
                    </View>
                  ))}
                  {!schoolReports.length ? <Text style={styles.muted}>Load saved school reports.</Text> : null}
                </View>
                <View style={styles.card}>
                  <View style={styles.sectionHeading}>
                    <Text style={styles.cardTitle}>Audit history</Text>
                    <Pressable accessibilityRole="button" onPress={() => { void loadSchoolAudit(); }}>
                      <Text style={styles.linkText}>Load</Text>
                    </Pressable>
                  </View>
                  {schoolAuditEntries.map((entry) => (
                    <View key={entry._id} style={styles.card}>
                      <Text style={styles.cardTitle}>{entry.action || 'Audit event'}</Text>
                      <Text style={styles.muted}>
                        {[entry.actorName, entry.entityName].filter(Boolean).join(' · ')}
                      </Text>
                      {entry.details ? <Text style={styles.bodyText}>{entry.details}</Text> : null}
                      {entry.createdAt ? <Text style={styles.muted}>{formatDate(entry.createdAt)}</Text> : null}
                    </View>
                  ))}
                  {!schoolAuditEntries.length ? <Text style={styles.muted}>Load recent school audit events.</Text> : null}
                </View>
              </>
            ) : null}
            <View style={styles.switcher}>
              {(['attendance', 'fees', 'results'] as const).map((type) => (
                <ActionButton
                  key={type}
                  title={type}
                  onPress={() => { void loadSchoolRecords(type); }}
                  secondary={schoolRecordsType !== type}
                />
              ))}
            </View>
            {schoolRecordsType === 'attendance' ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Save attendance</Text>
                <Text style={styles.label}>Student ID</Text>
                <TextInput
                  autoCapitalize="none"
                  onChangeText={setAttendanceStudentId}
                  style={styles.input}
                  value={attendanceStudentId}
                />
                <Text style={styles.label}>Class ID</Text>
                <TextInput
                  autoCapitalize="none"
                  onChangeText={setAttendanceClassId}
                  style={styles.input}
                  value={attendanceClassId}
                />
                <Text style={styles.label}>Date (YYYY-MM-DD)</Text>
                <TextInput
                  autoCapitalize="none"
                  onChangeText={setAttendanceDate}
                  style={styles.input}
                  value={attendanceDate}
                />
                <View style={styles.switcher}>
                  {['Present', 'Absent', 'Late', 'Excused'].map((status) => (
                    <ActionButton
                      key={status}
                      title={status}
                      onPress={() => setAttendanceStatus(status)}
                      secondary={attendanceStatus !== status}
                    />
                  ))}
                </View>
                <ActionButton
                  title="Save attendance"
                  onPress={() => { void saveAttendance(); }}
                  disabled={!attendanceStudentId || !attendanceClassId || !attendanceDate}
                />
              </View>
            ) : null}
            {schoolRecordsType === 'fees' ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Record fee payment</Text>
                <Text style={styles.label}>Student ID</Text>
                <TextInput autoCapitalize="none" onChangeText={setFeeStudentId} style={styles.input} value={feeStudentId} />
                <Text style={styles.label}>Amount (KES)</Text>
                <TextInput keyboardType="number-pad" onChangeText={setFeeAmount} style={styles.input} value={feeAmount} />
                <Text style={styles.label}>Term</Text>
                <TextInput onChangeText={setFeeTerm} style={styles.input} value={feeTerm} />
                <Text style={styles.label}>Reference</Text>
                <TextInput onChangeText={setFeeReference} style={styles.input} value={feeReference} />
                <ActionButton
                  title="Save fee payment"
                  onPress={() => { void saveFeePayment(); }}
                  disabled={!feeStudentId || !feeAmount || !feeTerm}
                />
              </View>
            ) : null}
            {schoolRecordsType === 'results' ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Record school result</Text>
                <Text style={styles.label}>Student ID</Text>
                <TextInput autoCapitalize="none" onChangeText={setResultStudentId} style={styles.input} value={resultStudentId} />
                <Text style={styles.label}>Class ID</Text>
                <TextInput autoCapitalize="none" onChangeText={setResultClassId} style={styles.input} value={resultClassId} />
                <Text style={styles.label}>Exam</Text>
                <TextInput onChangeText={setResultExam} style={styles.input} value={resultExam} />
                <Text style={styles.label}>Subject</Text>
                <TextInput onChangeText={setResultSubject} style={styles.input} value={resultSubject} />
                <Text style={styles.label}>Marks</Text>
                <TextInput keyboardType="number-pad" onChangeText={setResultMarks} style={styles.input} value={resultMarks} />
                <Text style={styles.label}>Maximum marks</Text>
                <TextInput keyboardType="number-pad" onChangeText={setResultMaxMarks} style={styles.input} value={resultMaxMarks} />
                <ActionButton
                  title="Save result"
                  onPress={() => { void saveResult(); }}
                  disabled={!resultStudentId || !resultClassId || !resultExam || !resultSubject || !resultMarks}
                />
              </View>
            ) : null}
            {schoolRecordsLoading ? <ActivityIndicator color={brand} /> : null}
            {schoolRecords.map((record, index) => {
              const student = record.student as { firstName?: string; lastName?: string } | undefined;
              const label = student
                ? [student.firstName, student.lastName].filter(Boolean).join(' ')
                : String(record._id || `Record ${index + 1}`);
              return (
                <View key={String(record._id || index)} style={styles.card}>
                  <Text style={styles.cardTitle}>{label}</Text>
                  <Text style={styles.bodyText}>
                    {Object.entries(record)
                      .filter(([key]) => !['_id', 'student', 'class', 'createdAt', 'updatedAt'].includes(key))
                      .slice(0, 5)
                      .map(([key, value]) => `${key}: ${String(value ?? '—')}`)
                      .join('\n')}
                  </Text>
                </View>
              );
            })}
            {!schoolRecordsLoading && schoolRecordsType && !schoolRecords.length ? (
              <Text style={styles.emptyText}>No {schoolRecordsType} records are available.</Text>
            ) : null}
            {!schoolLoading && !schoolOverview && !error ? (
              <Text style={styles.emptyText}>School data is unavailable.</Text>
            ) : null}
          </>
        ) : null}

        {screen === 'spreadsheets' ? (
          <>
            <Text style={styles.eyebrow}>WORKBOOKS</Text>
            <Text style={styles.heading}>Spreadsheets</Text>
            <Text style={styles.label}>New workbook title</Text>
            <TextInput
              onChangeText={setWorkbookTitle}
              placeholder="Untitled workbook"
              style={styles.input}
              value={workbookTitle}
            />
            <ActionButton
              title={workbooksLoading ? 'Working...' : 'Create workbook'}
              onPress={() => { void createWorkbook(); }}
              disabled={workbooksLoading}
            />
            {workbooksLoading ? <ActivityIndicator color={brand} /> : null}
            {selectedWorkbook ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>{selectedWorkbook.title}</Text>
                {(selectedWorkbook.sheets || []).map((sheet) => (
                  <Pressable
                    key={sheet.sheetId}
                    onPress={() => {
                      setSelectedSheetId(sheet.sheetId);
                      setCellAddress('row:0:0');
                      setCellValue('');
                    }}
                    style={[styles.lessonRow, selectedSheetId === sheet.sheetId && styles.lessonRowActive]}
                  >
                    <Text style={styles.cardTitle}>{sheet.name}</Text>
                  </Pressable>
                ))}
                {Object.entries(sheetCells).slice(0, 30).map(([address, cell]) => (
                  <Pressable
                    key={address}
                    onPress={() => {
                      setCellAddress(address);
                      setCellValue(String(cell.v ?? cell.f ?? ''));
                    }}
                    style={styles.card}
                  >
                    <Text style={styles.cardTitle}>{address}</Text>
                    <Text style={styles.bodyText}>{String(cell.v ?? cell.f ?? '')}</Text>
                  </Pressable>
                ))}
                <Text style={styles.label}>Cell address</Text>
                <TextInput
                  autoCapitalize="none"
                  onChangeText={setCellAddress}
                  placeholder="row:0:0"
                  style={styles.input}
                  value={cellAddress}
                />
                <Text style={styles.label}>Cell value</Text>
                <TextInput
                  onChangeText={setCellValue}
                  style={styles.input}
                  value={cellValue}
                />
                <ActionButton
                  title={workbooksLoading ? 'Saving...' : 'Save cell'}
                  onPress={() => { void saveWorkbookCell(); }}
                  disabled={workbooksLoading || !selectedSheetId || !/^row:\d+:\d+$/.test(cellAddress)}
                />
                <Text style={styles.label}>Kimbi spreadsheet assistant</Text>
                <TextInput
                  multiline
                  numberOfLines={4}
                  onChangeText={setSheetPrompt}
                  placeholder="Ask Kimbi to suggest spreadsheet actions..."
                  style={[styles.input, styles.textArea]}
                  value={sheetPrompt}
                />
                <ActionButton
                  title="Ask Kimbi"
                  onPress={() => { void askWorkbookAssistant(); }}
                  disabled={workbooksLoading || !sheetPrompt.trim()}
                />
                {sheetAiResponse ? (
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>Kimbi</Text>
                    <Text style={styles.bodyText}>{sheetAiResponse}</Text>
                  </View>
                ) : null}
                <ActionButton
                  title="Back to workbook list"
                  onPress={() => setSelectedWorkbook(null)}
                  secondary
                />
              </View>
            ) : workbooks.map((workbook) => (
              <Pressable
                key={workbook._id}
                onPress={() => { void openWorkbook(workbook._id); }}
                style={styles.card}
              >
                <Text style={styles.cardTitle}>{workbook.title}</Text>
                <Text style={styles.linkText}>Open</Text>
              </Pressable>
            ))}
            {!workbooksLoading && !workbooks.length && !error ? (
              <Text style={styles.emptyText}>No workbooks are available.</Text>
            ) : null}
          </>
        ) : null}

        {screen === 'courses' ? (
          <>
            <Text style={styles.eyebrow}>COURSE LIBRARY</Text>
            <Text style={styles.heading}>
              {isStudent && catalogMode ? 'Course catalog' : isStudent ? 'Your courses' : 'Managed courses'}
            </Text>
            {isStudent ? (
              <View style={styles.switcher}>
                <ActionButton
                  title="My learning"
                  onPress={() => setCatalogMode(false)}
                  secondary={catalogMode}
                />
                <ActionButton
                  title="Browse catalog"
                  onPress={() => {
                    setCatalogMode(true);
                    if (!catalogCourses.length && !loadingCatalog) void loadCatalog(1, false);
                  }}
                  secondary={!catalogMode}
                />
              </View>
            ) : null}
            {isStudent && !catalogMode ? (
              enrollments.filter(
                (enrollment): enrollment is Enrollment & { course: Course } => Boolean(enrollment.course),
              ).map((enrollment) => (
                <Pressable
                  key={enrollment._id}
                  onPress={() => { void openCourse(enrollment.course._id); }}
                  style={styles.card}
                >
                  <Text style={styles.cardTitle}>{enrollment.course.title}</Text>
                  <Text style={styles.muted}>{enrollment.course.instructor?.name || 'Instructor'}</Text>
                  <Text style={styles.progressText}>
                    {enrollment.progress}% complete · {hasValidEnrollmentAccess(enrollment) ? 'Access available' : 'Access unavailable'}
                  </Text>
                </Pressable>
              ))
            ) : null}
            {(!isStudent || catalogMode) ? (
              <>
                {(isStudent ? catalogCourses : managedCourses).map((course) => (
                  <Pressable key={course._id} onPress={() => { void openCourse(course._id); }} style={styles.card}>
                    <Text style={styles.cardTitle}>{course.title}</Text>
                    <Text style={styles.muted}>{course.instructor?.name || 'Instructor'}</Text>
                    <Text style={styles.bodyText}>{displayText(course.description).slice(0, 180)}</Text>
                  </Pressable>
                ))}
                {loadingCatalog ? <ActivityIndicator color={brand} /> : null}
                {catalogPage < catalogPages ? (
                  <ActionButton
                    title="Load more courses"
                    onPress={() => { void loadCatalog(catalogPage + 1, true); }}
                    disabled={loadingCatalog}
                    secondary
                  />
                ) : null}
                {!loadingCatalog && !error && !(isStudent ? catalogCourses : managedCourses).length ? (
                  <Text style={styles.emptyText}>No courses are available.</Text>
                ) : null}
              </>
            ) : (
              <>
                {loadingSection ? <ActivityIndicator color={brand} /> : null}
                {assignmentSubmissions.map((submission) => (
                  <View key={submission._id} style={styles.card}>
                    <Text style={styles.cardTitle}>{submission.student?.name || submission.student?.email || 'Student'}</Text>
                    {submission.textContent ? <Text style={styles.bodyText}>{submission.textContent}</Text> : null}
                    {submission.gradedAt ? (
                      <Text style={styles.progressText}>
                        Grade: {submission.points ?? 0}
                      </Text>
                    ) : null}
                    {gradingSubmissionId === submission._id ? (
                      <>
                        <Text style={styles.label}>Points</Text>
                        <TextInput
                          keyboardType="number-pad"
                          onChangeText={setGradePoints}
                          style={styles.input}
                          value={gradePoints}
                        />
                        <Text style={styles.label}>Feedback</Text>
                        <TextInput
                          multiline
                          numberOfLines={4}
                          onChangeText={setGradeFeedback}
                          style={[styles.input, styles.textArea]}
                          value={gradeFeedback}
                        />
                        <ActionButton
                          title="Save grade"
                          onPress={() => { void gradeAssignmentSubmission(submission._id); }}
                          disabled={!gradePoints}
                        />
                      </>
                    ) : (
                      <ActionButton
                        title="Grade submission"
                        onPress={() => {
                          setGradingSubmissionId(submission._id);
                          setGradePoints(String(submission.points ?? ''));
                          setGradeFeedback(submission.feedback || '');
                        }}
                        secondary
                      />
                    )}
                  </View>
                ))}
                {!loadingSection && !assignmentSubmissions.length ? (
                  <Text style={styles.emptyText}>No submissions are available.</Text>
                ) : null}
              </>
            )}
            {isStudent && !catalogMode && !enrollments.length && !loadingHome && !error ? (
              <Text style={styles.emptyText}>You are not enrolled in any courses yet.</Text>
            ) : null}
          </>
        ) : null}

        {screen === 'announcements' ? (
          <>
            <Text style={styles.eyebrow}>UPDATES</Text>
            <Text style={styles.heading}>Announcements</Text>
            {announcements.map((announcement) => (
              <View key={announcement._id} style={styles.card}>
                <View style={styles.sectionHeading}>
                  <Text style={styles.cardTitle}>{announcement.title}</Text>
                  {!announcement.read ? <Text style={styles.newBadge}>NEW</Text> : null}
                </View>
                <Text style={styles.muted}>{formatDate(announcement.createdAt)} · {announcement.author?.name || 'LMS'}</Text>
                <Text style={styles.bodyText}>{displayText(announcement.body)}</Text>
                {user.role === 'admin' || user.role === 'superadmin' ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => { void deleteAnnouncement(announcement._id); }}
                    disabled={announcementSaving}
                  >
                    <Text style={styles.errorText}>Delete</Text>
                  </Pressable>
                ) : null}
              </View>
            ))}
            {!announcements.length && !error ? <Text style={styles.emptyText}>No announcements to show.</Text> : null}
          </>
        ) : null}

        {screen === 'create-announcement' ? (
          <>
            <Text style={styles.eyebrow}>COMMUNICATION</Text>
            <Text style={styles.heading}>Publish announcement</Text>
            <Text style={styles.label}>Title</Text>
            <TextInput
              onChangeText={setAnnouncementTitle}
              style={styles.input}
              value={announcementTitle}
            />
            <Text style={styles.label}>Message</Text>
            <TextInput
              multiline
              numberOfLines={8}
              onChangeText={setAnnouncementBody}
              style={[styles.input, styles.textArea]}
              value={announcementBody}
            />
            <ActionButton
              title={announcementSaving ? 'Publishing...' : 'Publish'}
              onPress={() => { void publishAnnouncement(); }}
              disabled={announcementSaving || !announcementTitle.trim() || !announcementBody.trim()}
            />
          </>
        ) : null}

        {screen === 'course' ? (
          <>
            <ActionButton
              title="Back"
              onPress={() => {
                setScreen(returnScreen);
                setShowSchedule(false);
                setError('');
              }}
              secondary
            />
            {loadingCourse ? <ActivityIndicator color={brand} /> : activeCourse ? (
              <>
                <Text style={styles.eyebrow}>{showSchedule ? 'COURSE SCHEDULE' : 'COURSE'}</Text>
                <Text style={styles.heading}>{activeCourse.title}</Text>
                <Text style={styles.muted}>{activeCourse.instructor?.name || 'Instructor'}</Text>
                {showSchedule ? (
                  <>
                    {loadingSchedule ? <ActivityIndicator color={brand} /> : null}
                    {!isStudent ? (
                      <View style={styles.card}>
                        <Text style={styles.cardTitle}>Add schedule event</Text>
                        <Text style={styles.label}>Title</Text>
                        <TextInput onChangeText={setScheduleTitle} style={styles.input} value={scheduleTitle} />
                        <Text style={styles.label}>Starts (YYYY-MM-DDTHH:mm)</Text>
                        <TextInput
                          autoCapitalize="none"
                          onChangeText={setScheduleStartsAt}
                          style={styles.input}
                          value={scheduleStartsAt}
                        />
                        <Text style={styles.label}>Ends (optional)</Text>
                        <TextInput
                          autoCapitalize="none"
                          onChangeText={setScheduleEndsAt}
                          style={styles.input}
                          value={scheduleEndsAt}
                        />
                        <ActionButton
                          title="Create event"
                          onPress={() => { void createScheduleEvent(); }}
                          disabled={!scheduleTitle || !scheduleStartsAt}
                        />
                      </View>
                    ) : null}
                    {scheduleEvents.map((event) => (
                      <View key={event._id} style={styles.card}>
                        <Text style={styles.cardTitle}>{event.title}</Text>
                        <Text style={styles.muted}>{formatDate(event.startsAt)}</Text>
                        {event.endsAt ? <Text style={styles.muted}>Until {formatDate(event.endsAt)}</Text> : null}
                        {event.location ? <Text style={styles.muted}>{event.location}</Text> : null}
                        {event.description ? <Text style={styles.bodyText}>{displayText(event.description)}</Text> : null}
                        {!isStudent ? (
                          <>
                            <ActionButton
                              title="Update title"
                              onPress={() => { void updateScheduleEvent({ ...event, title: `${event.title} (edited)` }); }}
                              secondary
                            />
                            <ActionButton
                              title="Remove event"
                              onPress={() => { void deleteScheduleEvent(event._id); }}
                              secondary
                            />
                          </>
                        ) : null}
                      </View>
                    ))}
                    {!scheduleEvents.length && !loadingSchedule ? (
                      <Text style={styles.emptyText}>No course schedule events are available.</Text>
                    ) : null}
                    <ActionButton title="Course overview" onPress={() => setShowSchedule(false)} secondary />
                  </>
                ) : (
                  <>
                    <Text style={styles.bodyText}>{displayText(activeCourse.description)}</Text>
                    {!isStudent ? (
                      <>
                        <Text style={styles.label}>Course title</Text>
                        <TextInput
                          onChangeText={setCourseEditTitle}
                          style={styles.input}
                          value={courseEditTitle}
                        />
                        <Text style={styles.label}>Course description</Text>
                        <TextInput
                          multiline
                          numberOfLines={6}
                          onChangeText={setCourseEditDescription}
                          style={[styles.input, styles.textArea]}
                          value={courseEditDescription}
                        />
                        <View style={styles.switcher}>
                          {['draft', 'published', 'archived'].map((status) => (
                            <ActionButton
                              key={status}
                              title={status}
                              onPress={() => setCourseEditStatus(status)}
                              secondary={courseEditStatus !== status}
                            />
                          ))}
                        </View>
                        <Text style={styles.label}>Access type</Text>
                        <View style={styles.switcher}>
                          {['free', 'paid', 'subscription'].map((accessType) => (
                            <ActionButton
                              key={accessType}
                              title={accessType}
                              onPress={() => setCourseEditAccessType(accessType)}
                              secondary={courseEditAccessType !== accessType}
                            />
                          ))}
                        </View>
                        {courseEditAccessType !== 'free' ? (
                          <>
                            <Text style={styles.label}>Price (KES)</Text>
                            <TextInput
                              keyboardType="number-pad"
                              onChangeText={setCourseEditPrice}
                              style={styles.input}
                              value={courseEditPrice}
                            />
                          </>
                        ) : null}
                        {courseEditAccessType === 'subscription' ? (
                          <>
                            <Text style={styles.label}>Subscription days</Text>
                            <TextInput
                              keyboardType="number-pad"
                              onChangeText={setCourseEditSubscriptionDays}
                              style={styles.input}
                              value={courseEditSubscriptionDays}
                            />
                          </>
                        ) : null}
                        <ActionButton
                          title={loadingSection ? 'Saving...' : 'Save course details'}
                          onPress={() => { void saveManagedCourse(); }}
                          disabled={loadingSection}
                        />
                        <ActionButton
                          title={courseThumbnailUri ? 'Thumbnail selected' : 'Choose course thumbnail'}
                          onPress={() => { void chooseCourseThumbnail(); }}
                          secondary
                        />
                        {courseThumbnailUri ? (
                          <ActionButton
                            title={loadingSection ? 'Uploading...' : 'Upload thumbnail'}
                            onPress={() => { void saveCourseThumbnail(); }}
                            disabled={loadingSection}
                          />
                        ) : null}
                        <Text style={styles.label}>Thumbnail orientation</Text>
                        <View style={styles.switcher}>
                          {['auto', 'landscape', 'portrait'].map((orientation) => (
                            <ActionButton
                              key={orientation}
                              title={orientation}
                              onPress={() => setCourseThumbnailOrientation(orientation)}
                              secondary={courseThumbnailOrientation !== orientation}
                            />
                          ))}
                        </View>
                      </>
                    ) : null}
                    {isStudent ? (
                      <Text style={styles.progressText}>{progress}% complete</Text>
                    ) : null}
                    {courseHasAccess ? (
                      <>
                        <ActionButton
                          title={loadingSchedule ? 'Loading schedule…' : 'View schedule'}
                          onPress={() => { void loadSchedule(); }}
                          disabled={loadingSchedule}
                          secondary
                        />
                        <ActionButton
                          title={loadingSection ? 'Loading resources…' : 'Course resources'}
                          onPress={() => { void loadResources(); }}
                          disabled={loadingSection}
                          secondary
                        />
                        <ActionButton
                          title={loadingSection ? 'Loading assignments…' : 'Assignments'}
                          onPress={() => { void loadAssignments(); }}
                          disabled={loadingSection}
                          secondary
                        />
                        <ActionButton
                          title={loadingSection ? 'Loading discussions…' : 'Group discussion'}
                          onPress={() => { void loadDiscussions(); }}
                          disabled={loadingSection}
                          secondary
                        />
                      </>
                    ) : null}
                    {!isStudent ? (
                      <>
                        <ActionButton
                          title="Add lesson"
                          onPress={() => { void createCourseLesson(); }}
                          disabled={loadingSection}
                          secondary
                        />
                        <ActionButton
                          title="Delete course"
                          onPress={() => { void deleteManagedCourse(activeCourse._id); }}
                          secondary
                        />
                      </>
                    ) : null}
                    {!courseHasAccess ? (
                      <>
                        <Text style={styles.notice}>Course content is unavailable for this account.</Text>
                        {isStudent ? (
                          <View style={styles.card}>
                            <Text style={styles.cardTitle}>Enroll in this course</Text>
                            {activeCourse.accessType !== 'free' ? (
                              <>
                                <View style={styles.switcher}>
                                  <ActionButton
                                    title="M-PESA PIN"
                                    onPress={() => setPaymentMethod('stk_push')}
                                    secondary={paymentMethod !== 'stk_push'}
                                  />
                                  <ActionButton
                                    title="Manual M-PESA"
                                    onPress={() => setPaymentMethod('manual')}
                                    secondary={paymentMethod !== 'manual'}
                                  />
                                </View>
                                {paymentMethod === 'stk_push' ? (
                                  <>
                                    <Text style={styles.label}>M-PESA phone number</Text>
                                    <TextInput
                                      keyboardType="phone-pad"
                                      onChangeText={setPaymentPhone}
                                      placeholder="2547..."
                                      style={styles.input}
                                      value={paymentPhone}
                                    />
                                  </>
                                ) : null}
                              </>
                            ) : null}
                            {payment ? (
                              <View style={styles.noticeCard}>
                                <Text style={styles.cardTitle}>Payment status: {payment.status}</Text>
                                {payment.paymentInstructions?.paybill ? (
                                  <Text style={styles.bodyText}>
                                    Paybill: {payment.paymentInstructions.paybill}
                                  </Text>
                                ) : null}
                                {payment.paymentInstructions?.accountReference ? (
                                  <Text style={styles.bodyText}>
                                    Account: {payment.paymentInstructions.accountReference}
                                  </Text>
                                ) : null}
                              </View>
                            ) : null}
                            <ActionButton
                              title={startingPayment
                                ? 'Starting...'
                                : activeCourse.accessType === 'free'
                                  ? 'Enroll'
                                  : 'Start payment'}
                              onPress={() => { void enrollInCourse(); }}
                              disabled={startingPayment || (paymentMethod === 'stk_push' && !paymentPhone.trim())}
                            />
                          </View>
                        ) : null}
                      </>
                    ) : lessons.length ? (
                      <>
                        <Text style={styles.sectionTitle}>Lessons</Text>
                        {lessons.map((lesson, index) => (
                          <Pressable
                            key={lesson._id}
                            onPress={() => setSelectedLessonId(lesson._id)}
                            style={[styles.lessonRow, selectedLessonId === lesson._id && styles.lessonRowActive]}
                          >
                            <Text style={styles.lessonNumber}>
                              {completedLessons.includes(lesson._id) ? '✓' : index + 1}
                            </Text>
                            <View style={styles.lessonTitleWrap}>
                              <Text style={styles.cardTitle}>{lesson.title}</Text>
                              {lesson.chapterTitle ? <Text style={styles.muted}>{lesson.chapterTitle}</Text> : null}
                            </View>
                            {!isStudent ? (
                              <View style={styles.switcher}>
                                <Pressable
                                  accessibilityRole="button"
                                  onPress={() => { void moveCourseLesson(index, -1); }}
                                  disabled={loadingSection || index === 0}
                                >
                                  <Text style={styles.linkText}>Up</Text>
                                </Pressable>
                                <Pressable
                                  accessibilityRole="button"
                                  onPress={() => { void moveCourseLesson(index, 1); }}
                                  disabled={loadingSection || index === lessons.length - 1}
                                >
                                  <Text style={styles.linkText}>Down</Text>
                                </Pressable>
                                <Pressable
                                  accessibilityRole="button"
                                  onPress={() => { void deleteCourseLesson(lesson._id); }}
                                  disabled={loadingSection}
                                >
                                  <Text style={styles.errorText}>Delete</Text>
                                </Pressable>
                                <Pressable
                                  accessibilityRole="button"
                                  onPress={() => {
                                    const title = lesson.title === 'New lesson'
                                      ? 'Lesson'
                                      : `${lesson.title} (edited)`;
                                    void updateCourseLesson({ ...lesson, title });
                                  }}
                                  disabled={loadingSection}
                                >
                                  <Text style={styles.linkText}>Edit title</Text>
                                </Pressable>
                              </View>
                            ) : null}
                          </Pressable>
                        ))}
                        {selectedLesson ? (
                          <View style={styles.card}>
                            <Text style={styles.cardTitle}>{selectedLesson.title}</Text>
                            {selectedLesson.content ? (
                              <Text style={styles.bodyText}>{displayText(selectedLesson.content)}</Text>
                            ) : null}
                            {!isStudent ? (
                              <>
                                <Text style={styles.label}>Lesson title</Text>
                                <TextInput
                                  onChangeText={setLessonEditTitle}
                                  onFocus={() => editCourseLesson(selectedLesson)}
                                  style={styles.input}
                                  value={lessonEditTitle || selectedLesson.title}
                                />
                                <Text style={styles.label}>Lesson content</Text>
                                <TextInput
                                  multiline
                                  numberOfLines={8}
                                  onChangeText={setLessonEditText}
                                  onFocus={() => editCourseLesson(selectedLesson)}
                                  style={[styles.input, styles.textArea]}
                                  value={lessonEditText || selectedLesson.content || ''}
                                />
                                <Text style={styles.label}>Video URL</Text>
                                <TextInput
                                  autoCapitalize="none"
                                  keyboardType="url"
                                  onChangeText={setLessonVideoUrl}
                                  style={styles.input}
                                  value={lessonVideoUrl}
                                />
                                <Text style={styles.label}>Chapter title</Text>
                                <TextInput
                                  onChangeText={setLessonChapterTitle}
                                  style={styles.input}
                                  value={lessonChapterTitle}
                                />
                                <Text style={styles.label}>Subchapter title</Text>
                                <TextInput
                                  onChangeText={setLessonSubchapterTitle}
                                  style={styles.input}
                                  value={lessonSubchapterTitle}
                                />
                                <Text style={styles.label}>Duration (minutes)</Text>
                                <TextInput
                                  keyboardType="number-pad"
                                  onChangeText={setLessonDuration}
                                  style={styles.input}
                                  value={lessonDuration}
                                />
                                <Text style={styles.label}>Objectives (one per line)</Text>
                                <TextInput
                                  multiline
                                  numberOfLines={4}
                                  onChangeText={setLessonObjectives}
                                  style={[styles.input, styles.textArea]}
                                  value={lessonObjectives}
                                />
                                <Text style={styles.label}>Key takeaways (one per line)</Text>
                                <TextInput
                                  multiline
                                  numberOfLines={4}
                                  onChangeText={setLessonTakeaways}
                                  style={[styles.input, styles.textArea]}
                                  value={lessonTakeaways}
                                />
                                <View style={styles.switcher}>
                                  {['<p>', '<strong>', '<ul><li>', '<br/>'].map((markup) => (
                                    <ActionButton
                                      key={markup}
                                      title={markup}
                                      onPress={() => updateSelectedLessonContent(`${lessonEditText || selectedLesson.content || ''}${markup}`)}
                                      secondary
                                    />
                                  ))}
                                </View>
                                <ActionButton
                                  title={loadingSection ? 'Saving...' : 'Save lesson'}
                                  onPress={() => { void saveCourseLessonEdit(); }}
                                  disabled={loadingSection}
                                />
                              </>
                            ) : <Text style={styles.muted}>No lesson text is available.</Text>}
                          </View>
                        ) : null}
                      </>
                    ) : (
                      <Text style={styles.emptyText}>No lesson content is available.</Text>
                    )}
                  </>
                )}
              </>
            ) : null}
          </>
        ) : null}

        {screen === 'resources' ? (
          <>
            <ActionButton title="Back to course" onPress={() => setScreen('course')} secondary />
            <Text style={styles.eyebrow}>COURSE MATERIALS</Text>
            <Text style={styles.heading}>Resources</Text>
            {!isStudent ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Add resource</Text>
                <Text style={styles.label}>Title</Text>
                <TextInput
                  onChangeText={setResourceTitle}
                  style={styles.input}
                  value={resourceTitle}
                />
                <Text style={styles.label}>Web URL</Text>
                <TextInput
                  autoCapitalize="none"
                  keyboardType="url"
                  onChangeText={setResourceUrl}
                  style={styles.input}
                  value={resourceUrl}
                />
                <ActionButton
                  title="Add resource"
                  onPress={() => { void createCourseResource(); }}
                  disabled={!resourceTitle.trim() || !resourceUrl.trim()}
                />
              </View>
            ) : null}
            {loadingSection ? <ActivityIndicator color={brand} /> : null}
            {resources.map((resource) => {
              const downloaded = offlineFiles[resource._id];
              return (
                <View key={resource._id} style={styles.card}>
                  <Text style={styles.cardTitle}>{resource.title}</Text>
                  {resource.description ? (
                    <Text style={styles.bodyText}>{displayText(resource.description)}</Text>
                  ) : null}
                  {resource.type === 'link' ? (
                    <ActionButton title="Open resource link" onPress={() => { void openResourceLink(resource.url); }} />
                  ) : downloaded ? (
                    <ActionButton
                      title={`Open downloaded file · ${downloaded.fileName}`}
                      onPress={() => { void shareOfflineResource(resource._id); }}
                      secondary
                    />
                  ) : (
                    <ActionButton
                      title={downloadingResourceId === resource._id ? 'Downloading…' : 'Download for offline'}
                      onPress={() => { void downloadResource(resource); }}
                      disabled={Boolean(downloadingResourceId) || !isOnline || !offlineStoreAvailable}
                      secondary
                    />
                  )}
                  {!isStudent ? (
                    <ActionButton
                      title="Remove resource"
                      onPress={() => { void deleteCourseResource(resource._id); }}
                      secondary
                    />
                  ) : null}
                </View>
              );
            })}
            {!loadingSection && !resources.length && !error ? (
              <Text style={styles.emptyText}>No resources are available for this course.</Text>
            ) : null}
          </>
        ) : null}

        {screen === 'assignments' ? (
          <>
            <ActionButton title="Back to course" onPress={() => setScreen('course')} secondary />
            <Text style={styles.eyebrow}>COURSE WORK</Text>
            <Text style={styles.heading}>Assignments</Text>
            {!isStudent ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Create assignment</Text>
                <Text style={styles.label}>Title</Text>
                <TextInput onChangeText={setAssignmentTitle} style={styles.input} value={assignmentTitle} />
                <Text style={styles.label}>Instructions</Text>
                <TextInput
                  multiline
                  numberOfLines={5}
                  onChangeText={setAssignmentInstructions}
                  style={[styles.input, styles.textArea]}
                  value={assignmentInstructions}
                />
                <Text style={styles.label}>Due (YYYY-MM-DDTHH:mm)</Text>
                <TextInput
                  autoCapitalize="none"
                  onChangeText={setAssignmentDueAt}
                  style={styles.input}
                  value={assignmentDueAt}
                />
                <ActionButton
                  title="Create assignment"
                  onPress={() => { void createCourseAssignment(); }}
                  disabled={!assignmentTitle || !assignmentDueAt}
                />
              </View>
            ) : null}
            {loadingSection ? <ActivityIndicator color={brand} /> : null}
            {assignments.map((assignment) => {
              const draft = offlineDrafts.find((item) => item.id === `assignment:${assignment._id}`);
              return (
                <View key={assignment._id} style={styles.card}>
                  <Text style={styles.cardTitle}>{assignment.title}</Text>
                  <Text style={styles.muted}>Due {formatDate(assignment.dueAt)} · {assignment.maxPoints} points</Text>
                  {assignment.submission?.submittedAt ? (
                    <Text style={styles.progressText}>Submitted {formatDate(assignment.submission.submittedAt)}</Text>
                  ) : null}
                  {draft ? <Text style={styles.draftStatus}>{draft.status.toUpperCase()}{draft.lastError ? ` · ${draft.lastError}` : ''}</Text> : null}
                  <ActionButton title="View assignment" onPress={() => { void openAssignment(assignment); }} />
                  {!isStudent ? (
                    <>
                      <ActionButton
                        title="Edit title"
                        onPress={() => {
                          setAssignmentEditTitle(assignment.title);
                          setAssignmentEditInstructions(assignment.instructions);
                          setAssignmentEditDueAt(assignment.dueAt);
                        }}
                        secondary
                      />
                      {assignmentEditTitle === assignment.title ? (
                        <View style={styles.card}>
                          <Text style={styles.label}>Assignment title</Text>
                          <TextInput
                            onChangeText={setAssignmentEditTitle}
                            style={styles.input}
                            value={assignmentEditTitle}
                          />
                          <Text style={styles.label}>Instructions</Text>
                          <TextInput
                            multiline
                            numberOfLines={5}
                            onChangeText={setAssignmentEditInstructions}
                            style={[styles.input, styles.textArea]}
                            value={assignmentEditInstructions}
                          />
                          <ActionButton
                            title="Save assignment"
                            onPress={() => { void updateCourseAssignment(assignment); }}
                          />
                        </View>
                      ) : null}
                      <ActionButton
                        title="Delete assignment"
                        onPress={() => { void deleteCourseAssignment(assignment._id); }}
                        secondary
                      />
                    </>
                  ) : null}
                </View>
              );
            })}
            {!loadingSection && !assignments.length && !error ? (
              <Text style={styles.emptyText}>No assignments are available.</Text>
            ) : null}
          </>
        ) : null}

        {screen === 'assignment' && activeAssignment ? (
          <>
            <ActionButton title="Back to assignments" onPress={() => setScreen('assignments')} secondary />
            <Text style={styles.eyebrow}>ASSIGNMENT</Text>
            <Text style={styles.heading}>{activeAssignment.title}</Text>
            <Text style={styles.muted}>Due {formatDate(activeAssignment.dueAt)} · {activeAssignment.maxPoints} points</Text>
            <Text style={styles.bodyText}>{displayText(activeAssignment.instructions)}</Text>
            {activeAssignment.submission?.submittedAt ? (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Latest server submission</Text>
                <Text style={styles.muted}>Submitted {formatDate(activeAssignment.submission.submittedAt)}</Text>
                {activeAssignment.submission.text ? (
                  <Text style={styles.bodyText}>{activeAssignment.submission.text}</Text>
                ) : null}
                {activeAssignment.submission.file?.originalName ? (
                  <Text style={styles.muted}>Attachment: {activeAssignment.submission.file.originalName}</Text>
                ) : null}
                {activeAssignment.submission.gradedAt ? (
                  <>
                    <Text style={styles.progressText}>
                      Grade: {activeAssignment.submission.points ?? 0} / {activeAssignment.maxPoints}
                    </Text>
                    {activeAssignment.submission.feedback ? (
                      <Text style={styles.bodyText}>{activeAssignment.submission.feedback}</Text>
                    ) : null}
                  </>
                ) : null}
              </View>
            ) : null}
            {isStudent ? (
              <>
                <Text style={styles.notice}>
                  Save draft keeps it on this device. Queue submission will send it automatically when online and before the deadline.
                </Text>
                {new Date(activeAssignment.dueAt).getTime() <= Date.now() ? (
                  <Text style={styles.notice}>
                    The deadline has passed. You can keep a local draft, but it cannot be queued for submission.
                  </Text>
                ) : null}
                {assignmentDraft ? (
                  <Text style={styles.draftStatus}>
                    {assignmentDraft.status.toUpperCase()}
                    {assignmentDraft.lastError ? ` · ${assignmentDraft.lastError}` : ''}
                  </Text>
                ) : null}
                <TextInput
                  accessibilityLabel="Assignment response"
                  editable={!activeAssignment.submission?.gradedAt && !['pending', 'syncing'].includes(assignmentDraft?.status || '')}
                  maxLength={20000}
                  multiline
                  onChangeText={setAssignmentText}
                  placeholder="Write your assignment response"
                  style={[styles.input, styles.multilineInput]}
                  textAlignVertical="top"
                  value={assignmentText}
                />
                {assignmentAttachment ? (
                  <Text style={styles.muted}>
                    Attachment: {assignmentAttachment.name} · {(assignmentAttachment.size / 1024 / 1024).toFixed(2)} MB
                  </Text>
                ) : null}
                <ActionButton
                  title="Choose attachment (10 MB max)"
                  onPress={() => { void pickAssignmentAttachment(); }}
                  disabled={!offlineStoreAvailable || Boolean(activeAssignment.submission?.gradedAt) || Boolean(assignmentDraft && ['pending', 'syncing'].includes(assignmentDraft.status))}
                  secondary
                />
                <ActionButton
                  title="Save draft offline"
                  onPress={() => { void saveAssignmentDraft(); }}
                  disabled={uploadingAssignmentDraft || !offlineStoreAvailable || Boolean(activeAssignment.submission?.gradedAt) || Boolean(assignmentDraft && ['pending', 'syncing'].includes(assignmentDraft.status))}
                  secondary
                />
                <ActionButton
                  title={uploadingAssignmentDraft ? 'Saving…' : 'Queue submission'}
                  onPress={() => { void queueAssignmentSubmission(); }}
                  disabled={uploadingAssignmentDraft || !offlineStoreAvailable || Boolean(activeAssignment.submission?.gradedAt) || new Date(activeAssignment.dueAt).getTime() <= Date.now() || Boolean(assignmentDraft && ['pending', 'syncing'].includes(assignmentDraft.status))}
                />
                {assignmentDraft && ['draft', 'failed', 'sent'].includes(assignmentDraft.status) ? (
                  <ActionButton
                    title={assignmentDraft.status === 'sent' ? 'Remove local copy' : 'Delete saved draft'}
                    onPress={() => {
                      void (async () => {
                        if (await removeDraft(assignmentDraft)) {
                          setAssignmentText(activeAssignment.submission?.text || '');
                          setAssignmentAttachment(null);
                        }
                      })();
                    }}
                    secondary
                  />
                ) : null}
              </>
            ) : null}
          </>
        ) : null}

        {screen === 'grades' ? (
          <>
            <ActionButton title="Back" onPress={() => setScreen('home')} secondary />
            <Text style={styles.eyebrow}>ACADEMIC RECORD</Text>
            <Text style={styles.heading}>Grades</Text>
            {loadingSection ? <ActivityIndicator color={brand} /> : null}
            {studentGrades.map((grade) => (
              <View key={grade._id} style={styles.card}>
                <Text style={styles.cardTitle}>{grade.assignment?.title || 'Assignment'}</Text>
                <Text style={styles.progressText}>{grade.points ?? 0} points</Text>
                {grade.feedback ? <Text style={styles.bodyText}>{grade.feedback}</Text> : null}
              </View>
            ))}
            {!loadingSection && !studentGrades.length ? (
              <Text style={styles.emptyText}>No graded assignments are available.</Text>
            ) : null}
          </>
        ) : null}

        {screen === 'discussions' ? (
          <>
            <ActionButton title="Back to course" onPress={() => setScreen('course')} secondary />
            <Text style={styles.eyebrow}>COURSE COMMUNITY</Text>
            <Text style={styles.heading}>Group discussion</Text>
            <Text style={styles.notice}>
              Queued posts publish automatically when online. Items stay pending until the server confirms them.
            </Text>
            {courseDrafts.filter((draft) => draft.kind === 'discussion').map((draft) => (
              <View key={draft.id} style={styles.card}>
                <Text style={styles.draftStatus}>
                  {draft.status.toUpperCase()}{draft.lastError ? ` · ${draft.lastError}` : ''}
                </Text>
                <Text style={styles.bodyText}>{draft.content}</Text>
                {['draft', 'failed'].includes(draft.status) ? (
                  <View style={styles.switcher}>
                    <ActionButton title="Edit" onPress={() => editDiscussionDraft(draft)} secondary />
                  <ActionButton title="Queue post" onPress={() => { void queueDiscussionDraft(draft); }} />
                    <ActionButton title="Delete" onPress={() => { void removeDraft(draft); }} secondary />
                  </View>
                ) : draft.status === 'sent' ? (
                  <ActionButton title="Remove local copy" onPress={() => { void removeDraft(draft); }} secondary />
                ) : null}
              </View>
            ))}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>
                {replyTarget ? `Reply to ${replyTarget.author?.name || 'discussion post'}` : 'Write a post'}
              </Text>
              {replyTarget ? (
                <Pressable onPress={() => setReplyTarget(null)}>
                  <Text style={styles.linkText}>Cancel reply</Text>
                </Pressable>
              ) : null}
              <TextInput
                accessibilityLabel="Discussion post"
                maxLength={5000}
                multiline
                onChangeText={setDiscussionText}
                placeholder="Write a message"
                style={[styles.input, styles.multilineInput]}
                textAlignVertical="top"
                value={discussionText}
              />
              <ActionButton
                title="Save offline draft"
                onPress={() => { void saveDiscussionDraft(false); }}
                disabled={!offlineStoreAvailable || !discussionText.trim()}
                secondary
              />
              <ActionButton
                title="Queue post"
                onPress={() => { void saveDiscussionDraft(true); }}
                disabled={!offlineStoreAvailable || !discussionText.trim()}
              />
            </View>
            {loadingSection ? <ActivityIndicator color={brand} /> : null}
            {discussionPosts.map((post) => (
              <View key={post._id} style={styles.card}>
                <Text style={styles.muted}>
                  {post.author?.name || 'LMS user'} · {formatDate(post.createdAt)}
                  {post.parent ? ' · Reply' : ''}
                </Text>
                <Text style={styles.bodyText}>{post.content}</Text>
                {!post.deletedAt && !post.parent ? (
                  <Pressable onPress={() => setReplyTarget(post)}>
                    <Text style={styles.linkText}>Reply</Text>
                  </Pressable>
                ) : null}
                {!isStudent || post.author?.name === user.name ? (
                  <View style={styles.switcher}>
                    <Pressable
                      onPress={() => { void updateDiscussionPost(post); }}
                      disabled={loadingSection}
                    >
                      <Text style={styles.linkText}>Edit post</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => { void deleteDiscussionPost(post._id); }}
                      disabled={loadingSection}
                    >
                      <Text style={styles.errorText}>Delete post</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ))}
            {!loadingSection && !discussionPosts.length && !error ? (
              <Text style={styles.emptyText}>No discussion posts yet.</Text>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f4f6fb' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 54, paddingBottom: 14, backgroundColor: '#fff' },
  headerTitle: { color: '#172554', fontSize: 20, fontWeight: '800' },
  headerSubtitle: { marginTop: 3, color: '#667085', fontSize: 12, textTransform: 'capitalize' },
  connectionStatus: { marginTop: 4, color: brand, fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  signOutButton: { paddingHorizontal: 12, paddingVertical: 8 },
  signOutText: { color: brand, fontSize: 13, fontWeight: '700' },
  nav: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#f2f4f7', backgroundColor: '#fff' },
  navButton: { paddingHorizontal: 12, paddingVertical: 9, borderRadius: 20 },
  navButtonActive: { backgroundColor: '#eef4ff' },
  navButtonText: { color: '#667085', fontSize: 12, fontWeight: '600' },
  navButtonTextActive: { color: brand },
  content: { width: '100%', maxWidth: 620, alignSelf: 'center', padding: 18, paddingBottom: 36, gap: 12 },
  eyebrow: { marginTop: 8, color: brand, fontSize: 11, fontWeight: '800', letterSpacing: 1.1 },
  heading: { color: '#101828', fontSize: 25, fontWeight: '800' },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  sectionTitle: { color: '#344054', fontSize: 16, fontWeight: '700' },
  linkText: { color: brand, fontSize: 13, fontWeight: '700' },
  card: { padding: 16, borderRadius: 14, backgroundColor: '#fff', gap: 7, borderWidth: 1, borderColor: '#eaecf0' },
  cardTitle: { color: '#101828', fontSize: 15, fontWeight: '700' },
  muted: { color: '#667085', fontSize: 12, lineHeight: 18 },
  bodyText: { color: '#344054', fontSize: 14, lineHeight: 21 },
  progressText: { color: '#027a48', fontSize: 12, fontWeight: '700' },
  emptyText: { padding: 12, color: '#667085', fontSize: 13, lineHeight: 19 },
  button: { minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, backgroundColor: brand },
  secondaryButton: { borderWidth: 1, borderColor: '#d0d5dd', backgroundColor: '#fff' },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  secondaryButtonText: { color: '#344054' },
  switcher: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  error: { padding: 12, borderRadius: 10, backgroundColor: '#fef3f2', gap: 8 },
  errorText: { color: '#b42318', fontSize: 13, lineHeight: 19 },
  retryText: { color: '#b42318', fontSize: 13, fontWeight: '700' },
  storageWarning: { padding: 12, borderRadius: 10, backgroundColor: '#fffaeb', color: '#b54708', fontSize: 13, lineHeight: 19 },
  notice: { color: '#b54708', fontSize: 13, lineHeight: 19 },
  noticeCard: { padding: 12, borderRadius: 10, backgroundColor: '#fffaeb', gap: 5 },
  draftStatus: { color: '#b54708', fontSize: 11, fontWeight: '800' },
  formField: { gap: 6 },
  label: { color: '#344054', fontSize: 13, fontWeight: '700' },
  input: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: '#d0d5dd', backgroundColor: '#fff', color: '#101828', fontSize: 14 },
  textArea: { minHeight: 110, textAlignVertical: 'top' },
  multilineInput: { minHeight: 120, textAlignVertical: 'top' },
  newBadge: { color: brand, fontSize: 10, fontWeight: '800' },
  lessonRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 10, backgroundColor: '#fff' },
  lessonRowActive: { backgroundColor: '#eef4ff' },
  lessonNumber: { width: 28, height: 28, paddingTop: 5, borderRadius: 16, backgroundColor: '#f2f4f7', color: '#475467', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  lessonTitleWrap: { flex: 1, gap: 3 },
});
