'use client'

import { useState, useEffect, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Progress } from '@/components/ui/progress'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
    Wallet as WalletIcon, CreditCard, Banknote, Plus, Trash2, Edit2, ArrowRightLeft,
    Shield, PiggyBank, TrendingUp, RefreshCw, Building2, Briefcase, Info, History, ArrowDownRight, ArrowUpRight,
    CalendarClock, CheckCircle2, Clock, Sparkles,
} from 'lucide-react'
import { formatCurrency } from '@/lib/utils'
import { cn } from '@/lib/utils'
import { useSession } from 'next-auth/react'
import { useToast } from '@/components/ui/use-toast'
import Link from 'next/link'


interface Transaction {
    id: string
    amount: number
    type: 'income' | 'expense' | 'transfer'
    description: string | null
    date: string
    walletId?: string | null
    toWalletId?: string | null
    wallet?: { name: string } | null
    toWallet?: { name: string } | null
    category?: { name: string, icon?: string } | null
}

interface Wallet {
    id: string
    name: string
    type: 'bank' | 'ewallet' | 'cash'
    purpose: 'darurat' | 'tabungan' | 'operasional' | 'investasi' | 'bisnis'
    balance: number
    projectedBalance?: number
    salaryEnabled?: boolean
    salaryAmount?: number | null
    salaryDay?: number | null
    salaryAutoCredit?: boolean
    salaryDescription?: string | null
    lastSalaryCreditedMonth?: string | null
}

interface AccumulationSummary {
    totalActualExpenses: number
    totalBudgetAmount: number
    totalBudgetRemaining: number
    totalMonthlyDebtObligation: number
    totalUnpaidMonthlyDebt: number
    remainingObligations: number
    projectedMonthlyTotal: number
    scheduledSalaryIncome: number
}

// ─── Config: Purpose ────────────────────────────────────────────────────────
const PURPOSE_CONFIG = {
    darurat: {
        label: 'Dana Darurat',
        shortLabel: 'Darurat',
        description: 'Disimpan untuk keadaan darurat (PHK, sakit, dll)',
        icon: Shield,
        color: 'text-blue-600',
        bg: 'bg-blue-100 dark:bg-blue-900/30',
        border: 'border-blue-300 dark:border-blue-700',
        gradient: 'from-blue-500 to-indigo-600',
        badge: 'bg-blue-100 text-blue-700 border-blue-200',
    },
    tabungan: {
        label: 'Tabungan',
        shortLabel: 'Tabungan',
        description: 'Tabungan untuk tujuan tertentu (liburan, DP rumah, dll)',
        icon: PiggyBank,
        color: 'text-green-600',
        bg: 'bg-green-100 dark:bg-green-900/30',
        border: 'border-green-300 dark:border-green-700',
        gradient: 'from-green-500 to-emerald-600',
        badge: 'bg-green-100 text-green-700 border-green-200',
    },
    operasional: {
        label: 'Operasional',
        shortLabel: 'Operasional',
        description: 'Dana untuk kebutuhan dan pengeluaran sehari-hari',
        icon: WalletIcon,
        color: 'text-orange-600',
        bg: 'bg-orange-100 dark:bg-orange-900/30',
        border: 'border-orange-300 dark:border-orange-700',
        gradient: 'from-orange-500 to-amber-500',
        badge: 'bg-orange-100 text-orange-700 border-orange-200',
    },
    investasi: {
        label: 'Investasi',
        shortLabel: 'Investasi',
        description: 'Dana cair untuk keperluan investasi aktif',
        icon: TrendingUp,
        color: 'text-teal-600',
        bg: 'bg-teal-100 dark:bg-teal-900/30',
        border: 'border-teal-300 dark:border-teal-700',
        gradient: 'from-teal-500 to-cyan-600',
        badge: 'bg-teal-100 text-teal-700 border-teal-200',
    },
    bisnis: {
        label: 'Bisnis / Usaha',
        shortLabel: 'Bisnis',
        description: 'Dana khusus untuk keperluan bisnis/usaha',
        icon: Briefcase,
        color: 'text-purple-600',
        bg: 'bg-purple-100 dark:bg-purple-900/30',
        border: 'border-purple-300 dark:border-purple-700',
        gradient: 'from-purple-500 to-violet-600',
        badge: 'bg-purple-100 text-purple-700 border-purple-200',
    },
} as const

// ─── Config: Wallet Type ─────────────────────────────────────────────────────
const TYPE_CONFIG = {
    bank: { label: 'Rekening Bank', icon: CreditCard },
    ewallet: { label: 'E-Wallet (OVO, Dana, dll)', icon: WalletIcon },
    cash: { label: 'Uang Tunai', icon: Banknote },
}

const EMPTY_FORM = {
    name: '',
    type: 'bank',
    purpose: 'operasional',
    balance: 0,
    salaryEnabled: false,
    salaryAmount: 0,
    salaryDay: 25,
    salaryAutoCredit: true,
    salaryDescription: '',
    markCurrentMonthCredited: true,
}

const getCurrentMonthKey = () => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

