'use client';

import React, { useState, useEffect } from 'react';
import {
  Search,
  Download,
  PlusCircle,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Clock,
  User,
  Settings,
  ChevronRight,
  X,
  FileText
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { useRouter } from 'next/navigation';

// Type declarations
interface Asset {
  id: number;
  type: 'STATION' | 'CABIN' | 'LC_GATE' | 'FOOTPLATE' | 'CREW_LOBBY' | 'RUNNING_ROOM' | 'BRAKE_VAN';
  category: string;
  name: string;
  controlling_station: string | null;
  last_inspection_date: string | null;
  due_date: string | null;
  inspected_by: string | null;
  inspection_time: 'DAY' | 'NIGHT' | null;
  status: 'DONE' | 'PENDING';
}

interface Officer {
  designation: string;
  grade: 'JA_GRADE' | 'SR_SCALE' | 'JR_SCALE';
}

interface SummaryItem {
  total: number;
  done: number;
  pending: number;
}

interface DashboardSummary {
  stations: SummaryItem;
  cabins: SummaryItem;
  gates: SummaryItem;
  footplate: SummaryItem;
  crew_lobby: SummaryItem;
  running_room: SummaryItem;
  brake_van: SummaryItem;
}

interface OfficerYearly {
  designation: string;
  grade: string;
  jan_jun: number;
  jul_dec: number;
  total: number;
  min_required: number;
}

interface OfficerMonthly {
  designation: string;
  grade: string;
  station_day_done: number;
  station_day_quota: number;
  station_day_met: boolean;
  station_night_done: number;
  station_night_quota: number;
  station_night_met: boolean;
  lc_gates_done: number;
  lc_gates_quota: number;
  lc_gates_met: boolean;
  footplate_done: number;
  footplate_quota: number;
  footplate_met: boolean;
  crew_lobby_done: number;
  crew_lobby_quarter_done: number;
  crew_lobby_quota: number;
  crew_lobby_met: boolean;
  running_room_done: number;
  running_room_quarter_done: number;
  running_room_quota: number;
  running_room_met: boolean;
  brake_van_done: number;
  brake_van_quota: number;
  brake_van_met: boolean;
  quota_met: boolean;
}

// Helper function to format dates as DD-MM-YYYY in Indian Standard Time (IST)
const formatDateIST = (dateStr: string | null | Date): string => {
  if (!dateStr) return '-';
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return '-';

  const formatter = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric'
  });
  return formatter.format(date).replace(/\//g, '-');
};

// Helper function to map other inspection units to their respective sections
const getAssetSection = (name: string, type: string): string => {
  const n = name.toUpperCase();
  if (type === 'FOOTPLATE') {
    if (n.includes('VSKP-DVD')) return 'Complex';
    if (n.includes('VSKP-VZM')) return 'Complex & M/Line';
    if (n.includes('VZM-PSA')) return 'M/Line';
    if (n.includes('VZM-RGDA')) return 'RV/Line';
    if (n.includes('SCMN-VSPS-RMUY-RMEY')) return 'VSPS';
    if (n.includes('SCMN-NTPC-STDV')) return 'NTPC';
    if (n.includes('SCMN-VDPD-GPL-FPY-CDY')) return 'GPL';
    if (n.includes('RYD-OEC-WMY-VZP')) return 'VZP';
  }
  if (type === 'CREW_LOBBY') {
    if (n.includes('VSKP')) return 'VSKP';
    if (n.includes('VZM')) return 'M/Line';
    if (n.includes('RGDA')) return 'RV/Line';
    if (n.includes('SCMN')) return 'VSKP';
    if (n.includes('MIPM')) return 'VSKP';
    if (n.includes('PSA')) return 'M/Line';
  }
  if (type === 'RUNNING_ROOM') {
    if (n.includes('VSKP')) return 'VSKP';
    if (n.includes('VZM')) return 'M/Line';
    if (n.includes('PSA')) return 'M/Line';
    if (n.includes('RGDA')) return 'RV/Line';
  }
  if (type === 'BRAKE_VAN') {
    if (n.includes('VSKP')) return 'Complex & M/Line';
    if (n.includes('VZM')) return 'Complex & M/Line';
    if (n.includes('RGDA')) return 'RV/Line';
    if (n.includes('PSA')) return 'M/Line';
  }
  return '-';
};

// Helper function to force browser download of Blobs with correct extensions
const triggerDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

