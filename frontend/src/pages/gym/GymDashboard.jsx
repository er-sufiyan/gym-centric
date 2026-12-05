import React, { useState, useEffect, useMemo } from 'react';
import {
  LayoutGrid,
  Users,
  AlertTriangle,
  XCircle,
  IndianRupee,
  Plus,
  Camera,
  Send,
  QrCode,
  Clock,
  Trophy,
  CreditCard,
  Settings2,
  Trash2,
  ShieldAlert,
  CheckCircle2,
  Receipt,
  MessageCircle,
  BellRing,
  Upload,
  Pencil,
  Download,
  FileText,
  History,
  CalendarCheck2,
  RotateCcw,
  Sparkles,
  X
} from 'lucide-react';
import SidebarLayout from '../../components/common/SidebarLayout';
import StatCard from '../../components/common/StatCard';
import TrendChart from '../../components/common/TrendChart';
import QrPassModal from '../../components/common/QrPassModal';
import InAppQrScanner from '../../components/common/InAppQrScanner';
import MemberDetailModal from '../../components/common/MemberDetailModal';
import WhatsAppReceiptModal from '../../components/common/WhatsAppReceiptModal';
import MonthlyResetBanner from '../../components/common/MonthlyResetBanner';
import BroadcastMessageModal from '../../components/common/BroadcastMessageModal';
import ConfirmDeleteModal from '../../components/common/ConfirmDeleteModal';
import ExpiryRemindersModal from '../../components/common/ExpiryRemindersModal';
import MemberAvatar from '../../components/common/MemberAvatar';
import UpgradePlanModal from '../../components/common/UpgradePlanModal';
import AttendanceSection from '../../components/gym/AttendanceSection';
import { getCurrentMonthSection } from '../../utils/billingCycle';
import { buildWhatsAppUrl, buildAbsentFollowUpUrl, getMemberExpiryReminder } from '../../utils/whatsapp';
import { compressMemberPhoto, formatBytes } from '../../utils/imageCompress';
import {
  apiCreateMember,
  apiUpdateMember,
  apiToggleMemberStatus,
  apiDeleteMember,
  apiRestoreMember,
  apiCreateGymPlan,
  apiDeleteGymPlan,
  apiRecordMemberPayment,
  apiMarkMemberReminderSent,
  apiGetAuditLogs,
  apiGetGymAttendance,
  apiManualCheckOutAttendance,
  apiDeleteGymAttendance,
  apiMemberCheckIn,
  downloadFeeLedgerPdf,
  uploadMemberPhoto
} from '../../services/api';