const getTodayDateInput = () => {
    const now = new Date()
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
const PURPOSE_ORDER: Array<keyof typeof PURPOSE_CONFIG> = ['darurat', 'tabungan', 'operasional', 'investasi', 'bisnis']

export default function WalletsPage() {
    const { data: session } = useSession()
    const user = session?.user
    const { toast } = useToast()

    const [wallets, setWallets] = useState<Wallet[]>([])
    const [isLoading, setIsLoading] = useState(true)
    const [isDialogOpen, setIsDialogOpen] = useState(false)
    const [editingWallet, setEditingWallet] = useState<Wallet | null>(null)
    const [isRefreshing, setIsRefreshing] = useState(false)
    const [formData, setFormData] = useState(EMPTY_FORM)
    const [isTransferDialogOpen, setIsTransferDialogOpen] = useState(false)
    const [transferData, setTransferData] = useState({ fromWalletId: '', toWalletId: '', amount: 0, description: 'Transfer Dana' })
    const [isTransferring, setIsTransferring] = useState(false)
    const [historyWallet, setHistoryWallet] = useState<Wallet | null>(null)
    const [walletTransactions, setWalletTransactions] = useState<Transaction[]>([])
    const [isLoadingHistory, setIsLoadingHistory] = useState(false)
    const [reportWalletId, setReportWalletId] = useState<string>('all')
    const [reportTransactions, setReportTransactions] = useState<Transaction[]>([])
    const [isLoadingReport, setIsLoadingReport] = useState(false)
    const [accumulationSummary, setAccumulationSummary] = useState<AccumulationSummary | null>(null)

    // Salary Settings Modal state
    const [isSalaryDialogOpen, setIsSalaryDialogOpen] = useState(false)
    const [salaryTargetWalletId, setSalaryTargetWalletId] = useState<string>('')
    const [salaryForm, setSalaryForm] = useState({
        salaryEnabled: true,
        salaryAmount: 0,
        salaryDay: 25,
        salaryAutoCredit: true,
        salaryDescription: '',
        markCurrentMonthCredited: true,
    })
    const [isSavingSalary, setIsSavingSalary] = useState(false)

    // Manual Credit Salary Modal state
    const [creditWallet, setCreditWallet] = useState<Wallet | null>(null)
    const [creditForm, setCreditForm] = useState({
        amount: 0,
        date: getTodayDateInput(),
        description: '',
        force: false,
    })
    const [creditAlreadyDoneWarning, setCreditAlreadyDoneWarning] = useState(false)
    const [isCreditingSalary, setIsCreditingSalary] = useState(false)

    const fetchReportTransactions = useCallback(async (walletId: string) => {
        setIsLoadingReport(true)
        try {
            const url = walletId === 'all' 
                ? '/api/transactions?limit=10' 
                : `/api/transactions?walletId=${walletId}&limit=50`
            const res = await fetch(url)
            if (res.ok) {
                const data = await res.json()
                setReportTransactions(data.transactions || [])
            }
        } catch (error) {
            console.error('Failed to fetch report transactions')
        } finally {
            setIsLoadingReport(false)
        }
    }, [])

    useEffect(() => {
        fetchReportTransactions(reportWalletId)
    }, [reportWalletId, fetchReportTransactions])



    // avg monthly expenses from API — for emergency fund target calc
    const [avgExpenses, setAvgExpenses] = useState(0)

    const fetchWallets = useCallback(async () => {
        if (!user) return
        try {
            const [wRes, hRes, accRes] = await Promise.all([
                fetch(`/api/wallets?userId=${user.id}`, { cache: 'no-store' }),
                fetch(`/api/financial-health?userId=${user.id}`),
                fetch(`/api/reports/expense-accumulation`, { cache: 'no-store' }),
            ])
            if (wRes.ok) {
                const data = await wRes.json()
                setWallets(data.wallets || [])
                const newlyCredited = data.newlyCreditedSalaries || []
                if (newlyCredited.length > 0) {
                    const summaryText = newlyCredited
                        .map((item: { walletName: string; amount: number }) => `${item.walletName} (${formatCurrency(item.amount)})`)
                        .join(', ')
                    toast({
                        title: 'Pemasukan Gajian Otomatis Tercatat',
                        description: `Gajian masuk ke: ${summaryText}`,
                    })
                    fetchReportTransactions(reportWalletId)
                }
            }
            if (hRes.ok) {
                const hData = await hRes.json()
                setAvgExpenses(hData.financialData?.avgMonthlyExpenses || hData.financialData?.monthlyExpenses || 0)
            }
            if (accRes.ok) {
                const accData = await accRes.json()
                setAccumulationSummary(accData.summary || null)
            }
        } catch (error) {
            console.error('Failed to fetch wallets:', error)
        } finally {
            setIsLoading(false)
            setIsRefreshing(false)
        }
    }, [user, toast, fetchReportTransactions, reportWalletId])

    useEffect(() => {
        const timer = setTimeout(() => fetchWallets(), 0)
        return () => clearTimeout(timer)
    }, [fetchWallets])

    const handleRefresh = () => { setIsRefreshing(true); fetchWallets() }
    const openHistoryDialog = async (wallet: Wallet) => {
        setHistoryWallet(wallet)
        setWalletTransactions([])
        setIsLoadingHistory(true)
        try {
            const res = await fetch(`/api/transactions?walletId=${wallet.id}&limit=50`)
            if (res.ok) {
                const data = await res.json()
                setWalletTransactions(data.transactions || [])
            }
        } catch (error) {
            toast({ variant: 'destructive', title: 'Error', description: 'Gagal memuat riwayat transaksi' })
        } finally {
            setIsLoadingHistory(false)
        }
    }


    const openAddDialog = () => {
        setEditingWallet(null)
        setFormData(EMPTY_FORM)
        setIsDialogOpen(true)
    }

    const openEditDialog = (wallet: Wallet) => {
        const currentMonth = getCurrentMonthKey()
        setEditingWallet(wallet)
        setFormData({
            name: wallet.name,
            type: wallet.type,
            purpose: wallet.purpose,
            balance: wallet.balance,
            salaryEnabled: Boolean(wallet.salaryEnabled),
            salaryAmount: wallet.salaryAmount || 0,
            salaryDay: wallet.salaryDay || 25,
            salaryAutoCredit: wallet.salaryAutoCredit ?? true,
            salaryDescription: wallet.salaryDescription || '',
            markCurrentMonthCredited: wallet.lastSalaryCreditedMonth === currentMonth ? true : true,
        })
        setIsDialogOpen(true)
    }

    const syncSalaryFormFromWallet = (wallet: Wallet) => {
        setSalaryForm({
            salaryEnabled: wallet.salaryEnabled ?? true,
            salaryAmount: wallet.salaryAmount || 0,
            salaryDay: wallet.salaryDay || 25,
            salaryAutoCredit: wallet.salaryAutoCredit ?? true,
            salaryDescription: wallet.salaryDescription || '',
            markCurrentMonthCredited: true,
        })
    }

    const openSalaryDialog = (wallet?: Wallet) => {
        const target = wallet || wallets.find(w => w.salaryEnabled) || wallets[0]
        if (!target) {
            toast({ variant: 'destructive', title: 'Belum Ada Dompet', description: 'Buat dompet terlebih dahulu sebelum mengatur gajian.' })
            return
        }
        setSalaryTargetWalletId(target.id)
        syncSalaryFormFromWallet(target)
        setIsSalaryDialogOpen(true)
    }

    const handleSalaryWalletChange = (walletId: string) => {
        setSalaryTargetWalletId(walletId)
        const target = wallets.find(w => w.id === walletId)
        if (target) {
            syncSalaryFormFromWallet(target)
        }
    }

    const handleSaveSalary = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!salaryTargetWalletId) return

        if (salaryForm.salaryEnabled && (salaryForm.salaryAmount <= 0 || salaryForm.salaryDay < 1 || salaryForm.salaryDay > 31)) {
            toast({
                variant: 'destructive',
                title: 'Validasi Gagal',
                description: 'Nominal gaji harus lebih dari 0 dan tanggal gajian antara 1 sampai 31.',
            })
            return
        }

        const todayDate = new Date().getDate()
        const targetWallet = wallets.find(w => w.id === salaryTargetWalletId)
        const alreadyCredited = targetWallet?.lastSalaryCreditedMonth === getCurrentMonthKey()
        const shouldMarkCredited =
            salaryForm.salaryEnabled &&
            !alreadyCredited &&
            salaryForm.salaryDay <= todayDate &&
            salaryForm.markCurrentMonthCredited

        setIsSavingSalary(true)
        try {
            const res = await fetch(`/api/wallets/${salaryTargetWalletId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    salaryEnabled: salaryForm.salaryEnabled,
                    salaryAmount: salaryForm.salaryEnabled ? salaryForm.salaryAmount : null,
                    salaryDay: salaryForm.salaryEnabled ? salaryForm.salaryDay : null,
                    salaryAutoCredit: salaryForm.salaryAutoCredit,
                    salaryDescription: salaryForm.salaryEnabled ? (salaryForm.salaryDescription || null) : null,
                    markCurrentMonthCredited: shouldMarkCredited,
                }),
            })
            const data = await res.json()
            if (!res.ok) throw new Error(data.error || 'Gagal menyimpan pengaturan gajian')

            toast({
                title: 'Berhasil',
                description: salaryForm.salaryEnabled
                    ? 'Pengaturan pemasukan gajian dompet berhasil disimpan'
                    : 'Pemasukan gajian dompet dinonaktifkan',
            })
            setIsSalaryDialogOpen(false)
            fetchWallets()
        } catch (error) {
            toast({
                variant: 'destructive',
                title: 'Error',
                description: error instanceof Error ? error.message : 'Gagal menyimpan pengaturan gajian',
            })
        } finally {
            setIsSavingSalary(false)
        }
    }

    const openCreditSalaryDialog = (wallet: Wallet) => {
        const currentMonth = getCurrentMonthKey()
        const alreadyCredited = wallet.lastSalaryCreditedMonth === currentMonth
        setCreditWallet(wallet)
        setCreditAlreadyDoneWarning(alreadyCredited)
        setCreditForm({
            amount: wallet.salaryAmount || 0,
            date: getTodayDateInput(),
            description: wallet.salaryDescription || `Gaji Bulanan - ${wallet.name}`,
            force: false,
        })
    }

    const handleCreditSalarySubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!creditWallet) return
        if (creditForm.amount <= 0) {
            toast({ variant: 'destructive', title: 'Error', description: 'Nominal gajian harus lebih dari 0' })
            return
        }
        setIsCreditingSalary(true)
        try {
            const res = await fetch(`/api/wallets/${creditWallet.id}/credit-salary`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    amount: creditForm.amount,
                    date: new Date(`${creditForm.date}T09:00:00`).toISOString(),
                    description: creditForm.description,
                    force: creditForm.force,
                }),
            })
            const data = await res.json()
            if (res.status === 409) {
                setCreditAlreadyDoneWarning(true)
                toast({
                    variant: 'destructive',
                    title: 'Sudah Dicatat Bulan Ini',
                    description: 'Centang opsi "Tetap catat sebagai pemasukan tambahan" jika ingin mencatat lagi.',
                })
                return
            }
            if (!res.ok) throw new Error(data.error || 'Gagal mencatat gajian')

            toast({
                title: 'Gajian Tercatat!',
                description: `${formatCurrency(creditForm.amount)} berhasil ditambahkan ke ${creditWallet.name}.`,
            })
            setCreditWallet(null)
            fetchWallets()
            fetchReportTransactions(reportWalletId)
        } catch (error) {
            toast({
                variant: 'destructive',
                title: 'Error',
                description: error instanceof Error ? error.message : 'Gagal mencatat gajian',
            })
        } finally {
            setIsCreditingSalary(false)
        }
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!user) return
        if (formData.salaryEnabled && (formData.salaryAmount <= 0 || formData.salaryDay < 1 || formData.salaryDay > 31)) {
            toast({
                variant: 'destructive',
                title: 'Validasi Gagal',
                description: 'Nominal gaji harus > 0 dan tanggal gajian 1-31.',
            })
            return
        }
        const todayDate = new Date().getDate()
        const alreadyCredited = editingWallet?.lastSalaryCreditedMonth === getCurrentMonthKey()
        const shouldMarkCredited =
            formData.salaryEnabled &&
            !alreadyCredited &&
            formData.salaryDay <= todayDate &&
            formData.markCurrentMonthCredited

        try {
            const url = editingWallet ? `/api/wallets/${editingWallet.id}` : '/api/wallets'
            const method = editingWallet ? 'PUT' : 'POST'
            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: formData.name,
                    type: formData.type,
                    purpose: formData.purpose,
                    balance: formData.balance,
                    salaryEnabled: formData.salaryEnabled,
                    salaryAmount: formData.salaryEnabled ? formData.salaryAmount : null,
                    salaryDay: formData.salaryEnabled ? formData.salaryDay : null,
                    salaryAutoCredit: formData.salaryAutoCredit,
                    salaryDescription: formData.salaryEnabled ? (formData.salaryDescription || null) : null,
                    markCurrentMonthCredited: shouldMarkCredited,
                    userId: user.id,
                }),
            })
            if (!res.ok) {
                const err = await res.json().catch(() => ({}))
                throw new Error(err.error || 'Gagal menyimpan dompet')
            }
            toast({ title: 'Berhasil', description: editingWallet ? 'Dompet diperbarui' : 'Dompet ditambahkan' })
            setIsDialogOpen(false)
            setEditingWallet(null)
            fetchWallets()
        } catch (error) {
            toast({
                variant: 'destructive',
                title: 'Error',
                description: error instanceof Error ? error.message : 'Gagal menyimpan dompet',
            })
        }
    }

    const handleTransfer = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!user) return
        if (transferData.fromWalletId === transferData.toWalletId) {
            toast({ variant: 'destructive', title: 'Error', description: 'Dompet asal dan tujuan tidak boleh sama' })
            return
        }
        if (transferData.amount <= 0) {
            toast({ variant: 'destructive', title: 'Error', description: 'Jumlah transfer harus lebih dari 0' })
            return
        }
        setIsTransferring(true)
        try {
            const res = await fetch('/api/transactions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId: user.id, type: 'transfer',
                    amount: transferData.amount,
                    walletId: transferData.fromWalletId,
                    toWalletId: transferData.toWalletId,
                    description: transferData.description,
                    date: new Date().toISOString(),
                    isRecurring: false,
                }),
            })
            if (!res.ok) throw new Error()
            toast({ title: 'Berhasil', description: 'Transfer dana berhasil dicatat' })
            setIsTransferDialogOpen(false)
            setTransferData({ fromWalletId: '', toWalletId: '', amount: 0, description: 'Transfer Dana' })
            fetchWallets()
        } catch {
            toast({ variant: 'destructive', title: 'Error', description: 'Gagal melakukan transfer' })
        } finally {
            setIsTransferring(false)
        }
    }

    const handleDelete = async (id: string) => {
        if (!confirm('Hapus dompet ini? Transaksi terkait akan kehilangan referensi.')) return
        try {
            const res = await fetch(`/api/wallets/${id}`, { method: 'DELETE' })
            if (!res.ok) throw new Error()
            toast({ title: 'Berhasil', description: 'Dompet dihapus' })
            fetchWallets()
        } catch {
            toast({ variant: 'destructive', title: 'Error', description: 'Gagal menghapus dompet' })
        }
    }

    const formatAmount = (raw: number) => raw ? raw.toLocaleString('id-ID') : ''
    const parseAmount = (str: string) => parseInt(str.replace(/\D/g, '') || '0', 10)

    // Derived stats
    const totalBalance = wallets.reduce((s, w) => s + w.balance, 0)
    const emergencyFundBalance = wallets.filter(w => w.purpose === 'darurat').reduce((s, w) => s + w.balance, 0)
    const tabunganBalance = wallets.filter(w => w.purpose === 'tabungan').reduce((s, w) => s + w.balance, 0)
    const operasionalBalance = wallets.filter(w => w.purpose === 'operasional').reduce((s, w) => s + w.balance, 0)

    const currentMonthKey = getCurrentMonthKey()
    const todayDate = new Date().getDate()
    const salaryWallets = wallets.filter(w => w.salaryEnabled && (w.salaryAmount || 0) > 0)
    const totalScheduledSalary = salaryWallets.reduce((s, w) => s + (w.salaryAmount || 0), 0)
    const monthlyObligationTotal = accumulationSummary
        ? accumulationSummary.projectedMonthlyTotal
        : 0
    const estimatedSalaryRemaining = totalScheduledSalary - monthlyObligationTotal

    const emergencyTarget3 = avgExpenses * 3
    const emergencyTarget6 = avgExpenses * 6
    const emergencyPct = emergencyTarget6 > 0 ? Math.min((emergencyFundBalance / emergencyTarget6) * 100, 100) : 0
    const emergencyMonths = avgExpenses > 0 ? emergencyFundBalance / avgExpenses : 0

    const groupedWallets = PURPOSE_ORDER.reduce((acc, purpose) => {
        const group = wallets.filter(w => w.purpose === purpose)
        if (group.length > 0) acc[purpose] = group
        return acc
    }, {} as Record<string, Wallet[]>)

    return (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Header */}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight">Dompet Saya</h1>
                    <p className="text-muted-foreground mt-1">Kelola semua sumber dana berdasarkan tujuan finansial</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={handleRefresh} disabled={isRefreshing || isLoading} className="gap-2">
                        <RefreshCw className={cn('h-4 w-4', isRefreshing && 'animate-spin')} />
                        <span className="hidden sm:inline">Refresh</span>
                    </Button>
                    <Button variant="outline" onClick={() => setIsTransferDialogOpen(true)} className="gap-2">
                        <ArrowRightLeft className="h-4 w-4" /> Transfer Dana
                    </Button>
                    <Button
                        variant="outline"
                        onClick={() => openSalaryDialog()}
                        disabled={wallets.length === 0}
                        className="gap-2 border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-950/30"
                    >
                        <CalendarClock className="h-4 w-4" /> Atur Gajian
                    </Button>
                    <Button onClick={openAddDialog} className="gap-2 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 shadow-md">
                        <Plus className="h-4 w-4" /> Tambah Dompet
                    </Button>
                </div>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="lg:col-span-1 bg-gradient-to-br from-primary/10 to-background border-primary/20">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm text-primary flex items-center gap-1.5">
                            <WalletIcon className="h-4 w-4" /> Total Saldo
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold text-primary">{formatCurrency(totalBalance)}</div>
                        <p className="text-xs text-muted-foreground mt-1">{wallets.length} dompet aktif</p>
                    </CardContent>
                </Card>
                <Card className="bg-gradient-to-br from-blue-500/10 to-background border-blue-300/40">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm text-blue-600 flex items-center gap-1.5">
                            <Shield className="h-4 w-4" /> Dana Darurat
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="text-xl font-bold text-blue-600">{formatCurrency(emergencyFundBalance)}</div>
                        <p className="text-xs text-muted-foreground mt-1">
                            {emergencyMonths.toFixed(1)} bln dari target 6 bln
                        </p>
                    </CardContent>
                </Card>
                <Card className="bg-gradient-to-br from-green-500/10 to-background border-green-300/40">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm text-green-600 flex items-center gap-1.5">
                            <PiggyBank className="h-4 w-4" /> Tabungan
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="text-xl font-bold text-green-600">{formatCurrency(tabunganBalance)}</div>
                        <p className="text-xs text-muted-foreground mt-1">Total saldo tabungan</p>
                    </CardContent>
                </Card>
                <Card className="bg-gradient-to-br from-orange-500/10 to-background border-orange-300/40">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-sm text-orange-600 flex items-center gap-1.5">
                            <Building2 className="h-4 w-4" /> Operasional
                        </CardTitle>
                    </CardHeader>
                    <CardContent>
                        <div className="text-xl font-bold text-orange-600">{formatCurrency(operasionalBalance)}</div>
                        <p className="text-xs text-muted-foreground mt-1">Dana harian & pengeluaran</p>
                    </CardContent>
                </Card>
            </div>

            {/* Pengaturan Pemasukan Gajian Summary Card */}
            <Card className="border-emerald-200/70 dark:border-emerald-900/50 bg-gradient-to-br from-emerald-50/50 via-background to-teal-50/30 dark:from-emerald-950/20 dark:via-background dark:to-teal-950/10 shadow-sm">
                <CardHeader className="pb-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                            <CardTitle className="text-base sm:text-lg flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
                                <div className="p-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-900/50">
                                    <CalendarClock className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                                </div>
                                Pengaturan Pemasukan Gajian
                            </CardTitle>
                            <CardDescription className="text-xs mt-1">
                                Atur jadwal dan nominal gaji yang langsung masuk ke dompet pilihan Anda setiap bulan.
                            </CardDescription>
                        </div>
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openSalaryDialog()}
                            disabled={wallets.length === 0}
                            className="gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 self-start sm:self-auto"
                        >
                            <Sparkles className="h-3.5 w-3.5" />
                            {salaryWallets.length > 0 ? 'Kelola Gajian' : 'Atur Pemasukan Gajian'}
                        </Button>
                    </div>
                </CardHeader>
                <CardContent>
                    {salaryWallets.length === 0 ? (
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-dashed border-emerald-300/70 dark:border-emerald-800/60 bg-white/60 dark:bg-slate-900/30">
                            <div className="text-sm text-muted-foreground">
                                {wallets.length === 0
                                    ? 'Tambahkan dompet terlebih dahulu untuk mengaktifkan pemasukan gajian otomatis.'
                                    : 'Belum ada dompet yang diatur untuk menerima pemasukan gajian rutin.'}
                            </div>
                            <Button
                                size="sm"
                                onClick={() => openSalaryDialog()}
                                disabled={wallets.length === 0}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white shrink-0"
                            >
                                Aktifkan Sekarang
                            </Button>
                        </div>
                    ) : (
                        <div className="space-y-4">
                            {/* Summary strip: Gajian vs Kewajiban Bulanan */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl border bg-white/80 dark:bg-slate-900/50">
                                <div>
                                    <p className="text-xs text-muted-foreground">Total Gajian Terjadwal / Bln</p>
                                    <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
                                        {formatCurrency(totalScheduledSalary)}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">{salaryWallets.length} dompet penerima gaji</p>
                                </div>
                                <div>
                                    <p className="text-xs text-muted-foreground">Akumulasi Beban Bulan Ini</p>
                                    <p className="text-lg font-bold text-rose-600 dark:text-rose-400">
                                        {formatCurrency(monthlyObligationTotal)}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                        Aktual + Sisa Budget/Tagihan + Cicilan Utang{' '}
                                        <Link href="/reports#akumulasi" className="text-indigo-600 hover:underline font-medium">
                                            (Rincian)
                                        </Link>
                                    </p>
                                </div>
                                <div>
                                    <p className="text-xs text-muted-foreground">Estimasi Sisa Gaji</p>
                                    <p className={cn('text-lg font-bold', estimatedSalaryRemaining >= 0 ? 'text-blue-600 dark:text-blue-400' : 'text-rose-600')}>
                                        {formatCurrency(estimatedSalaryRemaining)}
                                    </p>
                                    <p className="text-[11px] text-muted-foreground">
                                        {estimatedSalaryRemaining >= 0 ? 'Gaji cukup menutup proyeksi beban' : 'Proyeksi beban melebihi gaji terjadwal'}
                                    </p>
                                </div>
                            </div>

                            {/* Per-wallet salary rows */}
                            <div className="divide-y rounded-xl border bg-white/80 dark:bg-slate-900/50">
                                {salaryWallets.map((w) => {
                                    const isCreditedThisMonth = w.lastSalaryCreditedMonth === currentMonthKey
                                    const paydayPassed = (w.salaryDay || 1) <= todayDate
                                    return (
                                        <div key={w.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5">
                                            <div className="flex items-start sm:items-center gap-3">
                                                <div className="w-9 h-9 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 flex items-center justify-center text-emerald-600 shrink-0">
                                                    <Banknote className="h-4.5 w-4.5" />
                                                </div>
                                                <div>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="font-semibold text-sm">{w.name}</span>
                                                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-medium">
                                                            Tanggal {w.salaryDay}
                                                        </span>
                                                        <span className={cn(
                                                            'text-[10px] px-2 py-0.5 rounded-full font-medium',
                                                            w.salaryAutoCredit !== false
                                                                ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300'
                                                                : 'bg-amber-100 text-amber-700'
                                                        )}>
                                                            {w.salaryAutoCredit !== false ? 'Otomatis' : 'Manual'}
                                                        </span>
                                                        {isCreditedThisMonth ? (
                                                            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-medium">
                                                                <CheckCircle2 className="h-3 w-3" /> Sudah Masuk Bulan Ini
                                                            </span>
                                                        ) : paydayPassed ? (
                                                            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">
                                                                <Clock className="h-3 w-3" /> Siap Dicatat
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                                                                <Clock className="h-3 w-3" /> Menunggu Tgl {w.salaryDay}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {w.salaryDescription && (
                                                        <p className="text-xs text-muted-foreground mt-0.5">{w.salaryDescription}</p>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="flex items-center justify-between sm:justify-end gap-2">
                                                <span className="font-bold text-sm text-emerald-600 dark:text-emerald-400 mr-2">
                                                    +{formatCurrency(w.salaryAmount || 0)}
                                                </span>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-8 text-xs gap-1 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                                                    onClick={() => openCreditSalaryDialog(w)}
                                                >
                                                    <Plus className="h-3.5 w-3.5" /> Catat Gajian
                                                </Button>
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-8 text-xs"
                                                    onClick={() => openSalaryDialog(w)}
                                                >
                                                    Atur
                                                </Button>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Dana Darurat Progress */}
            {avgExpenses > 0 && (
                <Card className={cn('border-2', emergencyPct >= 100 ? 'border-green-400' : emergencyPct >= 50 ? 'border-blue-400' : 'border-red-400')}>
                    <CardHeader className="pb-3">
                        <CardTitle className="text-base flex items-center gap-2">
                            <Shield className="h-5 w-5 text-blue-600" />
                            Kecukupan Dana Darurat
                            <span className={cn(
                                'ml-auto text-sm font-bold px-2 py-0.5 rounded-full',
                                emergencyPct >= 100 ? 'bg-green-100 text-green-700' :
                                emergencyPct >= 50 ? 'bg-blue-100 text-blue-700' : 'bg-red-100 text-red-700'
                            )}>
                                {emergencyMonths.toFixed(1)} / 6 bulan
                            </span>
                        </CardTitle>
                        <CardDescription className="flex items-start gap-1.5 text-xs">
                            <Info className="h-3.5 w-3.5 flex-shrink-0 mt-0.5" />
                            Dihitung dari dompet bertujuan &quot;Dana Darurat&quot; ÷ rata-rata pengeluaran 3 bulan terakhir
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                        <Progress
                            value={emergencyPct}
                            className="h-3"
                            indicatorClassName={cn(
                                'transition-all duration-700',
                                emergencyPct >= 100 ? 'bg-gradient-to-r from-green-400 to-emerald-500' :
                                emergencyPct >= 50 ? 'bg-gradient-to-r from-blue-400 to-indigo-500' :
                                'bg-gradient-to-r from-red-400 to-rose-500'
                            )}
                        />
                        <div className="grid grid-cols-3 gap-4 text-xs">
                            <div>
                                <p className="text-muted-foreground">Saldo Dana Darurat</p>
                                <p className="font-bold text-blue-600">{formatCurrency(emergencyFundBalance)}</p>
                            </div>
                            <div>
                                <p className="text-muted-foreground">Target Minimum (3 bln)</p>
                                <p className="font-bold">{formatCurrency(emergencyTarget3)}</p>
                            </div>
                            <div>
                                <p className="text-muted-foreground">Target Ideal (6 bln)</p>
                                <p className="font-bold">{formatCurrency(emergencyTarget6)}</p>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            )}

            {/* Wallet Groups */}
            {isLoading ? (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {[1, 2, 3].map(i => <Card key={i} className="animate-pulse h-36 bg-muted/30" />)}
                </div>
            ) : wallets.length === 0 ? (
                <Card className="border-dashed border-2">
                    <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                        <WalletIcon className="h-14 w-14 text-muted-foreground mb-4" />
                        <h3 className="text-xl font-semibold mb-2">Belum ada dompet</h3>
                        <CardDescription className="max-w-md mb-6">
                            Tambahkan dompet pertama Anda dan atur tujuannya agar Financial Health Score menjadi akurat.
                        </CardDescription>
                        <Button onClick={openAddDialog}><Plus className="h-4 w-4 mr-2" />Tambah Dompet</Button>
                    </CardContent>
                </Card>
            ) : (
                <div className="space-y-8">
                    {PURPOSE_ORDER.map(purpose => {
                        const group = groupedWallets[purpose]
                        if (!group) return null
                        const cfg = PURPOSE_CONFIG[purpose]
                        const PurposeIcon = cfg.icon
                        const groupTotal = group.reduce((s, w) => s + w.balance, 0)

                        return (
                            <div key={purpose}>
                                {/* Group header */}
                                <div className="flex items-center gap-3 mb-3">
                                    <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center', cfg.bg)}>
                                        <PurposeIcon className={cn('h-4 w-4', cfg.color)} />
                                    </div>
                                    <div>
                                        <h2 className="font-semibold text-base">{cfg.label}</h2>
                                        <p className="text-xs text-muted-foreground">{cfg.description}</p>
                                    </div>
                                    <div className="ml-auto text-right">
                                        <p className={cn('font-bold text-sm', cfg.color)}>{formatCurrency(groupTotal)}</p>
                                        <p className="text-xs text-muted-foreground">{group.length} dompet</p>
                                    </div>
                                </div>

                                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                                    {group.map((wallet, index) => {
                                        const TypeIcon = TYPE_CONFIG[wallet.type]?.icon || WalletIcon
                                        return (
                                            <Card
                                                key={wallet.id}
                                                className={cn('overflow-hidden hover:shadow-md transition-all group border', cfg.border)}
                                                style={{ animation: `slideUp 0.3s ease-out ${index * 60}ms both` }}
                                            >
                                                <CardContent className="p-0">
                                                    {/* Top gradient strip */}
                                                    <div className={cn('h-1 bg-gradient-to-r', cfg.gradient)} />
                                                    <div className="p-4">
                                                        <div className="flex items-start justify-between mb-3">
                                                            <div className="flex items-center gap-2.5">
                                                                <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center', cfg.bg)}>
                                                                    <TypeIcon className={cn('h-4.5 w-4.5', cfg.color)} />
                                                                </div>
                                                                <div>
                                                                    <p className="font-semibold text-sm leading-tight">{wallet.name}</p>
                                                                    <span className={cn('text-[10px] font-medium px-1.5 py-0.5 rounded-full border', cfg.badge)}>
                                                                        {cfg.shortLabel}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                            <div className="flex gap-1 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                                                                <Button
                                                                    variant="ghost" size="icon"
                                                                    className="h-7 w-7 hover:bg-emerald-100 text-emerald-600"
                                                                    onClick={() => openSalaryDialog(wallet)}
                                                                    title="Pengaturan Gajian"
                                                                >
                                                                    <CalendarClock className="h-3.5 w-3.5" />
                                                                </Button>
                                                                <Button
                                                                    variant="ghost" size="icon"
                                                                    className="h-7 w-7 hover:bg-blue-100 text-blue-500"
                                                                    onClick={() => openHistoryDialog(wallet)}
                                                                    title="Riwayat Transaksi"
                                                                >
                                                                    <History className="h-3.5 w-3.5" />
                                                                </Button>
<Button
                                                                    variant="ghost" size="icon"
                                                                    className="h-7 w-7 hover:bg-primary/10"
                                                                    onClick={() => openEditDialog(wallet)}
                                                                >
                                                                    <Edit2 className="h-3.5 w-3.5" />
                                                                </Button>
                                                                <Button
                                                                    variant="ghost" size="icon"
                                                                    className="h-7 w-7 hover:bg-red-100 text-red-500"
                                                                    onClick={() => handleDelete(wallet.id)}
                                                                >
                                                                    <Trash2 className="h-3.5 w-3.5" />
                                                                </Button>
                                                            </div>
                                                        </div>
                                                        <div>
                                                            <p className="text-xs text-muted-foreground mb-1">Saldo Saat Ini</p>
                                                            <p className={cn('text-xl font-bold', cfg.color)}>{formatCurrency(wallet.balance)}</p>
                                                        </div>
                                                        <p className="text-xs text-muted-foreground mt-2 capitalize">
                                                            {TYPE_CONFIG[wallet.type]?.label || wallet.type}
                                                        </p>
                                                        {wallet.salaryEnabled && (wallet.salaryAmount || 0) > 0 && (
                                                            <div className="mt-2.5 pt-2.5 border-t border-dashed flex items-center justify-between gap-2 text-[11px]">
                                                                <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-400">
                                                                    <CalendarClock className="h-3 w-3" />
                                                                    Gajian Tgl {wallet.salaryDay} · {formatCurrency(wallet.salaryAmount || 0)}
                                                                </span>
                                                                <span className={cn(
                                                                    'px-1.5 py-0.5 rounded font-medium',
                                                                    wallet.lastSalaryCreditedMonth === currentMonthKey
                                                                        ? 'bg-emerald-100 text-emerald-700'
                                                                        : 'bg-slate-100 text-slate-600'
                                                                )}>
                                                                    {wallet.lastSalaryCreditedMonth === currentMonthKey
                                                                        ? '✓ Bulan ini'
                                                                        : wallet.salaryAutoCredit !== false
                                                                            ? 'Auto'
                                                                            : 'Manual'}
                                                                </span>
                                                            </div>
                                                        )}
                                                    </div>
                                                </CardContent>
                                            </Card>
                                        )
                                    })}
                                </div>
                            </div>
                        )
                    })}
                </div>
            )}

            
            {/* Laporan Aliran Dana Section */}
            <div className="mt-12 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                        <h2 className="text-xl font-bold tracking-tight flex items-center gap-2">
                            <ArrowRightLeft className="h-5 w-5 text-primary" />
                            Laporan Aliran Dana
                        </h2>
                        <p className="text-sm text-muted-foreground mt-1">Pantau transaksi masuk dan keluar untuk setiap dompet</p>
                    </div>
                    <div className="w-full sm:w-[250px]">
                        <Select value={reportWalletId} onValueChange={setReportWalletId}>
                            <SelectTrigger className="bg-background">
                                <SelectValue placeholder="Pilih Dompet" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Semua Dompet (10 Terakhir)</SelectItem>
                                {wallets.map(w => (
                                    <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                </div>

                <Card className="border shadow-sm">
                    <CardContent className="p-0">
                        {isLoadingReport ? (
                            <div className="flex justify-center p-12">
                                <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
                            </div>
                        ) : reportTransactions.length === 0 ? (
                            <div className="flex flex-col items-center justify-center p-12 text-center">
                                <History className="h-12 w-12 text-muted-foreground/50 mb-3" />
                                <p className="text-muted-foreground">Belum ada transaksi untuk dompet ini.</p>
                            </div>
                        ) : (
                            <div className="divide-y">
                                {reportTransactions.map(tx => {
                                    const isIncome = tx.type === 'income' || (tx.type === 'transfer' && tx.toWalletId === reportWalletId)
                                    const isExpense = tx.type === 'expense' || (tx.type === 'transfer' && tx.walletId === reportWalletId)
                                    
                                    // If 'all' is selected, color income green, expense red, transfer blue
                                    let iconColor = ''
                                    let textColor = ''
                                    let amountPrefix = ''
                                    let Icon = ArrowRightLeft
                                    
                                    if (reportWalletId === 'all') {
                                        if (tx.type === 'income') { iconColor = 'bg-green-100 text-green-600'; textColor = 'text-green-600'; amountPrefix = '+'; Icon = ArrowDownRight }
                                        else if (tx.type === 'expense') { iconColor = 'bg-red-100 text-red-600'; textColor = 'text-red-600'; amountPrefix = '-'; Icon = ArrowUpRight }
                                        else { iconColor = 'bg-blue-100 text-blue-600'; textColor = 'text-blue-600'; amountPrefix = ''; Icon = ArrowRightLeft }
                                    } else {
                                        if (isIncome) { iconColor = 'bg-green-100 text-green-600'; textColor = 'text-green-600'; amountPrefix = '+'; Icon = ArrowDownRight }
                                        else { iconColor = 'bg-red-100 text-red-600'; textColor = 'text-red-600'; amountPrefix = '-'; Icon = ArrowUpRight }
                                    }

                                    return (
                                        <div key={tx.id} className="flex items-center justify-between p-4 hover:bg-muted/30 transition-colors">
                                            <div className="flex items-center gap-4">
                                                <div className={cn('w-10 h-10 rounded-full flex items-center justify-center shrink-0', iconColor)}>
                                                    <Icon className="h-5 w-5" />
                                                </div>
                                                <div>
                                                    <p className="font-semibold text-sm">
                                                        {tx.description || (tx.type === 'transfer' ? `Transfer ${tx.wallet?.name ? 'dari ' + tx.wallet.name : ''} ${tx.toWallet?.name ? 'ke ' + tx.toWallet.name : ''}` : tx.type)}
                                                    </p>
                                                    <div className="flex items-center gap-2 mt-1">
                                                        <span className="text-xs text-muted-foreground">
                                                            {new Date(tx.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                                        </span>
                                                        {tx.category?.name && (
                                                            <>
                                                                <span className="text-muted-foreground/30">•</span>
                                                                <span className="text-xs font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded-full">
                                                                    {tx.category.name}
                                                                </span>
                                                            </>
                                                        )}
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="text-right">
                                                <p className={cn('font-bold', textColor)}>
                                                    {amountPrefix}{formatCurrency(tx.amount)}
                                                </p>
                                                {reportWalletId === 'all' && tx.wallet?.name && (
                                                    <p className="text-[10px] text-muted-foreground mt-0.5">
                                                        {tx.wallet.name} {tx.toWallet?.name ? `→ ${tx.toWallet.name}` : ''}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </CardContent>
                </Card>
            </div>

            <style jsx global>{`
                @keyframes slideUp {
                    from { opacity: 0; transform: translateY(12px); }
                    to { opacity: 1; transform: translateY(0); }
                }
            `}</style>

            {/* Add/Edit Dialog */}
            <Dialog open={isDialogOpen} onOpenChange={(open) => { setIsDialogOpen(open); if (!open) setEditingWallet(null) }}>
                <DialogContent className="sm:max-w-[460px]">
                    <DialogHeader>
                        <DialogTitle>{editingWallet ? 'Edit Dompet' : 'Tambah Dompet Baru'}</DialogTitle>
                    </DialogHeader>
                    <form onSubmit={handleSubmit} className="space-y-4 mt-2">
                        <div className="space-y-1.5">
                            <Label>Nama Dompet</Label>
                            <Input
                                required
                                value={formData.name}
                                onChange={e => setFormData({ ...formData, name: e.target.value })}
                                placeholder="Contoh: BCA Utama, Dana Darurat BRI, Gopay"
                            />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label>Jenis Media</Label>
                                <Select value={formData.type} onValueChange={v => setFormData({ ...formData, type: v })}>
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="bank">Bank / Rekening</SelectItem>
                                        <SelectItem value="ewallet">E-Wallet</SelectItem>
                                        <SelectItem value="cash">Uang Tunai</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1.5">
                                <Label>Tujuan Dompet</Label>
                                <Select value={formData.purpose} onValueChange={v => setFormData({ ...formData, purpose: v })}>
                                    <SelectTrigger><SelectValue /></SelectTrigger>
                                    <SelectContent>
                                        {PURPOSE_ORDER.map(p => (
                                            <SelectItem key={p} value={p}>{PURPOSE_CONFIG[p].label}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>

                        {/* Purpose hint */}
                        {formData.purpose && (
                            <div className={cn('flex items-start gap-2 p-3 rounded-lg border text-xs',
                                PURPOSE_CONFIG[formData.purpose as keyof typeof PURPOSE_CONFIG]?.bg,
                                PURPOSE_CONFIG[formData.purpose as keyof typeof PURPOSE_CONFIG]?.border
                            )}>
                                <Info className="h-3.5 w-3.5 flex-shrink-0 mt-0.5 text-muted-foreground" />
                                <p className="text-muted-foreground">
                                    <span className="font-semibold">
                                        {PURPOSE_CONFIG[formData.purpose as keyof typeof PURPOSE_CONFIG]?.label}:&nbsp;
                                    </span>
                                    {PURPOSE_CONFIG[formData.purpose as keyof typeof PURPOSE_CONFIG]?.description}
                                    {formData.purpose === 'darurat' && ' · Digunakan untuk menghitung kecukupan dana darurat di Financial Health.'}
                                    {formData.purpose === 'tabungan' && ' · Digunakan sebagai komponen tabungan di Financial Health.'}
                                </p>
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label>Saldo (Rp)</Label>
                            <div className="relative">
                                <span className="absolute left-3 top-2.5 text-muted-foreground font-medium text-sm">Rp</span>
                                <Input
                                    className="pl-9"
                                    value={formData.balance !== undefined ? formatAmount(formData.balance) : ''}
                                    onChange={e => setFormData({ ...formData, balance: parseAmount(e.target.value) })}
                                    placeholder="0"
                                    required
                                />
                            </div>
                            <p className="text-xs text-muted-foreground">
                                {editingWallet 
                                    ? "Edit saldo saat ini secara manual." 
                                    : "Saldo awal (akan otomatis berubah sesuai transaksi)."}
                            </p>
                        </div>

                        {/* Optional Salary Config inside Add/Edit Wallet Dialog */}
                        <div className="rounded-lg border p-3 space-y-3 bg-emerald-50/40 dark:bg-emerald-950/10 border-emerald-200/70 dark:border-emerald-900/40">
                            <label className="flex items-center gap-2.5 cursor-pointer text-sm font-medium text-emerald-800 dark:text-emerald-300">
                                <input
                                    type="checkbox"
                                    checked={formData.salaryEnabled}
                                    onChange={e => setFormData({ ...formData, salaryEnabled: e.target.checked })}
                                    className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                                />
                                <span>Aktifkan Pemasukan Gajian di Dompet Ini</span>
                            </label>

                            {formData.salaryEnabled && (
                                <div className="space-y-3 pt-1">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div className="space-y-1">
                                            <Label className="text-xs">Nominal Gaji (Rp)</Label>
                                            <div className="relative">
                                                <span className="absolute left-3 top-2 text-muted-foreground font-medium text-xs">Rp</span>
                                                <Input
                                                    className="pl-8 h-9 text-sm"
                                                    value={formData.salaryAmount ? formatAmount(formData.salaryAmount) : ''}
                                                    onChange={e => setFormData({ ...formData, salaryAmount: parseAmount(e.target.value) })}
                                                    placeholder="5.000.000"
                                                    required={formData.salaryEnabled}
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-xs">Tanggal Gajian (1-31)</Label>
                                            <Input
                                                type="number"
                                                min={1}
                                                max={31}
                                                className="h-9 text-sm"
                                                value={formData.salaryDay}
                                                onChange={e => setFormData({ ...formData, salaryDay: Math.min(31, Math.max(1, parseInt(e.target.value || '1', 10))) })}
                                                required={formData.salaryEnabled}
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs">Keterangan Gaji (Opsional)</Label>
                                        <Input
                                            className="h-9 text-sm"
                                            value={formData.salaryDescription}
                                            onChange={e => setFormData({ ...formData, salaryDescription: e.target.value })}
                                            placeholder="Contoh: Gaji Bulanan PT Maju"
                                        />
                                    </div>
                                    <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={formData.salaryAutoCredit}
                                            onChange={e => setFormData({ ...formData, salaryAutoCredit: e.target.checked })}
                                            className="h-3.5 w-3.5 rounded border-gray-300 text-emerald-600"
                                        />
                                        <span>Catat otomatis saat tanggal gajian tiba</span>
                                    </label>
                                    {formData.salaryDay <= todayDate && editingWallet?.lastSalaryCreditedMonth !== currentMonthKey && (
                                        <label className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={formData.markCurrentMonthCredited}
                                                onChange={e => setFormData({ ...formData, markCurrentMonthCredited: e.target.checked })}
                                                className="h-3.5 w-3.5 rounded border-gray-300 text-emerald-600"
                                            />
                                            <span>Tandai gaji bulan ini sudah masuk ke saldo (mulai otomatis bulan depan)</span>
                                        </label>
                                    )}
                                </div>
                            )}
                        </div>
                        <div className="flex gap-2 pt-1">
                            <Button type="button" variant="ghost" className="flex-1" onClick={() => setIsDialogOpen(false)}>Batal</Button>
                            <Button type="submit" className="flex-1 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700">
                                {editingWallet ? 'Simpan Perubahan' : 'Tambah Dompet'}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Transfer Dialog */}
            <Dialog open={isTransferDialogOpen} onOpenChange={setIsTransferDialogOpen}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Transfer Antar Dompet</DialogTitle>
                    </DialogHeader>
                    <form onSubmit={handleTransfer} className="space-y-4">
                        <div className="space-y-1.5">
                            <Label>Dari Dompet</Label>
                            <Select value={transferData.fromWalletId} onValueChange={v => setTransferData({ ...transferData, fromWalletId: v })}>
                                <SelectTrigger><SelectValue placeholder="Pilih dompet asal" /></SelectTrigger>
                                <SelectContent>
                                    {wallets.map(w => (
                                        <SelectItem key={w.id} value={w.id}>
                                            {w.name} ({PURPOSE_CONFIG[w.purpose]?.shortLabel}) — {formatCurrency(w.balance)}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label>Ke Dompet</Label>
                            <Select value={transferData.toWalletId} onValueChange={v => setTransferData({ ...transferData, toWalletId: v })}>
                                <SelectTrigger><SelectValue placeholder="Pilih dompet tujuan" /></SelectTrigger>
                                <SelectContent>
                                    {wallets.map(w => (
                                        <SelectItem key={w.id} value={w.id}>
                                            {w.name} ({PURPOSE_CONFIG[w.purpose]?.shortLabel})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="space-y-1.5">
                            <Label>Jumlah Transfer</Label>
                            <div className="relative">
                                <span className="absolute left-3 top-2.5 text-muted-foreground font-medium">Rp</span>
                                <Input
                                    type="text"
                                    value={transferData.amount ? formatAmount(transferData.amount) : ''}
                                    onChange={e => setTransferData({ ...transferData, amount: parseAmount(e.target.value) })}
                                    className="pl-9"
                                    required
                                />
                            </div>
                        </div>
                        <div className="space-y-1.5">
                            <Label>Catatan</Label>
                            <Input
                                value={transferData.description}
                                onChange={e => setTransferData({ ...transferData, description: e.target.value })}
                            />
                        </div>
                        <Button type="submit" className="w-full" disabled={isTransferring}>
                            {isTransferring ? 'Memproses...' : 'Kirim Dana'}
                        </Button>
                    </form>
                </DialogContent>
            </Dialog>

            {/* History Dialog */}
            <Dialog open={!!historyWallet} onOpenChange={(open) => { if (!open) setHistoryWallet(null) }}>
                <DialogContent className="sm:max-w-[500px] max-h-[85vh] flex flex-col">
                    <DialogHeader>
                        <DialogTitle>Riwayat Transaksi: {historyWallet?.name}</DialogTitle>
                    </DialogHeader>
                    <div className="flex-1 overflow-y-auto pr-2 mt-2 space-y-3">
                        {isLoadingHistory ? (
                            <div className="flex justify-center p-8"><RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" /></div>
                        ) : walletTransactions.length === 0 ? (
                            <div className="text-center p-8 text-muted-foreground">
                                Belum ada transaksi untuk dompet ini.
                            </div>
                        ) : (
                            walletTransactions.map(tx => {
                                const isIncome = tx.type === 'income' || (tx.type === 'transfer' && tx.toWallet?.name === historyWallet?.name)
                                const isExpense = tx.type === 'expense' || (tx.type === 'transfer' && tx.wallet?.name === historyWallet?.name)
                                
                                return (
                                    <div key={tx.id} className="flex items-center justify-between p-3 rounded-lg border bg-card hover:bg-muted/50 transition-colors">
                                        <div className="flex items-center gap-3">
                                            <div className={cn('w-9 h-9 rounded-full flex items-center justify-center shrink-0', 
                                                isIncome ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'
                                            )}>
                                                {isIncome ? <ArrowDownRight className="h-4.5 w-4.5" /> : <ArrowUpRight className="h-4.5 w-4.5" />}
                                            </div>
                                            <div>
                                                <p className="font-medium text-sm line-clamp-1">
                                                    {tx.description || (tx.type === 'transfer' ? `Transfer ${isIncome ? 'dari ' + (tx.wallet?.name || 'dompet') : 'ke ' + (tx.toWallet?.name || 'dompet')}` : tx.type)}
                                                </p>
                                                <p className="text-xs text-muted-foreground">
                                                    {new Date(tx.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                                </p>
                                            </div>
                                        </div>
                                        <div className={cn('font-bold text-sm shrink-0', isIncome ? 'text-green-600' : 'text-red-600')}>
                                            {isIncome ? '+' : '-'}{formatCurrency(tx.amount)}
                                        </div>
                                    </div>
                                )
                            })
                        )}
                    </div>
                </DialogContent>
            </Dialog>

            {/* Salary Configuration Modal */}
            <Dialog open={isSalaryDialogOpen} onOpenChange={setIsSalaryDialogOpen}>
                <DialogContent className="sm:max-w-[480px]">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <CalendarClock className="h-5 w-5 text-emerald-600" />
                            Pengaturan Pemasukan Gajian Dompet
                        </DialogTitle>
                    </DialogHeader>
                    <form onSubmit={handleSaveSalary} className="space-y-4 mt-2">
                        <div className="space-y-1.5">
                            <Label>Pilih Dompet Tujuan Gajian</Label>
                            <Select value={salaryTargetWalletId} onValueChange={handleSalaryWalletChange}>
                                <SelectTrigger><SelectValue placeholder="Pilih dompet" /></SelectTrigger>
                                <SelectContent>
                                    {wallets.map(w => (
                                        <SelectItem key={w.id} value={w.id}>
                                            {w.name} — {formatCurrency(w.balance)}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        </div>

                        <label className="flex items-center gap-2.5 p-3 rounded-lg border bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={salaryForm.salaryEnabled}
                                onChange={e => setSalaryForm({ ...salaryForm, salaryEnabled: e.target.checked })}
                                className="h-4 w-4 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                            />
                            <span className="text-sm font-medium">Aktifkan Pemasukan Gajian untuk Dompet Ini</span>
                        </label>

                        {salaryForm.salaryEnabled && (
                            <div className="space-y-4">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div className="space-y-1.5">
                                        <Label>Nominal Gaji (Rp)</Label>
                                        <div className="relative">
                                            <span className="absolute left-3 top-2.5 text-muted-foreground font-medium text-sm">Rp</span>
                                            <Input
                                                className="pl-9"
                                                value={salaryForm.salaryAmount ? formatAmount(salaryForm.salaryAmount) : ''}
                                                onChange={e => setSalaryForm({ ...salaryForm, salaryAmount: parseAmount(e.target.value) })}
                                                placeholder="0"
                                                required
                                            />
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label>Tanggal Gajian (1-31)</Label>
                                        <Input
                                            type="number"
                                            min={1}
                                            max={31}
                                            value={salaryForm.salaryDay}
                                            onChange={e => setSalaryForm({ ...salaryForm, salaryDay: Math.min(31, Math.max(1, parseInt(e.target.value || '1', 10))) })}
                                            required
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <Label>Keterangan Transaksi Gaji (Opsional)</Label>
                                    <Input
                                        value={salaryForm.salaryDescription}
                                        onChange={e => setSalaryForm({ ...salaryForm, salaryDescription: e.target.value })}
                                        placeholder="Contoh: Gaji Bulanan Kantor"
                                    />
                                </div>

                                <div className="space-y-2 p-3 rounded-lg bg-muted/40 border text-xs">
                                    <label className="flex items-center gap-2 cursor-pointer font-medium">
                                        <input
                                            type="checkbox"
                                            checked={salaryForm.salaryAutoCredit}
                                            onChange={e => setSalaryForm({ ...salaryForm, salaryAutoCredit: e.target.checked })}
                                            className="h-4 w-4 rounded border-gray-300 text-emerald-600"
                                        />
                                        <span>Catat pemasukan secara otomatis saat tanggal gajian tiba</span>
                                    </label>
                                    <p className="text-muted-foreground pl-6">
                                        Saldo dompet akan bertambah otomatis dan tercatat di riwayat transaksi kategori &quot;Gaji&quot;.
                                    </p>
                                </div>

                                {salaryForm.salaryDay <= todayDate &&
                                    wallets.find(w => w.id === salaryTargetWalletId)?.lastSalaryCreditedMonth !== currentMonthKey && (
                                        <label className="flex items-start gap-2.5 p-3 rounded-lg border border-amber-200 bg-amber-50/60 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-300 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={salaryForm.markCurrentMonthCredited}
                                                onChange={e => setSalaryForm({ ...salaryForm, markCurrentMonthCredited: e.target.checked })}
                                                className="h-4 w-4 rounded border-gray-300 text-emerald-600 mt-0.5"
                                            />
                                            <span>
                                                Tanggal {salaryForm.salaryDay} sudah lewat di bulan ini. Centang agar gajian bulan ini dianggap sudah ada di saldo (otomatis mulai bulan depan) dan tidak terhitung ganda.
                                            </span>
                                        </label>
                                    )}
                            </div>
                        )}

                        <div className="flex gap-2 pt-1">
                            <Button type="button" variant="ghost" className="flex-1" onClick={() => setIsSalaryDialogOpen(false)}>
                                Batal
                            </Button>
                            <Button type="submit" disabled={isSavingSalary} className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white">
                                {isSavingSalary ? 'Menyimpan...' : 'Simpan Pengaturan'}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>

            {/* Manual Credit Salary Modal */}
            <Dialog open={!!creditWallet} onOpenChange={(open) => { if (!open) setCreditWallet(null) }}>
                <DialogContent className="sm:max-w-[440px]">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Banknote className="h-5 w-5 text-emerald-600" />
                            Catat Gajian: {creditWallet?.name}
                        </DialogTitle>
                    </DialogHeader>
                    <form onSubmit={handleCreditSalarySubmit} className="space-y-4 mt-2">
                        {creditAlreadyDoneWarning && (
                            <div className="p-3 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-300 space-y-2">
                                <p className="font-medium">
                                    Dompet ini sudah mencatat pemasukan gajian untuk bulan ini.
                                </p>
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={creditForm.force}
                                        onChange={e => setCreditForm({ ...creditForm, force: e.target.checked })}
                                        className="h-3.5 w-3.5 rounded"
                                    />
                                    <span>Tetap catat sebagai pemasukan tambahan / bonus</span>
                                </label>
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label>Nominal Gajian (Rp)</Label>
                            <div className="relative">
                                <span className="absolute left-3 top-2.5 text-muted-foreground font-medium text-sm">Rp</span>
                                <Input
                                    className="pl-9"
                                    value={creditForm.amount ? formatAmount(creditForm.amount) : ''}
                                    onChange={e => setCreditForm({ ...creditForm, amount: parseAmount(e.target.value) })}
                                    required
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label>Tanggal Masuk</Label>
                            <Input
                                type="date"
                                value={creditForm.date}
                                onChange={e => setCreditForm({ ...creditForm, date: e.target.value })}
                                required
                            />
                        </div>

                        <div className="space-y-1.5">
                            <Label>Keterangan</Label>
                            <Input
                                value={creditForm.description}
                                onChange={e => setCreditForm({ ...creditForm, description: e.target.value })}
                                placeholder="Gaji Bulanan"
                            />
                        </div>

                        <div className="flex gap-2 pt-1">
                            <Button type="button" variant="ghost" className="flex-1" onClick={() => setCreditWallet(null)}>
                                Batal
                            </Button>
                            <Button
                                type="submit"
                                disabled={isCreditingSalary || (creditAlreadyDoneWarning && !creditForm.force)}
                                className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white"
                            >
                                {isCreditingSalary ? 'Memproses...' : 'Catat Pemasukan'}
                            </Button>
                        </div>
                    </form>
                </DialogContent>
            </Dialog>
        </div>
    )
}