export default function Home() {
  const router = useRouter();

  // Auth guard — redirect to /login if not authenticated
  useEffect(() => {
    if (typeof window !== 'undefined' && localStorage.getItem('scor_auth') !== 'true') {
      router.replace('/login');
    }
  }, [router]);

  const handleLogout = () => {
    localStorage.removeItem('scor_auth');
    router.replace('/login');
  };

  // Navigation & Tabs
  const [activeView, setActiveView] = useState<'DASHBOARD' | 'OFFICERS'>('DASHBOARD');
  const [activeTab, setActiveTab] = useState<'STATIONS' | 'GATES' | 'OTHERS'>('STATIONS');
  const [selectedSubtype, setSelectedSubtype] = useState<string | null>(null);

  const handleCardClick = (tab: 'STATIONS' | 'GATES' | 'OTHERS', subtype: string) => {
    setActiveTab(tab);
    setSelectedSubtype(subtype);
    setSearchQuery('');
    setTimeout(() => {
      document.getElementById('inspections-panel')?.scrollIntoView({ behavior: 'smooth' });
    }, 100);
  };

  // Data State
  const [assets, setAssets] = useState<Asset[]>([]);
  const [officers, setOfficers] = useState<Officer[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [logoBase64, setLogoBase64] = useState<string | null>(null);

  useEffect(() => {
    const getBase64ImageFromUrl = async (imageUrl: string) => {
      try {
        const res = await fetch(imageUrl);
        const blob = await res.blob();
        return new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      } catch (err) {
        console.error('Error preloading logo:', err);
        return null;
      }
    };

    getBase64ImageFromUrl('/ir.png').then(base64 => {
      if (base64) setLogoBase64(base64);
    });
  }, []);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'DONE'>('ALL');

  // Officer view selections
  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth() + 1);
  const [officerYearlyData, setOfficerYearlyData] = useState<OfficerYearly[]>([]);
  const [officerMonthlyData, setOfficerMonthlyData] = useState<OfficerMonthly[]>([]);
  const [officerBreakdownData, setOfficerBreakdownData] = useState<any[]>([]);
  const [officerDetailedBreakdown, setOfficerDetailedBreakdown] = useState<any[]>([]);
  const [selectedOfficerDesignation, setSelectedOfficerDesignation] = useState<string>('');
  const [selectedPeriod, setSelectedPeriod] = useState<'monthly' | 'quarterly' | 'annually'>('monthly');
  const [showMonthlySummaryTable, setShowMonthlySummaryTable] = useState<boolean>(false);
  const [showMonthlyProgressTable, setShowMonthlyProgressTable] = useState<boolean>(false);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [formOfficer, setFormOfficer] = useState('');
  const [formDate, setFormDate] = useState('');
  const [formTime, setFormTime] = useState<'DAY' | 'NIGHT'>('DAY');
  const [formDueDate, setFormDueDate] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Fetch Dashboard Data
  const fetchDashboardData = async () => {
    try {
      const res = await fetch('/api/dashboard');
      if (res.ok) {
        const data = await res.json();
        setAssets(data.assets);
        setOfficers(data.officers);
        setSummary(data.summary);
      }
    } catch (err) {
      console.error('Error fetching dashboard:', err);
    }
  };

  // Fetch Officer Quota Data
  const fetchOfficerData = async () => {
    try {
      const res = await fetch(`/api/officers?year=${selectedYear}&month=${selectedMonth}`);
      if (res.ok) {
        const data = await res.json();
        setOfficerYearlyData(data.yearly);
        setOfficerMonthlyData(data.monthly);
        setOfficerBreakdownData(data.breakdown || []);
        setOfficerDetailedBreakdown(data.detailedBreakdown || []);

        // Set default officer designation if none selected
        if (data.monthly && data.monthly.length > 0) {
          setSelectedOfficerDesignation(prev => prev || data.monthly[0].designation);
        }
      }
    } catch (err) {
      console.error('Error fetching officers metrics:', err);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  useEffect(() => {
    if (activeView === 'OFFICERS') {
      fetchOfficerData();
    }
  }, [activeView, selectedYear, selectedMonth]);

  // Form Date listener to auto-calculate due date (+6 months)
  useEffect(() => {
    if (formDate) {
      const date = new Date(formDate);
      date.setMonth(date.getMonth() + 6);
      setFormDueDate(date.toISOString().split('T')[0]);
    }
  }, [formDate]);

  // Open Update Modal
  const openUpdateModal = (asset: Asset) => {
    setSelectedAsset(asset);
    setFormOfficer(asset.inspected_by || (officers.length > 0 ? officers[0].designation : ''));
    setFormDate(asset.last_inspection_date || new Date().toISOString().split('T')[0]);
    setFormTime(asset.inspection_time || 'DAY');
    setErrorMessage('');
    setIsModalOpen(true);
  };

  // Submit Update
  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAsset || !formDate || !formOfficer) {
      setErrorMessage('Please fill in all required fields.');
      return;
    }

    setIsUpdating(true);
    setErrorMessage('');

    try {
      const res = await fetch('/api/inspections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          asset_id: selectedAsset.id,
          done_date: formDate,
          inspected_by: formOfficer,
          inspection_time: formTime,
          due_date: formDueDate
        })
      });

      if (res.ok) {
        setIsModalOpen(false);
        fetchDashboardData();
      } else {
        const errData = await res.json();
        setErrorMessage(errData.error || 'Failed to update inspection status.');
      }
    } catch (err) {
      setErrorMessage('Network error, please try again.');
      console.error('Error updating status:', err);
    } finally {
      setIsUpdating(false);
    }
  };

  // Filter Assets (Dashboard View)
  const getFilteredAssets = () => {
    return assets.filter(asset => {
      // 1. Tab check & Subtype check
      if (activeTab === 'STATIONS') {
        if (selectedSubtype === 'STATION' || selectedSubtype === 'CABIN') {
          if (asset.type !== selectedSubtype) return false;
        } else {
          if (asset.type !== 'STATION' && asset.type !== 'CABIN') return false;
        }
      } else if (activeTab === 'GATES') {
        if (selectedSubtype === 'LC_GATE') {
          if (asset.type !== selectedSubtype) return false;
        } else {
          if (asset.type !== 'LC_GATE') return false;
        }
      } else {
        // OTHERS tab: Footplate, Crew Lobby, Running Room, Brake Van
        const otherTypes = ['FOOTPLATE', 'CREW_LOBBY', 'RUNNING_ROOM', 'BRAKE_VAN'];
        if (otherTypes.includes(selectedSubtype || '')) {
          if (asset.type !== selectedSubtype) return false;
        } else {
          if (!otherTypes.includes(asset.type)) return false;
        }
      }

      // 2. Status filter check
      if (statusFilter === 'PENDING' && asset.status !== 'PENDING') return false;
      if (statusFilter === 'DONE' && asset.status !== 'DONE') return false;

      // 3. Search query check
      if (searchQuery.trim() !== '') {
        const query = searchQuery.toLowerCase();
        const matchesName = asset.name.toLowerCase().includes(query);
        const matchesOfficer = asset.inspected_by?.toLowerCase().includes(query) || false;
        const matchesControlling = asset.controlling_station?.toLowerCase().includes(query) || false;
        const matchesCategory = asset.category.toLowerCase().includes(query);
        return matchesName || matchesOfficer || matchesControlling || matchesCategory;
      }

      return true;
    });
  };

  // Group Assets by Category for beautiful segmented display
  const getGroupedAssets = (filtered: Asset[]) => {
    const grouped: { [key: string]: Asset[] } = {};
    filtered.forEach(asset => {
      if (!grouped[asset.category]) {
        grouped[asset.category] = [];
      }
      grouped[asset.category].push(asset);
    });
    return grouped;
  };

  const filteredAssets = getFilteredAssets();
  const groupedAssets = getGroupedAssets(filteredAssets);

  // Compute local filtered summary counts
  const getFilteredCounts = () => {
    let done = 0;
    let pending = 0;
    filteredAssets.forEach(a => {
      if (a.status === 'DONE') done++;
      else pending++;
    });
    return { total: filteredAssets.length, done, pending };
  };
  const filteredCounts = getFilteredCounts();

  // Helper calculations for the selected officer dashboard
  const getSelectedOfficerDashboardData = () => {
    if (!selectedOfficerDesignation) return null;

    // Find the officer in officerMonthlyData to get their grade
    const officerInfo = officerMonthlyData.find(o => o.designation === selectedOfficerDesignation) ||
      officerYearlyData.find(o => o.designation === selectedOfficerDesignation);
    if (!officerInfo) return null;

    const grade = officerInfo.grade;
    const isJAGorSS = (grade === 'JA_GRADE' || grade === 'SR_SCALE');

    // Get targets based on period
    let targets: { [key: string]: number } = {};
    if (selectedPeriod === 'monthly') {
      targets = {
        station_day: isJAGorSS ? 2 : 4,
        station_night: 1,
        lc_gates: isJAGorSS ? 1 : 2,
        footplate: isJAGorSS ? 1 : 2,
        crew_lobby: 1,
        running_room: 1,
        brake_van: 1
      };
    } else if (selectedPeriod === 'quarterly') {
      targets = {
        station_day: isJAGorSS ? 6 : 12,
        station_night: 3,
        lc_gates: isJAGorSS ? 3 : 6,
        footplate: isJAGorSS ? 3 : 6,
        crew_lobby: 1,
        running_room: 1,
        brake_van: 3
      };
    } else { // annually
      targets = {
        station_day: isJAGorSS ? 24 : 48,
        station_night: 12,
        lc_gates: isJAGorSS ? 12 : 24,
        footplate: isJAGorSS ? 12 : 24,
        crew_lobby: 4,
        running_room: 4,
        brake_van: 12,
        annual_min: isJAGorSS ? 80 : 128
      };
    }

    // Determine target months for filtering
    let targetMonths: number[] = [];
    if (selectedPeriod === 'monthly') {
      targetMonths = [selectedMonth];
    } else if (selectedPeriod === 'quarterly') {
      const quarter = Math.floor((selectedMonth - 1) / 3) + 1;
      targetMonths = quarter === 1 ? [1, 2, 3] : quarter === 2 ? [4, 5, 6] : quarter === 3 ? [7, 8, 9] : [10, 11, 12];
    } else { // annually
      targetMonths = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    }

    // Filter detailed breakdown data for selected officer
    const officerBreakdown = officerDetailedBreakdown.filter(d => d.designation === selectedOfficerDesignation);

    // Sum function
    const getSum = (assetTypes: string[], timeFilter?: 'DAY' | 'NIGHT') => {
      return officerBreakdown
        .filter(d => targetMonths.includes(d.month) && assetTypes.includes(d.asset_type) && (!timeFilter || d.inspection_time === timeFilter))
        .reduce((sum, d) => sum + d.done_count, 0);
    };

    // Calculate done counts
    let done = {
      station_day: getSum(['STATION', 'CABIN'], 'DAY'),
      station_night: getSum(['STATION', 'CABIN'], 'NIGHT'),
      lc_gates: getSum(['LC_GATE']),
      footplate: getSum(['FOOTPLATE']),
      crew_lobby: 0,
      running_room: 0,
      brake_van: getSum(['BRAKE_VAN']),
      total: 0
    };

    // Special logic: for monthly view, Crew Lobby & Running Room are quarterly to match Table 2's logic
    if (selectedPeriod === 'monthly') {
      const quarter = Math.floor((selectedMonth - 1) / 3) + 1;
      const qMonths = quarter === 1 ? [1, 2, 3] : quarter === 2 ? [4, 5, 6] : quarter === 3 ? [7, 8, 9] : [10, 11, 12];
      done.crew_lobby = officerBreakdown
        .filter(d => qMonths.includes(d.month) && d.asset_type === 'CREW_LOBBY')
        .reduce((sum, d) => sum + d.done_count, 0);
      done.running_room = officerBreakdown
        .filter(d => qMonths.includes(d.month) && d.asset_type === 'RUNNING_ROOM')
        .reduce((sum, d) => sum + d.done_count, 0);
    } else {
      done.crew_lobby = getSum(['CREW_LOBBY']);
      done.running_room = getSum(['RUNNING_ROOM']);
    }

    // Calculate total inspections in the target months
    done.total = officerBreakdown
      .filter(d => targetMonths.includes(d.month))
      .reduce((sum, d) => sum + d.done_count, 0);

    // Compute status met
    const metrics = [
      { key: 'station_day', label: 'Station Day', icon: '🚉', done: done.station_day, target: targets.station_day },
      { key: 'station_night', label: 'Station Night', icon: '🌙', done: done.station_night, target: targets.station_night },
      { key: 'lc_gates', label: 'Traffic LC Gates', icon: '🚧', done: done.lc_gates, target: targets.lc_gates },
      { key: 'footplate', label: 'Footplate', icon: '🚂', done: done.footplate, target: targets.footplate },
      { key: 'crew_lobby', label: selectedPeriod === 'monthly' ? 'Crew Lobby (Qtr)' : 'Crew Lobby', icon: '🏠', done: done.crew_lobby, target: targets.crew_lobby },
      { key: 'running_room', label: selectedPeriod === 'monthly' ? 'Running Room (Qtr)' : 'Running Room', icon: '🛏️', done: done.running_room, target: targets.running_room },
      { key: 'brake_van', label: 'Guard & Brake Van', icon: '🚃', done: done.brake_van, target: targets.brake_van }
    ];

    const allQuotaMet = metrics.every(m => m.done >= m.target);

    // For annual target tracker check
    let annualMinMet = true;
    if (selectedPeriod === 'annually' && targets.annual_min) {
      annualMinMet = done.total >= targets.annual_min;
    }

    return {
      grade,
      designation: selectedOfficerDesignation,
      done,
      targets,
      metrics,
      quotaMet: allQuotaMet && annualMinMet,
      annualMinMet
    };
  };

  const dashboardData = getSelectedOfficerDashboardData();

  // Excel Export
  const downloadExcel = () => {
    const aoa: any[][] = [
      ['SOUTH COAST RAILWAY - VSKP DIVISION'],
      [`${activeTab === 'STATIONS' ? 'Station & Cabin' : activeTab === 'GATES' ? 'Traffic LC Gate' : 'Other Asset'} Inspection Report (${statusFilter} status)`],
      [`Generated on: ${formatDateIST(new Date())}`],
      []
    ];

    // Add table headers
    if (activeTab === 'STATIONS') {
      aoa.push(['STATION / CABIN', 'Inspection Due Date', 'Inspection Done Date', 'Inspected By', 'Status']);
    } else if (activeTab === 'GATES') {
      aoa.push(['Traffic LC Gate No', 'Controlling Station', 'Inspection Due Date', 'Inspection Done Date', 'Inspected By', 'Status']);
    } else {
      aoa.push(['Inspection Unit', 'Section', 'Inspection Due Date', 'Inspection Done Date', 'Inspected By', 'Status']);
    }

    // Group assets
    const grouped = getGroupedAssets(filteredAssets);

    Object.keys(grouped).forEach(category => {
      // Add Category Subheader Row (spanning columns visually by prefixing or uppercase)
      if (activeTab === 'STATIONS') {
        aoa.push([`📁 ${category.toUpperCase()}`, '', '', '', '']);
      } else {
        aoa.push([`📁 ${category.toUpperCase()}`, '', '', '', '', '']);
      }

      grouped[category].forEach(a => {
        if (a.type === 'LC_GATE') {
          aoa.push([
            a.name,
            a.controlling_station || '',
            a.due_date ? formatDateIST(a.due_date) : '-',
            a.last_inspection_date ? formatDateIST(a.last_inspection_date) : '-',
            a.inspected_by ? `${a.inspected_by}${a.inspection_time ? ` (${a.inspection_time})` : ''}` : '-',
            a.status === 'DONE' ? '🟢 Completed' : '🟠 Pending'
          ]);
        } else if (activeTab === 'OTHERS') {
          aoa.push([
            a.name,
            getAssetSection(a.name, a.type),
            a.due_date ? formatDateIST(a.due_date) : '-',
            a.last_inspection_date ? formatDateIST(a.last_inspection_date) : '-',
            a.inspected_by ? `${a.inspected_by}${a.inspection_time ? ` (${a.inspection_time})` : ''}` : '-',
            a.status === 'DONE' ? '🟢 Completed' : '🟠 Pending'
          ]);
        } else {
          aoa.push([
            a.name,
            a.due_date ? formatDateIST(a.due_date) : '-',
            a.last_inspection_date ? formatDateIST(a.last_inspection_date) : '-',
            a.inspected_by ? `${a.inspected_by}${a.inspection_time ? ` (${a.inspection_time})` : ''}` : '-',
            a.status === 'DONE' ? '🟢 Completed' : '🟠 Pending'
          ]);
        }
      });
    });

    const worksheet = XLSX.utils.aoa_to_sheet(aoa);

    // Add Summary Row at the bottom
    const summaryIndex = aoa.length + 2;
    XLSX.utils.sheet_add_aoa(worksheet, [
      [],
      ['Total Completed:', filteredCounts.done],
      ['Total Pending:', filteredCounts.pending],
      [],
      [`STATUS UPDATED ON ${formatDateIST(new Date())}`],
      ['Asset Group', 'Total', 'Completed', 'Pending'],
      ['Stations', summary?.stations.total || 0, summary?.stations.done || 0, summary?.stations.pending || 0],
      ['Cabins', summary?.cabins.total || 0, summary?.cabins.done || 0, summary?.cabins.pending || 0],
      ['Traffic LC Gates', summary?.gates.total || 0, summary?.gates.done || 0, summary?.gates.pending || 0],
      ['Footplate', summary?.footplate.total || 0, summary?.footplate.done || 0, summary?.footplate.pending || 0],
      ['Crew Lobby', summary?.crew_lobby.total || 0, summary?.crew_lobby.done || 0, summary?.crew_lobby.pending || 0],
      ['Running Room', summary?.running_room.total || 0, summary?.running_room.done || 0, summary?.running_room.pending || 0],
      ['Guard & Brake Van', summary?.brake_van.total || 0, summary?.brake_van.done || 0, summary?.brake_van.pending || 0]
    ], { origin: `A${summaryIndex}` });

    // Auto-size columns dynamically
    const range = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
    const colWidths = [];
    for (let C = range.s.c; C <= range.e.c; ++C) {
      let maxWidth = 10;
      for (let R = range.s.r; R <= range.e.r; ++R) {
        const cell = worksheet[XLSX.utils.encode_cell({ r: R, c: C })];
        if (cell && cell.v) {
          maxWidth = Math.max(maxWidth, cell.v.toString().length + 3);
        }
      }
      colWidths.push({ wch: maxWidth });
    }
    worksheet['!cols'] = colWidths;

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Inspection Status");

    const filename = `${activeTab.toLowerCase()}_report_${statusFilter.toLowerCase()}.xlsx`;
    XLSX.writeFile(workbook, filename);
  };

  // PDF Export
  const downloadPDF = () => {
    const doc = new jsPDF();
    const todayStr = formatDateIST(new Date());
    const subTitle = activeTab === 'STATIONS'
      ? `Station & Cabin Inspection Report - ${statusFilter} Status`
      : activeTab === 'GATES'
        ? `Traffic LC Gate Inspection Report - ${statusFilter} Status`
        : `Other Asset Inspection Report - ${statusFilter} Status`;

    const pageWidth = doc.internal.pageSize.width || doc.internal.pageSize.getWidth();
    const centerX = pageWidth / 2;
    let startY = 32;

    // Draw header with pre-loaded logoBase64
    if (logoBase64) {
      doc.addImage(logoBase64, 'PNG', centerX - 8.25, 8, 16.5, 16.5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(17.6);
      doc.text("SOUTH COAST RAILWAY", centerX, 31, { align: 'center' });
      doc.setFontSize(13.2);
      doc.text("Visakhapatnam Division", centerX, 37.5, { align: 'center' });

      // Draw a professional box (badge) around the subtitle
      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      const textWidth = doc.getTextWidth(subTitle);
      const boxWidth = textWidth + 8;
      const boxHeight = 7;
      const boxX = centerX - (boxWidth / 2);
      const boxY = 42;

      doc.setFillColor(241, 245, 249); // slate-100 background
      doc.setDrawColor(203, 213, 225); // slate-300 border
      doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 1, 1, 'FD'); // fill and stroke rounded rect

      doc.setTextColor(51, 65, 85); // slate-700
      doc.text(subTitle, centerX, boxY + 5, { align: 'center' });
      doc.setTextColor(0, 0, 0); // reset

      startY = 54;
    } else {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(19.8);
      doc.text("SOUTH COAST RAILWAY", centerX, 16, { align: 'center' });
      doc.setFontSize(15.4);
      doc.text("Visakhapatnam Division", centerX, 24.5, { align: 'center' });

      // Draw a professional box (badge) around the subtitle
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      const textWidth = doc.getTextWidth(subTitle);
      const boxWidth = textWidth + 8;
      const boxHeight = 8;
      const boxX = centerX - (boxWidth / 2);
      const boxY = 29;

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 1, 1, 'FD');

      doc.setTextColor(51, 65, 85);
      doc.text(subTitle, centerX, boxY + 5.5, { align: 'center' });
      doc.setTextColor(0, 0, 0);

      startY = 41;
    }

    // Table configurations (separate columns for Inspected By and Status)
    let headers: string[] = [];
    let rows: any[] = [];

    if (activeTab === 'STATIONS') {
      headers = ['STATION / CABIN', 'DUE DATE', 'DONE DATE', 'INSPECTED BY', 'STATUS'];
      const grouped = getGroupedAssets(filteredAssets);
      Object.keys(grouped).forEach(category => {
        rows.push([`_SUBHEADER_${category.toUpperCase()}`, '', '', '', '']);
        grouped[category].forEach(a => {
          rows.push([
            a.name,
            a.due_date ? formatDateIST(a.due_date) : '-',
            a.last_inspection_date ? formatDateIST(a.last_inspection_date) : '-',
            a.inspected_by ? `${a.inspected_by}${a.inspection_time ? ` (${a.inspection_time})` : ''}` : '-',
            a.status === 'DONE' ? 'Completed' : 'Pending'
          ]);
        });
      });
    } else if (activeTab === 'GATES') {
      headers = ['LC GATE NO', 'CONTROLLING STATION', 'DUE DATE', 'DONE DATE', 'INSPECTED BY', 'STATUS'];
      const grouped = getGroupedAssets(filteredAssets);
      Object.keys(grouped).forEach(category => {
        rows.push([`_SUBHEADER_${category.toUpperCase()}`, '', '', '', '', '']);
        grouped[category].forEach(a => {
          rows.push([
            a.name,
            a.controlling_station || '',
            a.due_date ? formatDateIST(a.due_date) : '-',
            a.last_inspection_date ? formatDateIST(a.last_inspection_date) : '-',
            a.inspected_by ? `${a.inspected_by}${a.inspection_time ? ` (${a.inspection_time})` : ''}` : '-',
            a.status === 'DONE' ? 'Completed' : 'Pending'
          ]);
        });
      });
    } else {
      // OTHERS tab
      headers = ['INSPECTION UNIT', 'SECTION', 'DUE DATE', 'DONE DATE', 'INSPECTED BY', 'STATUS'];
      const grouped = getGroupedAssets(filteredAssets);
      Object.keys(grouped).forEach(category => {
        rows.push([`_SUBHEADER_${category.toUpperCase()}`, '', '', '', '', '']);
        grouped[category].forEach(a => {
          rows.push([
            a.name,
            getAssetSection(a.name, a.type),
            a.due_date ? formatDateIST(a.due_date) : '-',
            a.last_inspection_date ? formatDateIST(a.last_inspection_date) : '-',
            a.inspected_by ? `${a.inspected_by}${a.inspection_time ? ` (${a.inspection_time})` : ''}` : '-',
            a.status === 'DONE' ? 'Completed' : 'Pending'
          ]);
        });
      });
    }

    autoTable(doc, {
      startY: startY,
      head: [headers],
      body: rows,
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59] },
      styles: { fontSize: 9 },
      didParseCell: function (data) {
        if (data.section === 'body') {
          const rawRow = data.row.raw as any;
          const isSubheader = rawRow && rawRow[0]?.toString().startsWith('_SUBHEADER_');
          if (isSubheader) {
            if (data.column.index === 0 && data.cell.text && data.cell.text[0]) {
              data.cell.text[0] = data.cell.text[0].replace('_SUBHEADER_', '');
            }
            data.cell.styles.fillColor = [226, 232, 240]; // Light gray background
            data.cell.styles.textColor = [15, 23, 42]; // Dark text
            data.cell.styles.fontStyle = 'bold';
          } else {
            const val = data.cell.text[0];
            if (val === 'Completed') {
              data.cell.styles.textColor = [16, 124, 65]; // Green color
              data.cell.styles.fontStyle = 'bold';
            } else if (val === 'Pending') {
              data.cell.styles.textColor = [237, 125, 49]; // Orange color
              data.cell.styles.fontStyle = 'bold';
            }
          }
        }
      }
    });

    // Summary table on a new page as requested
    doc.addPage();
    const finalY = 20;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(`STATUS UPDATED ON ${todayStr}`, 14, finalY);

    const summaryHeaders = ['', 'Total', 'Completed', 'Pending'];
    const summaryRows = [
      ['Stations', summary?.stations.total || 0, summary?.stations.done || 0, summary?.stations.pending || 0],
      ['Cabins', summary?.cabins.total || 0, summary?.cabins.done || 0, summary?.cabins.pending || 0],
      ['Traffic LC Gates', summary?.gates.total || 0, summary?.gates.done || 0, summary?.gates.pending || 0],
      ['Footplate', summary?.footplate.total || 0, summary?.footplate.done || 0, summary?.footplate.pending || 0],
      ['Crew Lobby', summary?.crew_lobby.total || 0, summary?.crew_lobby.done || 0, summary?.crew_lobby.pending || 0],
      ['Running Room', summary?.running_room.total || 0, summary?.running_room.done || 0, summary?.running_room.pending || 0],
      ['Guard & Brake Van', summary?.brake_van.total || 0, summary?.brake_van.done || 0, summary?.brake_van.pending || 0]
    ];

    autoTable(doc, {
      startY: finalY + 4,
      head: [summaryHeaders],
      body: summaryRows,
      theme: 'grid',
      headStyles: { fillColor: [47, 55, 70] },
      styles: { halign: 'center', fontSize: 10 },
      didParseCell: function (data) {
        if (data.section === 'body') {
          if (data.column.index === 2) {
            data.cell.styles.textColor = [16, 124, 65];
          } else if (data.column.index === 3) {
            data.cell.styles.textColor = [237, 125, 49];
          }
        }
      }
    });

    const filename = `${activeTab.toLowerCase()}_report_${statusFilter.toLowerCase()}.pdf`;
    doc.save(filename);
  };

  // Consolidated PDF Export (Both Station/Cabins, LC Gates and Others)
  const downloadConsolidatedPDF = () => {
    const doc = new jsPDF();
    const todayStr = formatDateIST(new Date());

    // Filter Stations & Cabins
    const stationsAssets = assets.filter(a => {
      if (a.type !== 'STATION' && a.type !== 'CABIN') return false;
      if (statusFilter === 'PENDING' && a.status !== 'PENDING') return false;
      if (statusFilter === 'DONE' && a.status !== 'DONE') return false;
      if (searchQuery.trim() !== '') {
        const query = searchQuery.toLowerCase();
        const matchesName = a.name.toLowerCase().includes(query);
        const matchesOfficer = a.inspected_by?.toLowerCase().includes(query) || false;
        const matchesControlling = a.controlling_station?.toLowerCase().includes(query) || false;
        const matchesCategory = a.category.toLowerCase().includes(query);
        return matchesName || matchesOfficer || matchesControlling || matchesCategory;
      }
      return true;
    });

    // Filter LC Gates
    const gatesAssets = assets.filter(a => {
      if (a.type !== 'LC_GATE') return false;
      if (statusFilter === 'PENDING' && a.status !== 'PENDING') return false;
      if (statusFilter === 'DONE' && a.status !== 'DONE') return false;
      if (searchQuery.trim() !== '') {
        const query = searchQuery.toLowerCase();
        const matchesName = a.name.toLowerCase().includes(query);
        const matchesOfficer = a.inspected_by?.toLowerCase().includes(query) || false;
        const matchesControlling = a.controlling_station?.toLowerCase().includes(query) || false;
        const matchesCategory = a.category.toLowerCase().includes(query);
        return matchesName || matchesOfficer || matchesControlling || matchesCategory;
      }
      return true;
    });

    // Filter Others
    const othersAssets = assets.filter(a => {
      if (!['FOOTPLATE', 'CREW_LOBBY', 'RUNNING_ROOM', 'BRAKE_VAN'].includes(a.type)) return false;
      if (statusFilter === 'PENDING' && a.status !== 'PENDING') return false;
      if (statusFilter === 'DONE' && a.status !== 'DONE') return false;
      if (searchQuery.trim() !== '') {
        const query = searchQuery.toLowerCase();
        const matchesName = a.name.toLowerCase().includes(query);
        const matchesOfficer = a.inspected_by?.toLowerCase().includes(query) || false;
        const matchesControlling = a.controlling_station?.toLowerCase().includes(query) || false;
        const matchesCategory = a.category.toLowerCase().includes(query);
        return matchesName || matchesOfficer || matchesControlling || matchesCategory;
      }
      return true;
    });

    const pageWidth = doc.internal.pageSize.width || doc.internal.pageSize.getWidth();
    const centerX = pageWidth / 2;

    // Page 1: Stations & Cabins Report
    const stationsTitle = `Station & Cabin Inspection Report - ${statusFilter} Status`;
    let startY = 32;

    if (logoBase64) {
      doc.addImage(logoBase64, 'PNG', centerX - 8.25, 8, 16.5, 16.5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(17.6);
      doc.text("SOUTH COAST RAILWAY", centerX, 31, { align: 'center' });
      doc.setFontSize(13.2);
      doc.text("Visakhapatnam Division", centerX, 37.5, { align: 'center' });

      // Draw a professional box (badge) around the subtitle
      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      const textWidth = doc.getTextWidth(stationsTitle);
      const boxWidth = textWidth + 8;
      const boxHeight = 7;
      const boxX = centerX - (boxWidth / 2);
      const boxY = 42;

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 1, 1, 'FD');

      doc.setTextColor(51, 65, 85);
      doc.text(stationsTitle, centerX, boxY + 5, { align: 'center' });
      doc.setTextColor(0, 0, 0);

      startY = 54;
    } else {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(19.8);
      doc.text("SOUTH COAST RAILWAY", centerX, 16, { align: 'center' });
      doc.setFontSize(15.4);
      doc.text("Visakhapatnam Division", centerX, 24.5, { align: 'center' });

      // Draw a professional box (badge) around the subtitle
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      const textWidth = doc.getTextWidth(stationsTitle);
      const boxWidth = textWidth + 8;
      const boxHeight = 8;
      const boxX = centerX - (boxWidth / 2);
      const boxY = 29;

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 1, 1, 'FD');

      doc.setTextColor(51, 65, 85);
      doc.text(stationsTitle, centerX, boxY + 5.5, { align: 'center' });
      doc.setTextColor(0, 0, 0);

      startY = 41;
    }

    const stationsHeaders = ['STATION / CABIN', 'DUE DATE', 'DONE DATE', 'INSPECTED BY', 'STATUS'];
    const stationsRows: any[] = [];
    const stationsGrouped = getGroupedAssets(stationsAssets);
    Object.keys(stationsGrouped).forEach(category => {
      stationsRows.push([`_SUBHEADER_${category.toUpperCase()}`, '', '', '', '']);
      stationsGrouped[category].forEach(a => {
        stationsRows.push([
          a.name,
          a.due_date ? formatDateIST(a.due_date) : '-',
          a.last_inspection_date ? formatDateIST(a.last_inspection_date) : '-',
          a.inspected_by ? `${a.inspected_by}${a.inspection_time ? ` (${a.inspection_time})` : ''}` : '-',
          a.status === 'DONE' ? 'Completed' : 'Pending'
        ]);
      });
    });

    autoTable(doc, {
      startY: startY,
      head: [stationsHeaders],
      body: stationsRows,
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59] },
      styles: { fontSize: 9 },
      didParseCell: function (data) {
        if (data.section === 'body') {
          const rawRow = data.row.raw as any;
          const isSubheader = rawRow && rawRow[0]?.toString().startsWith('_SUBHEADER_');
          if (isSubheader) {
            if (data.column.index === 0 && data.cell.text && data.cell.text[0]) {
              data.cell.text[0] = data.cell.text[0].replace('_SUBHEADER_', '');
            }
            data.cell.styles.fillColor = [226, 232, 240];
            data.cell.styles.textColor = [15, 23, 42];
            data.cell.styles.fontStyle = 'bold';
          } else {
            const val = data.cell.text[0];
            if (val === 'Completed') {
              data.cell.styles.textColor = [16, 124, 65];
              data.cell.styles.fontStyle = 'bold';
            } else if (val === 'Pending') {
              data.cell.styles.textColor = [237, 125, 49];
              data.cell.styles.fontStyle = 'bold';
            }
          }
        }
      }
    });

    // Page 2: Traffic LC Gates Report
    doc.addPage();
    const gatesTitle = `Traffic LC Gate Inspection Report - ${statusFilter} Status`;
    let startY2 = 32;

    if (logoBase64) {
      doc.addImage(logoBase64, 'PNG', centerX - 8.25, 8, 16.5, 16.5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(17.6);
      doc.text("SOUTH COAST RAILWAY", centerX, 31, { align: 'center' });
      doc.setFontSize(13.2);
      doc.text("Visakhapatnam Division", centerX, 37.5, { align: 'center' });

      // Draw a professional box (badge) around the subtitle
      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      const textWidth = doc.getTextWidth(gatesTitle);
      const boxWidth = textWidth + 8;
      const boxHeight = 7;
      const boxX = centerX - (boxWidth / 2);
      const boxY = 42;

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 1, 1, 'FD');

      doc.setTextColor(51, 65, 85);
      doc.text(gatesTitle, centerX, boxY + 5, { align: 'center' });
      doc.setTextColor(0, 0, 0);

      startY2 = 54;
    } else {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(19.8);
      doc.text("SOUTH COAST RAILWAY", centerX, 16, { align: 'center' });
      doc.setFontSize(15.4);
      doc.text("Visakhapatnam Division", centerX, 24.5, { align: 'center' });

      // Draw a professional box (badge) around the subtitle
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      const textWidth = doc.getTextWidth(gatesTitle);
      const boxWidth = textWidth + 8;
      const boxHeight = 8;
      const boxX = centerX - (boxWidth / 2);
      const boxY = 29;

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 1, 1, 'FD');

      doc.setTextColor(51, 65, 85);
      doc.text(gatesTitle, centerX, boxY + 5.5, { align: 'center' });
      doc.setTextColor(0, 0, 0);

      startY2 = 41;
    }

    const gatesHeaders = ['LC GATE NO', 'CONTROLLING STATION', 'DUE DATE', 'DONE DATE', 'INSPECTED BY', 'STATUS'];
    const gatesRows: any[] = [];
    const gatesGrouped = getGroupedAssets(gatesAssets);
    Object.keys(gatesGrouped).forEach(category => {
      gatesRows.push([`_SUBHEADER_${category.toUpperCase()}`, '', '', '', '', '']);
      gatesGrouped[category].forEach(a => {
        gatesRows.push([
          a.name,
          a.controlling_station || '',
          a.due_date ? formatDateIST(a.due_date) : '-',
          a.last_inspection_date ? formatDateIST(a.last_inspection_date) : '-',
          a.inspected_by ? `${a.inspected_by}${a.inspection_time ? ` (${a.inspection_time})` : ''}` : '-',
          a.status === 'DONE' ? 'Completed' : 'Pending'
        ]);
      });
    });

    autoTable(doc, {
      startY: startY2,
      head: [gatesHeaders],
      body: gatesRows,
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59] },
      styles: { fontSize: 9 },
      didParseCell: function (data) {
        if (data.section === 'body') {
          const rawRow = data.row.raw as any;
          const isSubheader = rawRow && rawRow[0]?.toString().startsWith('_SUBHEADER_');
          if (isSubheader) {
            if (data.column.index === 0 && data.cell.text && data.cell.text[0]) {
              data.cell.text[0] = data.cell.text[0].replace('_SUBHEADER_', '');
            }
            data.cell.styles.fillColor = [226, 232, 240];
            data.cell.styles.textColor = [15, 23, 42];
            data.cell.styles.fontStyle = 'bold';
          } else {
            const val = data.cell.text[0];
            if (val === 'Completed') {
              data.cell.styles.textColor = [16, 124, 65];
              data.cell.styles.fontStyle = 'bold';
            } else if (val === 'Pending') {
              data.cell.styles.textColor = [237, 125, 49];
              data.cell.styles.fontStyle = 'bold';
            }
          }
        }
      }
    });

    // Page 3: Other Inspections Report
    doc.addPage();
    const othersTitle = `Other Asset Inspection Report - ${statusFilter} Status`;
    let startY3 = 32;

    if (logoBase64) {
      doc.addImage(logoBase64, 'PNG', centerX - 8.25, 8, 16.5, 16.5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(17.6);
      doc.text("SOUTH COAST RAILWAY", centerX, 31, { align: 'center' });
      doc.setFontSize(13.2);
      doc.text("Visakhapatnam Division", centerX, 37.5, { align: 'center' });

      // Draw a professional box (badge) around the subtitle
      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      const textWidth = doc.getTextWidth(othersTitle);
      const boxWidth = textWidth + 8;
      const boxHeight = 7;
      const boxX = centerX - (boxWidth / 2);
      const boxY = 42;

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 1, 1, 'FD');

      doc.setTextColor(51, 65, 85);
      doc.text(othersTitle, centerX, boxY + 5, { align: 'center' });
      doc.setTextColor(0, 0, 0);

      startY3 = 54;
    } else {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(19.8);
      doc.text("SOUTH COAST RAILWAY", centerX, 16, { align: 'center' });
      doc.setFontSize(15.4);
      doc.text("Visakhapatnam Division", centerX, 24.5, { align: 'center' });

      // Draw a professional box (badge) around the subtitle
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      const textWidth = doc.getTextWidth(othersTitle);
      const boxWidth = textWidth + 8;
      const boxHeight = 8;
      const boxX = centerX - (boxWidth / 2);
      const boxY = 29;

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 1, 1, 'FD');

      doc.setTextColor(51, 65, 85);
      doc.text(othersTitle, centerX, boxY + 5.5, { align: 'center' });
      doc.setTextColor(0, 0, 0);

      startY3 = 41;
    }

    const othersHeaders = ['INSPECTION UNIT', 'SECTION', 'DUE DATE', 'DONE DATE', 'INSPECTED BY', 'STATUS'];
    const othersRows: any[] = [];
    const othersGrouped = getGroupedAssets(othersAssets);
    Object.keys(othersGrouped).forEach(category => {
      othersRows.push([`_SUBHEADER_${category.toUpperCase()}`, '', '', '', '', '']);
      othersGrouped[category].forEach(a => {
        othersRows.push([
          a.name,
          getAssetSection(a.name, a.type),
          a.due_date ? formatDateIST(a.due_date) : '-',
          a.last_inspection_date ? formatDateIST(a.last_inspection_date) : '-',
          a.inspected_by ? `${a.inspected_by}${a.inspection_time ? ` (${a.inspection_time})` : ''}` : '-',
          a.status === 'DONE' ? 'Completed' : 'Pending'
        ]);
      });
    });

    autoTable(doc, {
      startY: startY3,
      head: [othersHeaders],
      body: othersRows,
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59] },
      styles: { fontSize: 9 },
      didParseCell: function (data) {
        if (data.section === 'body') {
          const rawRow = data.row.raw as any;
          const isSubheader = rawRow && rawRow[0]?.toString().startsWith('_SUBHEADER_');
          if (isSubheader) {
            if (data.column.index === 0 && data.cell.text && data.cell.text[0]) {
              data.cell.text[0] = data.cell.text[0].replace('_SUBHEADER_', '');
            }
            data.cell.styles.fillColor = [226, 232, 240];
            data.cell.styles.textColor = [15, 23, 42];
            data.cell.styles.fontStyle = 'bold';
          } else {
            const val = data.cell.text[0];
            if (val === 'Completed') {
              data.cell.styles.textColor = [16, 124, 65];
              data.cell.styles.fontStyle = 'bold';
            } else if (val === 'Pending') {
              data.cell.styles.textColor = [237, 125, 49];
              data.cell.styles.fontStyle = 'bold';
            }
          }
        }
      }
    });

    // Consolidated summary table on a new page as requested
    doc.addPage();
    const finalY = 20;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(`CONSOLIDATED STATUS UPDATED ON ${todayStr}`, 14, finalY);

    const summaryHeaders = ['', 'Total', 'Completed', 'Pending'];
    const summaryRows = [
      ['Stations', summary?.stations.total || 0, summary?.stations.done || 0, summary?.stations.pending || 0],
      ['Cabins', summary?.cabins.total || 0, summary?.cabins.done || 0, summary?.cabins.pending || 0],
      ['Traffic LC Gates', summary?.gates.total || 0, summary?.gates.done || 0, summary?.gates.pending || 0],
      ['Footplate', summary?.footplate.total || 0, summary?.footplate.done || 0, summary?.footplate.pending || 0],
      ['Crew Lobby', summary?.crew_lobby.total || 0, summary?.crew_lobby.done || 0, summary?.crew_lobby.pending || 0],
      ['Running Room', summary?.running_room.total || 0, summary?.running_room.done || 0, summary?.running_room.pending || 0],
      ['Guard & Brake Van', summary?.brake_van.total || 0, summary?.brake_van.done || 0, summary?.brake_van.pending || 0]
    ];

    autoTable(doc, {
      startY: finalY + 4,
      head: [summaryHeaders],
      body: summaryRows,
      theme: 'grid',
      headStyles: { fillColor: [47, 55, 70] },
      styles: { halign: 'center', fontSize: 10 },
      didParseCell: function (data) {
        if (data.section === 'body') {
          if (data.column.index === 2) {
            data.cell.styles.textColor = [16, 124, 65];
          } else if (data.column.index === 3) {
            data.cell.styles.textColor = [237, 125, 49];
          }
        }
      }
    });

    doc.save(`consolidated_inspection_report_${statusFilter.toLowerCase()}.pdf`);
  };

  // Excel Export for Officers Performance
  const downloadOfficerExcel = () => {
    // Monthly Breakdown Jan-Dec
    const monthlyExport = officerBreakdownData.map(o => {
      const total = o.jan + o.feb + o.mar + o.apr + o.may + o.jun + o.jul + o.aug + o.sep + o.oct + o.nov + o.dec;
      return {
        'Designation': o.designation,
        'Grade': o.grade === 'JA_GRADE' ? 'JAG' : o.grade === 'SR_SCALE' ? 'SS' : 'JS',
        'Jan': o.jan || '-',
        'Feb': o.feb || '-',
        'Mar': o.mar || '-',
        'Apr': o.apr || '-',
        'May': o.may || '-',
        'Jun': o.jun || '-',
        'Jul': o.jul || '-',
        'Aug': o.aug || '-',
        'Sep': o.sep || '-',
        'Oct': o.oct || '-',
        'Nov': o.nov || '-',
        'Dec': o.dec || '-',
        'Total': total || '-'
      };
    });

    const wsMonthly = XLSX.utils.aoa_to_sheet([
      ['SOUTH COAST RAILWAY - VSKP DIVISION'],
      [`Officer Monthly Inspections Breakdown (Jan-Dec) - Year ${selectedYear}`],
      [`Generated on: ${formatDateIST(new Date())}`],
      []
    ]);
    XLSX.utils.sheet_add_json(wsMonthly, monthlyExport, { origin: "A5" });

    // Monthly Quota Progress
    const quotaExport = officerMonthlyData.map(o => ({
      'Designation': o.designation,
      'Grade': o.grade === 'JA_GRADE' ? 'JAG' : o.grade === 'SR_SCALE' ? 'SS' : 'JS',
      'Stn Day': o.station_day_met ? `🟢 ${o.station_day_done} / ${o.station_day_quota} (Met)` : `🟠 ${o.station_day_done} / ${o.station_day_quota} (Pending)`,
      'Stn Night': o.station_night_met ? `🟢 ${o.station_night_done} / ${o.station_night_quota} (Met)` : `🟠 ${o.station_night_done} / ${o.station_night_quota} (Pending)`,
      'LC Gates': o.lc_gates_met ? `🟢 ${o.lc_gates_done} / ${o.lc_gates_quota} (Met)` : `🟠 ${o.lc_gates_done} / ${o.lc_gates_quota} (Pending)`,
      'Footplate': o.footplate_met ? `🟢 ${o.footplate_done} / ${o.footplate_quota} (Met)` : `🟠 ${o.footplate_done} / ${o.footplate_quota} (Pending)`,
      'Crew Lobby (Qtr)': o.crew_lobby_met ? `🟢 ${o.crew_lobby_quarter_done} / ${o.crew_lobby_quota} (Met)` : `🟠 ${o.crew_lobby_quarter_done} / ${o.crew_lobby_quota} (Pending)`,
      'Running Room (Qtr)': o.running_room_met ? `🟢 ${o.running_room_quarter_done} / ${o.running_room_quota} (Met)` : `🟠 ${o.running_room_quarter_done} / ${o.running_room_quota} (Pending)`,
      'Brake Van': o.brake_van_met ? `🟢 ${o.brake_van_done} / ${o.brake_van_quota} (Met)` : `🟠 ${o.brake_van_done} / ${o.brake_van_quota} (Pending)`,
      'Overall Status': o.quota_met ? '🟢 Quota Met' : '🟠 Quota Pending'
    }));

    const monthName = new Date(selectedYear, selectedMonth - 1).toLocaleString('default', { month: 'long' });
    const wsQuota = XLSX.utils.aoa_to_sheet([
      ['SOUTH COAST RAILWAY - VSKP DIVISION'],
      [`Officer Quota Progress Board - ${monthName} ${selectedYear}`],
      [`Generated on: ${formatDateIST(new Date())}`],
      []
    ]);
    XLSX.utils.sheet_add_json(wsQuota, quotaExport, { origin: "A5" });

    // Auto-size columns helper
    const autoSizeCols = (ws: any) => {
      const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
      const colWidths = [];
      for (let C = range.s.c; C <= range.e.c; ++C) {
        let maxWidth = 10;
        for (let R = range.s.r; R <= range.e.r; ++R) {
          const cell = ws[XLSX.utils.encode_cell({ r: R, c: C })];
          if (cell && cell.v) {
            maxWidth = Math.max(maxWidth, cell.v.toString().length + 3);
          }
        }
        colWidths.push({ wch: maxWidth });
      }
      ws['!cols'] = colWidths;
    };

    autoSizeCols(wsMonthly);
    autoSizeCols(wsQuota);

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, wsMonthly, "Monthly Breakdown (Jan-Dec)");
    XLSX.utils.book_append_sheet(workbook, wsQuota, `Quota Progress (${new Date(selectedYear, selectedMonth - 1).toLocaleString('default', { month: 'short' })})`);

    XLSX.writeFile(workbook, `officer_inspections_${selectedYear}.xlsx`);
  };

  // PDF Export for Officers Performance
  const downloadOfficerPDF = () => {
    const doc = new jsPDF('landscape');
    const pageWidth = doc.internal.pageSize.width || doc.internal.pageSize.getWidth();
    const centerX = pageWidth / 2;
    let startY = 32;

    // Page 1 Header with Logo
    const p1Title = `Officer Monthly Inspections Breakdown (Jan-Dec) - Year ${selectedYear}`;
    if (logoBase64) {
      doc.addImage(logoBase64, 'PNG', centerX - 8.25, 8, 16.5, 16.5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(17.6);
      doc.text("SOUTH COAST RAILWAY", centerX, 31, { align: 'center' });
      doc.setFontSize(13.2);
      doc.text("Visakhapatnam Division", centerX, 37.5, { align: 'center' });

      // Draw a professional box (badge) around the subtitle
      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      const textWidth = doc.getTextWidth(p1Title);
      const boxWidth = textWidth + 8;
      const boxHeight = 7;
      const boxX = centerX - (boxWidth / 2);
      const boxY = 42;

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 1, 1, 'FD');

      doc.setTextColor(51, 65, 85);
      doc.text(p1Title, centerX, boxY + 5, { align: 'center' });
      doc.setTextColor(0, 0, 0);

      startY = 54;
    } else {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(19.8);
      doc.text("SOUTH COAST RAILWAY", centerX, 16, { align: 'center' });
      doc.setFontSize(15.4);
      doc.text("Visakhapatnam Division", centerX, 24.5, { align: 'center' });

      // Draw a professional box (badge) around the subtitle
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      const textWidth = doc.getTextWidth(p1Title);
      const boxWidth = textWidth + 8;
      const boxHeight = 8;
      const boxX = centerX - (boxWidth / 2);
      const boxY = 29;

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 1, 1, 'FD');

      doc.setTextColor(51, 65, 85);
      doc.text(p1Title, centerX, boxY + 5.5, { align: 'center' });
      doc.setTextColor(0, 0, 0);

      startY = 41;
    }

    const monthlyHeaders = ['DESIGNATION', 'GRADE', 'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC', 'TOTAL'];
    const monthlyRows = officerBreakdownData.map(o => {
      const total = o.jan + o.feb + o.mar + o.apr + o.may + o.jun + o.jul + o.aug + o.sep + o.oct + o.nov + o.dec;
      return [
        o.designation,
        o.grade === 'JA_GRADE' ? 'JAG' : o.grade === 'SR_SCALE' ? 'SS' : 'JS',
        o.jan || '-',
        o.feb || '-',
        o.mar || '-',
        o.apr || '-',
        o.may || '-',
        o.jun || '-',
        o.jul || '-',
        o.aug || '-',
        o.sep || '-',
        o.oct || '-',
        o.nov || '-',
        o.dec || '-',
        total || '-'
      ];
    });

    autoTable(doc, {
      startY: startY,
      head: [monthlyHeaders],
      body: monthlyRows,
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59] },
      styles: { fontSize: 8, halign: 'center' },
      columnStyles: { 0: { halign: 'left' }, 1: { halign: 'left' } }
    });

    // Page 2: Monthly Quota Progress Board Table
    doc.addPage();
    const monthName = new Date(selectedYear, selectedMonth - 1).toLocaleString('default', { month: 'long' });
    const p2Title = `Officer Quota Progress Board - ${monthName} ${selectedYear}`;
    let startY2 = 32;

    // Page 2 Header with Logo
    if (logoBase64) {
      doc.addImage(logoBase64, 'PNG', centerX - 8.25, 8, 16.5, 16.5);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(17.6);
      doc.text("SOUTH COAST RAILWAY", centerX, 31, { align: 'center' });
      doc.setFontSize(13.2);
      doc.text("Visakhapatnam Division", centerX, 37.5, { align: 'center' });

      // Draw a professional box (badge) around the subtitle
      doc.setFontSize(10);
      doc.setFont("helvetica", "bold");
      const textWidth = doc.getTextWidth(p2Title);
      const boxWidth = textWidth + 8;
      const boxHeight = 7;
      const boxX = centerX - (boxWidth / 2);
      const boxY = 42;

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 1, 1, 'FD');

      doc.setTextColor(51, 65, 85);
      doc.text(p2Title, centerX, boxY + 5, { align: 'center' });
      doc.setTextColor(0, 0, 0);

      startY2 = 54;
    } else {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(19.8);
      doc.text("SOUTH COAST RAILWAY", centerX, 16, { align: 'center' });
      doc.setFontSize(15.4);
      doc.text("Visakhapatnam Division", centerX, 24.5, { align: 'center' });

      // Draw a professional box (badge) around the subtitle
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      const textWidth = doc.getTextWidth(p2Title);
      const boxWidth = textWidth + 8;
      const boxHeight = 8;
      const boxX = centerX - (boxWidth / 2);
      const boxY = 29;

      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(boxX, boxY, boxWidth, boxHeight, 1, 1, 'FD');

      doc.setTextColor(51, 65, 85);
      doc.text(p2Title, centerX, boxY + 5.5, { align: 'center' });
      doc.setTextColor(0, 0, 0);

      startY2 = 41;
    }

    const quotaHeaders = ['DESIGNATION', 'GRADE', 'STN DAY', 'STN NIGHT', 'LC GATES', 'FOOTPLATE', 'CREW LOBBY (QTR)', 'RUNNING ROOM (QTR)', 'BRAKE VAN', 'OVERALL STATUS'];
    const quotaRows = officerMonthlyData.map(o => [
      o.designation,
      o.grade === 'JA_GRADE' ? 'JAG' : o.grade === 'SR_SCALE' ? 'SS' : 'JS',
      `${o.station_day_done} / ${o.station_day_quota}`,
      `${o.station_night_done} / ${o.station_night_quota}`,
      `${o.lc_gates_done} / ${o.lc_gates_quota}`,
      `${o.footplate_done} / ${o.footplate_quota}`,
      `${o.crew_lobby_quarter_done} / ${o.crew_lobby_quota}`,
      `${o.running_room_quarter_done} / ${o.running_room_quota}`,
      `${o.brake_van_done} / ${o.brake_van_quota}`,
      o.quota_met ? 'Quota Met' : 'Quota Pending'
    ]);

    autoTable(doc, {
      startY: startY2,
      head: [quotaHeaders],
      body: quotaRows,
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59] },
      styles: { fontSize: 10, halign: 'center' },
      columnStyles: { 0: { halign: 'left' }, 1: { halign: 'left' } },
      didParseCell: function (data) {
        if (data.section === 'body') {
          if (data.column.index === 9) {
            const val = data.cell.text[0];
            if (val === 'Quota Met') {
              data.cell.styles.textColor = [16, 124, 65]; // Green
              data.cell.styles.fontStyle = 'bold';
            } else {
              data.cell.styles.textColor = [237, 125, 49]; // Orange
              data.cell.styles.fontStyle = 'bold';
            }
          }
        }
      }
    });

    doc.save(`officer_inspections_report_${selectedYear}.pdf`);
  };

  return (
    <div className="app-container">
      {/* App Header */}
      <header className="app-header">
        <div className="brand-section" style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '1.25rem' }}>
          <img src="/ir.png" alt="SCoR Indian Railways Logo" style={{ height: '60px', width: 'auto', objectFit: 'contain', flexShrink: 0 }} />
          <div>
            <h1 className="brand-title">South Coast Railway - Visakhapatnam Division</h1>
            <h4 className="brand-subtitle" style={{ fontStyle: 'normal', margin: '0.25rem 0 0 0', fontSize: '0.99rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Operating Officer Inspections</h4>
          </div>
        </div>

        <nav className="nav-section">
          <button
            className={`nav-btn ${activeView === 'DASHBOARD' ? 'active' : ''}`}
            onClick={() => setActiveView('DASHBOARD')}
          >
            Dashboard
          </button>
          <button
            className={`nav-btn ${activeView === 'OFFICERS' ? 'active' : ''}`}
            onClick={() => setActiveView('OFFICERS')}
          >
            Officer Quotas
          </button>
          <button
            className="nav-btn"
            onClick={handleLogout}
            title="Sign out"
            style={{ color: 'var(--danger)', borderLeft: '1px solid var(--border-color)', paddingLeft: '0.75rem', marginLeft: '0.25rem' }}
          >
            Sign Out
          </button>
        </nav>
      </header>

      {activeView === 'DASHBOARD' ? (
        <>
          {/* Summary Cards Grid */}
          <div className="summary-grid">
            <div className="summary-card stations" style={{ background: 'linear-gradient(135deg, hsla(217,91%,14%,0.95) 0%, hsla(217,70%,9%,0.9) 100%)', borderColor: 'hsla(217,91%,60%,0.3)' }} onClick={() => handleCardClick('STATIONS', 'STATION')}>
              <div className="card-header">
                <span className="card-title">Stations</span>
                <span className="card-icon">
                  <img src="/station.png" alt="Station" className="icon-img icon-invert-dark" />
                </span>
              </div>
              <div className="card-stats">
                <span className="stat-value">{summary?.stations.total || 0}</span>
                <span className="stat-subtext">Total Stations</span>
              </div>
              <div className="card-breakdown">
                <div className="breakdown-item">
                  <span className="breakdown-label">Completed</span>
                  <span className="breakdown-value done">{summary?.stations.done || 0}</span>
                </div>
                <div className="breakdown-item">
                  <span className="breakdown-label">Pending</span>
                  <span className="breakdown-value pending">{summary?.stations.pending || 0}</span>
                </div>
              </div>
            </div>

            <div className="summary-card cabins" style={{ background: 'linear-gradient(135deg, hsla(280,80%,14%,0.95) 0%, hsla(280,60%,9%,0.9) 100%)', borderColor: 'hsla(280,80%,60%,0.3)' }} onClick={() => handleCardClick('STATIONS', 'CABIN')}>
              <div className="card-header">
                <span className="card-title">Cabins</span>
                <span className="card-icon">
                  <img src="/cabin.png" alt="Cabin" className="icon-img icon-invert-dark" />
                </span>
              </div>
              <div className="card-stats">
                <span className="stat-value">{summary?.cabins.total || 0}</span>
                <span className="stat-subtext">Total Cabins</span>
              </div>
              <div className="card-breakdown">
                <div className="breakdown-item">
                  <span className="breakdown-label">Completed</span>
                  <span className="breakdown-value done">{summary?.cabins.done || 0}</span>
                </div>
                <div className="breakdown-item">
                  <span className="breakdown-label">Pending</span>
                  <span className="breakdown-value pending">{summary?.cabins.pending || 0}</span>
                </div>
              </div>
            </div>

            <div className="summary-card gates" style={{ background: 'linear-gradient(135deg, hsla(190,80%,12%,0.95) 0%, hsla(190,60%,8%,0.9) 100%)', borderColor: 'hsla(190,80%,50%,0.3)' }} onClick={() => handleCardClick('GATES', 'LC_GATE')}>
              <div className="card-header">
                <span className="card-title">Traffic LC Gates</span>
                <span className="card-icon">
                  <img src="/gate.png" alt="Gate" className="icon-img icon-invert-dark" />
                </span>
              </div>
              <div className="card-stats">
                <span className="stat-value">{summary?.gates.total || 0}</span>
                <span className="stat-subtext">Total Gates</span>
              </div>
              <div className="card-breakdown">
                <div className="breakdown-item">
                  <span className="breakdown-label">Completed</span>
                  <span className="breakdown-value done">{summary?.gates.done || 0}</span>
                </div>
                <div className="breakdown-item">
                  <span className="breakdown-label">Pending</span>
                  <span className="breakdown-value pending">{summary?.gates.pending || 0}</span>
                </div>
              </div>
            </div>

            <div className="summary-card" style={{ background: 'linear-gradient(135deg, hsla(270,80%,18%,0.95) 0%, hsla(270,60%,12%,0.9) 100%)', borderColor: 'hsla(270,70%,50%,0.3)' }} onClick={() => handleCardClick('OTHERS', 'FOOTPLATE')}>
              <div className="card-header">
                <span className="card-title">Footplate</span>
                <span className="card-icon" style={{ fontSize: '1.0rem' }}>🚂</span>
              </div>
              <div className="card-stats">
                <span className="stat-value">{summary?.footplate.total || 0}</span>
                <span className="stat-subtext">Footplate Insp.</span>
              </div>
              <div className="card-breakdown">
                <div className="breakdown-item">
                  <span className="breakdown-label">Completed</span>
                  <span className="breakdown-value done">{summary?.footplate.done || 0}</span>
                </div>
                <div className="breakdown-item">
                  <span className="breakdown-label">Pending</span>
                  <span className="breakdown-value pending">{summary?.footplate.pending || 0}</span>
                </div>
              </div>
            </div>

            <div className="summary-card" style={{ background: 'linear-gradient(135deg, hsla(195,80%,18%,0.95) 0%, hsla(195,60%,12%,0.9) 100%)', borderColor: 'hsla(195,70%,50%,0.3)' }} onClick={() => handleCardClick('OTHERS', 'CREW_LOBBY')}>
              <div className="card-header">
                <span className="card-title">Crew Lobby</span>
                <span className="card-icon" style={{ fontSize: '1.0rem' }}>🏠</span>
              </div>
              <div className="card-stats">
                <span className="stat-value">{summary?.crew_lobby.total || 0}</span>
                <span className="stat-subtext">Crew Lobbies</span>
              </div>
              <div className="card-breakdown">
                <div className="breakdown-item">
                  <span className="breakdown-label">Completed</span>
                  <span className="breakdown-value done">{summary?.crew_lobby.done || 0}</span>
                </div>
                <div className="breakdown-item">
                  <span className="breakdown-label">Pending</span>
                  <span className="breakdown-value pending">{summary?.crew_lobby.pending || 0}</span>
                </div>
              </div>
            </div>

            <div className="summary-card" style={{ background: 'linear-gradient(135deg, hsla(150,70%,14%,0.95) 0%, hsla(150,50%,10%,0.9) 100%)', borderColor: 'hsla(150,60%,40%,0.3)' }} onClick={() => handleCardClick('OTHERS', 'RUNNING_ROOM')}>
              <div className="card-header">
                <span className="card-title">Running Room</span>
                <span className="card-icon" style={{ fontSize: '1.0rem' }}>🛏️</span>
              </div>
              <div className="card-stats">
                <span className="stat-value">{summary?.running_room.total || 0}</span>
                <span className="stat-subtext">Running Rooms</span>
              </div>
              <div className="card-breakdown">
                <div className="breakdown-item">
                  <span className="breakdown-label">Completed</span>
                  <span className="breakdown-value done">{summary?.running_room.done || 0}</span>
                </div>
                <div className="breakdown-item">
                  <span className="breakdown-label">Pending</span>
                  <span className="breakdown-value pending">{summary?.running_room.pending || 0}</span>
                </div>
              </div>
            </div>

            <div className="summary-card" style={{ background: 'linear-gradient(135deg, hsla(30,80%,16%,0.95) 0%, hsla(30,60%,10%,0.9) 100%)', borderColor: 'hsla(30,70%,45%,0.3)' }} onClick={() => handleCardClick('OTHERS', 'BRAKE_VAN')}>
              <div className="card-header">
                <span className="card-title">Guard & Brake Van</span>
                <span className="card-icon" style={{ fontSize: '1.0rem' }}>🚃</span>
              </div>
              <div className="card-stats">
                <span className="stat-value">{summary?.brake_van.total || 0}</span>
                <span className="stat-subtext">Brake Van Mon.</span>
              </div>
              <div className="card-breakdown">
                <div className="breakdown-item">
                  <span className="breakdown-label">Completed</span>
                  <span className="breakdown-value done">{summary?.brake_van.done || 0}</span>
                </div>
                <div className="breakdown-item">
                  <span className="breakdown-label">Pending</span>
                  <span className="breakdown-value pending">{summary?.brake_van.pending || 0}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Main Inspection Panel */}
          <div id="inspections-panel" className="content-panel">
            {/* Tab Links */}
            <div className="tabs-nav" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <div
                  className={`tab-link ${activeTab === 'STATIONS' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('STATIONS'); setSelectedSubtype(null); setSearchQuery(''); }}
                >
                  Stations & Cabins
                </div>
                <div
                  className={`tab-link ${activeTab === 'GATES' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('GATES'); setSelectedSubtype(null); setSearchQuery(''); }}
                >
                  Traffic LC Gates
                </div>
                <div
                  className={`tab-link ${activeTab === 'OTHERS' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('OTHERS'); setSelectedSubtype(null); setSearchQuery(''); }}
                >
                  Other Inspections
                </div>
              </div>
              <button
                className="btn btn-secondary"
                onClick={downloadConsolidatedPDF}
                style={{ marginBottom: '0.5rem', fontSize: '0.85rem', padding: '0.5rem 1rem' }}
              >
                <FileText size={16} /> Consolidated PDF
              </button>
            </div>

            {/* Filter and search toolbar */}
            <div className="toolbar">
              <div className="search-wrapper">
                <Search size={18} className="search-icon" />
                <input
                  type="text"
                  placeholder={activeTab === 'STATIONS' ? "Search Station, Cabin or Officer..." : activeTab === 'GATES' ? "Search LC Gate, Station or Officer..." : "Search Footplate, Lobby, Running Room or Officer..."}
                  className="search-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <div className="filter-actions">
                <select
                  className="filter-select"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                >
                  <option value="ALL">All Status</option>
                  <option value="PENDING">Pending Status Only</option>
                  <option value="DONE">Completed Status Only</option>
                </select>

                <button className="btn btn-secondary" onClick={downloadExcel}>
                  <Download size={16} /> Excel
                </button>
                <button className="btn btn-secondary" onClick={downloadPDF}>
                  <FileText size={16} /> PDF
                </button>
              </div>
            </div>

            {/* Table Representation */}
            <div className="table-wrapper">
              <table className="data-table">
                <thead>
                  {activeTab === 'STATIONS' ? (
                    <tr>
                      <th>STATION</th>
                      <th>Inspection Due Date</th>
                      <th>Inspection Done Date</th>
                      <th>Inspected By</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  ) : activeTab === 'GATES' ? (
                    <tr>
                      <th>Traffic LC Gate No</th>
                      <th>Controlling Station</th>
                      <th>Inspection Due Date</th>
                      <th>Inspection Done Date</th>
                      <th>Inspected By</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  ) : (
                    <tr>
                      <th>Inspection Unit</th>
                      <th>Section</th>
                      <th>Inspection Due Date</th>
                      <th>Inspection Done Date</th>
                      <th>Inspected By</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  )}
                </thead>
                <tbody>
                  {Object.keys(groupedAssets).length === 0 ? (
                    <tr>
                      <td colSpan={activeTab === 'OTHERS' ? 7 : activeTab === 'STATIONS' ? 6 : 7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                        No records match the filter criteria.
                      </td>
                    </tr>
                  ) : (
                    Object.keys(groupedAssets).map(category => (
                      <React.Fragment key={category}>
                        {/* Subheading row representing Category */}
                        <tr className="category-header-row">
                          <td colSpan={activeTab === 'OTHERS' ? 7 : activeTab === 'STATIONS' ? 6 : 7}>
                            {category.toUpperCase().startsWith('📁') ? category.toUpperCase() : `📁 ${category.toUpperCase()}`}
                          </td>
                        </tr>
                        {groupedAssets[category].map(asset => (
                          <tr
                            key={asset.id}
                            className={asset.status === 'PENDING' ? 'row-pending' : ''}
                          >
                            <td style={{ fontWeight: 600 }}>{asset.name}</td>

                            {activeTab === 'GATES' && <td>{asset.controlling_station}</td>}

                            {activeTab === 'OTHERS' && (
                              <td>
                                <span style={{ fontSize: '0.75rem', padding: '0.2rem 0.5rem', borderRadius: '6px', background: 'var(--accent-glow)', color: 'var(--accent)', fontWeight: 600 }}>
                                  {getAssetSection(asset.name, asset.type)}
                                </span>
                              </td>
                            )}

                            <td>{asset.due_date ? formatDateIST(asset.due_date) : '-'}</td>

                            <td>{asset.last_inspection_date ? formatDateIST(asset.last_inspection_date) : '-'}</td>

                            <td>
                              {asset.inspected_by ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                                  <User size={14} style={{ color: 'var(--accent)' }} />
                                  {asset.inspected_by}
                                  {asset.inspection_time && (
                                    <span style={{ fontSize: '0.75rem', opacity: 0.65 }}>
                                      ({asset.inspection_time})
                                    </span>
                                  )}
                                </span>
                              ) : (
                                '-'
                              )}
                            </td>

                            <td>
                              <span className={`badge ${asset.status === 'DONE' ? 'badge-done' : 'badge-pending'}`}>
                                {asset.status === 'DONE' ? 'Completed' : 'Pending'}
                              </span>
                            </td>

                            <td>
                              <button
                                className="btn btn-secondary"
                                style={{ padding: '0.4rem 0.8rem', borderRadius: '8px', fontSize: '0.8rem' }}
                                onClick={() => openUpdateModal(asset)}
                              >
                                Update Status
                              </button>
                            </td>
                          </tr>
                        ))}
                      </React.Fragment>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Bottom summary counts */}
            <div className="table-footer-summary">
              <span>Total Completed: <strong style={{ color: 'var(--success)' }}>{filteredCounts.done}</strong></span>
              <span>Total Pending: <strong style={{ color: 'var(--warning)' }}>{filteredCounts.pending}</strong></span>
            </div>

            {/* Structured Report Table Section */}
            <section className="report-section">
              <div className="report-header">
                <h3 className="report-title">Summary Matrix Report</h3>
                <span className="report-date">
                  STATUS UPDATED ON {formatDateIST(new Date())}
                </span>
              </div>
              <div className="table-wrapper" style={{ maxWidth: '600px' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left' }}>Asset Group</th>
                      <th style={{ textAlign: 'center' }}>Total</th>
                      <th style={{ textAlign: 'center' }}>Completed</th>
                      <th style={{ textAlign: 'center' }}>Pending</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ fontWeight: 600 }}>Stations</td>
                      <td style={{ textAlign: 'center', fontWeight: 600 }}>{summary?.stations.total || 0}</td>
                      <td style={{ textAlign: 'center', color: 'var(--success)', fontWeight: 600 }}>{summary?.stations.done || 0}</td>
                      <td style={{ textAlign: 'center', color: 'var(--warning)', fontWeight: 600 }}>{summary?.stations.pending || 0}</td>
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 600 }}>Cabins</td>
                      <td style={{ textAlign: 'center', fontWeight: 600 }}>{summary?.cabins.total || 0}</td>
                      <td style={{ textAlign: 'center', color: 'var(--success)', fontWeight: 600 }}>{summary?.cabins.done || 0}</td>
                      <td style={{ textAlign: 'center', color: 'var(--warning)', fontWeight: 600 }}>{summary?.cabins.pending || 0}</td>
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 600 }}>Traffic LC Gates</td>
                      <td style={{ textAlign: 'center', fontWeight: 600 }}>{summary?.gates.total || 0}</td>
                      <td style={{ textAlign: 'center', color: 'var(--success)', fontWeight: 600 }}>{summary?.gates.done || 0}</td>
                      <td style={{ textAlign: 'center', color: 'var(--warning)', fontWeight: 600 }}>{summary?.gates.pending || 0}</td>
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 600 }}>Footplate</td>
                      <td style={{ textAlign: 'center', fontWeight: 600 }}>{summary?.footplate.total || 0}</td>
                      <td style={{ textAlign: 'center', color: 'var(--success)', fontWeight: 600 }}>{summary?.footplate.done || 0}</td>
                      <td style={{ textAlign: 'center', color: 'var(--warning)', fontWeight: 600 }}>{summary?.footplate.pending || 0}</td>
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 600 }}>Crew Lobby</td>
                      <td style={{ textAlign: 'center', fontWeight: 600 }}>{summary?.crew_lobby.total || 0}</td>
                      <td style={{ textAlign: 'center', color: 'var(--success)', fontWeight: 600 }}>{summary?.crew_lobby.done || 0}</td>
                      <td style={{ textAlign: 'center', color: 'var(--warning)', fontWeight: 600 }}>{summary?.crew_lobby.pending || 0}</td>
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 600 }}>Running Room</td>
                      <td style={{ textAlign: 'center', fontWeight: 600 }}>{summary?.running_room.total || 0}</td>
                      <td style={{ textAlign: 'center', color: 'var(--success)', fontWeight: 600 }}>{summary?.running_room.done || 0}</td>
                      <td style={{ textAlign: 'center', color: 'var(--warning)', fontWeight: 600 }}>{summary?.running_room.pending || 0}</td>
                    </tr>
                    <tr>
                      <td style={{ fontWeight: 600 }}>Guard & Brake Van</td>
                      <td style={{ textAlign: 'center', fontWeight: 600 }}>{summary?.brake_van.total || 0}</td>
                      <td style={{ textAlign: 'center', color: 'var(--success)', fontWeight: 600 }}>{summary?.brake_van.done || 0}</td>
                      <td style={{ textAlign: 'center', color: 'var(--warning)', fontWeight: 600 }}>{summary?.brake_van.pending || 0}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </>
      ) : (
        /* Officer Performance View */
        <div className="content-panel">
          <div className="report-header" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '1.5rem', marginBottom: '2rem' }}>
            <h3 style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0, fontFamily: 'var(--font-display)', letterSpacing: '-0.015em' }}>
              Officer Inspection Quotas
            </h3>
            <div className="officer-selectors" style={{ display: 'flex', gap: '1rem', alignItems: 'center', flexWrap: 'wrap', width: '100%' }}>
              {/* Officer Dropdown */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span className="form-label" style={{ margin: 0 }}>Officer</span>
                <select
                  className="filter-select"
                  value={selectedOfficerDesignation}
                  onChange={(e) => setSelectedOfficerDesignation(e.target.value)}
                  style={{ padding: '0.5rem 1rem' }}
                >
                  <option value="" disabled>Select Officer</option>
                  {officerMonthlyData.map(o => (
                    <option key={o.designation} value={o.designation}>
                      {o.designation}
                    </option>
                  ))}
                </select>
              </div>

              {/* Period Dropdown */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span className="form-label" style={{ margin: 0 }}>Period</span>
                <select
                  className="filter-select"
                  value={selectedPeriod}
                  onChange={(e) => setSelectedPeriod(e.target.value as any)}
                  style={{ padding: '0.5rem 1rem' }}
                >
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="annually">Annually</option>
                </select>
              </div>

              {/* Year Select */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span className="form-label" style={{ margin: 0 }}>Year</span>
                <select
                  className="filter-select"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(parseInt(e.target.value))}
                  style={{ padding: '0.5rem 1rem' }}
                >
                  <option value="2024">2024</option>
                  <option value="2025">2025</option>
                  <option value="2026">2026</option>
                  <option value="2027">2027</option>
                </select>
              </div>

              {/* Month Select (only for Monthly and Quarterly) */}
              {selectedPeriod !== 'annually' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span className="form-label" style={{ margin: 0 }}>
                    {selectedPeriod === 'quarterly' ? 'Qtr Ref Month' : 'Month'}
                  </span>
                  <select
                    className="filter-select"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(parseInt(e.target.value))}
                    style={{ padding: '0.5rem 1rem' }}
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                      <option key={m} value={m}>
                        {new Date(2000, m - 1).toLocaleString('default', { month: 'long' })}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Download Buttons for Officer Performance */}
              <div style={{ display: 'flex', gap: '0.5rem', marginLeft: 'auto' }}>
                <button className="btn btn-secondary" onClick={downloadOfficerExcel}>
                  <Download size={16} /> Excel
                </button>
                <button className="btn btn-secondary" onClick={downloadOfficerPDF}>
                  <FileText size={16} /> PDF
                </button>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '2.5rem' }}>

            {/* Officer Quota Dashboard Section */}
            {dashboardData ? (
              <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '16px', padding: '2rem', backdropFilter: 'blur(var(--glass-blur))', boxShadow: '0 8px 32px 0 rgba(0, 0, 0, 0.3)' }}>
                {/* Dashboard Header */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '1.5rem', flexWrap: 'wrap', gap: '1.5rem' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                      <h4 style={{ fontSize: '1.15rem', fontWeight: 700, margin: 0, background: 'linear-gradient(135deg, var(--text-primary) 30%, var(--accent) 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', fontFamily: 'var(--font-display)' }}>
                        {dashboardData.designation} Quota Dashboard
                      </h4>
                      <h4 className="badge badge-info" style={{ fontSize: '0.8rem', padding: '0.3rem 0.65rem', borderRadius: '8px', margin: 0, fontWeight: 500 }}>
                        {dashboardData.grade === 'JA_GRADE' ? 'JA Grade (JAG)' : dashboardData.grade === 'SR_SCALE' ? 'Senior Scale (SS)' : 'Junior Scale (JS)'}
                      </h4>
                    </div>
                    <p style={{ color: 'var(--text-secondary)', marginTop: '0.5rem', fontSize: '0.95rem' }}>
                      Inspection performance analysis for the period: <strong style={{ color: 'var(--accent)' }}>
                        {selectedPeriod === 'monthly' ? `${new Date(selectedYear, selectedMonth - 1).toLocaleString('default', { month: 'long', year: 'numeric' })}` :
                          selectedPeriod === 'quarterly' ? `Quarter ${Math.floor((selectedMonth - 1) / 3) + 1} of ${selectedYear}` :
                            `Year ${selectedYear}`}
                      </strong>
                    </p>
                  </div>

                  <div style={{ display: 'flex', gap: '1.5rem', alignItems: 'center' }}>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Done / Total Inspections</div>
                      <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                        {dashboardData.done.total}
                      </div>
                    </div>
                    <div style={{ height: '40px', width: '1px', background: 'var(--border-color)' }}></div>
                    <div>
                      <span className={`badge ${dashboardData.quotaMet ? 'badge-done' : 'badge-pending'}`} style={{ fontSize: '0.85rem', padding: '0.35rem 0.85rem', borderRadius: '10px', boxShadow: dashboardData.quotaMet ? '0 0 15px var(--success-glow)' : '0 0 15px var(--warning-glow)', fontWeight: 600 }}>
                        {dashboardData.quotaMet ? '🟢 Quota Met' : '🟠 Quota Pending'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Annual Minimum Required Target Tracker (Only shown if Annually) */}
                {selectedPeriod === 'annually' && dashboardData.targets.annual_min && (
                  <div style={{ background: 'hsla(217, 91%, 60%, 0.05)', border: '1px solid hsla(217, 91%, 60%, 0.2)', borderRadius: '12px', padding: '1.5rem', marginBottom: '2rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                      <span style={{ fontWeight: 600, fontSize: '1rem', color: 'var(--text-primary)' }}>
                        Annual Target Progress (Minimum Required Inspections)
                      </span>
                      <span style={{ fontSize: '1.1rem', fontWeight: 700, color: dashboardData.done.total >= dashboardData.targets.annual_min ? 'var(--success)' : 'var(--warning)' }}>
                        {dashboardData.done.total} / {dashboardData.targets.annual_min} Inspections
                      </span>
                    </div>
                    <div style={{ width: '100%', height: '12px', background: 'var(--border-color)', borderRadius: '6px', overflow: 'hidden' }}>
                      <div
                        style={{
                          width: `${Math.min(100, (dashboardData.done.total / dashboardData.targets.annual_min) * 100)}%`,
                          height: '100%',
                          background: dashboardData.done.total >= dashboardData.targets.annual_min ? 'var(--success)' : 'var(--accent)',
                          borderRadius: '6px',
                          transition: 'width 0.8s ease-in-out'
                        }}
                      />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '0.5rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      <span>0%</span>
                      <span>Target Met at {dashboardData.targets.annual_min}</span>
                      <span>{Math.round((dashboardData.done.total / dashboardData.targets.annual_min) * 100)}%</span>
                    </div>
                  </div>
                )}

                {/* Grid of Quota Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: '0.75rem' }}>
                  {dashboardData.metrics.map(m => {
                    const percent = m.target > 0 ? Math.min(100, Math.round((m.done / m.target) * 100)) : 0;
                    const isMet = m.done >= m.target;
                    return (
                      <div
                        key={m.key}
                        style={{
                          background: 'var(--bg-card-hover)',
                          border: `1px solid ${isMet ? 'var(--success-glow)' : 'var(--border-color)'}`,
                          borderRadius: '8px',
                          padding: '0.6rem',
                          transition: 'var(--transition-smooth)',
                          position: 'relative',
                          overflow: 'hidden',
                          boxShadow: isMet ? '0 4px 20px -8px var(--success-glow)' : 'none',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                          minHeight: '88px'
                        }}
                      >
                        {isMet && (
                          <div style={{ position: 'absolute', top: 0, right: 0, width: '60px', height: '60px', background: 'var(--success)', opacity: 0.05, filter: 'blur(30px)', borderRadius: '50%' }} />
                        )}

                        {/* Title & Badge */}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.5rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <span style={{ fontSize: '1rem' }}>{m.icon}</span>
                            <span style={{ fontWeight: 600, fontSize: '0.78rem', color: 'var(--text-primary)', lineHeight: 1.15 }}>{m.label}</span>
                          </div>
                          <span className={`badge ${isMet ? 'badge-done' : 'badge-pending'}`} style={{ fontSize: '0.58rem', padding: '0.1rem 0.25rem', borderRadius: '4px' }}>
                            {isMet ? 'Met' : 'Pending'}
                          </span>
                        </div>

                        {/* Numbers & Progress Bar at bottom */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', marginTop: 'auto' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                            <span style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)' }}>{m.done} <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontWeight: 400 }}>/ {m.target}</span></span>
                            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: isMet ? 'var(--success)' : 'var(--text-secondary)' }}>{percent}%</span>
                          </div>

                          <div style={{ width: '100%', height: '4px', background: 'var(--border-color)', borderRadius: '4px', overflow: 'hidden' }}>
                            <div
                              style={{
                                width: `${percent}%`,
                                height: '100%',
                                background: isMet ? 'var(--success)' : 'var(--accent)',
                                borderRadius: '4px',
                                transition: 'width 0.5s ease-in-out'
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div style={{ textAlign: 'center', padding: '3rem', background: 'var(--bg-card)', border: '1px solid var(--border-color)', borderRadius: '16px', color: 'var(--text-muted)' }}>
                Select an officer designation from the dropdown to load the quota progress dashboard.
              </div>
            )}

            {/* Table Toggle Actions */}
            <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', borderTop: '1px solid var(--border-color)', paddingTop: '2rem' }}>
              <button
                className="btn btn-secondary"
                onClick={() => setShowMonthlySummaryTable(!showMonthlySummaryTable)}
                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', padding: '0.6rem 1.2rem', borderRadius: '8px' }}
              >
                {showMonthlySummaryTable ? 'Hide' : 'Show'} Monthly Inspection Summary Table (Jan-Dec)
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => setShowMonthlyProgressTable(!showMonthlyProgressTable)}
                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', padding: '0.6rem 1.2rem', borderRadius: '8px' }}
              >
                {showMonthlyProgressTable ? 'Hide' : 'Show'} Monthly Quota Progress Board Table
              </button>
            </div>

            {/* Table 1.5: Monthly Breakdown (Jan-Dec) */}
            {showMonthlySummaryTable && (
              <section style={{ animation: 'fadeIn 0.3s ease-in-out' }}>
                <h3 className="card-title" style={{ marginBottom: '1rem', color: 'var(--accent)' }}>
                  Monthly Inspection Summary (Jan-Dec, {selectedYear})
                </h3>
                <div className="table-wrapper">
                  <table className="data-table monthly-summary-table">
                    <thead>
                      <tr>
                        <th>Designation</th>
                        <th>Grade</th>
                        <th style={{ textAlign: 'center' }}>Jan</th>
                        <th style={{ textAlign: 'center' }}>Feb</th>
                        <th style={{ textAlign: 'center' }}>Mar</th>
                        <th style={{ textAlign: 'center' }}>Apr</th>
                        <th style={{ textAlign: 'center' }}>May</th>
                        <th style={{ textAlign: 'center' }}>Jun</th>
                        <th style={{ textAlign: 'center' }}>Jul</th>
                        <th style={{ textAlign: 'center' }}>Aug</th>
                        <th style={{ textAlign: 'center' }}>Sep</th>
                        <th style={{ textAlign: 'center' }}>Oct</th>
                        <th style={{ textAlign: 'center' }}>Nov</th>
                        <th style={{ textAlign: 'center' }}>Dec</th>
                        <th style={{ textAlign: 'center' }}>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {officerBreakdownData.map(off => {
                        const totalCount =
                          off.jan + off.feb + off.mar + off.apr + off.may + off.jun +
                          off.jul + off.aug + off.sep + off.oct + off.nov + off.dec;
                        return (
                          <tr key={off.designation} style={{ background: off.designation === selectedOfficerDesignation ? 'var(--accent-glow)' : 'transparent' }}>
                            <td style={{ fontWeight: 600 }}>{off.designation}</td>
                            <td>
                              <span className="badge badge-info" style={{ fontSize: '0.7rem' }}>
                                {off.grade === 'JA_GRADE' ? 'JAG' : off.grade === 'SR_SCALE' ? 'SS' : 'JS'}
                              </span>
                            </td>
                            <td style={{ textAlign: 'center', fontWeight: off.jan > 0 ? 600 : 400, color: off.jan > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>{off.jan > 0 ? off.jan : '-'}</td>
                            <td style={{ textAlign: 'center', fontWeight: off.feb > 0 ? 600 : 400, color: off.feb > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>{off.feb > 0 ? off.feb : '-'}</td>
                            <td style={{ textAlign: 'center', fontWeight: off.mar > 0 ? 600 : 400, color: off.mar > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>{off.mar > 0 ? off.mar : '-'}</td>
                            <td style={{ textAlign: 'center', fontWeight: off.apr > 0 ? 600 : 400, color: off.apr > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>{off.apr > 0 ? off.apr : '-'}</td>
                            <td style={{ textAlign: 'center', fontWeight: off.may > 0 ? 600 : 400, color: off.may > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>{off.may > 0 ? off.may : '-'}</td>
                            <td style={{ textAlign: 'center', fontWeight: off.jun > 0 ? 600 : 400, color: off.jun > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>{off.jun > 0 ? off.jun : '-'}</td>
                            <td style={{ textAlign: 'center', fontWeight: off.jul > 0 ? 600 : 400, color: off.jul > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>{off.jul > 0 ? off.jul : '-'}</td>
                            <td style={{ textAlign: 'center', fontWeight: off.aug > 0 ? 600 : 400, color: off.aug > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>{off.aug > 0 ? off.aug : '-'}</td>
                            <td style={{ textAlign: 'center', fontWeight: off.sep > 0 ? 600 : 400, color: off.sep > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>{off.sep > 0 ? off.sep : '-'}</td>
                            <td style={{ textAlign: 'center', fontWeight: off.oct > 0 ? 600 : 400, color: off.oct > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>{off.oct > 0 ? off.oct : '-'}</td>
                            <td style={{ textAlign: 'center', fontWeight: off.nov > 0 ? 600 : 400, color: off.nov > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>{off.nov > 0 ? off.nov : '-'}</td>
                            <td style={{ textAlign: 'center', fontWeight: off.dec > 0 ? 600 : 400, color: off.dec > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>{off.dec > 0 ? off.dec : '-'}</td>
                            <td style={{ textAlign: 'center', fontWeight: 700, color: totalCount > 0 ? 'var(--accent)' : 'var(--text-muted)' }}>{totalCount > 0 ? totalCount : '-'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Table 2: Monthly detailed quota board */}
            {showMonthlyProgressTable && (
              <section style={{ animation: 'fadeIn 0.3s ease-in-out' }}>
                <h3 className="card-title" style={{ marginBottom: '1rem', color: 'var(--accent)' }}>
                  Monthly Quota Progress board - {new Date(selectedYear, selectedMonth - 1).toLocaleString('default', { month: 'long', year: 'numeric' })}
                </h3>
                <div className="quota-table-wrapper">
                  <table className="data-table quota-progress-table">
                    <thead>
                      <tr>
                        <th>Designation</th>
                        <th>Grade</th>
                        <th>Stn Day</th>
                        <th>Stn Night</th>
                        <th>LC Gates</th>
                        <th>Footplate</th>
                        <th>Crew Lobby <span style={{ fontSize: '0.65rem', opacity: 0.7 }}>(Qtr)</span></th>
                        <th>Running Room <span style={{ fontSize: '0.65rem', opacity: 0.7 }}>(Qtr)</span></th>
                        <th>Brake Van</th>
                        <th>Overall Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {officerMonthlyData.map(off => (
                        <tr key={off.designation} style={{ background: off.designation === selectedOfficerDesignation ? 'var(--accent-glow)' : 'transparent' }}>
                          <td style={{ fontWeight: 600 }}>{off.designation}</td>
                          <td>
                            <span className="badge badge-info" style={{ fontSize: '0.7rem' }}>
                              {off.grade === 'JA_GRADE' ? 'JAG' : off.grade === 'SR_SCALE' ? 'SS' : 'JS'}
                            </span>
                          </td>
                          <td>
                            <span className={`quota-value ${off.station_day_met ? 'met' : 'unmet'}`} style={{ fontWeight: 600 }}>
                              {off.station_day_done} / {off.station_day_quota}
                            </span>
                          </td>
                          <td>
                            <span className={`quota-value ${off.station_night_met ? 'met' : 'unmet'}`} style={{ fontWeight: 600 }}>
                              {off.station_night_done} / {off.station_night_quota}
                            </span>
                          </td>
                          <td>
                            <span className={`quota-value ${off.lc_gates_met ? 'met' : 'unmet'}`} style={{ fontWeight: 600 }}>
                              {off.lc_gates_done} / {off.lc_gates_quota}
                            </span>
                          </td>
                          <td>
                            <span className={`quota-value ${off.footplate_met ? 'met' : 'unmet'}`} style={{ fontWeight: 600 }}>
                              {off.footplate_done} / {off.footplate_quota}
                            </span>
                          </td>
                          <td>
                            <span className={`quota-value ${off.crew_lobby_met ? 'met' : 'unmet'}`} style={{ fontWeight: 600 }}>
                              {off.crew_lobby_quarter_done} / {off.crew_lobby_quota}
                            </span>
                          </td>
                          <td>
                            <span className={`quota-value ${off.running_room_met ? 'met' : 'unmet'}`} style={{ fontWeight: 600 }}>
                              {off.running_room_quarter_done} / {off.running_room_quota}
                            </span>
                          </td>
                          <td>
                            <span className={`quota-value ${off.brake_van_met ? 'met' : 'unmet'}`} style={{ fontWeight: 600 }}>
                              {off.brake_van_done} / {off.brake_van_quota}
                            </span>
                          </td>
                          <td>
                            <span className={`badge ${off.quota_met ? 'badge-done' : 'badge-pending'}`}>
                              {off.quota_met ? 'Quota Met' : 'Quota Pending'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {/* Footer / Copyright Note */}
      <footer className="footer">
        <div className="footer-content">
          <span>&copy; 2026 Reconocimiento Portal</span>
          <span className="footer-divider">•</span>
          <span>Developed by <strong>KOMMARA SURESH</strong>, Sr TMR(G), MIPM</span>
        </div>
      </footer>

      {/* Modal - Update status */}
      {isModalOpen && selectedAsset && (
        <div className="modal-overlay">
          <div className="modal-content">
            <button className="modal-close" onClick={() => setIsModalOpen(false)}>
              <X size={20} />
            </button>

            <h2 className="modal-title">Update Inspection</h2>

            <div style={{ marginBottom: '1.5rem', background: 'var(--accent-glow)', padding: '1rem', borderRadius: '12px', border: '1px solid hsla(217, 91%, 60%, 0.2)' }}>
              <div style={{ fontSize: '0.8rem', textTransform: 'uppercase', color: 'var(--text-secondary)', letterSpacing: '0.05em' }}>
                Inspecting Asset
              </div>
              <div style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                {selectedAsset.name}
              </div>
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                Category: {selectedAsset.category}
              </div>
            </div>

            {errorMessage && (
              <div style={{ background: 'var(--danger-glow)', color: 'var(--danger)', border: '1px solid hsla(350, 89%, 60%, 0.3)', padding: '0.75rem', borderRadius: '10px', fontSize: '0.85rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertCircle size={16} />
                {errorMessage}
              </div>
            )}

            <form onSubmit={handleUpdateStatus}>
              {/* Officer Selection */}
              <div className="form-group">
                <label className="form-label">Inspected By (Officer)</label>
                <select
                  className="form-select"
                  value={formOfficer}
                  onChange={(e) => setFormOfficer(e.target.value)}
                  required
                >
                  <option value="" disabled>Select Inspecting Officer</option>
                  {officers.map(off => (
                    <option key={off.designation} value={off.designation}>
                      {off.designation} ({off.grade.replace('_', ' ')})
                    </option>
                  ))}
                </select>
              </div>

              {/* Done Date */}
              <div className="form-group">
                <label className="form-label">Date of Inspection</label>
                <input
                  type="date"
                  className="form-input"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  required
                />
              </div>

              {/* Time of Inspection (Only Stations & Cabins) */}
              {selectedAsset.type !== 'LC_GATE' && (
                <div className="form-group">
                  <label className="form-label">Inspection Time</label>
                  <div className="form-radio-group">
                    <label className="form-radio-label">
                      <input
                        type="radio"
                        name="inspection_time"
                        value="DAY"
                        checked={formTime === 'DAY'}
                        onChange={() => setFormTime('DAY')}
                      />
                      Day Inspection
                    </label>
                    <label className="form-radio-label">
                      <input
                        type="radio"
                        name="inspection_time"
                        value="NIGHT"
                        checked={formTime === 'NIGHT'}
                        onChange={() => setFormTime('NIGHT')}
                      />
                      Night Inspection
                    </label>
                  </div>
                </div>
              )}

              {/* Due Date (Auto Calculated) */}
              <div className="form-group">
                <label className="form-label">Inspection Due Date (Next)</label>
                <input
                  type="date"
                  className="form-input"
                  value={formDueDate}
                  onChange={(e) => setFormDueDate(e.target.value)}
                  required
                />
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.25rem' }}>
                  Auto-calculated as +6 months from inspection date. Can be overridden.
                </span>
              </div>

              {/* Submit Actions */}
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isUpdating}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isUpdating}
                >
                  {isUpdating ? 'Saving...' : 'Update Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