export default function GymDashboard({
  activeRole,
  setActiveRole,
  gyms,
  gymProfile,
  onSelectGym,
  searchQuery = '',
  setSearchQuery,
  members = [],
  setMembers,
  trashedMembers = [],
  setTrashedMembers,
  onRefreshData,
  gymPlans = [],
  setGymPlans,
  payments = [],
  setPayments,
  ledgerEntries = payments,
  setLedgerEntries = setPayments,
  dbConnected = false,
  platformSettings = {},
  onOpenLogin,
  allowPortalSwitch = true,
  onLogout
}) {
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'members' | 'attendance' | 'plans' | 'payments' | 'trash'
  const [memberStatusFilter, setMemberStatusFilter] = useState('ALL'); // 'ALL' | 'ACTIVE' | 'EXPIRED' | 'LEAST_INTERACT' | 'TRASH'
  const [shiftFilter, setShiftFilter] = useState('ALL');
  const [selectedPassMember, setSelectedPassMember] = useState(null);
  const [selectedDetailMember, setSelectedDetailMember] = useState(null);
  const [memberToRemove, setMemberToRemove] = useState(null);
  const [memberToPermanentlyDelete, setMemberToPermanentlyDelete] = useState(null);
  const [restoringMemberId, setRestoringMemberId] = useState('');
  const [receiptToSend, setReceiptToSend] = useState(null);
  const [pendingSaveAction, setPendingSaveAction] = useState(null);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scannerMode, setScannerMode] = useState('profile'); // 'profile' | 'attendance'
  const [attendanceCount, setAttendanceCount] = useState(undefined);
  const [lastAttendanceScan, setLastAttendanceScan] = useState(null);
  const [clearedMemberSignal, setClearedMemberSignal] = useState(null);
  const [removedAttendanceSignal, setRemovedAttendanceSignal] = useState(null);
  const [updatedAttendanceSignal, setUpdatedAttendanceSignal] = useState(null);
  const [isMarkingAttendance, setIsMarkingAttendance] = useState(false);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isOfferModalOpen, setIsOfferModalOpen] = useState(false);
  const [isRemindersModalOpen, setIsRemindersModalOpen] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [isUpdatingMember, setIsUpdatingMember] = useState(false);
  const [editMemberError, setEditMemberError] = useState('');
  const [editCompressedPhoto, setEditCompressedPhoto] = useState(null);
  const [isCompressingEditPhoto, setIsCompressingEditPhoto] = useState(false);
  const [editPhotoError, setEditPhotoError] = useState('');
  const [auditLogs, setAuditLogs] = useState([]);
  const [showAuditLogs, setShowAuditLogs] = useState(false);
  const [isLoadingAuditLogs, setIsLoadingAuditLogs] = useState(false);
  const [isDownloadingLedgerPdf, setIsDownloadingLedgerPdf] = useState(false);
  const [compressedPhoto, setCompressedPhoto] = useState(null);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const [isSavingMember, setIsSavingMember] = useState(false);
  const [photoError, setPhotoError] = useState('');
  const [addMemberError, setAddMemberError] = useState('');
  const [toastMessage, setToastMessage] = useState('');

  const isProPlusPlan = gymProfile?.saasPlan === 'PRO+';
  const isProPlan = ['PRO', 'PRO+'].includes(gymProfile?.saasPlan || 'PRO');
  const memberLimit = isProPlusPlan ? 800 : isProPlan ? 500 : 200;
  const isMemberLimitReached = members.length >= memberLimit;
  const isNearMemberLimit = !isMemberLimitReached && members.length >= Math.floor(memberLimit * 0.9);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 4000);
  };

  const [newPlanInput, setNewPlanInput] = useState({
    name: '',
    price: '',
    durationDays: '30'
  });

  const [payForm, setPayForm] = useState({
    memberId: members[0]?.id || '',
    selectedPlanId: gymPlans[0]?.id || '',
    amount: String(gymPlans[0]?.price || 1200),
    mode: 'CASH',
    extendDays: gymPlans[0]?.durationDays || 30,
    notes: gymPlans[0]?.name || 'Standard Renewal'
  });

  const [newMember, setNewMember] = useState({
    name: '',
    rollNo: '',
    phone: '',
    email: '',
    shift: 'MORNING',
    paymentMode: 'CASH',
    selectedPlanId: gymPlans[0]?.id || '',
    planName: gymPlans[0]?.name || '',
    planDurationDays: gymPlans[0]?.durationDays || 30,
    planPrice: gymPlans[0]?.price || 1200,
    photoUrl: ''
  });

  useEffect(() => {
    const defaultPlan = gymPlans[0] || { id: '', name: '', price: 1200, durationDays: 30 };
    setPayForm({
      memberId: members[0]?.id || '',
      selectedPlanId: defaultPlan.id,
      amount: String(defaultPlan.price),
      mode: 'CASH',
      extendDays: defaultPlan.durationDays,
      notes: defaultPlan.name
    });
    setNewMember({
      name: '',
      rollNo: '',
      phone: '',
      email: '',
      shift: 'MORNING',
      paymentMode: 'CASH',
      selectedPlanId: defaultPlan.id,
      planName: defaultPlan.name,
      planDurationDays: defaultPlan.durationDays,
      planPrice: defaultPlan.price,
      photoUrl: ''
    });
    setShiftFilter('ALL');
    setAttendanceCount(undefined);
    setLastAttendanceScan(null);
  }, [gymProfile?.id]);

  useEffect(() => {
    if (!isProPlusPlan && activeTab === 'attendance') {
      setActiveTab('overview');
    }
  }, [isProPlusPlan, activeTab]);

  // Keep today's live attendance synced even when viewing Overview or Members tab (mobile QR scans update live)
  useEffect(() => {
    if (!isProPlusPlan || !dbConnected || !gymProfile?.id || activeTab === 'attendance') {
      return undefined;
    }
    let cancelled = false;
    const todayKey = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    const syncLiveAttendance = () => {
      apiGetGymAttendance(gymProfile.id, todayKey)
        .then((res) => {
          if (cancelled) return;
          const granted = (Array.isArray(res.logs) ? res.logs : []).filter((l) => l.status === 'GRANTED');
          setAttendanceCount(typeof res.todayGrantedCount === 'number' ? res.todayGrantedCount : granted.length);
          syncTodayAttendanceOntoMembers(granted);
        })
        .catch(() => {});
    };

    syncLiveAttendance();
    const timer = setInterval(syncLiveAttendance, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isProPlusPlan, dbConnected, gymProfile?.id, activeTab]);

  useEffect(() => {
    if (!gymPlans || gymPlans.length === 0) return;
    setNewMember((prev) => {
      if (prev.selectedPlanId && gymPlans.some((p) => p.id === prev.selectedPlanId)) {
        return prev;
      }
      const first = gymPlans[0];
      return {
        ...prev,
        selectedPlanId: first.id,
        planName: first.name,
        planDurationDays: first.durationDays,
        planPrice: first.price
      };
    });
  }, [gymPlans]);

  const isLeastInteractMember = (m) =>
    m.status === 'EXPIRED' &&
    Number(m.daysLeft ?? 0) <= 0 &&
    Boolean(m.isLeastInteract || m.daysLeft <= -3 || (m.daysSinceInteraction || 0) >= 25 || (m.totalCheckIns || 0) <= 5);

  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'ACTIVE' && Number(m.daysLeft ?? 0) > 0),
    [members]
  );
  const inactiveMembers = useMemo(() => members.filter((m) => m.status === 'INACTIVE'), [members]);

  useEffect(() => {
    if (memberStatusFilter === 'INACTIVE' && inactiveMembers.length === 0) {
      setMemberStatusFilter('ALL');
    }
  }, [memberStatusFilter, inactiveMembers.length]);
  const expiredMembers = useMemo(
    () => members.filter((m) => m.status === 'EXPIRED' || (m.status === 'ACTIVE' && Number(m.daysLeft ?? 0) <= 0)),
    [members]
  );
  const leastInteractMembers = useMemo(() => members.filter(isLeastInteractMember), [members]);
  const expiringCount = useMemo(
    () => activeMembers.filter((m) => m.daysLeft <= 3 && m.daysLeft >= 0).length,
    [activeMembers]
  );

  // Active members who have missed 5+ or 7+ consecutive days (used for retention follow-up)
  const missingRegularMembers = useMemo(
    () =>
      activeMembers
        .filter((m) => {
          if (m.todayCheckedIn) return false;
          const gap =
            m.daysSinceLastAttendance ??
            m.attendanceSummary?.daysSinceLastAttendance ??
            m.daysSinceInteraction ??
            0;
          return gap >= 5;
        })
        .sort(
          (a, b) =>
            (b.daysSinceLastAttendance ?? b.attendanceSummary?.daysSinceLastAttendance ?? b.daysSinceInteraction ?? 0) -
            (a.daysSinceLastAttendance ?? a.attendanceSummary?.daysSinceLastAttendance ?? a.daysSinceInteraction ?? 0)
        ),
    [activeMembers]
  );
  const absentSevenPlusCount = useMemo(
    () =>
      missingRegularMembers.filter(
        (m) =>
          (m.daysSinceLastAttendance ?? m.attendanceSummary?.daysSinceLastAttendance ?? m.daysSinceInteraction ?? 0) >= 7
      ).length,
    [missingRegularMembers]
  );

  const dueReminders = useMemo(() => {
    const order = { '1D': 1, '2D': 2, '3D': 3, EXPIRED: 4 };
    return members
      .map((member) => {
        const info = getMemberExpiryReminder(member, gymProfile?.gymName || 'GymCentric');
        if (!info) return null;
        return { member, ...info };
      })
      .filter(Boolean)
      .sort((a, b) => (order[a.milestone] || 9) - (order[b.milestone] || 9));
  }, [members, gymProfile?.gymName]);

  const unsentRemindersCount = useMemo(
    () => dueReminders.filter((r) => !r.alreadySent).length,
    [dueReminders]
  );

  const monthSection = useMemo(() => getCurrentMonthSection(ledgerEntries), [ledgerEntries]);
  const monthlyPayments = monthSection.items;

  const totalIncome = monthSection.totalAmount;
  const cashIncome = monthSection.cashTotal;
  const upiIncome = monthSection.upiTotal;

  const filterByQueryAndShift = (list) => {
    const q = searchQuery.toLowerCase().trim();
    return list.filter((m) => {
      const matchesQuery =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.rollNo.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q);
      const matchesShift = shiftFilter === 'ALL' || m.shift === shiftFilter;
      return matchesQuery && matchesShift;
    });
  };

  const visibleActiveMembers = filterByQueryAndShift(activeMembers);
  const visibleTrashedMembers = filterByQueryAndShift(trashedMembers);
  const visibleDirectoryMembers = filterByQueryAndShift(
    memberStatusFilter === 'TRASH'
      ? trashedMembers
      : memberStatusFilter === 'ACTIVE'
      ? activeMembers
      : memberStatusFilter === 'INACTIVE'
      ? inactiveMembers
      : memberStatusFilter === 'EXPIRED'
      ? expiredMembers
      : memberStatusFilter === 'LEAST_INTERACT'
      ? leastInteractMembers
      : members
  );
  const topActiveConsistent = activeMembers.filter((m) => m.rank);

  const parseDisplayDate = (dateStr) => {
    if (!dateStr) return null;
    const normalized = String(dateStr).replace(/-/g, ' ');
    const parsed = new Date(normalized);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  const gymTrafficData = useMemo(() => {
    if (members.length === 0) return [];
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    return Array.from({ length: 8 }, (_, idx) => {
      const day = new Date(todayStart);
      day.setDate(todayStart.getDate() - (7 - idx));
      const dayEnd = new Date(day);
      dayEnd.setHours(23, 59, 59, 999);
      const count = members.filter((m) => {
        if (m.status !== 'ACTIVE') return false;
        const admitted = parseDisplayDate(m.admittedDate);
        const expiry = parseDisplayDate(m.expiryDate);
        if (admitted && admitted > dayEnd) return false;
        if (expiry && expiry < day) return false;
        return true;
      }).length;
      return {
        label: day.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
        value: count
      };
    });
  }, [members]);

  const ownerInitials = (gymProfile?.ownerName || 'GO')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  const navItems = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'members', label: 'Members', icon: Users, count: members.length },
    ...(isProPlusPlan
      ? [{ id: 'attendance', label: 'Attendance', icon: CalendarCheck2, count: attendanceCount }]
      : []),
    { id: 'plans', label: 'Gym Plans', icon: Settings2, count: gymPlans.length },
    { id: 'payments', label: 'Fee Ledger', icon: Receipt, count: monthlyPayments.length },
    { id: 'trash', label: 'Trash', icon: Trash2, count: trashedMembers.length }
  ];

  const syncTodayAttendanceOntoMembers = React.useCallback(
    (grantedLogs = []) => {
      const grouped = {};
      grantedLogs.forEach((entry) => {
        const mId = String(entry.memberId || '');
        if (!mId) return;
        if (!grouped[mId]) grouped[mId] = [];
        grouped[mId].push(entry);
      });
      setMembers((prev) =>
        prev.map((m) => {
          const todayList = grouped[m.id] || [];
          const latest = todayList[0] || null;
          let updatedSummary = m.attendanceSummary;
          if (updatedSummary && todayList.length > 0) {
            const todayMap = new Map(todayList.map((t) => [t.id, t]));
            const existingHistory = (Array.isArray(updatedSummary.history) ? updatedSummary.history : []).map((h) =>
              todayMap.has(h.id) ? { ...h, ...todayMap.get(h.id) } : h
            );
            const existingIds = new Set(existingHistory.map((h) => h.id));
            const newEntries = todayList.filter((t) => !existingIds.has(t.id));
            const hasUpdates = todayList.some((t) => existingIds.has(t.id));
            if (newEntries.length > 0 || hasUpdates) {
              const mergedHistory = [...newEntries, ...existingHistory];
              const existingDateKeys = new Set(existingHistory.map((h) => h.dateKey));
              const newUniqueDays = new Set(newEntries.map((t) => t.dateKey).filter((d) => !existingDateKeys.has(d))).size;
              const nextDaysInMonth = (updatedSummary.daysAttendedInMonth || 0) + newUniqueDays;
              const nextMonths = Array.isArray(updatedSummary.months)
                ? updatedSummary.months.map((mo) =>
                    mo.status === 'CURRENT'
                      ? {
                          ...mo,
                          daysCame: nextDaysInMonth,
                          totalScans: mergedHistory.length,
                          history: mergedHistory
                        }
                      : mo
                  )
                : updatedSummary.months;
              updatedSummary = {
                ...updatedSummary,
                daysAttendedInMonth: nextDaysInMonth,
                totalScansInMonth: mergedHistory.length,
                daysAttendedInPlan: (updatedSummary.daysAttendedInPlan || 0) + newUniqueDays,
                history: mergedHistory,
                months: nextMonths
              };
            }
          }
          return {
            ...m,
            todayCheckedIn: todayList.length > 0,
            todayCheckInTime: latest?.timeLabel || '',
            todayCheckOutTime: latest?.checkOutTimeLabel || '',
            todayDurationLabel: latest?.durationLabel || '',
            todaySessionStatus:
              todayList.length === 0
                ? 'NOT_MARKED'
                : latest?.checkedOutAt || latest?.checkOutTimeLabel
                ? 'CHECKED_OUT'
                : 'IN_GYM',
            todayCheckInSource: latest?.source || '',
            todayAttendance: todayList,
            ...(todayList.length > 0
              ? {
                  daysSinceLastAttendance: 0,
                  isAbsentAlert: false
                }
              : {}),
            attendanceSummary: updatedSummary
          };
        })
      );
    },
    [setMembers]
  );

  const handleAttendanceScan = async (
    member,
    qrCode = '',
    source = 'OWNER_SCAN',
    { customTime = '', onSuccess } = {}
  ) => {
    if (!member) return;

    const executeAttendanceMark = async (chosenTime = customTime, whatsappConfirmed = false) => {
      if (dbConnected && gymProfile?.id) {
        setIsMarkingAttendance(true);
        try {
          const res = await apiMemberCheckIn(gymProfile.id, {
            qrCode,
            memberId: member.id,
            rollNo: member.rollNo,
            source,
            customTime: chosenTime || customTime || '',
            whatsappConfirmed
          });
          const updatedMember = res.member || member;
          const access = res.access === 'GRANTED' ? 'GRANTED' : 'DENIED';
          setMembers((prev) => prev.map((m) => (m.id === updatedMember.id ? updatedMember : m)));

          setLastAttendanceScan({
            member: updatedMember,
            access,
            alreadyMarked: Boolean(res.alreadyMarked),
            attendanceRecord: res.attendanceRecord || null
          });
          if (access === 'GRANTED' && !res.alreadyMarked) {
            setAttendanceCount((prev) => (typeof prev === 'number' ? prev + 1 : 1));
          }
          showToast(
            res.alreadyMarked
              ? `${updatedMember.name} (#${updatedMember.rollNo}) already checked in at ${res.attendanceRecord?.timeLabel || 'recently'}.`
              : access === 'DENIED'
              ? `Access denied for ${updatedMember.name} (#${updatedMember.rollNo}) — ${updatedMember.status}.`
              : res.shiftMismatch && res.shiftWarning
              ? `Attendance marked for ${updatedMember.name} (#${updatedMember.rollNo}) • ${res.shiftWarning}`
              : `Attendance marked for ${updatedMember.name} (#${updatedMember.rollNo}).`
          );
          onSuccess?.(res);
          return res;
        } catch (err) {
          showToast(err?.message || 'Failed to mark attendance.');
          throw err;
        } finally {
          setIsMarkingAttendance(false);
        }
      }

      const isGranted = member.status === 'ACTIVE' && Number(member.daysLeft ?? 0) > 0;
      const timeLabel = chosenTime || customTime
        ? (() => {
            const [h, m] = String(chosenTime || customTime).split(':').map(Number);
            const suffix = h >= 12 ? 'pm' : 'am';
            const h12 = h % 12 === 0 ? 12 : h % 12;
            return `${String(h12).padStart(2, '0')}:${String(m || 0).padStart(2, '0')} ${suffix}`;
          })()
        : new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
      const offlineEntry = {
        id: `${member.id}-${Date.now()}`,
        timeLabel,
        source,
        status: isGranted ? 'GRANTED' : 'DENIED'
      };
      const updatedMember = isGranted
        ? {
            ...member,
            totalCheckIns: (member.totalCheckIns || 0) + 1,
            todayCheckedIn: true,
            todayCheckInTime: timeLabel,
            todayCheckInSource: source,
            daysSinceLastAttendance: 0,
            isAbsentAlert: false,
            todayAttendance: [offlineEntry, ...(Array.isArray(member.todayAttendance) ? member.todayAttendance : [])]
          }
        : member;
      if (isGranted) {
        setMembers((prev) => prev.map((m) => (m.id === member.id ? updatedMember : m)));
        setAttendanceCount((prev) => (typeof prev === 'number' ? prev + 1 : 1));
      }
      setLastAttendanceScan({
        member: updatedMember,
        access: isGranted ? 'GRANTED' : 'DENIED',
        attendanceRecord: null
      });
      showToast(
        isGranted
          ? `Attendance marked for ${updatedMember.name} (#${updatedMember.rollNo}) at ${timeLabel}.`
          : `Access denied for ${updatedMember.name} (#${updatedMember.rollNo}) — ${updatedMember.status}.`
      );
      onSuccess?.({ access: isGranted ? 'GRANTED' : 'DENIED', member: updatedMember });
      return null;
    };

    const canBeGranted = member.status === 'ACTIVE' && Number(member.daysLeft ?? 0) > 0;
    if (!canBeGranted) {
      // Inactive/Expired denial logs immediately so owner sees Access Denied without sending a Present message
      try {
        await executeAttendanceMark('', false);
      } catch {
        // toast already shown
      }
      return;
    }

    const defaultTime =
      customTime ||
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).format(new Date());

    const todayDisplay = new Date()
      .toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })
      .replace(/ /g, '-');

    const planDaysLabel = member.attendanceSummary
      ? `${member.attendanceSummary.daysAttendedInMonth || 0} / ${member.attendanceSummary.cycleDays || 30} Days`
      : '';

    // Mandatory WhatsApp confirmation gate: attendance is NOT marked until WhatsApp message is confirmed/sent
    setPendingSaveAction(() => (selectedTime) => executeAttendanceMark(selectedTime, true));
    setReceiptToSend({
      type: 'ATTENDANCE',
      gymName: gymProfile?.gymName || 'GymCentric Gym',
      recipientName: member.name,
      recipientPhone: member.phone,
      rollNo: member.rollNo,
      shift: member.shift,
      planName: member.planName,
      daysLeft: member.daysLeft,
      planDaysLabel,
      date: todayDisplay,
      customTime: defaultTime
    });
  };

  const handleRemoveAttendance = (entry, explicitMember) => {
    if (!entry?.id) return;
    const matchedMember =
      explicitMember ||
      members.find((m) => m.id === entry.memberId || m.rollNo === entry.rollNo) || {
        id: entry.memberId,
        name: entry.memberName,
        rollNo: entry.rollNo,
        phone: entry.phone,
        shift: entry.shift,
        planName: entry.planName
      };

    const executeRemoveAttendance = async () => {
      if (dbConnected && gymProfile?.id) {
        const res = await apiDeleteGymAttendance(gymProfile.id, entry.id, true);
        if (res.member) {
          setMembers((prev) => prev.map((m) => (m.id === res.member.id ? res.member : m)));
        }
        if (typeof res.todayGrantedCount === 'number') {
          setAttendanceCount(res.todayGrantedCount);
        }
        setRemovedAttendanceSignal({
          id: entry.id,
          hourlyStats: res.hourlyStats,
          peakHour: res.peakHour,
          at: Date.now()
        });
        setLastAttendanceScan((prev) =>
          prev?.attendanceRecord?.id === entry.id ? null : prev
        );
        return res;
      }

      // Offline demo mode removal
      setMembers((prev) =>
        prev.map((m) => {
          if (m.id !== matchedMember.id) return m;
          const remainingToday = (m.todayAttendance || []).filter((t) => t.id !== entry.id);
          const latest = remainingToday[0] || null;
          return {
            ...m,
            totalCheckIns: Math.max(0, (m.totalCheckIns || 0) - 1),
            todayCheckedIn: remainingToday.length > 0,
            todayCheckInTime: latest?.timeLabel || '',
            todayCheckOutTime: latest?.checkOutTimeLabel || '',
            todayDurationLabel: latest?.durationLabel || '',
            todaySessionStatus:
              remainingToday.length === 0
                ? 'NOT_MARKED'
                : latest?.checkedOutAt || latest?.checkOutTimeLabel
                ? 'CHECKED_OUT'
                : 'IN_GYM',
            todayCheckInSource: latest?.source || '',
            todayAttendance: remainingToday
          };
        })
      );
      setAttendanceCount((prev) => (typeof prev === 'number' ? Math.max(0, prev - 1) : 0));
      setRemovedAttendanceSignal({ id: entry.id, at: Date.now() });
      setLastAttendanceScan((prev) =>
        prev?.attendanceRecord?.id === entry.id ? null : prev
      );
      return null;
    };

    const displayDate =
      entry.dateLabel ||
      entry.dateKey ||
      new Date()
        .toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' })
        .replace(/ /g, '-');

    // Mandatory WhatsApp cancellation notice gate before deleting mistakenly marked attendance
    setPendingSaveAction(() => executeRemoveAttendance);
    setReceiptToSend({
      type: 'ATTENDANCE_CANCEL',
      gymName: gymProfile?.gymName || 'GymCentric Gym',
      recipientName: matchedMember.name || entry.memberName,
      recipientPhone: matchedMember.phone || entry.phone,
      rollNo: matchedMember.rollNo || entry.rollNo,
      shift: matchedMember.shift || entry.shift,
      planName: matchedMember.planName || entry.planName || 'Membership',
      date: displayDate,
      removedTimeLabel: entry.timeLabel || 'Today'
    });
  };

  const handleManualCheckOut = async (entry, memberObj = null, customTime = '') => {
    if (!entry?.id) return null;
    const matchedMember =
      memberObj ||
      members.find((m) => String(m.id) === String(entry.memberId)) || {
        id: entry.memberId,
        name: entry.memberName || 'Member',
        rollNo: entry.rollNo || ''
      };

    if (dbConnected && gymProfile?.id) {
      const res = await apiManualCheckOutAttendance(gymProfile.id, entry.id, customTime);
      if (res?.member) {
        setMembers((prev) => prev.map((m) => (m.id === res.member.id ? res.member : m)));
        setSelectedDetailMember((prev) => (prev && prev.id === res.member.id ? res.member : prev));
      }
      if (res?.attendanceRecord) {
        setUpdatedAttendanceSignal({ record: res.attendanceRecord, at: Date.now() });
      }
      const outTime = res?.attendanceRecord?.checkOutTimeLabel || 'now';
      showToast(`Checked out ${matchedMember.name} (#${matchedMember.rollNo}) at ${outTime}.`);
      return res;
    }

    const outLabel = customTime
      ? (() => {
          const [h, m] = String(customTime).split(':').map(Number);
          const suffix = h >= 12 ? 'pm' : 'am';
          const h12 = h % 12 === 0 ? 12 : h % 12;
          return `${String(h12).padStart(2, '0')}:${String(m || 0).padStart(2, '0')} ${suffix}`;
        })()
      : new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

    const updatedRec = {
      ...entry,
      checkedOutAt: new Date().toISOString(),
      checkOutTimeLabel: outLabel,
      isCheckedOut: true,
      missedCheckOut: false
    };

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id !== matchedMember.id) return m;
        const nextToday = (m.todayAttendance || []).map((t) => (t.id === entry.id ? updatedRec : t));
        const latest = nextToday[0] || null;
        return {
          ...m,
          todayCheckOutTime: latest?.checkOutTimeLabel || m.todayCheckOutTime || '',
          todaySessionStatus: 'CHECKED_OUT',
          todayAttendance: nextToday
        };
      })
    );
    setSelectedDetailMember((prev) =>
      prev && prev.id === matchedMember.id
        ? {
            ...prev,
            todayCheckOutTime: outLabel,
            todaySessionStatus: 'CHECKED_OUT',
            todayAttendance: (prev.todayAttendance || []).map((t) => (t.id === entry.id ? updatedRec : t))
          }
        : prev
    );
    setUpdatedAttendanceSignal({ record: updatedRec, at: Date.now() });
    showToast(`Checked out ${matchedMember.name} at ${outLabel}.`);
    return { success: true, attendanceRecord: updatedRec };
  };

  const handleCreatePlan = async (e) => {
    e.preventDefault();
    if (!newPlanInput.name.trim() || !newPlanInput.price) return;

    if (dbConnected) {
      try {
        const res = await apiCreateGymPlan(gymProfile.id, {
          name: newPlanInput.name.trim(),
          price: Number(newPlanInput.price),
          durationDays: Number(newPlanInput.durationDays)
        });
        setGymPlans((prev) => [...prev, res.plan]);
        setNewPlanInput({ name: '', price: '', durationDays: '30' });
        showToast(`Plan "${res.plan.name}" saved to DB.`);
        return;
      } catch (err) {
        showToast(err.message);
        return;
      }
    }

    const created = {
      id: `${gymProfile.id}-plan-${Date.now()}`,
      name: newPlanInput.name.trim(),
      price: Number(newPlanInput.price),
      durationDays: Number(newPlanInput.durationDays)
    };
    setGymPlans((prev) => [...prev, created]);
    setNewPlanInput({ name: '', price: '', durationDays: '30' });
    showToast(`Plan "${created.name}" added to ${gymProfile.gymName}.`);
  };

  const handleDeletePlan = async (planId) => {
    if (gymPlans.length <= 1) {
      showToast('At least one membership plan must remain active.');
      return;
    }
    if (dbConnected) {
      try {
        await apiDeleteGymPlan(gymProfile.id, planId);
      } catch (err) {
        showToast(err.message);
        return;
      }
    }
    setGymPlans((prev) => prev.filter((p) => p.id !== planId));
    showToast('Membership plan removed.');
  };

  const processPhotoSelection = async (e, { setError, setCompressing, setCompressed, onPreview }) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError('');
    setCompressing(true);
    try {
      const result = await compressMemberPhoto(file, { size: 192, targetMaxBytes: 12288 });
      setCompressed(result);
      onPreview(result.dataUrl);
    } catch (err) {
      setError(err.message || 'Could not process image');
    } finally {
      setCompressing(false);
    }
  };

  const handlePhotoFileSelected = (e) =>
    processPhotoSelection(e, {
      setError: setPhotoError,
      setCompressing: setIsCompressingPhoto,
      setCompressed: setCompressedPhoto,
      onPreview: (dataUrl) => setNewMember((prev) => ({ ...prev, photoUrl: dataUrl }))
    });

  const handleEditPhotoFileSelected = (e) =>
    processPhotoSelection(e, {
      setError: setEditPhotoError,
      setCompressing: setIsCompressingEditPhoto,
      setCompressed: setEditCompressedPhoto,
      onPreview: (dataUrl) => setEditingMember((prev) => (prev ? { ...prev, photoUrl: dataUrl } : prev))
    });

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (isMemberLimitReached) {
      const limitMsg = `Member limit reached (${members.length}/${memberLimit} on ${gymProfile?.saasPlan || 'BASE'} Plan). Delete members who are expired and have not renewed for a long time to free up space.`;
      setAddMemberError(limitMsg);
      showToast(limitMsg);
      return;
    }

    if (!newMember.name.trim() || !newMember.rollNo.trim() || !newMember.phone.trim()) {
      setAddMemberError('Please fill in Full Name, Roll No., and Phone Number.');
      return;
    }

    const cleanPhoneDigits = newMember.phone.replace(/\D/g, '');
    if (cleanPhoneDigits.length < 10) {
      setAddMemberError('Please enter a valid 10+ digit WhatsApp phone number.');
      return;
    }

    setAddMemberError('');
    const fallbackPlan = gymPlans[0] || { id: '', name: '1 Month Standard', durationDays: 30, price: 1200 };
    const resolvedPlanName = String(newMember.planName || fallbackPlan.name || '1 Month Standard').trim();
    const resolvedPlanPrice = Number(newMember.planPrice) > 0 ? Number(newMember.planPrice) : Number(fallbackPlan.price || 1200);
    const resolvedDurationDays =
      Number(newMember.planDurationDays) > 0 ? Number(newMember.planDurationDays) : Number(fallbackPlan.durationDays || 30);

    const nowDate = new Date();
    const admittedDate = nowDate.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }).replace(/ /g, '-');

    const expiryObj = new Date();
    expiryObj.setDate(expiryObj.getDate() + resolvedDurationDays);
    const formattedExpiry = expiryObj.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }).replace(/ /g, '-');

    const previewReceiptNo = `RCP-${Math.floor(1000 + Math.random() * 9000)}`;
    const snapshotMember = { ...newMember };
    const snapshotPhoto = compressedPhoto;

    const executeAddMemberSave = async () => {
      if (dbConnected) {
        setIsSavingMember(true);
        try {
          let finalPhotoUrl = snapshotMember.photoUrl;
          let finalPhotoFileId = '';

          if (snapshotPhoto) {
            const uploaded = await uploadMemberPhoto(gymProfile.id, snapshotPhoto);
            finalPhotoUrl = uploaded.photoUrl;
            finalPhotoFileId = uploaded.photoFileId || '';
          }

          const res = await apiCreateMember(gymProfile.id, {
            name: snapshotMember.name.trim(),
            rollNo: snapshotMember.rollNo.trim(),
            phone: snapshotMember.phone.trim(),
            email: (snapshotMember.email || '').trim(),
            shift: snapshotMember.shift,
            paymentMode: snapshotMember.paymentMode || 'CASH',
            planName: resolvedPlanName,
            planPrice: resolvedPlanPrice,
            planDurationDays: resolvedDurationDays,
            photoUrl: finalPhotoUrl,
            photoFileId: finalPhotoFileId,
            receiptNo: previewReceiptNo
          });
          setMembers((prev) => [res.member, ...prev]);
          setPayments((prev) => [res.payment, ...prev]);
          setLedgerEntries((prev) => [res.ledgerEntry || res.payment, ...prev]);
          setIsAddModalOpen(false);
          setCompressedPhoto(null);
          setPhotoError('');
          setAddMemberError('');
          setNewMember({
            name: '',
            rollNo: '',
            phone: '',
            email: '',
            shift: 'MORNING',
            paymentMode: 'CASH',
            selectedPlanId: fallbackPlan.id,
            planName: fallbackPlan.name,
            planDurationDays: fallbackPlan.durationDays,
            planPrice: fallbackPlan.price,
            photoUrl: ''
          });
          showToast(`Member "${res.member.name}" (#${res.member.rollNo}) saved & WhatsApp receipt sent!`);
          return;
        } finally {
          setIsSavingMember(false);
        }
      }

      const created = {
        id: `${gymProfile.id}-m-${Date.now()}`,
        ...snapshotMember,
        name: snapshotMember.name.trim(),
        rollNo: snapshotMember.rollNo.trim(),
        phone: snapshotMember.phone.trim(),
        admittedDate,
        expiryDate: formattedExpiry,
        daysLeft: resolvedDurationDays,
        status: 'ACTIVE',
        totalCheckIns: 0,
        todayCheckedIn: false,
        photoUrl: String(snapshotMember.photoUrl || '').trim()
      };

      setMembers((prev) => [created, ...prev]);

      const initialFee = {
        id: `${gymProfile.id}-p-${Date.now()}`,
        receiptNo: previewReceiptNo,
        memberId: created.id,
        memberName: created.name,
        rollNo: created.rollNo,
        amount: resolvedPlanPrice,
        mode: snapshotMember.paymentMode || 'CASH',
        planName: created.planName,
        date: admittedDate
      };
      setPayments((prev) => [initialFee, ...prev]);
      setLedgerEntries((prev) => [initialFee, ...prev]);

      setIsAddModalOpen(false);
      setCompressedPhoto(null);
      setPhotoError('');
      setAddMemberError('');
      setNewMember({
        name: '',
        rollNo: '',
        phone: '',
        email: '',
        shift: 'MORNING',
        paymentMode: 'CASH',
        selectedPlanId: fallbackPlan.id,
        planName: fallbackPlan.name,
        planDurationDays: fallbackPlan.durationDays,
        planPrice: fallbackPlan.price,
        photoUrl: ''
      });
      showToast(`${created.name} (#${created.rollNo}) registered as ACTIVE member!`);
    };

    // Show receipt/greeting preview BEFORE saving; save only runs when user clicks Send via WhatsApp
    setPendingSaveAction(() => executeAddMemberSave);
    setReceiptToSend({
      type: isProPlan ? 'MEMBER_WELCOME' : 'MEMBER',
      receiptNo: previewReceiptNo,
      gymName: gymProfile?.gymName || 'GymCentric Gym',
      recipientName: snapshotMember.name.trim(),
      recipientPhone: snapshotMember.phone.trim(),
      rollNo: snapshotMember.rollNo.trim(),
      shift: snapshotMember.shift,
      planName: resolvedPlanName,
      amount: resolvedPlanPrice,
      mode: snapshotMember.paymentMode || 'CASH',
      date: admittedDate,
      validUntil: formattedExpiry
    });
  };

  const openEditMember = (member) => {
    setEditMemberError('');
    setEditPhotoError('');
    setEditCompressedPhoto(null);
    setEditingMember({
      id: member.id,
      rollNo: member.rollNo,
      name: member.name || '',
      phone: member.phone || '',
      email: member.email || '',
      shift: member.shift || 'MORNING',
      photoUrl: member.photoUrl || ''
    });
  };

  const handleUpdateMember = async (e) => {
    e.preventDefault();
    if (!editingMember) return;
    if (!editingMember.name.trim() || editingMember.phone.replace(/\D/g, '').length < 10) {
      setEditMemberError('Name and a valid 10+ digit phone number are required.');
      return;
    }

    if (dbConnected) {
      setIsUpdatingMember(true);
      try {
        const payload = {
          name: editingMember.name.trim(),
          phone: editingMember.phone.trim(),
          email: (editingMember.email || '').trim(),
          shift: editingMember.shift
        };
        if (editCompressedPhoto) {
          const uploaded = await uploadMemberPhoto(gymProfile.id, editCompressedPhoto);
          payload.photoUrl = uploaded.photoUrl;
          payload.photoFileId = uploaded.photoFileId || '';
        } else {
          payload.photoUrl = String(editingMember.photoUrl || '').trim();
          if (!payload.photoUrl) {
            payload.photoFileId = '';
          }
        }

        const res = await apiUpdateMember(gymProfile.id, editingMember.id, payload);
        setMembers((prev) => prev.map((m) => (m.id === editingMember.id ? res.member : m)));
        setEditingMember(null);
        setEditCompressedPhoto(null);
        showToast(`Updated ${res.member.name} (#${res.member.rollNo}).`);
      } catch (err) {
        setEditMemberError(err?.message || 'Failed to update member.');
      } finally {
        setIsUpdatingMember(false);
      }
      return;
    }

    setMembers((prev) =>
      prev.map((m) =>
        m.id === editingMember.id
          ? {
              ...m,
              name: editingMember.name.trim(),
              phone: editingMember.phone.trim(),
              email: (editingMember.email || '').trim(),
              shift: editingMember.shift,
              photoUrl: String(editingMember.photoUrl || '').trim()
            }
          : m
      )
    );
    setEditingMember(null);
    setEditCompressedPhoto(null);
    showToast(`Updated ${editingMember.name} (#${editingMember.rollNo}).`);
  };

  const handleExportLedgerCsv = () => {
    if (monthlyPayments.length === 0) {
      showToast('No payments in this month to export.');
      return;
    }
    const headers = ['Receipt No', 'Date', 'Member Name', 'Roll No', 'Plan', 'Mode', 'Amount (INR)'];
    const escapeCsv = (val) => {
      const str = String(val ?? '');
      // Prevent spreadsheet formula injection (=, +, -, @, tab, CR)
      const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows = monthlyPayments.map((p) =>
      [
        p.receiptNo || '',
        p.date || '',
        p.memberName || '',
        p.rollNo || '',
        p.planName || '',
        p.mode || '',
        Number(p.amount || 0)
      ]
        .map(escapeCsv)
        .join(',')
    );
    const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(gymProfile?.gymName || 'gym').replace(/\s+/g, '-')}-Ledger-${monthSection.shortLabel}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Exported ${monthlyPayments.length} fee records as CSV.`);
  };

  const handleExportLedgerPdf = async () => {
    if (!dbConnected || !gymProfile?.id) {
      showToast('Connect backend database to generate Fee Ledger PDF.');
      return;
    }
    setIsDownloadingLedgerPdf(true);
    try {
      const { blobUrl, fileName } = await downloadFeeLedgerPdf(gymProfile.id);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      showToast(`Downloaded ${fileName}`);
    } catch (err) {
      showToast(err.message || 'Could not generate Fee Ledger PDF.');
    } finally {
      setIsDownloadingLedgerPdf(false);
    }
  };

  const handleToggleAuditLogs = async () => {
    const next = !showAuditLogs;
    setShowAuditLogs(next);
    if (next && dbConnected && gymProfile?.id) {
      setIsLoadingAuditLogs(true);
      try {
        const res = await apiGetAuditLogs(gymProfile.id);
        setAuditLogs(res.logs || []);
      } catch (err) {
        showToast(err?.message || 'Failed to load audit logs.');
      } finally {
        setIsLoadingAuditLogs(false);
      }
    }
  };

  const openPayForMember = (member) => {
    const matchedPlan = gymPlans.find((p) => p.name === member.planName) || gymPlans[0];
    setPayForm({
      memberId: member.id,
      selectedPlanId: matchedPlan?.id || '',
      amount: String(matchedPlan?.price || member.planPrice || 1200),
      mode: 'CASH',
      extendDays: matchedPlan?.durationDays || 30,
      notes: matchedPlan?.name || member.planName
    });
    setIsPaymentModalOpen(true);
  };

  const handleSavePayment = async (e) => {
    e.preventDefault();
    if (!payForm.amount || Number(payForm.amount) <= 0) return;

    const targetMember = members.find((m) => m.id === payForm.memberId);
    if (!targetMember) return;

    const cleanPhoneDigits = String(targetMember.phone || '').replace(/\D/g, '');
    if (cleanPhoneDigits.length < 10) {
      showToast('Member does not have a valid 10+ digit WhatsApp phone number.');
      return;
    }

    const previewReceiptNo = `RCP-${Math.floor(1000 + Math.random() * 9000)}`;
    const payDate = new Date()
      .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
      .replace(/ /g, '-');

    const today = new Date();
    const existingExpiry = parseDisplayDate(targetMember.expiryDate);
    const baseDate = existingExpiry && existingExpiry.getTime() > today.getTime() ? existingExpiry : today;
    const nextExpiryObj = new Date(baseDate.getTime() + Number(payForm.extendDays) * 24 * 60 * 60 * 1000);
    const nextExpiry = nextExpiryObj
      .toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      })
      .replace(/ /g, '-');
    const stackedDaysLeft = Math.max(1, Math.ceil((nextExpiryObj.getTime() - Date.now()) / (1000 * 60 * 60 * 24)));

    const snapshotPayForm = { ...payForm };

    const executeRecordPaymentSave = async () => {
      if (dbConnected) {
        const res = await apiRecordMemberPayment(gymProfile.id, {
          memberId: targetMember.id,
          amount: Number(snapshotPayForm.amount),
          mode: snapshotPayForm.mode,
          extendDays: Number(snapshotPayForm.extendDays),
          notes: snapshotPayForm.notes,
          receiptNo: previewReceiptNo
        });
        setPayments((prev) => [res.payment, ...prev]);
        setLedgerEntries((prev) => [res.ledgerEntry || res.payment, ...prev]);
        setMembers((prev) => prev.map((m) => (m.id === targetMember.id ? res.member : m)));
        setClearedMemberSignal({ memberId: targetMember.id, at: Date.now() });
        setLastAttendanceScan((prev) => (prev?.member?.id === targetMember.id ? null : prev));
        setIsPaymentModalOpen(false);
        showToast(`₹${res.payment.amount.toLocaleString()} (${res.payment.mode}) saved & WhatsApp receipt sent!`);
        return;
      }

      const newPayment = {
        id: `${gymProfile.id}-p-${Date.now()}`,
        receiptNo: previewReceiptNo,
        memberId: targetMember.id,
        memberName: targetMember.name,
        rollNo: targetMember.rollNo,
        amount: Number(snapshotPayForm.amount),
        mode: snapshotPayForm.mode,
        planName: snapshotPayForm.notes,
        date: payDate
      };
      setPayments((prev) => [newPayment, ...prev]);
      setLedgerEntries((prev) => [newPayment, ...prev]);

      const newDuration = Number(snapshotPayForm.extendDays) || 30;
      const newMonthsCount = newDuration <= 35 ? 1 : Math.max(1, Math.round(newDuration / 30));
      const fmtStepDate = (d) =>
        d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ /g, '-');
      const nowDateObj = new Date();
      const expiryDateObj = parseDisplayDate(nextExpiry) || new Date(nowDateObj.getTime() + newDuration * 86400000);
      const optimisticMonths = Array.from({ length: newMonthsCount }, (_, idx) => {
        const mStart = new Date(nowDateObj.getTime() + idx * 30 * 86400000);
        const rawEnd = new Date(nowDateObj.getTime() + (idx + 1) * 30 * 86400000);
        const mEnd = idx === newMonthsCount - 1 || rawEnd.getTime() > expiryDateObj.getTime() ? expiryDateObj : rawEnd;
        const mDays = Math.max(1, Math.round((mEnd.getTime() - mStart.getTime()) / 86400000));
        return {
          monthIndex: idx + 1,
          label: `Month ${idx + 1}`,
          startDate: fmtStepDate(mStart),
          endDate: fmtStepDate(mEnd),
          daysInMonth: mDays,
          daysCame: 0,
          totalScans: 0,
          status: idx === 0 ? 'CURRENT' : 'UPCOMING',
          history: []
        };
      });
      const firstMonth = optimisticMonths[0];
      const freshSummary = {
        planName: snapshotPayForm.notes,
        admittedDate: targetMember.admittedDate || payDate,
        planStartDate: payDate,
        planEndDate: nextExpiry,
        planDurationDays: newDuration,
        currentMonthIndex: 1,
        totalPlanMonths: newMonthsCount,
        cycleStartDate: firstMonth.startDate,
        cycleEndDate: firstMonth.endDate,
        cycleDays: firstMonth.daysInMonth,
        daysAttendedInMonth: 0,
        totalScansInMonth: 0,
        daysAttendedInPlan: 0,
        history: [],
        months: optimisticMonths
      };

      setMembers((prev) =>
        prev.map((m) =>
          m.id === targetMember.id
            ? {
                ...m,
                status: 'ACTIVE',
                lastReminderMilestone: null,
                lastReminderSentAt: null,
                planName: snapshotPayForm.notes,
                planPrice: Number(snapshotPayForm.amount),
                planDurationDays: newDuration,
                daysLeft: stackedDaysLeft,
                expiryDate: nextExpiry,
                totalCheckIns: 0,
                todayCheckedIn: false,
                todayCheckInTime: '',
                todayCheckInSource: '',
                todayAttendance: [],
                attendanceSummary: freshSummary
              }
            : m
        )
      );
      setClearedMemberSignal({ memberId: targetMember.id, at: Date.now() });
      setLastAttendanceScan((prev) => (prev?.member?.id === targetMember.id ? null : prev));

      setIsPaymentModalOpen(false);
      showToast(`₹${Number(snapshotPayForm.amount).toLocaleString()} (${snapshotPayForm.mode}) saved — ${targetMember.name} is ACTIVE.`);
    };

    // Show receipt preview BEFORE saving; save only runs when user clicks Send via WhatsApp
    setPendingSaveAction(() => executeRecordPaymentSave);
    setReceiptToSend({
      type: 'MEMBER',
      receiptNo: previewReceiptNo,
      gymName: gymProfile?.gymName || 'GymCentric Gym',
      recipientName: targetMember.name,
      recipientPhone: targetMember.phone,
      rollNo: targetMember.rollNo,
      shift: targetMember.shift,
      planName: snapshotPayForm.notes,
      amount: Number(snapshotPayForm.amount),
      mode: snapshotPayForm.mode,
      date: payDate,
      validUntil: nextExpiry
    });
  };

  const openMemberReceipt = (payment, explicitMember) => {
    const matchedMember =
      explicitMember ||
      members.find(
        (m) =>
          (payment.memberId && m.id === payment.memberId) ||
          (m.rollNo === payment.rollNo && m.name === payment.memberName)
      );

    setPendingSaveAction(null);
    setReceiptToSend({
      type: 'MEMBER',
      receiptNo: payment.receiptNo || `RCP-${String(payment.id).slice(-4).toUpperCase()}`,
      gymName: gymProfile?.gymName || 'GymCentric Gym',
      recipientName: payment.memberName,
      recipientPhone: matchedMember?.phone || '',
      recipientEmail: matchedMember?.email || '',
      rollNo: payment.rollNo,
      shift: matchedMember?.shift,
      planName: payment.planName || 'Membership Fee',
      amount: payment.amount,
      mode: payment.mode,
      date: payment.date,
      validUntil: matchedMember?.expiryDate
    });
  };

  const handleMarkReminderSent = async (member, milestone) => {
    setMembers((prev) =>
      prev.map((m) =>
        m.id === member.id ? { ...m, lastReminderMilestone: milestone } : m
      )
    );
    showToast(`WhatsApp reminder opened for ${member.name} (${milestone}).`);
    if (dbConnected && gymProfile?.id) {
      try {
        const res = await apiMarkMemberReminderSent(gymProfile.id, member.id, milestone);
        if (res?.member) {
          setMembers((prev) => prev.map((m) => (m.id === member.id ? res.member : m)));
        }
      } catch {
        // local state already updated; ignore transient DB error on external link click
      }
    }
  };

  const toggleMemberStatus = async (memberId) => {
    if (dbConnected) {
      try {
        const res = await apiToggleMemberStatus(gymProfile.id, memberId);
        setMembers((prev) => prev.map((m) => (m.id === memberId ? res.member : m)));
        showToast(`${res.member.name} marked as ${res.member.status} (saved to DB).`);
        return;
      } catch (err) {
        showToast(err.message);
        return;
      }
    }

    let targetName = '';
    let nextStatus = '';
    setMembers((prev) =>
      prev.map((m) => {
        if (m.id === memberId) {
          nextStatus = m.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
          targetName = m.name;
          return {
            ...m,
            status: nextStatus,
            lastReminderMilestone: nextStatus === 'ACTIVE' ? null : m.lastReminderMilestone,
            lastReminderSentAt: nextStatus === 'ACTIVE' ? null : m.lastReminderSentAt,
            daysLeft: nextStatus === 'ACTIVE' ? (Number(m.daysLeft ?? 0) > 0 ? m.daysLeft : 30) : m.daysLeft
          };
        }
        return m;
      })
    );
    showToast(`${targetName} marked as ${nextStatus}.`);
  };

  const handleConfirmRemoveMember = async () => {
    if (!memberToRemove) return;
    const target = memberToRemove;
    let trashedEntry = null;
    if (dbConnected) {
      try {
        const res = await apiDeleteMember(gymProfile.id, target.id);
        trashedEntry = res?.trashedMember || null;
      } catch (err) {
        showToast(err.message);
        setMemberToRemove(null);
        return;
      }
    }

    setMembers((prev) => prev.filter((m) => m.id !== target.id));
    if (target.todayCheckedIn) {
      setAttendanceCount((prev) => (typeof prev === 'number' ? Math.max(0, prev - 1) : prev));
    }
    setLastAttendanceScan((prev) => (prev?.member?.id === target.id ? null : prev));
    setPayments((prev) =>
      prev.filter((p) => p.memberId !== target.id && !(p.rollNo === target.rollNo && p.memberName === target.name))
    );
    setLedgerEntries((prev) =>
      prev.filter((p) => p.memberId !== target.id && !(p.rollNo === target.rollNo && p.memberName === target.name))
    );
    if (setTrashedMembers) {
      const fallbackTrashed = trashedEntry || {
        ...target,
        deletedAt: new Date()
          .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
          .replace(/ /g, '-'),
        deletedAtIso: new Date().toISOString(),
        permanentDeleteAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
          .toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
          .replace(/ /g, '-'),
        trashDaysLeft: 30
      };
      setTrashedMembers((prev) => [fallbackTrashed, ...prev.filter((t) => t.id !== target.id)]);
    }
    setMemberToRemove(null);
    showToast(`${target.name} (#${target.rollNo}) moved to 30-day Trash. You can restore or permanently delete anytime.`);
  };

  const handleRestoreMember = async (trashed) => {
    if (!trashed?.id) return;
    setRestoringMemberId(trashed.id);
    try {
      let restoredObj = null;
      if (dbConnected) {
        const res = await apiRestoreMember(gymProfile.id, trashed.id);
        restoredObj = res?.member || null;
      }
      setTrashedMembers?.((prev) => prev.filter((t) => t.id !== trashed.id));
      if (restoredObj) {
        setMembers((prev) => [restoredObj, ...prev.filter((m) => m.id !== restoredObj.id)]);
      }
      if (dbConnected && onRefreshData) {
        await onRefreshData();
      }
      showToast(`${trashed.name} (#${trashed.rollNo}) restored from Trash.`);
    } catch (err) {
      showToast(err?.message || 'Failed to restore member from Trash.');
      if (err?.status === 410) {
        setTrashedMembers?.((prev) => prev.filter((t) => t.id !== trashed.id));
      }
    } finally {
      setRestoringMemberId('');
    }
  };

  const handleConfirmPermanentDeleteMember = async () => {
    if (!memberToPermanentlyDelete) return;
    const target = memberToPermanentlyDelete;
    if (dbConnected) {
      try {
        await apiDeleteMember(gymProfile.id, target.id, { permanent: true });
      } catch (err) {
        showToast(err.message);
        setMemberToPermanentlyDelete(null);
        return;
      }
    }

    setTrashedMembers?.((prev) => prev.filter((t) => t.id !== target.id));
    setMembers((prev) => prev.filter((m) => m.id !== target.id));
    setMemberToPermanentlyDelete(null);
    showToast(`All data of ${target.name} (#${target.rollNo}) permanently deleted from site & database.`);
  };

  const renderMemberPhotoPicker = ({
    previewUrl,
    compressedInfo,
    isCompressing,
    errorMessage,
    onFileSelect,
    onRemove
  }) => (
    <div className="p-3 rounded-2xl bg-[#060b0e] border border-slate-800/90 flex items-center gap-3.5">
      <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-700 overflow-hidden flex items-center justify-center flex-shrink-0">
        {previewUrl ? (
          <img src={previewUrl} alt="Member preview" className="w-full h-full object-cover" />
        ) : (
          <Camera className="w-5 h-5 text-slate-500" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <p className="text-[11px] font-bold text-slate-200">
          Member Photo{' '}
          <span className="text-[10px] font-normal text-cyan-400">(Optional • Auto-compressed ≤12 KB)</span>
        </p>
        {compressedInfo ? (
          <p className="text-[10px] text-emerald-400 mt-0.5">
            {formatBytes(compressedInfo.originalBytes)} → {formatBytes(compressedInfo.compressedBytes)}
          </p>
        ) : (
          <p className="text-[10px] text-slate-500 mt-0.5">
            Skip if not needed, or capture / pick from gallery
          </p>
        )}

        <div className="flex items-center gap-2 mt-2 flex-wrap">
          <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 text-[11px] font-bold transition-colors">
            <Camera className="w-3 h-3" />
            {isCompressing ? 'Compressing...' : 'Camera'}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={onFileSelect}
              className="hidden"
            />
          </label>

          <label className="cursor-pointer inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold transition-colors">
            <Upload className="w-3 h-3" /> Gallery
            <input
              type="file"
              accept="image/*"
              onChange={onFileSelect}
              className="hidden"
            />
          </label>

          {previewUrl && (
            <button
              type="button"
              onClick={onRemove}
              className="text-[10px] font-semibold text-rose-400 hover:text-rose-300 px-1.5"
            >
              Remove
            </button>
          )}
        </div>
        {errorMessage && <p className="text-[10px] text-rose-400 mt-1">{errorMessage}</p>}
      </div>
    </div>
  );

  const renderMemberRows = (list) => (
    <div>
      {list.length === 0 ? (
        <div className="text-center py-12 px-4 text-xs text-slate-500">
          No members match your current filter.
        </div>
      ) : (
        <>
          {/* Mobile Card Layout */}
          <div className="md:hidden divide-y divide-slate-800/70">
            {list.map((member) => {
              const reminderInfo = getMemberExpiryReminder(member, gymProfile?.gymName || 'GymCentric');
              const latestPayment = payments.find(
                (p) =>
                  (p.memberId && p.memberId === member.id) ||
                  (p.rollNo === member.rollNo && p.memberName === member.name)
              );

              return (
                <div
                  key={member.id}
                  onClick={() => setSelectedDetailMember(member)}
                  className="p-4 space-y-3 hover:bg-cyan-500/[0.03] active:bg-cyan-500/[0.06] transition-colors cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <MemberAvatar
                        member={member}
                        className="w-10 h-10 rounded-xl border border-slate-700 shadow flex-shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-white text-sm flex items-center gap-1.5 flex-wrap">
                          <span className="truncate">{member.name}</span>
                          <span className="text-[10px] font-bold bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded flex-shrink-0">
                            #{member.rollNo}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">{member.phone}</p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold flex-shrink-0 ${
                        member.status === 'ACTIVE'
                          ? 'bg-cyan-500/15 text-cyan-300'
                          : member.status === 'INACTIVE'
                          ? 'bg-slate-700/40 text-slate-300 border border-slate-600/40'
                          : 'bg-rose-500/20 text-rose-400'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          member.status === 'ACTIVE'
                            ? 'bg-cyan-400'
                            : member.status === 'INACTIVE'
                            ? 'bg-slate-400'
                            : 'bg-rose-400'
                        }`}
                      ></span>
                      {member.status === 'INACTIVE' ? 'PAUSED' : member.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-[#060b0e] border border-slate-800/80 text-xs">
                    <div className="min-w-0">
                      <p className="text-[10px] text-slate-500 uppercase font-bold">Plan &amp; Expiry</p>
                      <p className="font-semibold text-white truncate mt-0.5">{member.planName}</p>
                      <p
                        className={`text-[10px] font-medium mt-0.5 ${
                          member.daysLeft <= 0
                            ? 'text-rose-400 font-bold'
                            : member.daysLeft <= 3
                            ? 'text-amber-400 font-bold'
                            : 'text-slate-400'
                        }`}
                      >
                        {member.expiryDate} ({member.daysLeft > 0 ? `${member.daysLeft}d left` : 'Expired'})
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-slate-500 uppercase font-bold">Shift Slot</p>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-200 mt-1">
                        <Clock className="w-3 h-3 text-cyan-400" />
                        {member.shift}
                      </span>
                    </div>
                  </div>

                  {(isLeastInteractMember(member) || reminderInfo) && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {isLeastInteractMember(member) && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          Least Interact
                        </span>
                      )}
                      {reminderInfo &&
                        (reminderInfo.alreadySent ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            <CheckCircle2 className="w-3 h-3" />
                            Reminder Sent{member.lastReminderSentAt ? ` (${member.lastReminderSentAt})` : ''}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30">
                            <BellRing className="w-3 h-3" />
                            Reminder Not Sent
                          </span>
                        ))}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 flex-wrap pt-1" onClick={(e) => e.stopPropagation()}>
                    {isProPlan && reminderInfo?.waUrl && (
                      <a
                        href={reminderInfo.waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleMarkReminderSent(member, reminderInfo.milestone)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors inline-flex items-center gap-1 ${
                          reminderInfo.alreadySent
                            ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
                            : 'bg-emerald-500 text-[#060b0e] font-extrabold'
                        }`}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        {reminderInfo.alreadySent ? `Sent (${reminderInfo.milestone})` : `Remind (${reminderInfo.badge})`}
                      </a>
                    )}

                    {latestPayment && (
                      <button
                        type="button"
                        onClick={() => openMemberReceipt(latestPayment, member)}
                        className="px-2.5 py-1.5 bg-[#060b0e] border border-slate-800 text-emerald-300 rounded-lg text-[11px] font-bold flex items-center gap-1"
                      >
                        <Receipt className="w-3.5 h-3.5" /> Receipt
                      </button>
                    )}

                    {isProPlan && (
                      <button
                        type="button"
                        onClick={() => setSelectedPassMember(member)}
                        className="px-2.5 py-1.5 bg-[#060b0e] text-cyan-300 rounded-lg text-[11px] font-bold flex items-center gap-1 border border-slate-800"
                      >
                        <QrCode className="w-3.5 h-3.5" /> Pass
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openPayForMember(member)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold ${
                        member.status === 'EXPIRED'
                          ? 'bg-cyan-400 text-[#060b0e] font-extrabold'
                          : 'bg-cyan-500/10 text-cyan-300'
                      }`}
                    >
                      {member.status === 'EXPIRED' ? 'Renew Now' : 'Renew'}
                    </button>

                    <button
                      type="button"
                      onClick={() => toggleMemberStatus(member.id)}
                      className="px-2 py-1.5 bg-[#060b0e] border border-slate-800 text-slate-400 hover:text-white rounded-lg text-[10px] font-semibold"
                    >
                      {member.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditMember(member)}
                      className="p-1.5 bg-[#060b0e] border border-slate-800 text-slate-300 rounded-lg"
                      title="Edit Member Details"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setMemberToRemove(member)}
                      className="p-1.5 bg-rose-500/10 text-rose-400 rounded-lg"
                      title="Move Member to 30-Day Trash"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table Layout */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
          <thead className="bg-[#060b0e]/70 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800/80">
            <tr>
              <th className="py-3 px-6">Member Details</th>
              <th className="py-3 px-6">Shift Slot</th>
              <th className="py-3 px-6">Plan &amp; Expiry</th>
              <th className="py-3 px-6">Status</th>
              <th className="py-3 px-6 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {list.map((member) => (
              <tr
                key={member.id}
                onClick={() => setSelectedDetailMember(member)}
                className="hover:bg-cyan-500/[0.04] transition-colors cursor-pointer"
                title="Tap to view admission date, shift, and 1-year payment history"
              >
                <td className="py-3.5 px-6">
                  <div className="flex items-center gap-3">
                    <MemberAvatar
                      member={member}
                      className="w-10 h-10 rounded-xl border border-slate-700 shadow"
                    />
                    <div>
                      <p className="font-bold text-white text-xs flex items-center gap-2">
                        {member.name}
                        <span className="text-[10px] font-bold bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded">
                          #{member.rollNo}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500">{member.phone}</p>
                    </div>
                  </div>
                </td>
                <td className="py-3.5 px-6">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 bg-[#060b0e] px-2.5 py-1 rounded-lg border border-slate-800">
                    <Clock className="w-3 h-3 text-cyan-400" />
                    {member.shift}
                  </span>
                </td>
                <td className="py-3.5 px-6">
                  <p className="font-semibold text-white">{member.planName}</p>
                  <p
                    className={`text-[10px] font-medium ${
                      member.daysLeft <= 0
                        ? 'text-rose-400 font-bold'
                        : member.daysLeft <= 3
                        ? 'text-amber-400 font-bold'
                        : 'text-slate-400'
                    }`}
                  >
                    Expires: {member.expiryDate} ({member.daysLeft > 0 ? `${member.daysLeft}d left` : 'Expired'})
                  </p>
                </td>
                <td className="py-3.5 px-6">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        member.status === 'ACTIVE'
                          ? 'bg-cyan-500/15 text-cyan-300'
                          : member.status === 'INACTIVE'
                          ? 'bg-slate-700/40 text-slate-300 border border-slate-600/40'
                          : 'bg-rose-500/20 text-rose-400'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          member.status === 'ACTIVE'
                            ? 'bg-cyan-400'
                            : member.status === 'INACTIVE'
                            ? 'bg-slate-400'
                            : 'bg-rose-400'
                        }`}
                      ></span>
                      {member.status === 'INACTIVE' ? 'PAUSED' : member.status}
                    </span>

                    {isLeastInteractMember(member) && (
                      <span
                        className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30"
                        title="Expired with lowest interaction — safe candidate to remove"
                      >
                        Least Interact
                      </span>
                    )}

                    {(() => {
                      const reminderInfo = getMemberExpiryReminder(member, gymProfile?.gymName || 'GymCentric');
                      if (!reminderInfo) return null;
                      return reminderInfo.alreadySent ? (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                          title={`Reminder (${reminderInfo.milestone}) sent${member.lastReminderSentAt ? ` on ${member.lastReminderSentAt}` : ''}`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Reminder Sent{member.lastReminderSentAt ? ` (${member.lastReminderSentAt})` : ''}
                        </span>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30"
                          title={`Expiry reminder (${reminderInfo.badge}) not sent yet`}
                        >
                          <BellRing className="w-3 h-3" />
                          Reminder Not Sent
                        </span>
                      );
                    })()}
                  </div>
                </td>
                <td className="py-3.5 px-6 text-right">
                  <div className="flex items-center justify-end gap-2">
                    {isProPlan &&
                      (() => {
                        const reminder = getMemberExpiryReminder(member, gymProfile?.gymName || 'GymCentric');
                        if (!reminder?.waUrl) return null;
                        return (
                          <a
                            href={reminder.waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMarkReminderSent(member, reminder.milestone);
                            }}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors inline-flex items-center gap-1 ${
                              reminder.alreadySent
                                ? 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/20'
                                : 'bg-emerald-500 hover:bg-emerald-400 text-[#060b0e] font-extrabold'
                            }`}
                            title={reminder.message}
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            {reminder.alreadySent ? `Sent (${reminder.milestone})` : `Remind (${reminder.badge})`}
                          </a>
                        );
                      })()}

                    {(() => {
                      const latestPayment = payments.find(
                        (p) =>
                          (p.memberId && p.memberId === member.id) ||
                          (p.rollNo === member.rollNo && p.memberName === member.name)
                      );
                      if (!latestPayment) return null;
                      return (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openMemberReceipt(latestPayment, member);
                          }}
                          className="px-2.5 py-1.5 bg-[#060b0e] hover:bg-slate-900 border border-slate-800 text-emerald-300 rounded-lg text-[11px] font-bold transition-colors flex items-center gap-1"
                          title="Download recent receipt PDF or send via WhatsApp / Email"
                        >
                          <Receipt className="w-3.5 h-3.5" /> Receipt
                        </button>
                      );
                    })()}

                    {isProPlan && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedPassMember(member);
                        }}
                        className="px-2.5 py-1.5 bg-[#060b0e] hover:bg-slate-900 text-cyan-300 rounded-lg text-[11px] font-bold transition-colors flex items-center gap-1 border border-slate-800"
                      >
                        <QrCode className="w-3.5 h-3.5" /> Pass
                      </button>
                    )}

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openPayForMember(member);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                        member.status === 'EXPIRED'
                          ? 'bg-cyan-400 hover:bg-cyan-300 text-[#060b0e] font-extrabold'
                          : 'bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300'
                      }`}
                    >
                      {member.status === 'EXPIRED' ? 'Renew Now' : 'Renew'}
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleMemberStatus(member.id);
                      }}
                      className="px-2 py-1.5 bg-[#060b0e] hover:bg-slate-900 border border-slate-800 text-slate-400 hover:text-white rounded-lg text-[10px] font-semibold transition-colors"
                    >
                      {member.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditMember(member);
                      }}
                      className="p-1.5 bg-[#060b0e] hover:bg-slate-900 border border-slate-800 text-slate-300 hover:text-cyan-300 rounded-lg transition-colors"
                      title="Edit Member Details"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setMemberToRemove(member);
                      }}
                      className="p-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-lg transition-colors"
                      title="Move Member to 30-Day Trash"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
          </div>
        </>
      )}
    </div>
  );

  const renderTrashSection = () => (
    <div>
      <div className="px-4 sm:px-6 py-3 bg-amber-500/5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200">
        <span>
          Members in Trash are hidden from your directory &amp; QR check-in. They are{' '}
          <strong className="text-white">automatically and permanently deleted</strong> from this site and database after{' '}
          <strong className="text-amber-300">30 days</strong> — or you can restore or delete them permanently right now.
        </span>
      </div>
      {visibleTrashedMembers.length === 0 ? (
        <div className="text-center py-12 px-4 text-xs text-slate-500">
          Trash is empty. Deleted members stay here for 30 days before permanent deletion.
        </div>
      ) : (
        <>
          <div className="md:hidden divide-y divide-slate-800/70">
            {visibleTrashedMembers.map((tm) => (
              <div key={tm.id} className="p-4 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <MemberAvatar member={tm} className="w-9 h-9 rounded-xl border border-slate-700 opacity-75 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">
                        {tm.name}{' '}
                        <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded ml-1">
                          #{tm.rollNo}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-400">{tm.phone}</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 flex-shrink-0">
                    {tm.trashDaysLeft}d left
                  </span>
                </div>
                <div className="flex items-center justify-between flex-wrap gap-2 text-[11px] text-slate-400">
                  <span>{tm.planName} • {tm.shift}</span>
                  <span>Deleted: {tm.deletedAt || '--'}</span>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={restoringMemberId === tm.id}
                    onClick={() => handleRestoreMember(tm)}
                    className="flex-1 py-2 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold text-[11px] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {restoringMemberId === tm.id ? 'Restoring...' : 'Restore'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMemberToPermanentlyDelete(tm)}
                    className="flex-1 py-2 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-bold text-[11px] inline-flex items-center justify-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Forever
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
            <thead className="bg-[#060b0e]/70 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800/80">
              <tr>
                <th className="py-3 px-6">Member Details</th>
                <th className="py-3 px-6">Shift &amp; Plan</th>
                <th className="py-3 px-6">Deleted On</th>
                <th className="py-3 px-6">Auto-Deletes In</th>
                <th className="py-3 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {visibleTrashedMembers.map((tm) => (
                <tr key={tm.id} className="hover:bg-rose-500/[0.03] transition-colors">
                  <td className="py-3.5 px-6">
                    <div className="flex items-center gap-3">
                      <MemberAvatar member={tm} className="w-9 h-9 rounded-xl border border-slate-700 opacity-75" />
                      <div>
                        <p className="font-bold text-white">
                          {tm.name}{' '}
                          <span className="text-[10px] bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded ml-1">
                            #{tm.rollNo}
                          </span>
                        </p>
                        <p className="text-[11px] text-slate-400">{tm.phone}</p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-6">
                    <p className="font-semibold text-slate-200">{tm.planName}</p>
                    <p className="text-[10px] text-slate-500">{tm.shift}</p>
                  </td>
                  <td className="py-3.5 px-6 text-slate-300 font-semibold">
                    {tm.deletedAt || '--'}
                  </td>
                  <td className="py-3.5 px-6">
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300">
                      {tm.trashDaysLeft}d left
                    </span>
                    {tm.permanentDeleteAt && (
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        Purges {tm.permanentDeleteAt}
                      </p>
                    )}
                  </td>
                  <td className="py-3.5 px-6 text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={restoringMemberId === tm.id}
                        onClick={() => handleRestoreMember(tm)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold text-[11px] inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                        title="Restore member, payments, and attendance back to active directory"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {restoringMemberId === tm.id ? 'Restoring...' : 'Restore'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setMemberToPermanentlyDelete(tm)}
                        className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 font-bold text-[11px] inline-flex items-center gap-1.5 transition-colors"
                        title="Permanently delete before 30 days from both site and database"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete Forever
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}
    </div>
  );

  return (
    <SidebarLayout
      brandInitial={gymProfile?.logoInitial || 'GY'}
      brandName={gymProfile?.gymName || 'GymCentric'}
      brandSubtitle="GYM OWNER ADMIN"
      navItems={navItems}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      activeRole={activeRole}
      setActiveRole={setActiveRole}
      gyms={gyms}
      activeGym={gymProfile}
      onSelectGym={onSelectGym}
      searchQuery={searchQuery}
      setSearchQuery={setSearchQuery}
      searchPlaceholder="Search Roll No, Phone, or Member..."
      userProfile={{
        initial: ownerInitials || 'GO',
        name: gymProfile?.ownerName || 'Gym Owner',
        role: `${gymProfile?.saasPlan || 'PRO'} • ${gymProfile?.status || 'ACTIVE'}`
      }}
      dbConnected={dbConnected}
      onOpenLogin={onOpenLogin}
      allowPortalSwitch={allowPortalSwitch}
      onLogout={onLogout}
    >
      {gymProfile?.status === 'BLOCKED' ||
      gymProfile?.isSubscriptionActive === false ||
      (gymProfile?.daysLeft !== undefined && Number(gymProfile.daysLeft) <= 0) ? (
        <div className="max-w-xl mx-auto my-6 sm:my-12 glass-card rounded-3xl border border-rose-500/30 p-5 sm:p-8 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-rose-500/15 text-rose-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <span className="inline-block px-3 py-1 rounded-full text-[11px] font-extrabold bg-rose-500/20 text-rose-400 uppercase tracking-wider">
            {gymProfile?.status === 'BLOCKED' ? 'Subscription / Payment Issue' : 'SaaS Subscription Expired'}
          </span>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white">
            {gymProfile.gymName} {gymProfile?.status === 'BLOCKED' ? 'Access Suspended' : 'Subscription Expired'}
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Account for <strong className="text-slate-200">{gymProfile.ownerName}</strong> ({gymProfile.phone}) is
            currently paused due to a <strong className="text-rose-400">pending subscription payment or billing issue</strong>.
            Member check-ins, plan edits, and fee logging are disabled until renewal is confirmed.
          </p>
          <div className="bg-[#060b0e] rounded-2xl border border-slate-800 p-4 text-xs text-slate-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              SaaS Plan: <strong>{gymProfile.saasPlan}</strong>
            </span>
            <span>
              Valid Until: <strong className="text-rose-400">{gymProfile.validUntil}</strong>
            </span>
          </div>
          <div className="pt-2 space-y-2.5">
            {(() => {
              const supportPhone =
                platformSettings?.supportWhatsApp || import.meta.env.VITE_PLATFORM_WHATSAPP_NUMBER || '';
              const supportWaUrl = buildWhatsAppUrl(
                supportPhone,
                `Hello GymCentric Team, I need help resolving the subscription payment for ${gymProfile.gymName} (${gymProfile.ownerName} • ${gymProfile.phone}).`
              );

              if (!supportWaUrl) {
                return (
                  <>
                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 px-4 bg-slate-800 text-slate-400 font-bold rounded-xl text-xs inline-flex items-center justify-center gap-2 cursor-not-allowed border border-slate-700"
                    >
                      <MessageCircle className="w-4 h-4" /> Platform WhatsApp Number Not Configured
                    </button>
                    <p className="text-[11px] text-amber-400/90">
                      Platform owner WhatsApp number is not set yet. Configure it in Super Admin (/admin → Support WhatsApp).
                    </p>
                  </>
                );
              }

              return (
                <>
                  <a
                    href={supportWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-2.5 px-4 bg-emerald-500 hover:bg-emerald-400 text-[#060b0e] font-extrabold rounded-xl text-xs transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" /> Contact Platform Owner on WhatsApp
                  </a>
                  <p className="text-[11px] text-slate-500">
                    Already paid? Please contact the platform owner or support team to reactivate your gym workspace.
                  </p>
                </>
              );
            })()}
          </div>
        </div>
      ) : (
        <div className="space-y-5 sm:space-y-6">
          {toastMessage && (
            <div className="fixed top-4 left-3 right-3 sm:left-auto sm:right-4 z-[70] sm:max-w-md flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#0b1418] border border-cyan-500/50 text-cyan-300 text-xs font-semibold shadow-2xl shadow-cyan-500/20">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-cyan-400 flex-shrink-0" />
                <span className="break-words">{toastMessage}</span>
              </div>
              <button onClick={() => setToastMessage('')} className="text-cyan-400 hover:text-white flex-shrink-0">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Hero Welcome Header */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[10px] font-bold tracking-[0.2em] uppercase text-cyan-400">
                Your Gym Workspace
              </p>
              <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-white tracking-tight mt-1">
                Welcome back, {gymProfile?.ownerName?.split(' ')[0] || 'Owner'}
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                {gymProfile?.gymName} • {gymProfile?.saasPlan} Plan ({members.length}/{memberLimit} Members) • Isolated gym roster, plans, and fee ledger.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => {
                  setAddMemberError('');
                  setIsAddModalOpen(true);
                }}
                disabled={isMemberLimitReached}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-cyan-400 hover:bg-cyan-300 disabled:bg-slate-800 disabled:text-slate-400 disabled:cursor-not-allowed text-[#060b0e] font-extrabold rounded-xl text-xs transition-colors shadow-lg shadow-cyan-500/15"
                title={
                  isMemberLimitReached
                    ? `Limit reached (${members.length}/${memberLimit}). Delete old expired members first.`
                    : 'Register a new member'
                }
              >
                <Plus className="w-4 h-4" />
                {isMemberLimitReached ? `Limit Reached (${members.length}/${memberLimit})` : 'Add Member'}
              </button>

              <button
                onClick={() => {
                  if (members[0]) openPayForMember(members[0]);
                }}
                disabled={members.length === 0}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-[#0b1418] hover:bg-slate-900 disabled:opacity-50 border border-slate-700/80 text-cyan-300 font-bold rounded-xl text-xs transition-colors"
              >
                <CreditCard className="w-4 h-4 text-cyan-400" /> Record Fee
              </button>

              {isProPlan && (
                <>
                  <button
                    onClick={() => {
                      setScannerMode('profile');
                      setIsScannerOpen(true);
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 bg-[#0b1418] hover:bg-slate-900 border border-slate-800 text-slate-200 font-semibold rounded-xl text-xs transition-colors"
                  >
                    <Camera className="w-4 h-4 text-cyan-400" /> Scan QR
                  </button>

                  <button
                    onClick={() => setIsRemindersModalOpen(true)}
                    className="flex items-center gap-1.5 px-3 py-2 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-bold rounded-xl text-xs transition-colors"
                    title="Auto-written 3d / 2d / 1d / Expired WhatsApp reminders"
                  >
                    <BellRing className="w-3.5 h-3.5 text-emerald-400" />
                    Reminders
                    {dueReminders.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500 text-[#060b0e]">
                        {unsentRemindersCount > 0 ? unsentRemindersCount : dueReminders.length}
                      </span>
                    )}
                  </button>

                  <button
                    onClick={() => setIsOfferModalOpen(true)}
                    className="flex items-center gap-1.5 px-3 py-2 bg-[#0b1418] hover:bg-slate-900 border border-slate-800 text-slate-200 font-semibold rounded-xl text-xs transition-colors"
                  >
                    <Send className="w-3.5 h-3.5 text-cyan-400" /> Broadcast
                  </button>
                </>
              )}

              {!isProPlusPlan && (
                <button
                  type="button"
                  onClick={() => setIsUpgradeModalOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-2 bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-extrabold rounded-xl text-xs transition-colors"
                  title="Compare BASE, PRO (Most Popular) & PRO+ (Best Value)"
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  {isProPlan ? 'Upgrade to PRO+ (Best Value)' : 'Upgrade Plan'}
                </button>
              )}
            </div>
          </div>

          {(isMemberLimitReached || isNearMemberLimit) && (
            <div
              className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                isMemberLimitReached
                  ? 'bg-rose-500/10 border-rose-500/40 text-rose-200'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              }`}
            >
              <div className="flex items-start gap-3">
                <AlertTriangle
                  className={`w-5 h-5 flex-shrink-0 mt-0.5 ${
                    isMemberLimitReached ? 'text-rose-400' : 'text-amber-400'
                  }`}
                />
                <div className="text-xs">
                  <p className="font-extrabold">
                    {isMemberLimitReached
                      ? `Member Limit Reached (${members.length}/${memberLimit} on ${gymProfile?.saasPlan || 'BASE'} Plan)`
                      : `Approaching Member Limit (${members.length}/${memberLimit} on ${gymProfile?.saasPlan || 'BASE'} Plan)`}
                  </p>
                  <p className="text-[11px] opacity-90 mt-0.5 leading-relaxed">
                    Delete those members who are expired and have not renewed for a long time to free up slots. Deleting a member removes all their data from both this site and the database.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
                {!isProPlusPlan && (
                  <button
                    type="button"
                    onClick={() => setIsUpgradeModalOpen(true)}
                    className="px-3.5 py-2 rounded-xl text-xs font-extrabold bg-emerald-500 hover:bg-emerald-400 text-[#060b0e] transition-colors inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Upgrade to {isProPlan ? 'PRO+ (800)' : 'PRO / PRO+'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('members');
                    setMemberStatusFilter(expiredMembers.length > 0 ? 'EXPIRED' : 'ALL');
                  }}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-colors ${
                    isMemberLimitReached
                      ? 'bg-rose-500 hover:bg-rose-400 text-white'
                      : 'bg-amber-400 hover:bg-amber-300 text-[#060b0e]'
                  }`}
                >
                  Review Expired Members ({expiredMembers.length})
                </button>
              </div>
            </div>
          )}

          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <>
              {/* Today's Action Card — Connects Reminders, Live Attendance & 7+ Day Absence Follow-Up */}
              <div className="glass-card rounded-2xl p-4 sm:p-5 border border-slate-800/90 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold tracking-[0.18em] uppercase text-cyan-400">
                      Today&apos;s Owner Action Desk
                    </p>
                    <h3 className="text-sm font-extrabold text-white mt-0.5">
                      Quick Daily Check-In, Expiry &amp; Retention Tasks
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setIsRemindersModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold transition-colors"
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      {dueReminders.length} Expiry {dueReminders.length === 1 ? 'Reminder' : 'Reminders'}
                    </button>

                    {isProPlusPlan && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('attendance')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold transition-colors"
                      >
                        <CalendarCheck2 className="w-3.5 h-3.5" />
                        {attendanceCount ?? activeMembers.filter((m) => m.todayCheckedIn).length} Present Today
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setActiveTab(isProPlusPlan ? 'attendance' : 'members')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors ${
                        absentSevenPlusCount > 0
                          ? 'bg-rose-500/15 hover:bg-rose-500/25 border-rose-500/35 text-rose-300'
                          : 'bg-[#060b0e] border-slate-800 text-slate-300'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {missingRegularMembers.length} Missing 5d+ ({absentSevenPlusCount} critical 7d+)
                    </button>
                  </div>
                </div>

                {missingRegularMembers.length > 0 && (
                  <div className="pt-2.5 border-t border-slate-800/80 flex items-center gap-2 overflow-x-auto pb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300 whitespace-nowrap flex-shrink-0">
                      Follow Up:
                    </span>
                    {missingRegularMembers.slice(0, 6).map((m) => {
                      const gap =
                        m.daysSinceLastAttendance ??
                        m.attendanceSummary?.daysSinceLastAttendance ??
                        m.daysSinceInteraction ??
                        5;
                      const waCheckIn = buildAbsentFollowUpUrl(m, gymProfile?.gymName || 'GymCentric', gap);
                      return (
                        <div
                          key={m.id}
                          className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[#060b0e] border border-slate-800 text-[11px] flex-shrink-0"
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedDetailMember(m)}
                            className="font-bold text-white hover:text-cyan-300 transition-colors"
                          >
                            {m.name} <span className="text-slate-400">({gap}d)</span>
                          </button>
                          {waCheckIn && (
                            <a
                              href={waCheckIn}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 font-bold text-[10px]"
                              title={`Send friendly WhatsApp check-in to ${m.name}`}
                            >
                              <MessageCircle className="w-3 h-3" /> Ping
                            </a>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <StatCard
                  title="Active Members"
                  value={activeMembers.length}
                  subtext="Currently active in gym"
                  icon={Users}
                  color="cyan"
                />
                <StatCard
                  title="Expiring in 3 Days"
                  value={expiringCount}
                  subtext={isProPlan ? 'WhatsApp reminder ready' : 'Renewals due within 3 days'}
                  icon={AlertTriangle}
                  color="amber"
                />
                <StatCard
                  title="Expired Members"
                  value={expiredMembers.length}
                  subtext="Pending fee renewal"
                  icon={XCircle}
                  color="rose"
                />
                <StatCard
                  title={`Fees Collected (${monthSection.shortLabel})`}
                  value={`₹${totalIncome.toLocaleString()}`}
                  subtext={`Cash: ₹${cashIncome.toLocaleString()} • UPI: ₹${upiIncome.toLocaleString()}`}
                  icon={IndianRupee}
                  color="emerald"
                />
              </div>

              <TrendChart
                eyebrow="Gym Activity"
                title="Active Check-in & Membership Trend"
                subtitle="This week"
                data={gymTrafficData}
                valueSuffix=" Active"
              />

              {topActiveConsistent.length > 0 && (
                <div className="glass-card p-4 rounded-2xl flex items-center justify-between flex-wrap gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-amber-500/10 text-amber-400 flex items-center justify-center">
                      <Trophy className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-xs font-extrabold text-white uppercase tracking-wider">
                        Top Consistent Active Members ({gymProfile?.saasPlan} Feature)
                      </h4>
                      <p className="text-[11px] text-slate-400">Monthly attendance recognition for active members.</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    {topActiveConsistent.map((top) => (
                      <div
                        key={top.id}
                        className="flex items-center gap-2 bg-[#060b0e] px-3 py-1.5 rounded-xl border border-slate-800 text-xs"
                      >
                        <span className="font-black text-amber-400">#{top.rank}</span>
                        <span className="font-bold text-slate-200">{top.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Active Members Snapshot */}
              <div className="glass-card rounded-2xl overflow-hidden">
                <div className="px-4 sm:px-6 py-4 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold tracking-[0.18em] uppercase text-cyan-400">
                      Active Roster Only
                    </p>
                    <h3 className="text-sm font-bold text-white mt-0.5">
                      Active Members ({visibleActiveMembers.length})
                    </h3>
                  </div>

                  <div className="flex items-center bg-[#060b0e] p-1 rounded-xl border border-slate-800 text-xs self-start sm:self-auto">
                    {['ALL', 'MORNING', 'EVENING'].map((sh) => (
                      <button
                        key={sh}
                        onClick={() => setShiftFilter(sh)}
                        className={`px-3 py-1 rounded-lg font-bold text-[11px] transition-colors ${
                          shiftFilter === sh
                            ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        {sh}
                      </button>
                    ))}
                  </div>
                </div>
                {renderMemberRows(visibleActiveMembers)}
              </div>
            </>
          )}

          {/* MEMBERS TAB (ACTIVE, EXPIRED & RENEW) */}
          {activeTab === 'members' && (
            <div className="glass-card rounded-2xl overflow-hidden">
              <div className="px-4 sm:px-6 py-4 border-b border-slate-800/80 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold tracking-[0.18em] uppercase text-cyan-400">
                    Member Directory
                  </p>
                  <h3 className="text-sm font-bold text-white mt-0.5">
                    {gymProfile?.gymName} Members ({visibleDirectoryMembers.length})
                    <span className="text-[11px] font-normal text-slate-400 ml-2">
                      ({members.length}/{memberLimit} Plan Limit)
                    </span>
                  </h3>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  {/* Status Filter: All / Active / Paused / Expired / Least Interact / Trash */}
                  <div className="flex items-center bg-[#060b0e] p-1 rounded-xl border border-slate-800 text-xs flex-wrap gap-0.5">
                    {[
                      { id: 'ALL', label: `All (${members.length})` },
                      { id: 'ACTIVE', label: `Active (${activeMembers.length})` },
                      ...(inactiveMembers.length > 0
                        ? [{ id: 'INACTIVE', label: `Paused (${inactiveMembers.length})` }]
                        : []),
                      { id: 'EXPIRED', label: `Expired (${expiredMembers.length})` },
                      { id: 'LEAST_INTERACT', label: `Least Interact (${leastInteractMembers.length})` },
                      { id: 'TRASH', label: `Trash (${trashedMembers.length})` }
                    ].map((st) => (
                      <button
                        key={st.id}
                        onClick={() => setMemberStatusFilter(st.id)}
                        className={`px-3 py-1 rounded-lg font-bold text-[11px] transition-colors ${
                          memberStatusFilter === st.id
                            ? st.id === 'EXPIRED' || st.id === 'TRASH'
                              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                              : st.id === 'LEAST_INTERACT'
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              : st.id === 'INACTIVE'
                              ? 'bg-slate-700/40 text-slate-200 border border-slate-600/50'
                              : 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>

                  {/* Shift Filter */}
                  <div className="flex items-center bg-[#060b0e] p-1 rounded-xl border border-slate-800 text-xs">
                    {['ALL', 'MORNING', 'EVENING'].map((sh) => (
                      <button
                        key={sh}
                        onClick={() => setShiftFilter(sh)}
                        className={`px-3 py-1 rounded-lg font-bold text-[11px] transition-colors ${
                          shiftFilter === sh
                            ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                            : 'text-slate-400 hover:text-white border border-transparent'
                        }`}
                      >
                        {sh}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {memberStatusFilter === 'TRASH' ? renderTrashSection() : renderMemberRows(visibleDirectoryMembers)}
            </div>
          )}

          {/* ATTENDANCE TAB (PRO+ FEATURE) */}
          {activeTab === 'attendance' && isProPlusPlan && (
            <AttendanceSection
              gymProfile={gymProfile}
              members={members}
              setMembers={setMembers}
              dbConnected={dbConnected}
              onOpenDeskScanner={() => {
                setScannerMode('attendance');
                setIsScannerOpen(true);
              }}
              onRequestAttendanceMark={(member, options) =>
                handleAttendanceScan(member, '', options?.source || 'MANUAL', options)
              }
              onRemoveAttendance={handleRemoveAttendance}
              onCheckOutAttendance={handleManualCheckOut}
              onSelectMember={setSelectedDetailMember}
              onRenewMember={openPayForMember}
              lastDeskScan={lastAttendanceScan}
              clearedMemberSignal={clearedMemberSignal}
              removedAttendanceSignal={removedAttendanceSignal}
              updatedAttendanceSignal={updatedAttendanceSignal}
              showToast={showToast}
              onCountChange={setAttendanceCount}
              onTodayAttendanceSync={syncTodayAttendanceOntoMembers}
            />
          )}

          {/* GYM PLANS TAB */}
          {activeTab === 'plans' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
              <div className="lg:col-span-7 glass-card rounded-2xl p-4 sm:p-6 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800/80">
                  <div>
                    <p className="text-[10px] font-bold tracking-[0.18em] uppercase text-cyan-400">
                      Isolated Plan Menu
                    </p>
                    <h3 className="text-sm font-bold text-white mt-0.5">{gymProfile?.gymName} Plans</h3>
                  </div>
                  <span className="text-xs text-slate-400">{gymPlans.length} Plans</span>
                </div>

                <div className="space-y-2.5">
                  {gymPlans.length === 0 ? (
                    <div className="py-10 px-4 text-center rounded-xl bg-[#060b0e] border border-dashed border-slate-800 space-y-1.5">
                      <p className="text-xs font-bold text-slate-300">No membership plans created yet</p>
                      <p className="text-[11px] text-slate-500">
                        Add your own custom plans (e.g. 1 Month, 3 Months, 6 Months, Personal Training) using the form on the right.
                      </p>
                    </div>
                  ) : (
                    gymPlans.map((p) => {
                    const planMembers = members.filter(
                      (m) => String(m.planName || '').trim().toLowerCase() === String(p.name || '').trim().toLowerCase()
                    );
                    const planActive = planMembers.filter((m) => m.status === 'ACTIVE' && Number(m.daysLeft ?? 0) > 0).length;
                    const planExpiring = planMembers.filter(
                      (m) => m.status === 'ACTIVE' && Number(m.daysLeft ?? 0) > 0 && Number(m.daysLeft ?? 0) <= 3
                    ).length;
                    const planPaused = planMembers.filter((m) => m.status === 'INACTIVE').length;
                    const planExpired = planMembers.filter(
                      (m) => m.status === 'EXPIRED' || (m.status === 'ACTIVE' && Number(m.daysLeft ?? 0) <= 0)
                    ).length;
                    const planMonths = p.durationDays <= 35 ? 1 : Math.max(1, Math.round(p.durationDays / 30));

                    return (
                      <div
                        key={p.id}
                        className="p-3.5 rounded-xl bg-[#060b0e] border border-slate-800 text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <p className="font-bold text-white text-sm">{p.name}</p>
                            <p className="text-[11px] text-slate-400">
                              {p.durationDays} Days Validity • {planMonths} {planMonths === 1 ? 'Month Cycle' : 'Months History'}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-extrabold text-cyan-300 text-sm">₹{p.price.toLocaleString()}</span>
                            <button
                              onClick={() => handleDeletePlan(p.id)}
                              className="text-slate-500 hover:text-rose-400 p-1.5 rounded-lg hover:bg-slate-900"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-slate-800/70">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300">
                            {planMembers.length} Enrolled
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-300">
                            {planActive} Active
                          </span>
                          {planExpiring > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300">
                              {planExpiring} Expiring (≤3d)
                            </span>
                          )}
                          {planPaused > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-700/50 text-slate-300">
                              {planPaused} Paused
                            </span>
                          )}
                          {planExpired > 0 && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-400">
                              {planExpired} Expired
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                  )}
                </div>
              </div>

              <div className="lg:col-span-5 glass-card rounded-2xl p-4 sm:p-6">
                <p className="text-[10px] font-bold tracking-[0.18em] uppercase text-cyan-400">Add Plan</p>
                <h3 className="text-sm font-bold text-white mt-0.5 mb-4">Create New Membership Plan</h3>
                <form onSubmit={handleCreatePlan} className="space-y-3.5">
                  <div>
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                      Plan Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. 2 Months Fat Loss"
                      value={newPlanInput.name}
                      onChange={(e) => setNewPlanInput({ ...newPlanInput, name: e.target.value })}
                      className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                        Price (₹)
                      </label>
                      <input
                        type="number"
                        required
                        min="1"
                        placeholder="2200"
                        value={newPlanInput.price}
                        onChange={(e) => setNewPlanInput({ ...newPlanInput, price: e.target.value })}
                        className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                        Duration (Days)
                      </label>
                      <input
                        type="number"
                        required
                        min="1"
                        placeholder="30"
                        value={newPlanInput.durationDays}
                        onChange={(e) => setNewPlanInput({ ...newPlanInput, durationDays: e.target.value })}
                        className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2.5 bg-cyan-400 hover:bg-cyan-300 text-[#060b0e] font-extrabold rounded-xl text-xs transition-colors"
                  >
                    + Save Plan
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* FEE LEDGER TAB (1-MONTH SECTION) */}
          {activeTab === 'payments' && (
            <div className="glass-card rounded-2xl p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
                <div>
                  <p className="text-[10px] font-bold tracking-[0.18em] uppercase text-cyan-400">
                    Gym Owner Billing • 1-Month History
                  </p>
                  <h3 className="text-sm font-bold text-white mt-0.5">
                    {monthSection.monthLabel} — Member Fee History
                  </h3>
                </div>
                <div className="flex items-center gap-2 text-xs font-bold flex-wrap">
                  <span className="px-3 py-1 rounded-lg bg-[#060b0e] border border-slate-800 text-slate-300">
                    Cash: ₹{cashIncome.toLocaleString()}
                  </span>
                  <span className="px-3 py-1 rounded-lg bg-[#060b0e] border border-slate-800 text-slate-300">
                    UPI: ₹{upiIncome.toLocaleString()}
                  </span>
                  <button
                    type="button"
                    onClick={handleExportLedgerPdf}
                    disabled={isDownloadingLedgerPdf}
                    className="px-3 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 border border-emerald-500/30 text-emerald-300 inline-flex items-center gap-1.5 transition-colors"
                    title="Download monthly fee ledger as Adobe PDF"
                  >
                    <FileText className="w-3.5 h-3.5" /> {isDownloadingLedgerPdf ? 'Generating PDF...' : 'Export PDF'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportLedgerCsv}
                    className="px-3 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 text-cyan-300 inline-flex items-center gap-1.5 transition-colors"
                    title="Export monthly fee ledger as CSV spreadsheet (opens in Excel / Google Sheets)"
                  >
                    <Download className="w-3.5 h-3.5" /> Export CSV (Excel)
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleAuditLogs}
                    className={`px-3 py-1 rounded-lg border inline-flex items-center gap-1.5 transition-colors ${
                      showAuditLogs
                        ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                        : 'bg-[#060b0e] hover:bg-slate-900 border-slate-800 text-slate-300'
                    }`}
                    title="View tamper-proof billing & member audit log"
                  >
                    <History className="w-3.5 h-3.5" /> {showAuditLogs ? 'Hide Audit Log' : 'Audit Log'}
                  </button>
                </div>
              </div>

              {showAuditLogs && (
                <div className="p-4 rounded-2xl bg-[#060b0e] border border-amber-500/30 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                      <History className="w-3.5 h-3.5" /> Tamper-Proof Billing Audit Trail
                    </span>
                    <span className="text-[10px] text-slate-500">Latest 100 actions</span>
                  </div>
                  {isLoadingAuditLogs ? (
                    <p className="text-xs text-slate-400 py-3">Loading audit logs...</p>
                  ) : auditLogs.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">
                      {dbConnected ? 'No audit events recorded yet.' : 'Audit log requires database connection.'}
                    </p>
                  ) : (
                    <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                      {auditLogs.map((log) => (
                        <div
                          key={log.id}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 px-3 py-2 rounded-xl bg-[#0b1418] border border-slate-800/80 text-[11px]"
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 font-bold text-[10px]">
                              {log.action}
                            </span>
                            <span className="font-bold text-white">{log.memberName}</span>
                            {log.rollNo && <span className="text-slate-400">#{log.rollNo}</span>}
                            {log.details && <span className="text-slate-400">• {log.details}</span>}
                          </div>
                          <div className="flex items-center gap-2 text-[10px] text-slate-400">
                            {log.amount !== null && log.amount !== undefined && (
                              <span className="font-bold text-emerald-400">
                                ₹{Number(log.amount).toLocaleString()} ({log.mode})
                              </span>
                            )}
                            <span>{new Date(log.createdAt).toLocaleString()}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <MonthlyResetBanner monthLabel={monthSection.monthLabel} />

              {monthlyPayments.length === 0 ? (
                <div className="text-center py-10 text-xs text-slate-500">
                  New {monthSection.monthLabel} history section started — no member payments recorded yet.
                </div>
              ) : (
                <div className="space-y-2">
                  {monthlyPayments.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-xl bg-[#060b0e] border border-slate-800/80 text-xs"
                    >
                      <div>
                        <span className="font-bold text-white">{p.memberName}</span>
                        <span className="text-[10px] font-bold bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded ml-2">
                          #{p.rollNo}
                        </span>
                        {p.planName && <span className="text-slate-400 text-[11px] ml-2">({p.planName})</span>}
                      </div>
                      <div className="flex items-center gap-2.5 sm:gap-3 self-start sm:self-center flex-wrap">
                        <span className="text-slate-400 text-[11px]">{p.date}</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300">
                          {p.mode}
                        </span>
                        <span className="font-extrabold text-cyan-300">+₹{p.amount.toLocaleString()}</span>
                        <button
                          type="button"
                          onClick={() => openMemberReceipt(p)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-[11px] font-bold flex items-center gap-1 transition-colors"
                          title="Send Receipt via WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> Receipt
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TRASH TAB (30-DAY RECYCLE BIN) */}
          {activeTab === 'trash' && (
            <div className="glass-card rounded-2xl overflow-hidden">
              <div className="px-4 sm:px-6 py-4 border-b border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold tracking-[0.18em] uppercase text-rose-400">
                    30-Day Recycle Bin
                  </p>
                  <h3 className="text-sm font-bold text-white mt-0.5">
                    Recently Deleted Members ({visibleTrashedMembers.length})
                  </h3>
                </div>

                <div className="flex items-center bg-[#060b0e] p-1 rounded-xl border border-slate-800 text-xs self-start">
                  {['ALL', 'MORNING', 'EVENING'].map((sh) => (
                    <button
                      key={sh}
                      onClick={() => setShiftFilter(sh)}
                      className={`px-3 py-1 rounded-lg font-bold text-[11px] transition-colors ${
                        shiftFilter === sh
                          ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                          : 'text-slate-400 hover:text-white border border-transparent'
                      }`}
                    >
                      {sh}
                    </button>
                  ))}
                </div>
              </div>
              {renderTrashSection()}
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {isPaymentModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-[#0b1418] border border-slate-800 rounded-3xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white">Record Member Fee Payment</h3>
              <button onClick={() => setIsPaymentModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSavePayment} className="space-y-4">
              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Select Member
                </label>
                <select
                  value={payForm.memberId}
                  onChange={(e) => {
                    const nextMemberId = e.target.value;
                    const chosenMember = members.find((m) => m.id === nextMemberId);
                    const matchedPlan =
                      (chosenMember && gymPlans.find((p) => p.name === chosenMember.planName)) || gymPlans[0];
                    setPayForm((prev) => ({
                      ...prev,
                      memberId: nextMemberId,
                      selectedPlanId: matchedPlan?.id || prev.selectedPlanId,
                      amount: String(matchedPlan?.price || chosenMember?.planPrice || prev.amount || 1200),
                      extendDays: matchedPlan?.durationDays || prev.extendDays || 30,
                      notes: matchedPlan?.name || chosenMember?.planName || prev.notes
                    }));
                  }}
                  className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      #{m.rollNo} {m.name} ({m.status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-bold text-cyan-400 uppercase tracking-wider block mb-1">
                  {gymPlans.length > 0 ? 'Choose Saved Plan' : 'Plan Name'}
                </label>
                {gymPlans.length > 0 ? (
                  <select
                    value={payForm.selectedPlanId}
                    onChange={(e) => {
                      const chosen = gymPlans.find((p) => p.id === e.target.value);
                      if (chosen) {
                        setPayForm({
                          ...payForm,
                          selectedPlanId: chosen.id,
                          amount: String(chosen.price),
                          extendDays: chosen.durationDays,
                          notes: chosen.name
                        });
                      }
                    }}
                    className="w-full bg-[#060b0e] border border-cyan-500/40 rounded-xl px-3.5 py-2 text-xs text-white font-semibold focus:outline-none focus:border-cyan-500"
                  >
                    {gymPlans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — ₹{p.price.toLocaleString()} ({p.durationDays} Days)
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    placeholder="e.g. 1 Month Standard"
                    value={payForm.notes}
                    onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })}
                    className="w-full bg-[#060b0e] border border-cyan-500/40 rounded-xl px-3.5 py-2 text-xs text-white font-semibold focus:outline-none focus:border-cyan-500"
                  />
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Amount (₹)
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={payForm.amount}
                    onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                    className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Extend Days
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={payForm.extendDays}
                    onChange={(e) => setPayForm({ ...payForm, extendDays: Number(e.target.value) })}
                    className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Payment Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPayForm({ ...payForm, mode: 'CASH' })}
                    className={`py-2 rounded-xl text-xs font-bold border ${
                      payForm.mode === 'CASH'
                        ? 'bg-cyan-400 text-[#060b0e] border-cyan-400'
                        : 'bg-[#060b0e] text-slate-400 border-slate-800'
                    }`}
                  >
                    Cash
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayForm({ ...payForm, mode: 'UPI' })}
                    className={`py-2 rounded-xl text-xs font-bold border ${
                      payForm.mode === 'UPI'
                        ? 'bg-cyan-400 text-[#060b0e] border-cyan-400'
                        : 'bg-[#060b0e] text-slate-400 border-slate-800'
                    }`}
                  >
                    UPI QR
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#060b0e] border border-emerald-500/30 text-xs text-emerald-300 font-semibold">
                <MessageCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                <span>
                  WhatsApp receipt will be sent automatically to{' '}
                  {members.find((m) => m.id === payForm.memberId)?.name || 'Selected Member'} (required to complete save).
                </span>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsPaymentModalOpen(false)}
                  className="flex-1 py-2.5 bg-slate-800 text-slate-300 font-bold rounded-xl text-xs hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-cyan-400 text-[#060b0e] font-extrabold rounded-xl text-xs hover:bg-cyan-300"
                >
                  Save &amp; Renew
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-[#0b1418] border border-slate-800 rounded-3xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white">Register Member ({gymProfile?.gymName})</h3>
              <button
                type="button"
                onClick={() => {
                  setAddMemberError('');
                  setIsAddModalOpen(false);
                }}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddMember} className="space-y-4">
              {renderMemberPhotoPicker({
                previewUrl: newMember.photoUrl,
                compressedInfo: compressedPhoto,
                isCompressing: isCompressingPhoto,
                errorMessage: photoError,
                onFileSelect: handlePhotoFileSelected,
                onRemove: () => {
                  setCompressedPhoto(null);
                  setNewMember((prev) => ({ ...prev, photoUrl: '' }));
                }
              })}

              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Vikram Sethi"
                  value={newMember.name}
                  onChange={(e) => setNewMember({ ...newMember, name: e.target.value })}
                  className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Roll No. / ID
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 106"
                    value={newMember.rollNo}
                    onChange={(e) => setNewMember({ ...newMember, rollNo: e.target.value })}
                    className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="+91 98765..."
                    value={newMember.phone}
                    onChange={(e) => setNewMember({ ...newMember, phone: e.target.value })}
                    className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Member Email <span className="text-slate-500 font-normal">(Optional — auto-sends PDF receipt)</span>
                </label>
                <input
                  type="email"
                  placeholder="member@example.com"
                  value={newMember.email}
                  onChange={(e) => setNewMember({ ...newMember, email: e.target.value })}
                  className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Shift Slot
                  </label>
                  <select
                    value={newMember.shift}
                    onChange={(e) => setNewMember({ ...newMember, shift: e.target.value })}
                    className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                  >
                    <option value="MORNING">Morning</option>
                    <option value="EVENING">Evening</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-cyan-400 uppercase tracking-wider block mb-1">
                    {gymPlans.length > 0 ? 'Saved Plan' : 'Plan Name'}
                  </label>
                  {gymPlans.length > 0 ? (
                    <select
                      value={newMember.selectedPlanId}
                      onChange={(e) => {
                        const p = gymPlans.find((x) => x.id === e.target.value);
                        if (p) {
                          setNewMember({
                            ...newMember,
                            selectedPlanId: p.id,
                            planName: p.name,
                            planPrice: p.price,
                            planDurationDays: p.durationDays
                          });
                        }
                      }}
                      className="w-full bg-[#060b0e] border border-cyan-500/40 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 font-semibold"
                    >
                      {gymPlans.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (₹{p.price.toLocaleString()})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      placeholder="e.g. 1 Month Gym"
                      value={newMember.planName}
                      onChange={(e) => setNewMember({ ...newMember, planName: e.target.value })}
                      className="w-full bg-[#060b0e] border border-cyan-500/40 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 font-semibold"
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Validity / Days Left
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={newMember.planDurationDays}
                    onChange={(e) =>
                      setNewMember({ ...newMember, planDurationDays: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                  />
                  <div className="flex items-center gap-1 mt-1.5 flex-wrap">
                    {[1, 2, 3, 15, 30].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setNewMember({ ...newMember, planDurationDays: d })}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors ${
                          Number(newMember.planDurationDays) === d
                            ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                            : 'bg-[#060b0e] text-slate-400 border-slate-800 hover:text-white'
                        }`}
                      >
                        {d}d
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                    Fee Amount (₹)
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={newMember.planPrice}
                    onChange={(e) => setNewMember({ ...newMember, planPrice: Number(e.target.value) || 0 })}
                    className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                  />
                  <p className="text-[10px] text-slate-500 mt-1.5">
                    Auto-filled from plan; editable for remaining days.
                  </p>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Admission Payment Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewMember({ ...newMember, paymentMode: 'CASH' })}
                    className={`py-2 rounded-xl text-xs font-bold border ${
                      newMember.paymentMode === 'CASH'
                        ? 'bg-cyan-400 text-[#060b0e] border-cyan-400'
                        : 'bg-[#060b0e] text-slate-400 border-slate-800'
                    }`}
                  >
                    Cash
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewMember({ ...newMember, paymentMode: 'UPI' })}
                    className={`py-2 rounded-xl text-xs font-bold border ${
                      newMember.paymentMode === 'UPI'
                        ? 'bg-cyan-400 text-[#060b0e] border-cyan-400'
                        : 'bg-[#060b0e] text-slate-400 border-slate-800'
                    }`}
                  >
                    UPI QR
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[#060b0e] border border-emerald-500/30 text-xs text-emerald-300 font-semibold">
                <MessageCircle className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                <span>
                  {isProPlan
                    ? 'Welcome greeting & receipt will be sent automatically via WhatsApp (required to save).'
                    : 'Fee payment receipt will be sent automatically via WhatsApp (required to save).'}
                </span>
              </div>

              {addMemberError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-semibold">
                  {addMemberError}
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="flex-1 py-2.5 bg-slate-800 text-slate-300 font-bold rounded-xl text-xs hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingMember || isCompressingPhoto || isMemberLimitReached}
                  className="flex-1 py-2.5 bg-cyan-400 text-[#060b0e] font-extrabold rounded-xl text-xs hover:bg-cyan-300 disabled:opacity-60"
                >
                  {isSavingMember
                    ? 'Uploading & Saving...'
                    : `Save Member (₹${Number(newMember.planPrice).toLocaleString()})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isProPlan && (
        <BroadcastMessageModal
          isOpen={isOfferModalOpen}
          onClose={() => setIsOfferModalOpen(false)}
          title={`Send Message (${gymProfile?.gymName || 'Gym'})`}
          subtitle="Choose whether to send to All, Active, Expired, or Remaining (expiring soon) members."
          groups={[
            {
              id: 'ALL',
              label: 'All',
              hint: 'Every member',
              recipients: members.map((m) => ({
                id: m.id,
                name: m.name,
                phone: m.phone,
                meta: `#${m.rollNo} • ${m.status}`
              })),
              defaultMessage: `Hello from ${gymProfile?.gymName}! Check out our latest fitness updates and membership offers.`
            },
            {
              id: 'ACTIVE',
              label: 'Active',
              hint: 'Active plans',
              recipients: activeMembers.map((m) => ({
                id: m.id,
                name: m.name,
                phone: m.phone,
                meta: `#${m.rollNo} • ${m.daysLeft}d left`
              })),
              defaultMessage: `Hi! Keep up the great consistency at ${gymProfile?.gymName}. Special active member offer: refer a friend and get 15 days free!`
            },
            {
              id: 'EXPIRED',
              label: 'Expired',
              hint: 'Need renewal',
              recipients: expiredMembers.map((m) => ({
                id: m.id,
                name: m.name,
                phone: m.phone,
                meta: `#${m.rollNo} • Expired`
              })),
              defaultMessage: `Hi! Your ${gymProfile?.gymName} membership has expired. Renew this week to restart your workouts with a special comeback discount!`
            },
            {
              id: 'REMAINING',
              label: 'Remaining',
              hint: 'Expiring ≤ 7d',
              recipients: activeMembers
                .filter((m) => m.daysLeft >= 0 && m.daysLeft <= 7)
                .map((m) => ({
                  id: m.id,
                  name: m.name,
                  phone: m.phone,
                  meta: `#${m.rollNo} • ${m.daysLeft}d left`
                })),
              defaultMessage: `Friendly reminder from ${gymProfile?.gymName}: your membership has only a few days remaining! Renew early to keep uninterrupted access.`
            }
          ]}
          onDispatch={(grp) => {
            showToast(`Message queued via WhatsApp for ${grp.recipients.length} ${grp.label} members!`);
          }}
        />
      )}

      {isProPlan && (
        <QrPassModal
          isOpen={!!selectedPassMember}
          onClose={() => setSelectedPassMember(null)}
          member={
            selectedPassMember
              ? members.find((m) => m.id === selectedPassMember.id) || selectedPassMember
              : null
          }
          gymProfile={gymProfile}
          showAttendanceStatus={isProPlusPlan}
        />
      )}

      {isProPlan && (
        <InAppQrScanner
          isOpen={isScannerOpen}
          onClose={() => setIsScannerOpen(false)}
          members={members}
          title={scannerMode === 'attendance' ? 'Scan QR for Attendance' : 'Scan Member QR Pass'}
          subtitle={
            scannerMode === 'attendance'
              ? 'Scan QR pass or enter Roll No. to mark attendance'
              : 'Scan QR to view full member details'
          }
          submitLabel={scannerMode === 'attendance' ? 'Mark Attendance' : 'View Details'}
          onMemberFound={(member, qrCode) => {
            setIsScannerOpen(false);
            if (scannerMode === 'attendance') {
              handleAttendanceScan(member, qrCode);
            } else {
              setSelectedDetailMember(member);
            }
          }}
        />
      )}

      <MemberDetailModal
        isOpen={!!selectedDetailMember}
        onClose={() => setSelectedDetailMember(null)}
        member={
          selectedDetailMember
            ? members.find((m) => m.id === selectedDetailMember.id) || selectedDetailMember
            : null
        }
        payments={payments}
        onRenew={openPayForMember}
        onOpenPass={isProPlan ? setSelectedPassMember : undefined}
        onRemoveMember={(member) => setMemberToRemove(member)}
        gymName={gymProfile?.gymName || 'GymCentric'}
        showAttendanceStatus={isProPlusPlan}
        isMarkingAttendance={isMarkingAttendance}
        onMarkAttendance={
          isProPlusPlan ? (member) => handleAttendanceScan(member, '', 'MANUAL') : undefined
        }
        onRemoveAttendance={isProPlusPlan ? handleRemoveAttendance : undefined}
        onCheckOutAttendance={isProPlusPlan ? handleManualCheckOut : undefined}
        onSendReceipt={(payment, member) => {
          setSelectedDetailMember(null);
          openMemberReceipt(payment, member);
        }}
      />

      <ConfirmDeleteModal
        isOpen={!!memberToRemove}
        onClose={() => setMemberToRemove(null)}
        onConfirm={handleConfirmRemoveMember}
        eyebrow="30-Day Recycle Bin"
        tone="warning"
        title={`Move ${memberToRemove?.name || 'Member'} to Trash?`}
        message={`${memberToRemove?.name} (#${memberToRemove?.rollNo}) will be moved to Trash for 30 days. You can restore them anytime within 30 days, or permanently delete them earlier. After 30 days, all data will be permanently deleted from this site and the database.`}
        confirmLabel="Move to Trash"
      />

      <ConfirmDeleteModal
        isOpen={!!memberToPermanentlyDelete}
        onClose={() => setMemberToPermanentlyDelete(null)}
        onConfirm={handleConfirmPermanentDeleteMember}
        eyebrow="Permanent Delete (Cannot Undo)"
        tone="danger"
        title={`Permanently Delete ${memberToPermanentlyDelete?.name || 'Member'}?`}
        message={`Warning: All data of ${memberToPermanentlyDelete?.name} (#${memberToPermanentlyDelete?.rollNo}) — profile, photo, attendance, and payment history — will be permanently deleted right now from this site and the database before the 30-day period ends.`}
        confirmLabel="Delete Forever"
      />

      <WhatsAppReceiptModal
        isOpen={!!receiptToSend}
        onClose={() => {
          setReceiptToSend(null);
          setPendingSaveAction(null);
        }}
        receipt={receiptToSend}
        onConfirmSend={pendingSaveAction}
        requireSendToSave={Boolean(pendingSaveAction)}
        onSent={(msg) => showToast(msg)}
        gymId={gymProfile?.id}
      />

      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-[#0b1418] border border-slate-800 rounded-3xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white">
                Edit Member #{editingMember.rollNo}
              </h3>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleUpdateMember} className="space-y-4">
              {renderMemberPhotoPicker({
                previewUrl: editingMember.photoUrl,
                compressedInfo: editCompressedPhoto,
                isCompressing: isCompressingEditPhoto,
                errorMessage: editPhotoError,
                onFileSelect: handleEditPhotoFileSelected,
                onRemove: () => {
                  setEditCompressedPhoto(null);
                  setEditingMember((prev) => (prev ? { ...prev, photoUrl: '' } : prev));
                }
              })}
              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={editingMember.name}
                  onChange={(e) => setEditingMember({ ...editingMember, name: e.target.value })}
                  className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Phone Number
                </label>
                <input
                  type="text"
                  required
                  value={editingMember.phone}
                  onChange={(e) => setEditingMember({ ...editingMember, phone: e.target.value })}
                  className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Email <span className="text-slate-500 font-normal">(Optional — auto-sends PDF receipt)</span>
                </label>
                <input
                  type="email"
                  placeholder="member@example.com"
                  value={editingMember.email}
                  onChange={(e) => setEditingMember({ ...editingMember, email: e.target.value })}
                  className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Shift Slot
                </label>
                <select
                  value={editingMember.shift}
                  onChange={(e) => setEditingMember({ ...editingMember, shift: e.target.value })}
                  className="w-full bg-[#060b0e] border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                >
                  <option value="MORNING">Morning</option>
                  <option value="EVENING">Evening</option>
                </select>
              </div>

              {editMemberError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-semibold">
                  {editMemberError}
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="flex-1 py-2.5 bg-slate-800 text-slate-300 font-bold rounded-xl text-xs hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingMember}
                  className="flex-1 py-2.5 bg-cyan-400 text-[#060b0e] font-extrabold rounded-xl text-xs hover:bg-cyan-300 disabled:opacity-60"
                >
                  {isUpdatingMember ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isProPlan && (
        <ExpiryRemindersModal
          isOpen={isRemindersModalOpen}
          onClose={() => setIsRemindersModalOpen(false)}
          reminders={dueReminders}
          onMarkSent={handleMarkReminderSent}
        />
      )}

      <UpgradePlanModal
        isOpen={isUpgradeModalOpen}
        onClose={() => setIsUpgradeModalOpen(false)}
        gymProfile={gymProfile}
        supportWhatsApp={platformSettings?.supportWhatsApp || ''}
      />
    </SidebarLayout>
  );
}
